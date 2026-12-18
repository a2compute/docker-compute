# Core Test Suite (`core/test`)

Automated unit and loopback HTTP integration tests for the shared `a2compute-core` library using Node.js's built-in test runner (`node:test`).

## Prerequisites

- Node.js `>= 18.0.0`
- Dependencies installed at the monorepo root (`npm install`)

No running A2Compute API server is required — HTTP transport tests spin up an ephemeral `127.0.0.1` server on port `0` and shut it down automatically.

## How to Run

### From the monorepo root
```bash
# Run only the core test suite
npm run test --workspace=core

# Or run the entire monorepo test suite (core, cli, ui, api)
npm test
```

### From the `core/` directory
```bash
cd core
npm test
```

### Run a single test file
```bash
node --test core/test/core.test.js
node --test core/test/api-client.test.js
```

## Test Inventory

| File | Scope |
| --- | --- |
| `core.test.js` | Barrel exports (`index.js`), workspace path resolution (`paths.js`), config defaults & URL normalization (`config.js`), `buildAuthHeaders` credential precedence, and Ed25519 request signing verification |
| `api-client.test.js` | Loopback HTTP tests for `apiCallRaw` (GET JSON parsing, POST JSON payloads, custom header forwarding, and non-2xx error propagation) |
