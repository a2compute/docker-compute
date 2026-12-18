---
title: Execution, SSH, tmux & Files
description: Run shell commands, stream output, execute Node/Python, attach tmux sessions, and transfer files.
---

Execute commands synchronously or streaming, open interactive shells, and transfer files between your host and any container.

## Shell & Code Execution

| Command | Flags | Behavior |
| --- | --- | --- |
| `a2compute bash` | `--name <pc> --cmd "<shell>"` | Run a shell command and print stdout/stderr |
| `a2compute streambash` | `--name <pc> --cmd "<shell>"` | Stream stdout/stderr line-by-line in real time |
| `a2compute exec` | `--name <pc> --code "<js>"` | Execute a Node.js snippet inside the container |
| `a2compute python` | `--name <pc> --code "<py>"` | Execute a Python 3 snippet inside the container |

```bash title="Execution Examples"
a2compute bash --name dev-box --cmd "git status && npm test"
a2compute streambash --name dev-box --cmd "npm run build"
a2compute python --name dev-box --code "import platform; print(platform.platform())"
a2compute exec --name dev-box --code "console.log(process.version)"
```

## Interactive SSH & tmux

Attach an interactive terminal directly to a running container, or keep persistent background sessions alive with `tmux`:

```bash title="Interactive Sessions"
# Direct interactive shell
a2compute ssh --name dev-box

# Attach to (or create) a named tmux session — installs tmux automatically if missing
a2compute tmux ssh --name dev-box --session server

# List all active tmux sessions inside the container
a2compute tmux list --name dev-box
```

## File Operations

Browse, upload, download, and remove files inside any container where you have `pc:files:read` / `pc:files:write` permissions:

```bash title="File Transfers"
# List directory contents (defaults to /root)
a2compute files ls --name dev-box --path /root/project

# Upload a file from your host machine
a2compute files upload --name dev-box --from ./report.csv --to /root/report.csv

# Download a file from the container to your host
a2compute files download --name dev-box --from /root/output.png --to ./output.png

# Delete a remote file or directory
a2compute files rm --name dev-box --path /root/tmp-cache
```
