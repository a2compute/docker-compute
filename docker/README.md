# docker/

Dockerfiles and entrypoint scripts for the container images that the vncAPI launches.

## Images

### `noVNC-ubuntu/` *(Recommended — Active)*
Ubuntu-based image used by A2Compute (`a2compute-desktop` and `a2compute-terminal`). Supports full XFCE4 desktop applications, Chromium, `ttyd`, audio streaming, and snapshot hooks.

| File | Purpose |
|------|---------|
| `Dockerfile.desktop` | Full desktop image (`a2compute-desktop`) |
| `Dockerfile.terminal` | Terminal-only variant (`a2compute-terminal`) |
| `entrypoint.sh` | Container entrypoint |
| `xstartup.sh` | VNC session startup — launches the desktop environment |
| `chrome.sh` | Helper to launch Chromium with correct flags |
| `pty_server.py` | WebSocket PTY server |
| `audio_server.py` | WebSocket audio streaming server |
| `systemctl3.py` / `journalctl3.py` | systemctl/journalctl shims for containers without systemd |

### `noVNC-alpine/` *(Work in Progress — Not Yet Complete)*
Experimental Alpine-based image intended for minimal-footprint sandboxes. **Not yet complete — use `noVNC-ubuntu/` to build production images.**

| File | Purpose |
|------|---------|
| `Dockerfile` | Desktop image (WIP) |
| `Dockerfile.terminal` | Terminal-only variant (WIP) |
| `entry.sh` | Container entrypoint (WIP) |
| `pty_server.py` | WebSocket PTY server |
| `audio_server.py` | WebSocket audio streaming server |

## Building

```bash
npm run build:docker
# or directly:
bash scripts/build-docker-images.sh
```

## Exposed ports (inside container)

| Port | Service |
|------|---------|
| 6080 | noVNC WebSocket (VNC over WebSocket) |
| 7080 | ttyd terminal |
| 5050 | Audio WebSocket stream |
