# scripts/

Shell scripts for starting, stopping, and building the project. Unix/macOS only (bash).

> **On Windows or for a cross-platform alternative, use the CLI instead:**
> ```
> a2compute app start
> a2compute app stop
> ```

## Files

### `start.sh`
Starts the API (`api/index.js` via nodemon) and UI (Vite dev server) as background processes. Saves PIDs to `.a2compute.pids.api` and `.a2compute.pids.ui` in the project root. Logs go to `logs/api.log` and `logs/ui.log`.

```bash
bash scripts/start.sh
```

### `stop.sh`
Reads the PID files written by `start.sh` and sends SIGTERM to each process group (covering npm → nodemon/vite → spawned Node children). Waits up to 3 seconds then force-kills any survivors.

```bash
bash scripts/stop.sh
```

### `build-docker-images.sh`
Builds the Docker images defined in `docker/`. Run this once before creating any containers, or after modifying a Dockerfile.

```bash
bash scripts/build-docker-images.sh
# or via npm:
npm run build:docker
```
