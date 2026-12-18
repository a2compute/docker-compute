#!/usr/bin/env node
/**
 * A2compute — CLI entry point.
 * Parses the command token from argv and dispatches to the appropriate command module.
 * All business logic lives in commands/ and lib/.
 */

"use strict";

const { parseFlags } = require("./lib/flags");
const { printHelp, printCommandHelp, helpSearch, printError } = require("./lib/display");
const { cmdConfig } = require("./commands/config");
const {
  cmdLogin,
  cmdLogout,
  cmdWhoami,
  APIKEY_COMMANDS,
} = require("./commands/auth");
const { ensureConfigured, ensureNamed } = require("./config");

const {
  cmdCreate,
  cmdList,
  cmdStart,
  cmdStop,
  cmdPause,
  cmdUnpause,
  cmdRestart,
  cmdDelete,
  cmdStreamBash,
} = require("./commands/containers");
const { cmdBash, cmdExec } = require("./commands/exec");
const {
  cmdFilesLs,
  cmdFilesRm,
  cmdFilesUpload,
  cmdFilesDownload,
} = require("./commands/files");
const { cmdHealth, cmdPortReady, cmdReady } = require("./commands/network");
const { cmdClone } = require("./commands/clone");
const { cmdSsh } = require("./commands/ssh");
const { COMPUTER_COMMANDS } = require("./commands/computer");
const {
  cmdWorkspaceCreate,
  cmdWorkspaceList,
  cmdWorkspaceDelete,
} = require("./commands/workspaces");
const { TMUX_COMMANDS } = require("./commands/tmux");
const { APP_COMMANDS } = require("./commands/app");
const { LOGS_COMMANDS } = require("./commands/logs");
const { cmdHistory } = require("./commands/history");
const {
  cmdSnapshotCreate,
  cmdSnapshotList,
  cmdSnapshotRestore,
} = require("./commands/snapshots");
const { SCHEDULE_COMMANDS } = require("./commands/schedules");
const {
  cmdInviteCreate,
  cmdInviteAccept,
  cmdInviteRevoke,
  cmdAccessList,
  cmdAccessGrant,
  cmdAccessRevoke,
  cmdShareCreate,
  cmdShareList,
  cmdShareAttach,
  cmdShareDetach,
  cmdShareDelete,
  cmdLockAcquire,
  cmdLockRelease,
} = require("./commands/collab");

const command = process.argv[2];
const flags = parseFlags(process.argv.slice(3));

