# UI Test Suite (`ui/test`)

Automated ESM unit tests for the `a2compute-dashboard` frontend helpers using Node.js's built-in test runner (`node:test`).

## Prerequisites

- Node.js `>= 18.0.0`
- Dependencies installed at the monorepo root (`npm install`)

No browser or Vite dev server is required — browser APIs (`localStorage`, `fetch`) are shimmed in-memory inside the tests.

## How to Run

### From the monorepo root
```bash
# Run only the UI test suite
npm run test --workspace=ui

# Or run the entire monorepo test suite (core, cli, ui, api)
npm test
```

### From the `ui/` directory
```bash
cd ui
npm test
```

### Run a single test file
```bash
node --test ui/test/utils.test.mjs
node --test ui/test/session.test.mjs
```

## Test Inventory

| File | Scope |
| --- | --- |
| `utils.test.mjs` | Host/API/WebSocket URL resolution, avatar URL normalization, deterministic hashing & monochrome palettes, number/percent/delta formatting, shell command tokenization, and `AnalyticsAggregator` |
| `session.test.mjs` | Browser session token persistence (`getBrowserSessionToken`, `setBrowserSessionToken`), `authHeaders` Bearer injection, and `apiFetch` option/header merging |
