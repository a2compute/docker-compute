/**
 * Multi-agent collaboration, IAM, shared folder, and resource lock commands.
 */

"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const { apiCall } = require("../lib/api");
const { getFlag } = require("../lib/flags");
const { printTable, printError, printResult } = require("../lib/display");
const {
  chalk,
  withSpinner,
  printSuccess,
  printInfo,
  printKeyValue,
} = require("../lib/ui");
const { readConfigFile, writeConfigFile } = require("./config");
const { API_URL, API_KEY, SESSION_KEY, SSO_TOKEN } = require("../config");

// --- Invites & IAM ---

/**
 * Creates a collaboration invite link and token for a container (`a2compute invite-create`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`, `--role`, `--kind`, `--uses`, `--expires`, `--os-user`, `--create-os-user`, `--permissions`).
 * @returns {Promise<void>} Resolves once the created invite summary has been displayed.
 * @example
 * ```js
 * await cmdInviteCreate({ name: "dev-pc", role: "contributor", uses: "1" });
 * ```
 */
async function cmdInviteCreate(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");

  const kind = getFlag(flags, "kind", "k") || "agent";
  const role = getFlag(flags, "role", "r") || "contributor";
  const uses = parseInt(getFlag(flags, "uses", "u") || "1", 10);
  const expires = parseInt(getFlag(flags, "expires", "e") || "24", 10);
  const osUser = getFlag(flags, "os-user");
  const createOsUser = Boolean(getFlag(flags, "create-os-user"));
  const permsRaw = getFlag(flags, "permissions");

  const body = {
    kind,
    role,
    maxUses: uses,
    expiresInHours: expires,
    createOsUser,
  };
  if (typeof osUser === "string" && osUser.trim()) body.osUser = osUser.trim();
  if (typeof permsRaw === "string" && permsRaw.trim()) {
    body.permissions = permsRaw.split(",").map((s) => s.trim()).filter(Boolean);
  }

  const data = await withSpinner(`Creating invite for "${name}"...`, () =>
    apiCall(
      "POST",
      `/api/container/${encodeURIComponent(name)}/invites`,
      body,
    ),
  );
  if (!data.success) printError(data.error || "Invite creation failed");

  const inv = data.invite;
  printKeyValue(
    [
      ["PC", chalk.bold.white(inv.containerName)],
      ["Role", chalk.cyan(inv.role)],
      ["Invite URL", chalk.underline.cyan(inv.inviteUrl)],
      ["Invite Token", chalk.bold.yellow(inv.token)],
      ["Max Uses", String(inv.maxUses)],
      ["Expires At", chalk.dim(inv.expiresAt)],
    ],
    "Invite Created",
  );
}

/**
 * Accepts a collaboration invite token and optionally saves generated credentials locally (`a2compute invite-accept`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--token`, `--agent-name`, `--kind`, `--pkey`, `--generate-key`, `--save`).
 * @returns {Promise<void>} Resolves once the invitation has been accepted and credentials displayed/saved.
 * @example
 * ```js
 * await cmdInviteAccept({ token: "inv_abc123", "agent-name": "helper-bot", save: true });
 * ```
 */
