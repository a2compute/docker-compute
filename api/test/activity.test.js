/**
 * Integration tests for `api/helpers/activityLogger.ts`.
 * Verifies per-container SQLite history persistence and tail/head querying
 * inside an isolated temporary `A2COMPUTE_DATA_DIR`.
 */

"use strict";

const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "a2c-history-test-"));
process.env.A2COMPUTE_DATA_DIR = TEST_DATA_DIR;

const { logActivity, queryHistory } = require("../dist/helpers/activityLogger");

/** Waits until `queryHistory` observes the expected row count (fire-and-forget writes). */
async function waitForCount(containerName, expected, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const rows = await queryHistory(containerName, { tail: 50 });
    if (rows.length >= expected) return rows;
    await new Promise((r) => setTimeout(r, 40));
  }
  return queryHistory(containerName, { tail: 50 });
}

describe("api/helpers/activityLogger", () => {
  after(() => {
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  });

  it("returns an empty array for a container with no recorded history", async () => {
    const rows = await queryHistory("nonexistent-pc");
    assert.deepEqual(rows, []);
  });

  it("persists activity records and supports tail/head queries", async () => {
    const pcName = "history-pc-01";
    logActivity(pcName, {
      activityType: "bash",
      agent: "agent-a",
      command: "echo step-1",
      output: "step-1",
      exitCode: 0,
    });
    logActivity(pcName, {
      activityType: "python",
      agent: "agent-b",
      command: "print(2)",
      output: "2",
      exitCode: 0,
    });
    logActivity(pcName, {
      activityType: "bash",
      agent: "agent-a",
      command: "false",
      output: "",
      exitCode: 1,
    });

    const all = await waitForCount(pcName, 3);
    assert.equal(all.length, 3);

    const lastOne = await queryHistory(pcName, { tail: 1 });
    assert.equal(lastOne.length, 1);

    const firstTwo = await queryHistory(pcName, { head: 2 });
    assert.equal(firstTwo.length, 2);
  });
});
