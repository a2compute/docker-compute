---
title: Agent Prompts & Workflows
description: Connect Claude Code, Codex, Gemini, or custom Python/Node loops directly to A2Compute.
---

A2Compute is designed to drop straight into existing coding agents and autonomous computer-use harnesses.

## Quick Prompt for Claude Code & Codex

Paste this bootstrap prompt into Claude Code, OpenAI Codex, or Gemini CLI to let the agent sign in and spin up its own sandbox:

```text title="Agent Bootstrap Prompt"
Use the a2compute CLI to provision and control an isolated Linux desktop sandbox.
1. Check authentication with `a2compute whoami`. If not signed in, run `a2compute login --sso` and ask me to approve it in the browser.
2. Create a desktop computer: `a2compute create --name agent-sandbox --type desktop --width 1280 --height 800`.
3. Use `a2compute bash`, `a2compute python`, `a2compute screenshot`, `a2compute click`, `a2compute type`, and `a2compute files` to complete the task.
4. Take a snapshot before major changes via `a2compute snapshot-create --name agent-sandbox --title "checkpoint"`.
```

## Full Context for LLMs (`llms-full.txt`)

Click **Copy for LLM** in the top navigation bar (or **Copy Markdown** on any page) to copy the entire A2Compute documentation as clean Markdown — formatted specifically for LLM context windows, custom instructions, or RAG pipelines.

## Autonomous Verification Pattern

A reliable pattern for coding & QA agents using A2Compute:

:::steps
::step{title="Provision an isolated sandbox"}
Create a dedicated desktop or terminal container per task so dependencies and browser state never leak across runs.

::step{title="Checkpoint clean state"}
Run `a2compute snapshot-create --name <pc> --title "clean-base"` right after cloning your repo and installing dependencies.

::step{title="Run & observe visually"}
Start the dev server inside the sandbox with `streambash` or `tmux ssh`, open the app in the sandbox browser, and inspect rendered pixels with `screenshot`.

::step{title="Export artifacts & clean up"}
Download logs, screenshots, or reports with `a2compute files download` and stop or delete the sandbox when finished.
:::