async function cmdInviteAccept(flags) {
  const token = getFlag(flags, "token", "t");
  const agentName = getFlag(flags, "agent-name") || getFlag(flags, "name", "n");
  const kind = getFlag(flags, "kind", "k");
  const pkey = getFlag(flags, "pkey");
  const generateKey = Boolean(getFlag(flags, "generate-key"));
  const save = Boolean(getFlag(flags, "save"));

  if (!token) printError("--token is required");
  if (!agentName && !API_KEY && !SESSION_KEY && !SSO_TOKEN) {
    printError("--agent-name is required");
  }

  let publicKey = undefined;
  if (typeof pkey === "string" && pkey.trim()) {
    publicKey = fs.existsSync(pkey) ? fs.readFileSync(pkey, "utf8") : pkey;
  }

  const body = {
    ...(agentName ? { name: agentName } : {}),
    ...(kind ? { kind } : {}),
    ...(publicKey ? { publicKey } : {}),
    ...(generateKey ? { generateKeyPair: true } : {}),
  };

  const data = await withSpinner("Accepting invitation...", () =>
    apiCall(
      "POST",
      `/api/invites/${encodeURIComponent(token)}/accept`,
      body,
    ),
  );
  if (!data.success) printError(data.error || "Invite acceptance failed");

  let privPath = null;
  if (data.privateKey) {
    const keyDir = path.join(os.homedir(), ".a2compute", "keys");
    fs.mkdirSync(keyDir, { recursive: true });
    privPath = path.join(keyDir, `${data.principal.name}.pem`);
    fs.writeFileSync(privPath, data.privateKey, { mode: 0o600 });
  }

  console.log("");
  printSuccess(data.message);
  const entries = [
    [
      "Principal",
      `${chalk.bold.white(data.principal.name)} ${chalk.dim(`(${data.principal.kind})`)}`,
    ],
    [
      "Target PC",
      `${chalk.bold.white(data.grant?.containerName || "-")} ${chalk.cyan(`(${data.grant?.role || "-"})`)}`,
    ],
    [
      "Permissions",
      chalk.dim((data.grant?.permissions || []).join(", ") || "-"),
    ],
  ];
  if (data.linkedToAccount) {
    entries.splice(2, 0, [
      "Access Mode",
      chalk.magenta(`collab (linked to active ${data.authMethod || "account"} session)`),
    ]);
  } else if (data.sessionKey) {
    entries.splice(2, 0, ["Session Key", chalk.yellow(data.sessionKey)]);
  }
  if (privPath) {
    entries.push(["Private Key", chalk.cyan(privPath)]);
  }
  printKeyValue(entries);

  if (save) {
    if (data.linkedToAccount) {
      // Preserve the user's active API key / account session — do not displace it.
      printInfo(
        "Existing API key / account session preserved (collab PC linked to your account).\n",
      );
    } else {
      const cfg = readConfigFile();
      cfg.url = cfg.url || API_URL;
      cfg.agentName = data.principal.name;
      cfg.sessionKey = data.sessionKey;
      delete cfg.apiKey;
      delete cfg.username;
      if (privPath) cfg.privateKeyPath = privPath;
      else delete cfg.privateKeyPath;
      writeConfigFile(cfg);
      const cfgPath = path.join(os.homedir(), ".a2compute", "config.json");
      printSuccess(`Saved credentials → ${chalk.cyan(cfgPath)}\n`);
    }
  }
}

/**
 * Revokes an existing invite by UUID for a container (`a2compute invite-revoke`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`, `--id`).
 * @returns {Promise<void>} Resolves once the invite has been revoked.
 * @example
 * ```js
 * await cmdInviteRevoke({ name: "dev-pc", id: "invite-uuid-123" });
 * ```
 */
async function cmdInviteRevoke(flags) {
  const name = getFlag(flags, "name", "n");
  const id = getFlag(flags, "id", "i");
  if (!name) printError("--name is required");
  if (!id) printError("--id is required");

  const data = await withSpinner(`Revoking invite ${id}...`, () =>
    apiCall(
      "DELETE",
      `/api/container/${encodeURIComponent(name)}/invites/${encodeURIComponent(id)}`,
    ),
  );
  if (!data.success) printError(data.error || "Revoke failed");
  printResult(data);
}

/**
 * Lists all IAM access grants configured on a container (`a2compute access-list`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`).
 * @returns {Promise<void>} Resolves once the access grants table has been printed.
 * @example
 * ```js
 * await cmdAccessList({ name: "dev-pc" });
 * ```
 */
async function cmdAccessList(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");

  const data = await withSpinner(`Fetching access grants for "${name}"...`, () =>
    apiCall("GET", `/api/container/${encodeURIComponent(name)}/access`),
  );
  if (!data.success) printError(data.error || "Failed to list access grants");

  const rows = (data.grants || []).map((g) => ({
    principalId: g.principalId,
    name: g.name,
    kind: g.kind,
    role: g.role,
    osUser: g.osUser || "root",
    pkey: g.hasPublicKey ? "yes" : "no",
    permissions: (g.permissions || []).join(","),
  }));
  printTable(rows, [
    "principalId",
    "name",
    "kind",
    "role",
    "osUser",
    "pkey",
    "permissions",
  ]);
}

/**
 * Grants a principal direct role-based access to a container (`a2compute access-grant`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`, `--agent-name`, `--role`, `--kind`, `--os-user`, `--create-os-user`, `--permissions`).
 * @returns {Promise<void>} Resolves once the access grant is created and displayed.
 * @example
 * ```js
 * await cmdAccessGrant({ name: "dev-pc", "agent-name": "qa-agent", role: "operator" });
 * ```
 */
