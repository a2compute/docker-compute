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

Settings are stored in `~/.a2compute/config.json` and read automatically by the CLI, API, and UI dashboard.

| Flag | Type | Description |
| --- | --- | --- |
| `--url` | `str` | Base URL of the running A2Compute API (used verbatim; default: `http://localhost:3813`) |
| `--ui-url` | `str` | Base URL of the A2Compute web dashboard UI (used verbatim for SSO and Vite `allowedHosts`; default: `http://localhost:3737`) |
| `--apikey` | `str` | Personal API key (`a2c_pk_...`) generated from the Profile page |
| `--username` | `str` | Username for authentication |
| `--pkey` | `str` | Ed25519 public key PEM string or path |
| `--sso` | `flag` | Launch browser Single Sign-On flow directly |
| `--name` | `str` | Agent/session display name recorded in activity history |
| `--session-key` | `str` | Collaborator session credential token |
| `--privkey` | `str` | Path to Ed25519 private key PEM file |
| `--clear-url` | `flag` | Reset the saved API URL back to `http://localhost:3813` |
| `--clear-ui-url` | `flag` | Reset the saved UI URL back to `http://localhost:3737` |
| `--clear-apikey` | `flag` | Clear saved API key (automatically falls back to SSO token if present) |
| `--clear-auth` | `flag` | Clear all stored authentication credentials |
| `--reset` | `flag` | Reset all saved configuration (URLs, identity, and credentials) back to defaults |

```bash title="Common Config Commands"
# Inspect active configuration (env overrides are tagged with "(from env ...)")
a2compute config

# Point CLI + UI at custom or tunneled endpoints (no port is appended)
a2compute config --url https://api.example.com --ui-url https://app.example.com

# Save or clear an API key
a2compute config --apikey a2c_pk_your_api_key_here
a2compute config --clear-apikey

# Reset individual URLs or wipe all saved settings back to localhost defaults
a2compute config --clear-url
a2compute config --clear-ui-url
a2compute config --reset
```

:::info Live UI Runtime Config & Environment Precedence
- **Live UI updates**: The dashboard fetches `/a2compute-config.json` before mounting (`Cache-Control: no-store`), backed live by `A2COMPUTE_API_URL` / `A2COMPUTE_UI_URL` and `~/.a2compute/config.json`. Updating `--url` takes effect on page refresh without rebuilding the UI; restart the app (`a2compute app restart`) after changing `--ui-url` so Vite updates `server.allowedHosts`.
- **Environment precedence**: Shell environment variables (`A2COMPUTE_API_URL`, `A2COMPUTE_UI_URL`, `A2COMPUTE_API_KEY`, etc.) override `~/.a2compute/config.json`. Both `a2compute config` and `a2compute app status` label env-sourced values with `(from env ...)`, and `--clear-url` / `--clear-ui-url` / `--reset` print exact unset commands if a shell variable is still active.
:::

## Readiness & Health Probes

```bash title="Health Checks"
a2compute health
a2compute port-ready --port 6080
a2compute ready --name agent-box --type desktop
```

:::note Port Range & Authentication
`port-ready` probes non-privileged host ports (`1024-65535`). Both `port-ready` and `ready` require authentication (`ready` also requires `pc:view`), which the CLI attaches automatically from your saved credentials.
:::
