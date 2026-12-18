/**
 * Docker network management routes.
 *
 * Routes:
 *   GET    /api/networks                      - list all networks with connected containers + IPs
 *   POST   /api/networks                      - create a new network
 *   DELETE /api/networks/:name                - remove a network
 *   POST   /api/networks/:name/connect        - connect a container to a network
 *   POST   /api/networks/:name/disconnect     - disconnect a container from a network
 */

import { Router, Request, Response } from "express";
import { Container } from "../db/models";
import { ownsResource } from "../helpers/iamService";
import { dockerRun } from "../helpers/dockerCli";
import { authenticate, requireResourceCreator } from "../middleware/auth";

const router = Router();

router.use("/networks", authenticate, requireResourceCreator);

// --- Inspect types ---

interface DockerContainerInfo {
  Name: string;
  IPv4Address: string;
  IPv6Address: string;
  MacAddress: string;
}

interface DockerNetworkInspect {
  Id: string;
  Name: string;
  Driver: string;
  Scope: string;
  Internal: boolean;
  IPAM: { Config: Array<{ Subnet?: string; Gateway?: string }> };
  Containers: Record<string, DockerContainerInfo>;
}

interface DockerContainerNetworkEndpoint {
  NetworkID?: string;
  IPAddress?: string;
  IPPrefixLen?: number;
  GlobalIPv6Address?: string;
  GlobalIPv6PrefixLen?: number;
  MacAddress?: string;
}

interface DockerContainerInspect {
  Id: string;
  Name: string;
  State?: { Status?: string; Running?: boolean };
  HostConfig?: { NetworkMode?: string };
  NetworkSettings?: {
    Networks?: Record<string, DockerContainerNetworkEndpoint>;
  };
}

interface NetworkContainerNode {
  id: string;
  name: string;
  ipv4: string;
  ipv6: string | null;
  mac: string | null;
  status: string;
}

// --- Routes ---

/**
 * `GET /api/networks`
 *
 * Lists all Docker networks (excluding `host` and `none`) with their subnet/gateway
 * configuration and connected containers (both running and stopped), filtered to
 * containers owned by the authenticated principal.
 *
 * Auth: router-level `authenticate`, `requireResourceCreator`.
 * Response: `200 { success: true, networks: Array<{ id, name, driver, scope, internal, subnet, gateway, containers: NetworkContainerNode[] }> }`
 * or `500 { success: false, error: string }`.
 */