async function cmdAccessGrant(flags) {
  const name = getFlag(flags, "name", "n");
  const agentName = getFlag(flags, "agent-name");
  const role = getFlag(flags, "role", "r") || "contributor";
  const kind = getFlag(flags, "kind", "k") || "agent";
  const osUser = getFlag(flags, "os-user");
  const createOsUser = Boolean(getFlag(flags, "create-os-user"));
  const permsRaw = getFlag(flags, "permissions");

  if (!name) printError("--name is required");
  if (!agentName) printError("--agent-name is required");

  const body = { name: agentName, kind, role, createOsUser };
  if (typeof osUser === "string" && osUser.trim()) body.osUser = osUser.trim();
  if (typeof permsRaw === "string" && permsRaw.trim()) {
    body.permissions = permsRaw.split(",").map((s) => s.trim()).filter(Boolean);
  }

  const data = await withSpinner(`Granting ${role} access on "${name}" to ${agentName}...`, () =>
    apiCall(
      "POST",
      `/api/container/${encodeURIComponent(name)}/access`,
      body,
    ),
  );
  if (!data.success) printError(data.error || "Access grant failed");

  console.log("");
  printSuccess(data.message);
  if (data.sessionKey) {
    printKeyValue([["Session Key", chalk.yellow(data.sessionKey)]]);
  } else {
    console.log("");
  }
}

/**
 * Revokes a principal's access grant on a container (`a2compute access-revoke`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`, `--principal`).
 * @returns {Promise<void>} Resolves once the access grant has been revoked.
 * @example
 * ```js
 * await cmdAccessRevoke({ name: "dev-pc", principal: "principal-uuid-123" });
 * ```
 */
async function cmdAccessRevoke(flags) {
  const name = getFlag(flags, "name", "n");
  const principalId = getFlag(flags, "principal", "p");
  if (!name) printError("--name is required");
  if (!principalId) printError("--principal is required");

  const data = await withSpinner(`Revoking access for ${principalId} on "${name}"...`, () =>
    apiCall(
      "DELETE",
      `/api/container/${encodeURIComponent(name)}/access/${encodeURIComponent(principalId)}`,
    ),
  );
  if (!data.success) printError(data.error || "Revoke failed");
  printResult(data);
}

// --- Shared Folders ---

/**
 * Creates a new shared folder volume (`a2compute share-create`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`, optional `--wid`).
 * @returns {Promise<void>} Resolves once the shared folder has been created.
 * @example
 * ```js
 * await cmdShareCreate({ name: "team-data" });
 * ```
 */
async function cmdShareCreate(flags) {
  const name = getFlag(flags, "name", "n");
  const wid = getFlag(flags, "wid", "w");
  if (!name) printError("--name is required");

  const data = await withSpinner(`Creating shared folder "${name}"...`, () =>
    apiCall("POST", "/api/shares", {
      name,
      ...(wid ? { workspaceId: wid } : {}),
    }),
  );
  if (!data.success) printError(data.error || "Share creation failed");
  printResult(data);
}

/**
 * Lists all shared folders and their active container mounts (`a2compute share-list`).
 *
 * @returns {Promise<void>} Resolves once the shared folders table has been printed.
 * @example
 * ```js
 * await cmdShareList();
 * ```
 */
async function cmdShareList() {
  const data = await withSpinner("Fetching shared folders...", () =>
    apiCall("GET", "/api/shares"),
  );
  if (!data.success) printError(data.error || "Failed to list shares");

  const rows = (data.shares || []).map((s) => ({
    name: s.name,
    volume: s.volumeName,
    mounts: (s.mounts || [])
      .map((m) => `${m.containerName}:${m.mountPath}(${m.mode})`)
      .join(", ") || "-",
  }));
  printTable(rows, ["name", "volume", "mounts"]);
}

/**
 * Attaches a shared folder volume to a target container (`a2compute share-attach`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--share`, `--name`/`--pc`, optional `--mode`, optional `--path`).
 * @returns {Promise<void>} Resolves once the share is attached to the container.
 * @example
 * ```js
 * await cmdShareAttach({ share: "team-data", name: "dev-pc", mode: "rw" });
 * ```
 */
