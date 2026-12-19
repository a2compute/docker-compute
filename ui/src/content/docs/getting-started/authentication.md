---
title: Authentication & SSO
description: Authenticate via browser Single Sign-On, personal API keys, or Ed25519 collaborator credentials.
---

A2Compute supports multiple authentication mechanisms tailored for interactive developers, headless AI agents, and invited collaborators.

## Credential Precedence in the CLI

When running any `a2compute` command, the CLI resolves credentials from `~/.a2compute/config.json` (and environment overrides) in a predictable order:

1. **API Key** (`a2c_pk_...`) — Takes precedence when configured via `a2compute config --apikey` or `A2COMPUTE_API_KEY`.
2. **SSO Long-Lived Token** — Used automatically whenever no API key is configured.
3. **Username / Password Session Token** — Issued by `a2compute login`.
4. **Collaborator Session Key / Ed25519 Keypair** — Used for scoped PC invitations (`invite-accept`).

:::info Automatic Fallback to SSO
If you previously set an API key and later run `a2compute config --clear-apikey`, the CLI seamlessly falls back to your saved SSO token without requiring you to re-authenticate.
:::

## Browser Single Sign-On (Recommended)

Run `a2compute login --sso` (or `a2compute config --sso`) to authorize your terminal from an already logged-in dashboard browser:

```bash title="Browser SSO Login"
a2compute login --sso --name "Work Laptop CLI"

# With custom/tunneled API and UI URLs (used verbatim — :3737 is never appended)
a2compute config --url https://api.example.com --ui-url https://app.example.com
a2compute login --sso
```

### How the SSO Flow Works

1. The CLI creates a short-lived authorization request via `POST /api/auth/sso/start`, sending your device OS (`windows`, `mac`, `linux`, etc.), optional session name, and configured `--ui-url` (if set).
2. Your browser opens `<UI_URL>/sso/approve?code=<requestId>` (using your configured `--ui-url` verbatim, or `http://localhost:3737` by default). If you are not logged in yet, you are redirected to `/login` and automatically returned to the approval page after signing in.
3. While waiting, the terminal displays a progress indicator and polls `GET /api/auth/sso/poll/:requestId`.
4. Once you click **Approve Sign-On**, the API issues a long-lived SSO token (1 year) and saves it to your CLI config.

### Managing SSO Sessions

Every approved CLI session appears under **Profile → Single Sign-On Sessions** in the dashboard with its session name, device type, creation date, and last-used timestamp. You can revoke any session individually at any time.

## Personal API Keys

API keys are ideal for scripts, CI pipelines, and autonomous agents running on remote hosts.

:::tabs
::tab{label="CLI"}
```bash
# Create a new API key
a2compute apikey create --name "Claude Agent" --expires 90

# Save it into your CLI config
a2compute config --apikey a2c_pk_...

# List or revoke keys
a2compute apikey list
a2compute apikey revoke --id <key-uuid>
```
::tab{label="HTTP Header"}
```bash
curl http://localhost:3813/api/containers \
  -H "Authorization: Bearer a2c_pk_your_api_key"
```
::tab{label="X-API-Key Header"}
```bash
curl http://localhost:3813/api/containers \
  -H "X-API-Key: a2c_pk_your_api_key"
```
:::

:::warning Protect Your API Keys
API keys are stored in SQLite both SHA-256 hashed (for fast lookup) and AES-256-GCM encrypted (`encryptedKey`), so the owning account can copy or retrieve an active key secret later from **Profile → CLI & API Keys** or via `GET /api/auth/api-keys/:id/secret`. Treat keys as sensitive secrets and revoke any leaked key immediately from **Profile → CLI & API Keys** or via `a2compute apikey revoke`.
:::

## Username & Password Login

You can also sign in interactively in headless environments where a browser is unavailable:

```bash
a2compute login --username alice --url http://localhost:3813
a2compute whoami
a2compute logout
```

## Ed25519 Challenge-Response (Collaborators)

For standalone agents invited to a single computer, A2Compute supports cryptographic Ed25519 challenge-verify authentication via `POST /api/auth/challenge` and `POST /api/auth/verify`. See [Collaboration & IAM](/docs/collaboration-and-iam) for details.
