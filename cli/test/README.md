# CLI Test Suite (`cli/test`)

Automated unit and subprocess smoke tests for the `a2compute` CLI package using Node.js's built-in test runner (`node:test`).

## Prerequisites

- Node.js `>= 18.0.0`
- Dependencies installed at the monorepo root (`npm install`)

No running Docker daemon or API server is required.

## How to Run

### From the monorepo root
```bash
# Run only the CLI test suite
npm run test --workspace=cli

# Or run the entire monorepo test suite (core, cli, ui, api)
npm test
```

### From the `cli/` directory
```bash
cd cli
npm test
```

### Run a single test file
```bash
node --test cli/test/app.test.js
node --test cli/test/flags.test.js
node --test cli/test/cli.test.js
```

## Test Inventory

| File | Scope |
| --- | --- |
| `app.test.js` | `parseContainerIdentifier` container name/ID extraction, shell-metacharacter rejection, and URL input validation in `visitUrl` / `openBrowser` |
| `flags.test.js` | `parseFlags` (`--flag value`, `--flag=value`, `-f value`, boolean flags, positional `_args`) and `getFlag` alias precedence |
| `cli.test.js` | End-to-end subprocess checks against `cli/cli.js` (`--help`, `--help start`, `--help-search`, and unknown command error handling) |