async function cmdShareAttach(flags) {
  const share = getFlag(flags, "share", "s");
  const pc = getFlag(flags, "name", "n") || getFlag(flags, "pc");
  const mode = getFlag(flags, "mode", "m") || "rw";
  const mountPath = getFlag(flags, "path");
  if (!share) printError("--share is required");
  if (!pc) printError("--name (PC name) is required");

  const data = await withSpinner(`Attaching share "${share}" to "${pc}"...`, () =>
    apiCall(
      "POST",
      `/api/shares/${encodeURIComponent(share)}/attach`,
      {
        containerName: pc,
        mode,
        ...(mountPath ? { mountPath } : {}),
      },
    ),
  );
  if (!data.success) printError(data.error || "Attach failed");
  printResult(data);
}

/**
 * Detaches a shared folder volume from a target container (`a2compute share-detach`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--share`, `--name`/`--pc`).
 * @returns {Promise<void>} Resolves once the share has been detached.
 * @example
 * ```js
 * await cmdShareDetach({ share: "team-data", name: "dev-pc" });
 * ```
 */
async function cmdShareDetach(flags) {
  const share = getFlag(flags, "share", "s");
  const pc = getFlag(flags, "name", "n") || getFlag(flags, "pc");
  if (!share) printError("--share is required");
  if (!pc) printError("--name (PC name) is required");

  const data = await withSpinner(`Detaching share "${share}" from "${pc}"...`, () =>
    apiCall(
      "POST",
      `/api/shares/${encodeURIComponent(share)}/detach`,
      { containerName: pc },
    ),
  );
  if (!data.success) printError(data.error || "Detach failed");
  printResult(data);
}

/**
 * Deletes a shared folder volume (`a2compute share-delete`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`).
 * @returns {Promise<void>} Resolves once the shared folder has been deleted.
 * @example
 * ```js
 * await cmdShareDelete({ name: "team-data" });
 * ```
 */
async function cmdShareDelete(flags) {
  const name = getFlag(flags, "name", "n");
  if (!name) printError("--name is required");

  const data = await withSpinner(`Deleting shared folder "${name}"...`, () =>
    apiCall("DELETE", `/api/shares/${encodeURIComponent(name)}`),
  );
  if (!data.success) printError(data.error || "Share delete failed");
  printResult(data);
}

// --- Advisory Resource Locks ---

/**
 * Acquires an advisory resource lock on a container (`a2compute lock-acquire`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`, optional `--resource`, optional `--ttl`).
 * @returns {Promise<void>} Resolves once the lock lease is acquired.
 * @example
 * ```js
 * await cmdLockAcquire({ name: "dev-pc", resource: "gui", ttl: "60" });
 * ```
 */
async function cmdLockAcquire(flags) {
  const name = getFlag(flags, "name", "n");
  const resource = getFlag(flags, "resource", "r") || "gui";
  const ttl = parseInt(getFlag(flags, "ttl") || "60", 10);
  if (!name) printError("--name is required");

  const data = await apiCall(
    "POST",
    `/api/container/${encodeURIComponent(name)}/locks/acquire`,
    { resource, ttlSeconds: ttl },
  );
  if (!data.success) printError(data.error || "Lock acquire failed");
  printResult(data);
}

/**
 * Releases a previously acquired advisory resource lock on a container (`a2compute lock-release`).
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed CLI flags (`--name`, optional `--resource`).
 * @returns {Promise<void>} Resolves once the lock has been released.
 * @example
 * ```js
 * await cmdLockRelease({ name: "dev-pc", resource: "gui" });
 * ```
 */
async function cmdLockRelease(flags) {
  const name = getFlag(flags, "name", "n");
  const resource = getFlag(flags, "resource", "r") || "gui";
  if (!name) printError("--name is required");

  const data = await apiCall(
    "POST",
    `/api/container/${encodeURIComponent(name)}/locks/release`,
    { resource },
  );
  if (!data.success) printError(data.error || "Lock release failed");
  printResult(data);
}

module.exports = {
  cmdInviteCreate,
  cmdInviteAccept,
  cmdInviteRevoke,
  cmdAccessList,
  cmdAccessGrant,
  cmdAccessRevoke,
  cmdShareCreate,
  cmdShareList,
  cmdShareAttach,
  cmdShareDetach,
  cmdShareDelete,
  cmdLockAcquire,
  cmdLockRelease,
};
