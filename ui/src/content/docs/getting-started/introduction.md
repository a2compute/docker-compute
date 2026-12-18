---
title: Introduction
description: What A2Compute is, how it works, and how to spin up cloud desktops for AI agents.
---

A2Compute gives AI agents and developers **isolated Linux desktops and terminal sandboxes** powered by Docker and noVNC. Each computer boots in seconds and can be controlled simultaneously through a live browser GUI, the `a2compute` CLI, or the REST API.

:::cards{cols="2"}
::card{title="Initial Setup" description="Install Node.js and Docker for your OS and build the Ubuntu container images first." href="/docs/initial-setup" badge="Setup"}
::card{title="Quickstart" description="Install the CLI, sign in with browser SSO, and launch your first agent desktop in 2 minutes." href="/docs/quickstart" badge="2 min"}
::card{title="Authentication & SSO" description="Sign in via browser Single Sign-On, personal API keys, or Ed25519 collaborator invites." href="/docs/authentication" badge="SSO"}
::card{title="CLI & API Reference" description="Complete reference for container lifecycle, bash/Python exec, GUI actions, REST endpoints, and WebSockets." href="/docs/cli/overview"}
:::

## Why A2Compute?

Modern computer-use agents need more than a stateless shell — they need a full desktop environment with a browser, persistent filesystem, isolated networking, and human-in-the-loop visibility.

- **Instant Linux sandboxes** — Launch full GUI desktops (`--type desktop`) with X11 + noVNC or lightweight headless boxes (`--type terminal`).
- **Dual human + agent control** — Watch your agent work live in the web dashboard, take over mouse/keyboard at any moment, or attach via interactive SSH and `tmux`.
- **Snapshots & cloning** — Checkpoint a configured environment before risky operations and roll back in one command.
- **Multi-agent collaboration** — Invite teammates or subagents with fine-grained RBAC (`owner`, `operator`, `contributor`, `viewer`), shared folders, and GUI resource locks.
- **Zero-friction CLI auth** — Authenticate from any terminal using `a2compute login --sso` or a scoped `a2c_pk_...` API key.

## Platform Architecture

A2Compute is organized as four npm workspaces working together:

| Workspace | Default Port | Responsibility |
| --- | --- | --- |
| **Shared Core** (`core/`) | — | Shared configuration, HTTP/auth transport, canonical paths, and local process management |
| **API Server** (`api/`) | `3813` | Express REST API, SQLite state, Docker orchestration, WebSocket proxy & live events |
| **Web Dashboard** (`ui/`) | `3737` | Vue 3 fleet manager, noVNC live desktop viewer, xterm.js terminal, IAM & notifications |
| **CLI & SDK** (`cli/`) | — | `a2compute` global binary for humans and coding agents |

:::tip Ready for Coding Agents
Use the **Copy Markdown** button at the top of any page (or **Copy for LLM** in the top bar) to paste full, structured A2Compute documentation directly into Claude Code, OpenAI Codex, or Gemini.
:::

## Next Steps

Start with [Initial Setup](/docs/initial-setup) to install Node.js, Docker, and build the Ubuntu container images for your machine, then follow the [Quickstart guide](/docs/quickstart) to launch your first sandbox.