/** Maps top-level command strings to async handler functions. */
const COMMANDS = {
  // Configuration & Account Auth
  config: () => cmdConfig(flags),
  login: () => cmdLogin(flags),
  logout: () => cmdLogout(),
  whoami: () => cmdWhoami(),
  apikey: () => {
    const sub = flags._args[0] || "";
    const handler = APIKEY_COMMANDS[sub];
    if (!handler)
      printError(`unknown apikey subcommand "${sub}" -- use: list, create, revoke`);
    return handler(flags);
  },

  // Container lifecycle
  create: () => cmdCreate(flags),
  list: () => cmdList(),
  start: () => cmdStart(flags),
  stop: () => cmdStop(flags),
  pause: () => cmdPause(flags),
  unpause: () => cmdUnpause(flags),
  restart: () => cmdRestart(flags),
  delete: () => cmdDelete(flags),
  clone: () => cmdClone(flags),

  // Execution
  bash: () => cmdBash(flags),
  exec: () => cmdExec(flags),
  streambash: () => cmdStreamBash(flags),

  // Files — argv[3] is the subcommand (ls|rm|upload|download), flags follow
  files: () => {
    const sub = flags._args[0] || "";
    // flags already includes --name, --path, --from, --to parsed from argv[4+]
    switch (sub) {
      case "ls":
        return cmdFilesLs(flags);
      case "rm":
        return cmdFilesRm(flags);
      case "upload":
        return cmdFilesUpload(flags);
      case "download":
        return cmdFilesDownload(flags);
      default:
        printError(
          `unknown files subcommand "${sub}" -- use ls, rm, upload, or download`,
        );
    }
  },

  // Workspaces
  "workspace-create": () => cmdWorkspaceCreate(flags),
  "workspace-list": () => cmdWorkspaceList(),
  "workspace-delete": () => cmdWorkspaceDelete(flags),

  // Network / status
  health: () => cmdHealth(),
  "port-ready": () => cmdPortReady(flags),
  ready: () => cmdReady(flags),

  // Interactive
  ssh: () => cmdSsh(flags),

  // Log tailing
  logs: () => {
    const sub = flags._args[0] || "";
    const handler = LOGS_COMMANDS[sub];
    if (!handler) printError(`unknown logs subcommand "${sub}" — use: api, ui, clear api, clear ui, clear all`);
    return handler(flags);
  },

  // App / service lifecycle
  app: () => {
    const sub = flags._args[0] || "";
    const handler = APP_COMMANDS[sub];
    if (!handler)
      printError(
        `unknown app subcommand "${sub}" — use: start, stop, restart, status`,
      );
    return handler(flags);
  },

  // tmux session management
  tmux: () => {
    const sub = flags._args[0] || "";
    const handler = TMUX_COMMANDS[sub];
    if (!handler)
      printError(`unknown tmux subcommand "${sub}" -- use: ssh, list`);
    return handler(flags);
  },

  // Computer GUI automation (direct top-level commands)
  screenshot: () => COMPUTER_COMMANDS.screenshot(flags),
  click: () => COMPUTER_COMMANDS.click(flags),
  move: () => COMPUTER_COMMANDS.move(flags),
  mousedown: () => COMPUTER_COMMANDS.mousedown(flags),
  mouseup: () => COMPUTER_COMMANDS.mouseup(flags),
  type: () => COMPUTER_COMMANDS.type(flags),
  key: () => COMPUTER_COMMANDS.key(flags),
  scroll: () => COMPUTER_COMMANDS.scroll(flags),
  drag: () => COMPUTER_COMMANDS.drag(flags),
  python: () => COMPUTER_COMMANDS.python(flags),

  // Activity history
  history: () => cmdHistory(flags),

  // Snapshots / Time travel
  "snapshot-create": () => cmdSnapshotCreate(flags),
  "snapshot-list": () => cmdSnapshotList(flags),
  "snapshot-restore": () => cmdSnapshotRestore(flags),

  // PC Cron & Task Schedules
  schedule: () => {
    const sub = flags._args[0] || "";
    const handler = SCHEDULE_COMMANDS[sub];
    if (!handler) {
      printError(
        `unknown schedule subcommand "${sub}" -- use: create, list, run, logs, enable, pause, delete`,
      );
    }
    return handler(flags);
  },

  // Multi-agent IAM & Invites
  "invite-create": () => cmdInviteCreate(flags),
  "invite-accept": () => cmdInviteAccept(flags),
  "invite-revoke": () => cmdInviteRevoke(flags),
  "access-list": () => cmdAccessList(flags),
  "access-grant": () => cmdAccessGrant(flags),
  "access-revoke": () => cmdAccessRevoke(flags),

  // Shared folders
  "share-create": () => cmdShareCreate(flags),
  "share-list": () => cmdShareList(),
  "share-attach": () => cmdShareAttach(flags),
  "share-detach": () => cmdShareDetach(flags),
  "share-delete": () => cmdShareDelete(flags),

  // Advisory resource locks
  "lock-acquire": () => cmdLockAcquire(flags),
  "lock-release": () => cmdLockRelease(flags),
};

if (!command || command === "-h") {
  printHelp();
  process.exit(0);
}

if (command === "--help") {
  const topic = flags._args.join(" ").trim();
  if (!topic) { printHelp(); process.exit(0); }
  printCommandHelp(topic);
  process.exit(0);
}

if (command === "--help-search") {
  const keyword = flags._args[0];
  if (!keyword) printError("--help-search requires a keyword");
  helpSearch(keyword);
  process.exit(0);
}

const handler = COMMANDS[command];
if (!handler) {
  printError(`unknown command "${command}" — run a2compute --help`);
}

// Guard: require configuration for all commands that talk to the API.
// "config" sets the URL/name; "app"/"logs" manage local services without needing it.
if (command !== "config" && command !== "app" && command !== "logs" && command !== "login") {
  ensureConfigured();
  if (command !== "invite-accept" && command !== "logout" && command !== "whoami" && command !== "apikey") {
    ensureNamed();
  }
}

handler().catch((err) => {
  printError(err.message || "Command failed");
});
