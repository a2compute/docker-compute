# core/

Shared internal library used by both the CLI and the root `package.json` scripts. Not published — referenced via the npm workspace name `a2compute-core`.

## What's in here

| File | Purpose |
|------|---------|
| `process-manager.js` | Start, stop, and query the API and UI as background processes. Writes PID files, waits for HTTP readiness, reports resolved URLs + their source (`env`/`config`/`default`), and handles graceful shutdown. Cross-platform (Windows uses `taskkill`, Unix uses SIGTERM → SIGKILL). |
| `api-client.js` | Minimal HTTP/HTTPS client using Node's built-in `http`/`https` modules, with automatic API key, session, SSO, and Ed25519 auth headers. |
| `config.js` | Shared constants (`DEFAULT_API_URL`, `DEFAULT_UI_URL`, `API_URL`, `UI_URL`, `normalizeUrl`, command defaults) with `env > ~/.a2compute/config.json > localhost default` precedence. |
| `paths.js` | Resolves absolute paths for the workspace root, PID files, and log directory. |
| `index.js` | Re-exports `config`, `apiClient`, `paths`, and `processManager` as the public API. |

## Usage

```js
const { processManager } = require('a2compute-core');

await processManager.startServices();   // starts API + UI in background
await processManager.stopServices();    // graceful shutdown
const status = await processManager.getStatus();  // { api: { running, pid, url, urlSource }, ui: { ... } }
```

## Ports

- API: `3813` (or `PORT` env var)
- UI: `3737`

## Testing

```bash
npm test --workspace=core
```

See [test/README.md](test/README.md) for details.
