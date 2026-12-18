/**
 * Startup container reconciliation.
 *
 * Problem: when the vncAPI server is offline, Docker containers can be deleted
 * externally (manual `docker rm`, Docker Desktop reset, host reboot, etc.).
 * The database retains stale records for these containers because there is no
 * running server process to receive deletion events. On next start, the fleet
 * UI shows containers that cannot be opened or interacted with.
 *
 * Solution: `checkContainers()` is called once at boot, after the database
 * connection is established but before the HTTP server begins accepting
 * requests. It compares every DB record against Docker's authoritative list of
 * all containers and removes any orphaned records.
 *
 * Design decisions
 * • Uses `docker ps -a` (all containers, including stopped/paused) rather than
 *   `docker ps` (running only). Deleted containers appear in neither list;
 *   intentionally-stopped containers should keep their DB records so users can
 *   restart them later.
 * • Non-fatal: if Docker is unavailable at startup the function logs a warning
 *   and returns without throwing, so the server still starts cleanly.
 * • Individual destroy errors are caught per-record so one failure does not
 *   abort reconciliation for the remaining orphans.
 * • Broadcasts `container:deleted` for each removed record so any browser
 *   already open on the fleet UI removes the card in real time.
 */

import { dockerRun } from "./dockerCli";
import { Container, PcAccessGrant } from "../db/models";
import { broadcast } from "../ws/broadcast";

/**
 * Reconciles persisted {@link Container} database records against the live Docker daemon at boot.
 * Removes orphaned records whose containers no longer exist in `docker ps -a`, cleans up
 * associated {@link PcAccessGrant} rows, and broadcasts `container:deleted` events.
 *
 * @returns A promise that always resolves once reconciliation finishes or is skipped on error.
 *
 * @example
 * ```ts
 * await connect();
 * await checkContainers();
 * ```
 */
export async function checkContainers(): Promise<void> {
  let dockerNames: Set<string>;

  // --- Step 1: get all container names from Docker ---
  try {
    const output = await dockerRun(["ps", "-a", "--format", "{{.Names}}"]);
    dockerNames = new Set(
      output
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    );
  } catch (err) {
    // Docker daemon is not running or CLI is unavailable — skip reconciliation
    // rather than crashing the server startup.
    console.warn(
      `[reconciler] skipped — Docker unavailable: ${(err as Error).message}`,
    );
    return;
  }

  // --- Step 2: load all DB records ---
  let dbContainers: Container[];
  try {
    dbContainers = await Container.findAll();
  } catch (err) {
    console.warn(
      `[reconciler] skipped — DB query failed: ${(err as Error).message}`,
    );
    return;
  }

  // --- Step 3: identify orphans ---
  const orphans = dbContainers.filter((c) => !dockerNames.has(c.name));

  if (orphans.length === 0) {
    console.log(
      `[reconciler] checked ${dbContainers.length} container(s) — all present in Docker`,
    );
    return;
  }

  // --- Step 4: destroy each orphan and notify clients ---
  let removed = 0;

  for (const container of orphans) {
    try {
      const activeGrants = await PcAccessGrant.findAll({
        where: { containerName: container.name, revokedAt: null },
        attributes: ["principalId"],
      }).catch(() => []);
      const recipientPrincipalIds = activeGrants.map((g) => g.principalId);
      await Container.destroy({ where: { id: container.id } });
      await PcAccessGrant.destroy({ where: { containerName: container.name } }).catch(() => {});
      broadcast("container:deleted", {
        id: container.uuid,
        name: container.name,
        dockerId: container.dockerId ?? null,
        uid: container.uid ?? null,
        ownerPrincipalId: container.ownerPrincipalId ?? null,
        recipientPrincipalIds,
      });
      console.log(
        `[reconciler] removed orphan: "${container.name}" (uuid: ${container.uuid})`,
      );
      removed++;
    } catch (err) {
      console.warn(
        `[reconciler] failed to remove "${container.name}": ${(err as Error).message}`,
      );
    }
  }

  console.log(
    `[reconciler] complete — removed ${removed}/${orphans.length} orphaned record(s) ` +
      `(${dbContainers.length} total in DB, ${dockerNames.size} found in Docker)`,
  );
}
