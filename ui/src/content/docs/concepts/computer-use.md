---
title: Computer Use & GUI Control
description: Capture screenshots and drive mouse, keyboard, bash, and Python inside live desktop containers.
---

A2Compute exposes a clean, low-latency computer-use interface over both the CLI and `/api/v1/computers/:id/*` so multimodal agents can observe screens and act like human operators.

## The Observe → Act Loop

A typical computer-use agent runs a tight loop:

1. **Observe** — Capture the current viewport via `GET /api/v1/computers/:id/screenshot`, which saves the PNG server-side and returns JSON containing its public HTTP/HTTPS URL (`data.image`, respecting `x-forwarded-proto`) rather than an inline base64 string.
2. **Reason** — Feed the screenshot to your vision model (Claude, GPT, Gemini) to determine the next action.
3. **Act** — Dispatch `click`, `move`, `type`, `key`, `scroll`, `drag`, or jump straight into `bash` / `python`.
4. **Verify** — Capture a fresh screenshot or inspect command stdout.

:::tabs
::tab{label="CLI"}
```bash
# Capture screen
a2compute screenshot --name agent-box

# Click browser address bar, type URL, press Enter
a2compute click --name agent-box --x 420 --y 64 --button left
a2compute type  --name agent-box --text "https://news.ycombinator.com"
a2compute key   --name agent-box --key Return

# Scroll down 5 steps
a2compute scroll --name agent-box --x 500 --y 400 --direction down --amount 5
```
::tab{label="JavaScript"}
```javascript
const BASE = "http://localhost:3813/api/v1/computers/agent-box";
const headers = {
  Authorization: `Bearer ${process.env.A2COMPUTE_API_KEY}`,
  "Content-Type": "application/json",
};

// 1. Take a screenshot
const shot = await fetch(`${BASE}/screenshot`, { headers }).then((r) => r.json());

// 2. Click and type
await fetch(`${BASE}/click`, {
  method: "POST",
  headers,
  body: JSON.stringify({ x: 420, y: 64, button: "left" }),
});
await fetch(`${BASE}/type`, {
  method: "POST",
  headers,
  body: JSON.stringify({ text: "https://example.com" }),
});
await fetch(`${BASE}/key`, {
  method: "POST",
  headers,
  body: JSON.stringify({ key: "Return" }),
});
```
::tab{label="Python"}
```python
import os, requests

base = "http://localhost:3813/api/v1/computers/agent-box"
headers = {"Authorization": f"Bearer {os.environ['A2COMPUTE_API_KEY']}"}

shot = requests.get(f"{base}/screenshot", headers=headers).json()
requests.post(f"{base}/click", headers=headers, json={"x": 420, "y": 64})
requests.post(f"{base}/type", headers=headers, json={"text": "hello world"})
requests.post(f"{base}/key", headers=headers, json={"key": "Return"})
```
:::

## Supported Input Primitives

| Action | CLI Command | REST Endpoint | Required Permission |
| --- | --- | --- | --- |
| Screenshot | `a2compute screenshot` | `GET /api/v1/computers/:id/screenshot` | `pc:view` |
| Click | `a2compute click` | `POST /api/v1/computers/:id/click` | `pc:gui` |
| Move cursor | `a2compute move` | `POST /api/v1/computers/:id/move` | `pc:gui` |
| Mouse down / up | `mousedown` / `mouseup` | `POST .../mousedown`, `.../mouseup` | `pc:gui` |
| Type text | `a2compute type` | `POST /api/v1/computers/:id/type` | `pc:gui` |
| Key / hotkey | `a2compute key` | `POST /api/v1/computers/:id/key` | `pc:gui` |
| Scroll | `a2compute scroll` | `POST /api/v1/computers/:id/scroll` | `pc:gui` |
| Drag | `a2compute drag` | `POST /api/v1/computers/:id/drag` | `pc:gui` |
| Bash | `a2compute bash` | `POST /api/v1/computers/:id/bash` | `pc:exec` |
| Python 3 | `a2compute python` | `POST /api/v1/computers/:id/python` | `pc:exec` |

## Coordinating GUI Access with Locks

When multiple agents or a human and an agent share the same desktop, acquire a timed `gui` resource lock before clicking or typing so actions never collide:

```bash
a2compute lock-acquire --name agent-box --resource gui --ttl 60
# ... perform GUI sequence ...
a2compute lock-release --name agent-box --resource gui
```

:::tip Human-in-the-Loop Override
Open any desktop in the [Dashboard](/dashboard) to watch live over noVNC. Every CLI and API action is logged to the computer's **History** view so you can audit every click, keystroke, and shell command.
:::
