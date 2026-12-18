---
title: Installation, Auth & Config
description: Configure the a2compute CLI, run browser SSO, manage API keys, and control local services.
---

The `a2compute` CLI manages local services, authentication, containers, GUI automation, files, snapshots, schedules, and collaboration from any terminal.

## Built-in Help & Command Search

```bash title="Explore Commands in Your Terminal"
a2compute --help                   # full CLI reference
a2compute --help <command>         # detailed flags for one command (e.g. a2compute --help create)
a2compute --help-search <keyword>  # search commands by keyword (e.g. a2compute --help-search schedule)
```

## Service Lifecycle (`app` & `logs`)

```bash title="Manage Local API & Dashboard"
a2compute app start       # start API (:3813) and UI (:3737) in the background
a2compute app stop        # stop both services
a2compute app restart     # restart both services
a2compute app status      # display running state, URLs, and PIDs

a2compute logs api        # tail API logs (last 50 lines + live stream)
a2compute logs ui         # tail UI logs
a2compute logs clear api  # truncate the API log file
a2compute logs clear ui   # truncate the UI log file
a2compute logs clear all  # truncate both API and UI log files
```

## Authentication Commands

### `a2compute login`

Authenticate interactively via browser Single Sign-On or username/password:

| Flag | Type | Description |
| --- | --- | --- |
| `--sso` | `flag` | Open the dashboard SSO approval page and store a long-lived session token |
| `--name` | `str` | Custom label for the SSO session (defaults to machine hostname) |
| `--device-type` | `str` | Override detected device OS label recorded for the SSO session |
| `--ui-url` | `str` | Override dashboard UI origin for SSO approval |
| `--no-browser` | `flag` | Print the SSO approval URL without launching a browser automatically |
| `--username` | `str` | Account username (prompted if omitted) |
| `--email` | `str` | Account email address (alternative to `--username`) |
| `--identifier` | `str` | Account username or email identifier |
| `--password` | `str` | Account password (prompted securely if omitted) |
| `--url` | `str` | API server base URL override |

```bash title="Login Examples"
a2compute login --sso
a2compute login --sso --name "MacBook Pro CLI" --no-browser
a2compute login --username alice --url http://localhost:3813
a2compute whoami
a2compute logout
```

### `a2compute apikey`

```bash title="Manage Account API Keys"
a2compute apikey list
a2compute apikey create --name "CI Runner" --expires 90
a2compute apikey revoke --id <key-uuid>
```

## Configuration (`a2compute config`)

Settings are stored in `~/.a2compute/config.json`.

| Flag | Type | Description |
| --- | --- | --- |
| `--url` | `str` | Base URL of the running A2Compute API (default: `http://localhost:3813`) |
| `--apikey` | `str` | Personal API key (`a2c_pk_...`) generated from the Profile page |
| `--username` | `str` | Username for authentication |
| `--pkey` | `str` | Ed25519 public key PEM string or path |
| `--sso` | `flag` | Launch browser Single Sign-On flow directly |
| `--name` | `str` | Agent/session display name recorded in activity history |
| `--session-key` | `str` | Collaborator session credential token |
| `--privkey` | `str` | Path to Ed25519 private key PEM file |
| `--clear-apikey` | `flag` | Clear saved API key (automatically falls back to SSO token if present) |
| `--clear-auth` | `flag` | Clear all stored authentication credentials |

```bash title="Common Config Commands"
a2compute config --url http://localhost:3813
a2compute config --apikey a2c_pk_your_api_key_here
a2compute config --clear-apikey
```

## Readiness & Health Probes

```bash title="Health Checks"
a2compute health
a2compute port-ready --port 6080
a2compute ready --name agent-box --type desktop
```

:::note Port Range & Authentication
`port-ready` probes non-privileged host ports (`1024-65535`). Both `port-ready` and `ready` require authentication (`ready` also requires `pc:view`), which the CLI attaches automatically from your saved credentials.
:::
