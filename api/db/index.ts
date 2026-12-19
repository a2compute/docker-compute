/**
 * Sequelize connection setup.
 * Uses SQLite so no external database server is needed.
 * The database file lives at data/vncapi.sqlite (gitignored).
 */

import { QueryTypes, Sequelize } from "sequelize";
import fs from "fs";
import { DATA_DIR } from "../paths";

const dbPath = `${DATA_DIR}/vncapi.sqlite`;

// Ensure the data directory exists before Sequelize tries to open the file
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

export const sequelize = new Sequelize({
  dialect: "sqlite",
  storage: dbPath,
  logging: false,
});

// Enforce SQLite foreign-key constraints (ON DELETE CASCADE / ON UPDATE CASCADE)
// on every opened connection.
sequelize.addHook("afterConnect", (connection: unknown) => {
  return new Promise<void>((resolve, reject) => {
    const conn = connection as { run?: (sql: string, cb: (err: Error | null) => void) => void };
    if (typeof conn?.run !== "function") {
      resolve();
      return;
    }
    conn.run("PRAGMA foreign_keys = ON;", (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
});

/**
 * Returns SQLite column metadata for the specified table via `PRAGMA table_info`.
 *
 * @param table - Exact SQLite table name to inspect.
 * @returns A promise resolving to an array of column metadata objects (`name`, `type`, `notnull`).
 */
async function tableInfo(
  table: string,
): Promise<Array<{ name: string; type: string; notnull: number }>> {
  const [rows] = await sequelize.query(`PRAGMA table_info("${table}")`);
  return rows as Array<{ name: string; type: string; notnull: number }>;
}

/**
 * Adds a column to an existing SQLite table only if it does not already exist.
 * Safe to run on every startup; acts as a no-op when the table is absent or the column already exists.
 *
 * @param table - Existing SQLite table name to alter.
 * @param column - Column name to add if missing.
 * @param sqlType - SQLite column type and constraint definition (e.g., `"INTEGER"`, `"TEXT"`).
 * @returns A promise that resolves once the column check and optional `ALTER TABLE` complete.
 */
async function addColumnIfMissing(
  table: string,
  column: string,
  sqlType: string,
): Promise<void> {
  const info = await tableInfo(table);
  if (info.length === 0) return;

  if (!info.some((r) => r.name === column)) {
    await sequelize.query(
      `ALTER TABLE "${table}" ADD COLUMN "${column}" ${sqlType}`,
    );
    console.log(`[db] migrated: added ${table}.${column}`);
  }
}

/**
 * Drops all non-autoindex SQLite indexes attached to the given table.
 * Used before renaming or rebuilding tables during schema migrations.
 *
 * @param tableName - SQLite table whose custom indexes should be dropped.
 * @returns A promise that resolves once all matching indexes have been dropped.
 */
async function dropTableIndexes(tableName: string): Promise<void> {
  const [rows] = await sequelize.query(
    `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND name NOT LIKE 'sqlite_autoindex_%'`,
    { replacements: [tableName] },
  );
  for (const r of rows as Array<{ name: string }>) {
    await sequelize.query(`DROP INDEX IF EXISTS "${r.name}"`);
  }
}

/**
 * Rebuilds a SQLite table using its Sequelize model definition while preserving all rows
 * and optionally remapping `uid` values from legacy UUIDs to new integer `UserAccounts.id` keys.
 *
 * @param tableName - Name of the SQLite table to migrate in place.
 * @param syncFn - Callback that invokes `Model.sync()` to recreate the table with its current schema.
 * @param options - Optional migration settings including `remapUid` map and `dropColumns` list.
 * @returns A promise that resolves once rows have been copied and the temporary table dropped.
 */
async function rebuildTableWithModel(
  tableName: string,
  syncFn: () => Promise<unknown>,
  options: {
    remapUid?: Map<string, number>;
    dropColumns?: string[];
  } = {},
): Promise<void> {
  const tempName = `${tableName}__mig`;
  const existingMig = await tableInfo(tempName);
  if (existingMig.length > 0) {
    // Recover from an interrupted prior migration of this table
    await dropTableIndexes(tempName);
    await sequelize.query(`DROP TABLE IF EXISTS "${tableName}"`);
  } else {
    await sequelize.query(`ALTER TABLE "${tableName}" RENAME TO "${tempName}"`);
    await dropTableIndexes(tempName);
  }
  await syncFn();

  const oldCols = (await tableInfo(tempName)).map((c) => c.name);
  const newTableMeta = await tableInfo(tableName);
  const newCols = newTableMeta.map((c) => c.name);
  const notNullCols = new Set(
    newTableMeta.filter((c) => c.notnull === 1).map((c) => c.name),
  );
  const dropSet = new Set(options.dropColumns ?? []);
  const sharedCols = newCols.filter((c) => oldCols.includes(c) && !dropSet.has(c));

  const [rows] = await sequelize.query(`SELECT * FROM "${tempName}"`);
  for (const row of rows as Array<Record<string, unknown>>) {
    const record: Record<string, unknown> = {};
    for (const col of sharedCols) {
      const val = row[col];
      if ((val === null || val === undefined) && notNullCols.has(col)) {
        continue;
      }
      record[col] = val;
    }
    if (options.remapUid && "uid" in record) {
      const legacyUid = String(row["uid"] ?? "");
      if (legacyUid && options.remapUid.has(legacyUid)) {
        record["uid"] = options.remapUid.get(legacyUid);
      } else if (typeof row["uid"] === "string") {
        record["uid"] = null;
      }
    }
    const cols = Object.keys(record);
    if (cols.length > 0) {
      const colList = cols.map((c) => `"${c}"`).join(", ");
      const placeholders = cols.map(() => "?").join(", ");
      await sequelize.query(
        `INSERT INTO "${tableName}" (${colList}) VALUES (${placeholders})`,
        { replacements: cols.map((c) => record[c]) },
      );
    }
  }

  await sequelize.query(`DROP TABLE "${tempName}"`);
  console.log(`[db] migrated schema for ${tableName}`);
}

/**
 * Upgrades legacy UUID `UserAccounts.id` and child `uid` columns to `INTEGER PRIMARY KEY AUTOINCREMENT`
 * and `INTEGER` foreign keys without losing existing rows, recovering cleanly from interrupted runs.
 *
 * @param models - Registry of loaded Sequelize models exposing `sync()` methods.
 * @returns A promise that resolves once any required table rebuilds and UID remappings finish.
 */
async function migrateToIntegerAccountIds(models: {
  UserAccount: { sync: () => Promise<unknown> };
  ApiKey: { sync: () => Promise<unknown> };
  [key: string]: { sync: () => Promise<unknown> };
}): Promise<void> {
  // Recover cleanly if a previous migration was interrupted leaving UserAccounts__mig
  const migUsers = await tableInfo("UserAccounts__mig");
  if (migUsers.length > 0) {
    const [existingUsers] = await sequelize.query('SELECT COUNT(*) AS cnt FROM "UserAccounts"').catch(() => [[{ cnt: 0 }]]);
    const cnt = Number((existingUsers as Array<{ cnt: number }>)[0]?.cnt ?? 0);
    if (cnt === 0) {
      await dropTableIndexes("UserAccounts__mig");
      await sequelize.query('DROP TABLE IF EXISTS "UserAccounts"');
      await sequelize.query('ALTER TABLE "UserAccounts__mig" RENAME TO "UserAccounts"');
    } else {
      await dropTableIndexes("UserAccounts__mig");
      await sequelize.query('DROP TABLE IF EXISTS "UserAccounts__mig"');
    }
  }

  const userCols = await tableInfo("UserAccounts");
  const idCol = userCols.find((c) => c.name === "id");
  const userFks =
    userCols.length > 0
      ? await sequelize.query<{ from: string; on_delete: string }>(
          'PRAGMA foreign_key_list("UserAccounts")',
          { type: QueryTypes.SELECT },
        )
      : [];
  const hasCascadingPrincipalFk = userFks.some(
    (f) => f.from === "principalId" && f.on_delete === "CASCADE",
  );
  const needsUserRebuild =
    userCols.length > 0 &&
    ((idCol && idCol.type.toUpperCase() !== "INTEGER") || hasCascadingPrincipalFk);

  const apiKeyCols = await tableInfo("ApiKeys");
  const apiKeyFks =
    apiKeyCols.length > 0
      ? await sequelize.query<{ from: string; on_delete: string }>(
          'PRAGMA foreign_key_list("ApiKeys")',
          { type: QueryTypes.SELECT },
        )
      : [];
  const hasCascadingApiKeyPrincipalFk = apiKeyFks.some(
    (f) => f.from === "principalId" && f.on_delete === "CASCADE",
  );
  const needsApiKeyRebuild =
    apiKeyCols.length > 0 &&
    ((apiKeyCols.find((c) => c.name === "uid")?.type.toUpperCase() ?? "") !== "INTEGER" ||
      hasCascadingApiKeyPrincipalFk);

  const childTables: Array<[string, { sync: () => Promise<unknown> }]> = [
    ["Principals", models.Principal],
    ["Workspaces", models.Workspace],
    ["Containers", models.Container],
    ["SnapshotRepos", models.SnapshotRepo],
    ["Snapshots", models.Snapshot],
    ["PcAccessGrants", models.PcAccessGrant],
    ["PcInvites", models.PcInvite],
    ["SharedFolders", models.SharedFolder],
    ["SharedFolderMounts", models.SharedFolderMount],
    ["ResourceLeases", models.ResourceLease],
  ];

  const tablesNeedingIntUid = [];
  for (const [tbl, mod] of childTables) {
    const migCols = await tableInfo(`${tbl}__mig`);
    if (migCols.length > 0) {
      tablesNeedingIntUid.push([tbl, mod] as const);
      continue;
    }
    const cols = await tableInfo(tbl);
    const uidCol = cols.find((c) => c.name === "uid");
    if (uidCol && uidCol.type.toUpperCase() !== "INTEGER") {
      tablesNeedingIntUid.push([tbl, mod] as const);
    }
  }

  if (!needsUserRebuild && !needsApiKeyRebuild && tablesNeedingIntUid.length === 0) {
    return;
  }

  await sequelize.query("PRAGMA foreign_keys = OFF;");
  try {
    const idMap = new Map<string, number>();

    if (needsUserRebuild) {
      await sequelize.query('DROP TABLE IF EXISTS "UserAccounts__mig"');
      await sequelize.query('ALTER TABLE "UserAccounts" RENAME TO "UserAccounts__mig"');
      await dropTableIndexes("UserAccounts__mig");
      await models.UserAccount.sync();

      const [oldUsers] = await sequelize.query('SELECT * FROM "UserAccounts__mig" ORDER BY "createdAt" ASC');
      let nextId = 1;
      for (const u of oldUsers as Array<Record<string, unknown>>) {
        const oldId = u["id"];
        const newId = typeof oldId === "number" ? oldId : nextId++;
        if (typeof oldId === "string") idMap.set(oldId, newId);
        await sequelize.query(
          'INSERT INTO "UserAccounts" ("id","principalId","username","email","displayName","bio","avatarUrl","passwordHash","lastLoginAt","createdAt","updatedAt") VALUES (?,?,?,?,?,?,?,?,?,?,?)',
          {
            replacements: [
              newId,
              u["principalId"],
              u["username"],
              u["email"],
              u["displayName"],
              u["bio"] ?? null,
              u["avatarUrl"] ?? null,
              u["passwordHash"],
              u["lastLoginAt"] ?? null,
              u["createdAt"] ?? new Date().toISOString(),
              u["updatedAt"] ?? new Date().toISOString(),
            ],
          },
        );
      }
      await sequelize.query('DROP TABLE "UserAccounts__mig"');
      console.log("[db] updated UserAccounts schema (master table, ON DELETE SET NULL for principalId)");
    }

    if (needsApiKeyRebuild) {
      await rebuildTableWithModel("ApiKeys", () => models.ApiKey.sync(), {
        remapUid: idMap,
      });
    }

    for (const [tbl, mod] of tablesNeedingIntUid) {
      await rebuildTableWithModel(tbl, () => mod.sync(), { remapUid: idMap });
    }
  } finally {
    await sequelize.query("PRAGMA foreign_keys = ON;");
  }
}

/**
 * Authenticates the SQLite connection, runs idempotent legacy schema migrations and column
 * additions, synchronizes all Sequelize models, and backfills missing ownership `uid` columns.
 *
 * @returns A promise that resolves once the database is connected, migrated, and synchronized.
 *
 * @example
 * ```ts
 * await connect();
 * console.log("Database ready");
 * ```
 */
export async function connect(): Promise<void> {
  await sequelize.authenticate();

  // Import models so they register themselves against the sequelize instance
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const models = require("./models") as {
    Principal: { sync: () => Promise<unknown> };
    UserAccount: { sync: () => Promise<unknown> };
    ApiKey: { sync: () => Promise<unknown> };
    [key: string]: { sync: () => Promise<unknown> };
  };

  await sequelize.query("PRAGMA foreign_keys = OFF;");
  try {
    await migrateToIntegerAccountIds(models);
    await models.UserAccount.sync();
    await models.Principal.sync();

    const uidFkType =
      'INTEGER REFERENCES "UserAccounts"("id") ON DELETE CASCADE ON UPDATE CASCADE';

    // Add new columns onto pre-existing legacy tables prior to sync() index creation
    await addColumnIfMissing("Containers", "audioPort", "INTEGER");
    await addColumnIfMissing("Containers", "snapshotVolume", "TEXT");
    await addColumnIfMissing("Containers", "ownerPrincipalId", "TEXT");
    await addColumnIfMissing("Workspaces", "ownerPrincipalId", "TEXT");
    await addColumnIfMissing("SharedFolders", "ownerPrincipalId", "TEXT");
    await addColumnIfMissing("Snapshots", "scope", "TEXT");
    await addColumnIfMissing("SessionCredentials", "isSso", "INTEGER NOT NULL DEFAULT 0");
    await addColumnIfMissing("SessionCredentials", "deviceType", "TEXT");
    await addColumnIfMissing("ApiKeys", "encryptedKey", "TEXT");
    await addColumnIfMissing(
      "PcAccessGrants",
      "inviteId",
      'TEXT REFERENCES "PcInvites"("id") ON DELETE SET NULL ON UPDATE CASCADE',
    );

    for (const tbl of [
      "Principals",
      "Workspaces",
      "Containers",
      "SnapshotRepos",
      "Snapshots",
      "PcAccessGrants",
      "PcInvites",
      "SharedFolders",
      "SharedFolderMounts",
      "ResourceLeases",
      "ApiKeys",
    ]) {
      await addColumnIfMissing(tbl, "uid", uidFkType);
    }

    // Creates remaining missing tables/indexes cleanly
    await sequelize.sync();
  } finally {
    await sequelize.query("PRAGMA foreign_keys = ON;");
  }

  // Backfill Principals.uid from UserAccounts.principalId for existing accounts
  await sequelize
    .query(
      'UPDATE "Principals" SET "uid" = (SELECT "id" FROM "UserAccounts" WHERE "UserAccounts"."principalId" = "Principals"."id") WHERE "uid" IS NULL',
    )
    .catch(() => {});

  // Backfill PC-child `uid` from Containers where container ownership is known
  await sequelize
    .query(
      'UPDATE "SnapshotRepos" SET "uid" = (SELECT "uid" FROM "Containers" WHERE "Containers"."name" = "SnapshotRepos"."containerName") WHERE "uid" IS NULL',
    )
    .catch(() => {});
  await sequelize
    .query(
      'UPDATE "Snapshots" SET "uid" = (SELECT "uid" FROM "Containers" WHERE "Containers"."name" = "Snapshots"."containerName") WHERE "uid" IS NULL',
    )
    .catch(() => {});

  console.log(`[db] connected: ${dbPath}`);
}
