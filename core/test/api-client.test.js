/**
 * HTTP integration tests for `core/api-client.js` (`apiCallRaw`).
 * Spins up an ephemeral loopback HTTP server on port 0 so tests have zero
 * external dependencies and never touch a running A2Compute instance.
 */

"use strict";

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const { apiCallRaw } = require("../api-client");

describe("core/api-client HTTP transport (apiCallRaw)", () => {
  let server;
  let baseUrl;

  before(async () => {
    server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk.toString();
      });
      req.on("end", () => {
        if (req.url === "/echo" && req.method === "POST") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              success: true,
              method: req.method,
              customHeader: req.headers["x-custom-test"] || null,
              received: body ? JSON.parse(body) : null,
            }),
          );
          return;
        }

        if (req.url === "/health" && req.method === "GET") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ status: "OK" }));
          return;
        }

        if (req.url === "/unauthorized") {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ success: false, error: "Authentication required" }));
          return;
        }

        if (req.url === "/bad-gateway") {
          res.writeHead(502, { "Content-Type": "text/plain" });
          res.end("Bad Gateway");
          return;
        }

        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: false, error: "Not found" }));
      });
    });

    await new Promise((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("performs GET requests and parses JSON responses", async () => {
    const res = await apiCallRaw("GET", `${baseUrl}/health`);
    assert.deepEqual(res, { status: "OK" });
  });

  it("sends JSON POST bodies and forwards custom headers", async () => {
    const res = await apiCallRaw(
      "POST",
      `${baseUrl}/echo`,
      { name: "agent-01", count: 2 },
      { "x-custom-test": "verified" },
    );
    assert.equal(res.success, true);
    assert.equal(res.method, "POST");
    assert.equal(res.customHeader, "verified");
    assert.deepEqual(res.received, { name: "agent-01", count: 2 });
  });

  it("appends CLI login guidance to 401 JSON error payloads", async () => {
    const res = await apiCallRaw("GET", `${baseUrl}/unauthorized`);
    assert.equal(res.success, false);
    assert.match(res.error, /Authentication required/);
    assert.match(res.error, /a2compute login/);
  });

  it("rejects with a descriptive error on non-JSON responses", async () => {
    await assert.rejects(
      () => apiCallRaw("GET", `${baseUrl}/bad-gateway`),
      /Non-JSON response \(HTTP 502\)/,
    );
  });
});
