---
title: GUI Automation
description: Take screenshots and dispatch clicks, typing, hotkeys, scrolling, and drags from the terminal.
---

Control any running `desktop` container's X11 display directly from the command line.

## Screen Capture

```bash title="Capture Screenshot"
a2compute screenshot --name agent-box
```

Captures the current desktop framebuffer on the server and prints the HTTP/HTTPS URL to the saved PNG image (`http(s)://<host>/screenshots/...`) so vision models or test scripts can fetch and inspect pixel state.

## Mouse Actions

| Command | Flags | Description |
| --- | --- | --- |
| `click` | `--name <pc> --x <int> --y <int> [--button left\|right\|middle]` | Click at `(x, y)` |
| `move` | `--name <pc> --x <int> --y <int>` | Move pointer to `(x, y)` |
| `mousedown` | `--name <pc> [--x <int> --y <int>] [--button left\|right\|middle]` | Press and hold mouse button |
| `mouseup` | `--name <pc> [--x <int> --y <int>] [--button left\|right\|middle]` | Release mouse button |
| `drag` | `--name <pc> --sx <int> --sy <int> --ex <int> --ey <int> [--button left\|right]` | Drag from `(sx, sy)` to `(ex, ey)` |
| `scroll` | `--name <pc> [--x 0] [--y 0] [--direction up\|down\|left\|right] [--amount 1]` | Scroll wheel at coordinates |

```bash title="Mouse Automation Examples"
a2compute click  --name agent-box --x 640 --y 360 --button left
a2compute move   --name agent-box --x 120 --y 80
a2compute drag   --name agent-box --sx 200 --sy 200 --ex 520 --ey 420 --button left
a2compute scroll --name agent-box --x 640 --y 400 --direction down --amount 4
```

## Keyboard Actions

```bash title="Type Text & Send Hotkeys"
# Type literal text into the focused window
a2compute type --name agent-box --text "hello from a2compute"

# Press individual keys or modifier chords
a2compute key --name agent-box --key Return
a2compute key --name agent-box --key ctrl+l
a2compute key --name agent-box --key alt+Tab
```

:::tip Key Naming Conventions
`--key` accepts standard X11 keysyms (`Return`, `Escape`, `Tab`, `BackSpace`, `Up`, `Down`) and `+`-joined modifier combinations (`ctrl+c`, `ctrl+shift+t`, `alt+F4`).
:::
