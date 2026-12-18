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
a2compute config --url <url>                     Set API endpoint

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

API URL is read from `~/.a2compute/config.json`. Set it once with:

```bash
a2compute config --url http://<host>:3813
```

The `app` and `logs` commands bypass the API and work locally without a configured URL.

## Testing

```bash
npm test --workspace=cli
```

See [test/README.md](test/README.md) for test coverage and single-file execution details.
