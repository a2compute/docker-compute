/**
 * Minimal CLI flag parser.
 * Handles --flag value, --flag=value, and -f value forms.
 * No external dependencies.
 */

/**
 * Parses a process.argv slice into a plain flags object.
 * Keys are flag names without leading dashes (e.g. `'name'`, `'port'`).
 * Short aliases (`-n`, `-p`) are returned as their single character.
 * Remaining non-flag tokens are collected in `flags._args`.
 *
 * @param {string[]} argv - CLI argument tokens, typically `process.argv.slice(3)` after the command token.
 * @returns {Record<string, string | boolean | string[]>} Parsed flags map including positional `_args`.
 * @example
 * ```js
 * const flags = parseFlags(["--name", "my-pc", "-c", "2"]);
 * // => { _args: [], name: "my-pc", c: "2" }
 * ```
 */
function parseFlags(argv) {
  const flags = { _args: [] };
  let i = 0;
  while (i < argv.length) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx !== -1) {
        // --flag=value form
        const key = token.slice(2, eqIdx);
        flags[key] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("-")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (token.startsWith("-") && token.length === 2) {
      // -f value short form
      const key = token.slice(1);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("-")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      flags._args.push(token);
    }
    i++;
  }
  return flags;
}

/**
 * Resolves a flag value by checking both its long form and optional short alias.
 * Returns `undefined` if neither is set.
 *
 * @param {Record<string, string | boolean | string[]>} flags - Parsed flags object from `parseFlags()`.
 * @param {string} longKey - Long flag name without leading dashes (e.g. `'name'`).
 * @param {string} [shortKey] - Optional single-character short alias (e.g. `'n'`).
 * @returns {string | boolean | undefined} The resolved flag value, or `undefined` if omitted.
 * @example
 * ```js
 * const name = getFlag(flags, "name", "n");
 * ```
 */
function getFlag(flags, longKey, shortKey) {
  if (flags[longKey] !== undefined) return flags[longKey];
  if (shortKey && flags[shortKey] !== undefined) return flags[shortKey];
  return undefined;
}

module.exports = { parseFlags, getFlag };
