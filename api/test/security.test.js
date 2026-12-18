/**
 * Integration tests for `api/` security, authentication, cryptographic helpers,
 * Ed25519 request signing, WebSocket broadcast scoping, and Express route guards.
 *
 * Uses an isolated temporary directory (`A2COMPUTE_DATA_DIR`) so tests never
 * read or mutate the developer's local SQLite database.
 */

"use strict";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

// Isolate all SQLite state into an ephemeral temporary directory before loading API modules
const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "a2c-api-test-"));
process.env.A2COMPUTE_DATA_DIR = TEST_DATA_DIR;
process.env.A2COMPUTE_AUTH_MODE = "strict";

const express = require("express");
const { connect, sequelize } = require("../dist/db");
const { Container, Principal } = require("../dist/db/models");
const {
  hashPassword,
  verifyPassword,
  encryptApiKeySecret,
  decryptApiKeySecret,
  registerAccount,
  loginAccount,
  createUserApiKey,
  revokeUserApiKey,
} = require("../dist/helpers/accountService");
const {
  bootstrapIam,
  resolvePrincipalFromHeaders,
  verifyPublicKeyHeaders,
} = require("../dist/helpers/iamService");
const { canReceiveEvent } = require("../dist/ws/broadcast");
const readinessRouter = require("../dist/routes/readiness").default;
const statsRouter = require("../dist/routes/stats").default;
const filesRouter = require("../dist/routes/files").default;
const containersRouter = require("../dist/routes/containers").default;
const workspacesRouter = require("../dist/routes/workspaces").default;

