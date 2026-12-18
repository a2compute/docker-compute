/**
 * Stateless unit tests for `api/` helper modules:
 *  - `dockerCli.validateContainerPath`
 *  - `resticClient` formatting, tag parsing, scope inference, and lock serialization
 *  - `pcScheduler` 5-field cron parser, validator, and next-run calculation
 *  - `portUtils` port mapping arithmetic
 *  - `config` identifier regex & RBAC role presets
 *  - `imageUtils` filename sanitization and data-URL validation
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { validateContainerPath } = require("../dist/helpers/dockerCli");
const {
  sanitizeTitle,
  tagSafeTitle,
  formatDateTag,
  formatDateTimeTag,
  parseTagValue,
  inferScope,
  withSnapshotLock,
} = require("../dist/helpers/resticClient");
const {
  parseCronExpression,
  validateCronExpression,
  getNextCronDate,
} = require("../dist/helpers/pcScheduler");
const { termPortFor, audioPortFor } = require("../dist/helpers/portUtils");
const {
  IDENTIFIER_REGEX,
  ALL_PC_PERMISSIONS,
  ROLE_PERMISSION_MAP,
} = require("../dist/config");
const {
  buildAvatarFilename,
  saveBase64Image,
} = require("../dist/helpers/imageUtils");

describe("api/helpers/dockerCli validateContainerPath", () => {
  it("accepts normal container paths including spaces and quotes", () => {
    assert.equal(validateContainerPath("/root"), "/root");
    assert.equal(
      validateContainerPath("  /home/user/my file (1).txt  "),
      "/home/user/my file (1).txt",
    );
  });

  it("rejects empty values, non-strings, NUL bytes, newlines, and overly long paths", () => {
    assert.equal(validateContainerPath(""), null);
    assert.equal(validateContainerPath("   "), null);
    assert.equal(validateContainerPath(null), null);
    assert.equal(validateContainerPath(42), null);
    assert.equal(validateContainerPath("/root/\0evil"), null);
    assert.equal(validateContainerPath("/root\nrm -rf /"), null);
    assert.equal(validateContainerPath("/root\rfoo"), null);
    assert.equal(validateContainerPath("/" + "a".repeat(5000)), null);
  });
});

describe("api/helpers/resticClient utilities", () => {
  it("sanitizes titles and formats restic tags safely", () => {
    assert.equal(sanitizeTitle("  pre-upgrade; $(id) ", "fallback"), "pre-upgrade- --id-");
    assert.equal(sanitizeTitle("   ", "fallback"), "fallback");
    assert.equal(tagSafeTitle("daily backup, v1"), "daily_backup_v1");

    const sampleDate = new Date("2026-06-15T09:30:45.000Z");
    assert.equal(formatDateTag(sampleDate), "2026-06-15");
    assert.equal(formatDateTimeTag(sampleDate), "2026-06-15_09-30-45");
  });

  it("parses tag values and infers snapshot scope", () => {
    assert.equal(parseTagValue(["kind:manual", "scope:full-system"], "scope:"), "full-system");
    assert.equal(parseTagValue(undefined, "scope:"), null);

    assert.equal(
      inferScope({ id: "1", short_id: "1", time: "", tags: ["scope:full-system"] }),
      "full-system",
    );
    assert.equal(
      inferScope({ id: "1", short_id: "1", time: "", paths: ["/"] }),
      "full-system",
    );
    assert.equal(
      inferScope({ id: "1", short_id: "1", time: "", paths: ["/home"] }),
      "files-configs",
    );
  });

  it("serializes concurrent operations per container with withSnapshotLock", async () => {
    const order = [];
    const task1 = withSnapshotLock("pc-lock-test", async () => {
      order.push("start-1");
      await new Promise((r) => setTimeout(r, 30));
      order.push("end-1");
      return 1;
    });
    const task2 = withSnapshotLock("pc-lock-test", async () => {
      order.push("start-2");
      order.push("end-2");
      return 2;
    });

    const [r1, r2] = await Promise.all([task1, task2]);
    assert.equal(r1, 1);
    assert.equal(r2, 2);
    assert.deepEqual(order, ["start-1", "end-1", "start-2", "end-2"]);
  });
});

describe("api/helpers/pcScheduler cron engine", () => {
  it("parses valid 5-field cron expressions including ranges, steps, and DOW=7", () => {
    const parsed = parseCronExpression("*/15 9-17 * * 1-5,7");
    assert.deepEqual([...parsed.minutes], [0, 15, 30, 45]);
    assert.equal(parsed.hours.has(9), true);
    assert.equal(parsed.hours.has(17), true);
    assert.equal(parsed.hours.has(18), false);
    assert.equal(parsed.dows.has(0), true); // 7 normalized to 0 (Sunday)
  });

  it("rejects malformed cron expressions", () => {
    assert.equal(validateCronExpression("0 9 * *").valid, false);
    assert.equal(validateCronExpression("60 * * * *").valid, false);
    assert.equal(validateCronExpression("*/0 * * * *").valid, false);
    assert.equal(validateCronExpression("10-5 * * * *").valid, false);
    assert.equal(validateCronExpression("0 9 * * 1-5").valid, true);
  });

  it("computes the exact next run strictly after the reference date", () => {
    const ref = new Date(2026, 0, 10, 8, 30, 0, 0); // local time Jan 10, 08:30
    const next = getNextCronDate("0 9 * * *", ref);
    assert.ok(next instanceof Date);
    assert.equal(next.getHours(), 9);
    assert.equal(next.getMinutes(), 0);
    assert.ok(next.getTime() > ref.getTime());
  });
});

describe("api/helpers/portUtils, config & imageUtils", () => {
  it("computes deterministic terminal and audio port offsets", () => {
    assert.equal(termPortFor(6080), 7080);
    assert.equal(termPortFor(6085), 7085);
    assert.equal(audioPortFor(6080), 5050);
    assert.equal(audioPortFor(6085), 5055);
  });

  it("validates container identifiers strictly against injection payloads", () => {
    assert.equal(IDENTIFIER_REGEX.test("worker-01_prod"), true);
    assert.equal(IDENTIFIER_REGEX.test("pc1;whoami"), false);
    assert.equal(IDENTIFIER_REGEX.test("$(cat /etc/passwd)"), false);
  });

  it("maintains consistent RBAC role permission hierarchies", () => {
    assert.deepEqual(ROLE_PERMISSION_MAP.owner, [...ALL_PC_PERMISSIONS]);
    assert.ok(ROLE_PERMISSION_MAP.viewer.includes("pc:view"));
    assert.ok(!ROLE_PERMISSION_MAP.viewer.includes("pc:exec"));
    assert.ok(!ROLE_PERMISSION_MAP.operator.includes("pc:iam:admin"));
  });

  it("builds safe avatar filenames and rejects invalid image data URLs", () => {
    const filename = buildAvatarFilename("Alice.Dev/../../etc", 7);
    assert.match(filename, /^[a-z0-9_-]+-\d{14}-\d{4}$/);
    assert.ok(!filename.includes("/") && !filename.includes(".."));

    assert.throws(
      () => saveBase64Image("not-a-data-url"),
      /Invalid image payload/i,
    );
    assert.throws(
      () => saveBase64Image("data:image/svg+xml;base64,PHN2Zz4="),
      /Unsupported image format/i,
    );
  });
});
