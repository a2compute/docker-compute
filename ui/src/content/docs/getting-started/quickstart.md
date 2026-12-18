---
title: Quickstart
description: Install A2Compute, sign in with browser SSO, and launch your first agent computer in under 2 minutes.
---

Get a full A2Compute stack running locally and control your first Linux desktop from both the browser dashboard and the terminal.

## Prerequisites

- **Node.js** `>= 18`
- **Docker** running and accessible by your current user (Docker Desktop with WSL 2 recommended on Windows)
- **Ubuntu Docker images built** (`a2compute-desktop` and `a2compute-terminal` from `docker/noVNC-ubuntu/`)

:::note Haven't Installed Node.js, Docker, or Built the Ubuntu Images Yet?
Follow the step-by-step [Initial Setup guide](/docs/initial-setup) first to install Docker and Node.js for your machine and build the Ubuntu images (`a2compute-desktop` and `a2compute-terminal`).
:::

:::steps
::step{title="Install dependencies and link the CLI"}
Clone the repository, install workspace dependencies, and expose the `a2compute` command globally:

```bash title="Terminal"
git clone https://github.com/a2compute/a2compute.git
cd a2compute
npm install
npm link
```

::step{title="Start the API server and web dashboard"}
Launch both the Express API (`:3813`) and the Vue dashboard (`:3737`) as background services:

```bash title="Terminal"
a2compute app start
a2compute app status
```

Open [http://localhost:3737/login](http://localhost:3737/login) in your browser and create your first account.

::step{title="Sign in to the CLI with Browser SSO"}
Point the CLI at your server (defaults to `http://localhost:3813`) and run browser Single Sign-On:

```bash title="Terminal"
a2compute login --sso
```

Your browser opens the approval screen at `/sso/approve` showing a verification code matching your terminal. Click **Approve Sign-On** — the CLI receives a long-lived session token automatically.

::step{title="Create and inspect your first computer"}
Spin up a Linux desktop sandbox and verify it is running:

```bash title="Terminal"
a2compute create --name agent-box --type desktop --width 1280 --height 800
a2compute list
```

::step{title="Run commands and capture a screenshot"}
Test shell execution and GUI capture immediately:

```bash title="Terminal"
a2compute bash --name agent-box --cmd "uname -a && whoami"
a2compute screenshot --name agent-box
```
:::

:::tip Prefer API Keys in CI or Headless Agents?
Generate a key in **Dashboard → Profile → CLI & API Keys** and configure it with one command:

```bash
a2compute config --apikey a2c_pk_your_key_here
```
:::

## Verify Everything Works

Run `a2compute whoami` to confirm your active identity and authentication method (`sso` or `apikey`), then open the [Dashboard](/dashboard) to interact with `agent-box` live in noVNC.