/** Sends an HTTP request to the local test Express server and parses JSON if present. */
function httpRequest(port, method, reqPath, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: reqPath,
        method,
        headers: {
          "Content-Type": "application/json",
          ...headers,
          ...(payload ? { "Content-Length": Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => {
          raw += chunk.toString();
        });
        res.on("end", () => {
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {}
          resolve({ status: res.statusCode, body: raw, json });
        });
      },
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe("api security, auth, broadcast scoping, and route guards", () => {
  let server;
  let port;
  let alice;
  let bob;

  before(async () => {
    await connect();
    await bootstrapIam();

    alice = await registerAccount({
      username: "alice_test",
      email: "alice@example.com",
      password: "StrongPassword!123",
      displayName: "Alice Test",
    });

    bob = await registerAccount({
      username: "bob_test",
      email: "bob@example.com",
      password: "StrongPassword!456",
      displayName: "Bob Test",
    });

    await Container.create({
      uuid: "pc-alice-uuid",
      name: "alice-pc",
      dockerId: "a1b2c3d4e5f6",
      port: 6090,
      hostname: "localhost",
      type: "desktop",
      uid: alice.user.id,
      ownerPrincipalId: alice.user.principalId,
    });

    const app = express();
    app.use(express.json());
    app.use("/", readinessRouter);
    app.use("/api", statsRouter);
    app.use("/api", filesRouter);
    app.use("/api", containersRouter);
    app.use("/api/workspaces", workspacesRouter);

    await new Promise((resolve) => {
      server = http.createServer(app).listen(0, "127.0.0.1", () => {
        port = server.address().port;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await sequelize.close();
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  });

  it("hashes and verifies passwords with scrypt constant-time comparison", () => {
    const hash = hashPassword("MySuperSecret!99");
    assert.ok(hash.startsWith("scrypt$"));
    assert.equal(verifyPassword("MySuperSecret!99", hash), true);
    assert.equal(verifyPassword("WrongPassword!99", hash), false);
    assert.equal(verifyPassword("MySuperSecret!99", "invalid-format"), false);
  });

  it("encrypts and decrypts stored API key secrets with AES-256-GCM", () => {
    const rawKey = "a2c_pk_example_secret_value_0123456789";
    const encrypted = encryptApiKeySecret(rawKey);
    assert.notEqual(encrypted, rawKey);
    assert.equal(decryptApiKeySecret(encrypted), rawKey);
  });

  it("authenticates accounts, mints API keys, and invalidates revoked keys", async () => {
    const login = await loginAccount({
      identifier: "alice_test",
      password: "StrongPassword!123",
    });
    assert.ok(login.sessionKey.startsWith("a2c_sess_"));

    const createdKey = await createUserApiKey({
      uid: alice.user.id,
      principalId: alice.user.principalId,
      name: "ci-runner",
    });
    assert.ok(createdKey.rawKey.startsWith("a2c_pk_"));

    const resolvedActive = await resolvePrincipalFromHeaders({
      headers: { "x-api-key": createdKey.rawKey },
      method: "GET",
      url: "/api/containers",
    });
    assert.ok(resolvedActive && resolvedActive !== "invalid");
    assert.equal(resolvedActive.uid, alice.user.id);

    await revokeUserApiKey(alice.user.id, createdKey.apiKey.id);

    const resolvedRevoked = await resolvePrincipalFromHeaders({
      headers: { "x-api-key": createdKey.rawKey },
      method: "GET",
      url: "/api/containers",
    });
    assert.equal(resolvedRevoked, "invalid");
  });

  it("verifies Ed25519 signed requests and rejects replayed nonces", async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
    const pubPem = publicKey.export({ type: "spki", format: "pem" }).toString();

    const agent = await Principal.create({
      name: "ed25519-test-agent",
      type: "agent",
      status: "active",
      publicKey: pubPem,
      isSystemOwner: false,
      uid: alice.user.id,
    });

    const timestamp = String(Date.now());
    const nonce = crypto.randomBytes(12).toString("hex");
    const method = "GET";
    const urlPath = "/api/containers";
    const payload = `${method}\n${urlPath}\n${timestamp}\n${nonce}`;
    const signature = crypto
      .sign(null, Buffer.from(payload, "utf8"), privateKey)
      .toString("base64");

    const first = await verifyPublicKeyHeaders({
      keyId: agent.name,
      timestamp,
      nonce,
      signature,
      method,
      pathWithQuery: urlPath,
    });
    assert.ok(first);
    assert.equal(first.id, agent.id);

    // Replaying the exact same nonce must be rejected
    const replay = await verifyPublicKeyHeaders({
      keyId: agent.name,
      timestamp,
      nonce,
      signature,
      method,
      pathWithQuery: urlPath,
    });
    assert.equal(replay, null);
  });

  it("enforces authentication on readiness, stats, logs, files, and exec routes", async () => {
    // Public liveness probe remains reachable
    const health = await httpRequest(port, "GET", "/health");
    assert.equal(health.status, 200);
    assert.equal(health.json.status, "OK");

    // Protected endpoints reject unauthenticated requests with 401
    for (const [method, endpoint] of [
      ["GET", "/api/port-ready?port=6090"],
      ["GET", "/api/container/alice-pc/ready?port=6090"],
      ["GET", "/api/container/alice-pc/stats"],
      ["GET", "/api/container/alice-pc/logs/stream"],
      ["GET", "/api/container/alice-pc/files?path=/root"],
      ["POST", "/api/container/alice-pc/exec"],
      ["GET", "/api/workspaces"],
    ]) {
      const res = await httpRequest(port, method, endpoint);
      assert.equal(
        res.status,
        401,
        `Expected 401 on unauthenticated ${method} ${endpoint}, got ${res.status}`,
      );
    }

    // Authenticated request with Bob's token is forbidden (403) on Alice's PC
    const bobOnAliceStats = await httpRequest(
      port,
      "GET",
      "/api/container/alice-pc/stats",
      { Authorization: `Bearer ${bob.sessionKey}` },
    );
    assert.equal(bobOnAliceStats.status, 403);

    const bobOnAliceReady = await httpRequest(
      port,
      "GET",
      "/api/container/alice-pc/ready?port=6090",
      { Authorization: `Bearer ${bob.sessionKey}` },
    );
    assert.equal(bobOnAliceReady.status, 403);

    // Authenticated request to /api/port-ready rejects privileged ports < 1024 cleanly
    const privPort = await httpRequest(port, "GET", "/api/port-ready?port=22", {
      Authorization: `Bearer ${alice.sessionKey}`,
    });
    assert.equal(privPort.status, 200);
    assert.equal(privPort.json.ready, false);
  });

  it("enforces per-account tenant isolation on Workspace CRUD endpoints", async () => {
    // Alice creates a workspace
    const created = await httpRequest(
      port,
      "POST",
      "/api/workspaces",
      { Authorization: `Bearer ${alice.sessionKey}` },
      { name: "Alice Research Lab" },
    );
    assert.equal(created.status, 201);
    const wsId = created.json.workspace.id;

    // Bob's workspace listing must not include Alice's workspace
    const bobList = await httpRequest(port, "GET", "/api/workspaces", {
      Authorization: `Bearer ${bob.sessionKey}`,
    });
    assert.equal(bobList.status, 200);
    assert.equal(
      bobList.json.workspaces.some((w) => w.id === wsId),
      false,
    );

    // Bob cannot modify or delete Alice's workspace
    const bobPatch = await httpRequest(
      port,
      "PATCH",
      `/api/workspaces/${wsId}`,
      { Authorization: `Bearer ${bob.sessionKey}` },
      { name: "Hijacked" },
    );
    assert.equal(bobPatch.status, 403);

    const bobDelete = await httpRequest(
      port,
      "DELETE",
      `/api/workspaces/${wsId}`,
      { Authorization: `Bearer ${bob.sessionKey}` },
    );
    assert.equal(bobDelete.status, 403);

    // Alice can rename and delete her own workspace
    const alicePatch = await httpRequest(
      port,
      "PATCH",
      `/api/workspaces/${wsId}`,
      { Authorization: `Bearer ${alice.sessionKey}` },
      { name: "Alice Lab v2" },
    );
    assert.equal(alicePatch.status, 200);
    assert.equal(alicePatch.json.workspace.name, "Alice Lab v2");

    const aliceDelete = await httpRequest(
      port,
      "DELETE",
      `/api/workspaces/${wsId}`,
      { Authorization: `Bearer ${alice.sessionKey}` },
    );
    assert.equal(aliceDelete.status, 200);
  });

  it("scopes WebSocket broadcast events accurately for schedules, snapshots, locks, shares, and notifications", async () => {
    const alicePrincipal = {
      id: alice.user.principalId,
      name: "alice_test",
      type: "human",
      isSystemOwner: false,
      uid: alice.user.id,
      hasAccount: true,
    };
    const bobPrincipal = {
      id: bob.user.principalId,
      name: "bob_test",
      type: "human",
      isSystemOwner: false,
      uid: bob.user.id,
      hasAccount: true,
    };

    // Container-scoped events (schedule, snapshot, lock) reach Alice (owner), not Bob
    for (const evt of ["schedule:updated", "snapshot:created", "lock:updated"]) {
      assert.equal(
        await canReceiveEvent(alicePrincipal, evt, { containerName: "alice-pc" }),
        true,
        `Alice should receive ${evt}`,
      );
      assert.equal(
        await canReceiveEvent(bobPrincipal, evt, { containerName: "alice-pc" }),
        false,
        `Bob should NOT receive ${evt}`,
      );
    }

    // Share events reach the share owner and mounted-container viewers, not unrelated users
    assert.equal(
      await canReceiveEvent(alicePrincipal, "share:deleted", {
        id: "s1",
        uid: alice.user.id,
      }),
      true,
    );
    assert.equal(
      await canReceiveEvent(bobPrincipal, "share:deleted", {
        id: "s1",
        uid: alice.user.id,
      }),
      false,
    );

    // Notifications strictly target recipientUid / recipientPrincipalId
    assert.equal(
      await canReceiveEvent(alicePrincipal, "notification:created", {
        recipientUid: alice.user.id,
      }),
      true,
    );
    assert.equal(
      await canReceiveEvent(bobPrincipal, "notification:created", {
        recipientUid: alice.user.id,
      }),
      false,
    );
  });
});
