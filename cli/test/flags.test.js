/**
 * Unit tests for `cli/lib/flags.js` argument parsing and flag resolution.
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { parseFlags, getFlag } = require("../lib/flags");

describe("cli/lib/flags parseFlags", () => {
  it("parses --flag value, --flag=value, and -f value forms", () => {
    const parsed = parseFlags([
      "--name",
      "agent-01",
      "--url=http://localhost:3813?token=abc=def",
      "-p",
      "6080",
    ]);

    assert.equal(parsed.name, "agent-01");
    assert.equal(parsed.url, "http://localhost:3813?token=abc=def");
    assert.equal(parsed.p, "6080");
    assert.deepEqual(parsed._args, []);
  });

  it("treats standalone flags before another flag or end-of-argv as boolean true", () => {
    const parsed = parseFlags(["--json", "-v", "--force"]);
    assert.equal(parsed.json, true);
    assert.equal(parsed.v, true);
    assert.equal(parsed.force, true);
  });

  it("collects positional arguments in _args while preserving order", () => {
    const parsed = parseFlags(["start", "pc-alpha", "--type", "terminal", "extra"]);
    assert.deepEqual(parsed._args, ["start", "pc-alpha", "extra"]);
    assert.equal(parsed.type, "terminal");
  });
});

describe("cli/lib/flags getFlag", () => {
  it("prefers the long flag over the short alias and falls back cleanly", () => {
    assert.equal(getFlag({ name: "long-val", n: "short-val" }, "name", "n"), "long-val");
    assert.equal(getFlag({ n: "short-val" }, "name", "n"), "short-val");
    assert.equal(getFlag({}, "name", "n"), undefined);
  });
});
