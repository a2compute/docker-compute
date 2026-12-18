# API Test Suite (`api/test`)

Automated unit and integration tests for the `a2compute-api` backend using Node.js's built-in test runner (`node:test`).

## Prerequisites

- Node.js `>= 18.0.0`
- Dependencies installed at the monorepo root (`npm install`)
- Compiled TypeScript output in `api/dist/` (`npm run build --workspace=api`)

No running Docker daemon or live database is required — database tests automatically create an isolated temporary SQLite directory via `A2COMPUTE_DATA_DIR` and clean it up after running.

## How to Run

### From the monorepo root
```bash
# Build api/dist and run only the API test suite
npm run build --workspace=api
npm run test --workspace=api

# Or run the entire monorepo test suite (core, cli, ui, api)
npm test
```

### From the `api/` directory
```bash
cd api
npm run build
npm test
```

### Run a single test file
```bash
node --test api/test/unit.test.js
node --test api/test/security.test.js
node --test api/test/activity.test.js
```

## Test Inventory

| File | Scope |
| --- | --- |
| `unit.test.js` | `dockerCli` path validation, `resticClient` tags/locks, `pcScheduler` cron parser & next-run calculation, `portUtils`, RBAC role presets, and `imageUtils` validation |
| `security.test.js` | `scrypt` password hashing, AES-256-GCM API key encryption, account login & API key revocation, Ed25519 signing + nonce replay rejection, Express 401/403 route guards, workspace tenant isolation, and WebSocket `canReceiveEvent` scoping |
| `activity.test.js` | Per-container SQLite history persistence (`logActivity` & `queryHistory` tail/head queries) |
