# cli/

The `a2compute` command-line tool. Talks to the vncAPI over HTTP/WebSocket and exposes every operation as a command.

## Two layers

| File | Role |
|------|------|
| `cli.js` | CLI binary — parses `argv`, dispatches to `commands/` |
| `app.js` | Programmatic SDK — calls Docker directly via argument-array `execFile`/`spawn` (with strict identifier and URL validation), no HTTP needed |

## Commands

```
a2compute app start / stop / restart / status   Service lifecycle
a2compute logs api / ui                          Live log tailing
a2compute config --url <url> --ui-url <url>      Set API and/or dashboard UI URL
a2compute config --clear-url / --clear-ui-url    Reset API or UI URL to default
a2compute config --reset                         Reset all saved config to defaults

a2compute create   --name --type --password …   Create container(s)
a2compute list                                   List all containers
a2compute start    --name                        Start a stopped container
a2compute stop     --name                        Stop a running container
a2compute restart  --name                        Restart a container
a2compute delete   --name                        Delete a container
a2compute clone    --source --name               Clone a container

a2compute bash     --name --cmd                  Run a shell command inside a container
a2compute exec     --name --code                 Run Node.js code inside a container
a2compute ssh      --name                        Interactive SSH session

a2compute files ls / upload / download / rm     File operations
a2compute screenshot / click / type / key …     GUI automation

a2compute workspace-create / list / delete       Workspace management
a2compute tmux ssh / list                        tmux session management
a2compute login / logout / whoami / apikey       Account & API key auth
a2compute snapshot-create / list / restore       Restic snapshots
a2compute schedule create / list / run / logs …  Cron & interval task schedules
a2compute invite-* / access-* / share-* / lock-* IAM, shared folders & locks
a2compute health / port-ready / ready / history  Status probes & activity log
```

## Configuration

API and UI URLs (plus credentials) are stored in `~/.a2compute/config.json` and read automatically by the CLI, API, and UI dashboard.

```bash
# Point CLI + UI at custom/tunneled endpoints (used verbatim — no ports appended)
a2compute config --url https://api.example.com --ui-url https://app.example.com

# Inspect active values (env overrides are labeled "(from env ...)")
a2compute config

# Clear individual URLs or reset all saved configuration back to defaults
a2compute config --clear-url
a2compute config --clear-ui-url
a2compute config --reset
```

Precedence: shell environment variables (`A2COMPUTE_API_URL`, `A2COMPUTE_UI_URL`, etc.) > `~/.a2compute/config.json` > built-in defaults (`http://localhost:3813` and `http://localhost:3737`). If a shell environment variable is still set when clearing or resetting, the CLI prints the exact command to unset it.

The `app` and `logs` commands bypass the API and work locally without a configured URL.

## Testing

```bash
npm test --workspace=cli
```

See [test/README.md](test/README.md) for test coverage and single-file execution details.