router.get("/networks", async (req: Request, res: Response): Promise<void> => {
  try {
    // 1. List all network names
    const lsOut = await dockerRun([
      "network", "ls", "--format", "{{.ID}}\t{{.Name}}\t{{.Driver}}\t{{.Scope}}",
    ]);

    const lines = lsOut.split("\n").filter(Boolean);
    if (lines.length === 0) {
      res.json({ success: true, networks: [] });
      return;
    }

    const names = lines.map((l) => l.split("\t")[1]).filter(Boolean);

    // 2. Inspect all networks + all existing (running & stopped) containers in parallel.
    //    `docker network inspect` only includes running endpoints, so we also inspect
    //    `docker ps -a` to keep stopped/offline containers visible on their subnets.
    const [inspectOut, psOut] = await Promise.all([
      dockerRun(["network", "inspect", ...names]),
      dockerRun(["ps", "-a", "-q"]).catch(() => ""),
    ]);

    const inspected: DockerNetworkInspect[] = JSON.parse(inspectOut);
    const containerIds = psOut.split(/\s+/).filter(Boolean);

    let allContainers: DockerContainerInspect[] = [];
    if (containerIds.length > 0) {
      const containerInspectOut = await dockerRun([
        "inspect",
        ...containerIds,
      ]).catch(() => "[]");
      try {
        allContainers = JSON.parse(containerInspectOut);
      } catch {
        allContainers = [];
      }
    }

    // Exclude Docker's built-in infrastructure networks
    const EXCLUDED = new Set(["host", "none"]);

    // Map live container status by name and collect network memberships for all
    // non-deleted containers (including stopped/exited ones).
    const statusByName = new Map<string, string>();
    const containersByNetwork = new Map<string, NetworkContainerNode[]>();
    const allContainerNames = new Set<string>();

    for (const c of allContainers) {
      const cName = c.Name.startsWith("/") ? c.Name.slice(1) : c.Name;
      if (!cName) continue;
      const cId = c.Id.substring(0, 12);
      const cStatus = c.State?.Status || (c.State?.Running ? "running" : "exited");
      statusByName.set(cName, cStatus);
      allContainerNames.add(cName);

      const netEntries = Object.entries(c.NetworkSettings?.Networks ?? {});
      if (netEntries.length > 0) {
        for (const [netName, ep] of netEntries) {
          if (EXCLUDED.has(netName)) continue;
          const ipv4 = ep?.IPAddress
            ? ep.IPPrefixLen
              ? `${ep.IPAddress}/${ep.IPPrefixLen}`
              : ep.IPAddress
            : "";
          const ipv6 = ep?.GlobalIPv6Address
            ? ep.GlobalIPv6PrefixLen
              ? `${ep.GlobalIPv6Address}/${ep.GlobalIPv6PrefixLen}`
              : ep.GlobalIPv6Address
            : null;
          const list = containersByNetwork.get(netName) ?? [];
          list.push({
            id: cId,
            name: cName,
            ipv4,
            ipv6,
            mac: ep?.MacAddress || null,
            status: cStatus,
          });
          containersByNetwork.set(netName, list);
        }
      } else {
        const mode = c.HostConfig?.NetworkMode;
        if (mode === "default" || mode === "bridge") {
          const list = containersByNetwork.get("bridge") ?? [];
          list.push({
            id: cId,
            name: cName,
            ipv4: "",
            ipv6: null,
            mac: null,
            status: cStatus,
          });
          containersByNetwork.set("bridge", list);
        }
      }
    }

    for (const net of inspected) {
      if (EXCLUDED.has(net.Name)) continue;
      for (const info of Object.values(net.Containers ?? {})) {
        if (info?.Name) allContainerNames.add(info.Name);
      }
    }

    // Look up DB ownership records for all discovered containers
    const dbRows = allContainerNames.size
      ? await Container.findAll({ where: { name: [...allContainerNames] } })
      : [];
    const dbMap = new Map(dbRows.map((r) => [r.name, r]));

    const networks = inspected
      .filter((net) => !EXCLUDED.has(net.Name))
      .map((net) => {
        const merged = new Map<string, NetworkContainerNode>();

        // Active (running) endpoints from `docker network inspect`
        for (const [id, info] of Object.entries(net.Containers ?? {})) {
          if (!info?.Name) continue;
          merged.set(info.Name, {
            id: id.substring(0, 12),
            name: info.Name,
            ipv4: info.IPv4Address || "",
            ipv6: info.IPv6Address || null,
            mac: info.MacAddress || null,
            status: statusByName.get(info.Name) || "running",
          });
        }

        // Stopped/offline containers still configured on this network
        for (const cNode of containersByNetwork.get(net.Name) ?? []) {
          if (!merged.has(cNode.name)) {
            merged.set(cNode.name, cNode);
          }
        }

        const ownedNodes = Array.from(merged.values()).filter((node) => {
          const cRow = dbMap.get(node.name);
          return ownsResource(req.principal, cRow?.ownerPrincipalId, cRow?.uid);
        });

        return {
          id: net.Id.substring(0, 12),
          name: net.Name,
          driver: net.Driver,
          scope: net.Scope,
          internal: net.Internal || false,
          subnet: net.IPAM?.Config?.[0]?.Subnet ?? null,
          gateway: net.IPAM?.Config?.[0]?.Gateway ?? null,
          containers: ownedNodes,
        };
      });

    res.json({ success: true, networks });
  } catch (err) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

/**
 * `POST /api/networks`
 *
 * Creates a new Docker network with the specified driver (default `"bridge"`).
 *
 * Auth: router-level `authenticate`, `requireResourceCreator`.
 * Body: `{ name: string, driver?: string }`.
 * Response: `200 { success: true, message: string }`,
 * `400 { success: false, error: string }`, or `500 { success: false, error: string }`.
 */
router.post("/networks", async (req: Request, res: Response): Promise<void> => {
  const { name, driver = "bridge" } = req.body as { name?: string; driver?: string };

  if (!name?.trim()) {
    res.status(400).json({ success: false, error: "name is required" });
    return;
  }

  try {
    await dockerRun(["network", "create", "--driver", driver, name.trim()]);
    res.json({ success: true, message: `Network "${name}" created.` });
  } catch (err) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

/**
 * `DELETE /api/networks/:name`
 *
 * Removes a Docker network via `docker network rm`. The network must have no active containers.
 *
 * Auth: router-level `authenticate`, `requireResourceCreator`.
 * Path params: `name` — Docker network name or ID.
 * Response: `200 { success: true, message: string }` or `500 { success: false, error: string }`.
 */
router.delete(
  "/networks/:name",
  async (req: Request, res: Response): Promise<void> => {
    const { name } = req.params as Record<string, string>;
    try {
      await dockerRun(["network", "rm", name]);
      res.json({ success: true, message: `Network "${name}" removed.` });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `POST /api/networks/:name/connect`
 *
 * Connects an owned container to the specified Docker network.
 *
 * Auth: router-level `authenticate`, `requireResourceCreator` (caller must own the target container).
 * Path params: `name` — Docker network name or ID.
 * Body: `{ container: string }` (canonical container name).
 * Response: `200 { success: true, message: string }`, `400 { success: false, error: string }`,
 * `403 { success: false, error: string }`, or `500 { success: false, error: string }`.
 */
router.post(
  "/networks/:name/connect",
  async (req: Request, res: Response): Promise<void> => {
    const { name } = req.params as Record<string, string>;
    const { container } = req.body as { container?: string };

    if (!container) {
      res.status(400).json({ success: false, error: "container is required" });
      return;
    }

    try {
      const cRow = await Container.findOne({ where: { name: container } });
      if (!ownsResource(req.principal, cRow?.ownerPrincipalId, cRow?.uid)) {
        res.status(403).json({
          success: false,
          error: `Forbidden: You do not own "${container}".`,
        });
        return;
      }
      await dockerRun(["network", "connect", name, container]);
      res.json({ success: true, message: `"${container}" connected to "${name}".` });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

/**
 * `POST /api/networks/:name/disconnect`
 *
 * Disconnects an owned container from the specified Docker network.
 *
 * Auth: router-level `authenticate`, `requireResourceCreator` (caller must own the target container).
 * Path params: `name` — Docker network name or ID.
 * Body: `{ container: string }` (canonical container name).
 * Response: `200 { success: true, message: string }`, `400 { success: false, error: string }`,
 * `403 { success: false, error: string }`, or `500 { success: false, error: string }`.
 */
router.post(
  "/networks/:name/disconnect",
  async (req: Request, res: Response): Promise<void> => {
    const { name } = req.params as Record<string, string>;
    const { container } = req.body as { container?: string };

    if (!container) {
      res.status(400).json({ success: false, error: "container is required" });
      return;
    }

    try {
      const cRow = await Container.findOne({ where: { name: container } });
      if (!ownsResource(req.principal, cRow?.ownerPrincipalId, cRow?.uid)) {
        res.status(403).json({
          success: false,
          error: `Forbidden: You do not own "${container}".`,
        });
        return;
      }
      await dockerRun(["network", "disconnect", name, container]);
      res.json({ success: true, message: `"${container}" disconnected from "${name}".` });
    } catch (err) {
      res.status(500).json({ success: false, error: (err as Error).message });
    }
  },
);

export default router;
