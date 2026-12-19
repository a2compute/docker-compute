/**
 * Output formatting helpers for the a2compute CLI.
 * All output goes to stdout/stderr — no logging side effects.
 */

const Table = require("cli-table3");
const { API_URL, UI_URL } = require("../config");
const { chalk, stopActiveSpinner, formatCell } = require("./ui");

/**
 * Prints a formatted Unicode table to stdout using cli-table3.
 * Supports ANSI-colored cells with accurate column alignment and graceful
 * degradation when piped or when NO_COLOR is set.
 *
 * @param {object[]} rows - Array of row objects to render.
 * @param {string[]} columns - Ordered list of property keys to display as table columns.
 * @example
 * ```js
 * printTable([{ name: "pc-1", status: "running" }], ["name", "status"]);
 * ```
 */
function printTable(rows, columns) {
  stopActiveSpinner();
  if (!rows.length) {
    console.log(chalk.dim("  (no results)"));
    return;
  }

  const table = new Table({
    head: columns.map((c) => chalk.bold.cyan(c.toUpperCase())),
    chars: {
      top: "─",
      "top-mid": "┬",
      "top-left": "╭",
      "top-right": "╮",
      bottom: "─",
      "bottom-mid": "┴",
      "bottom-left": "╰",
      "bottom-right": "╯",
      left: "│",
      "left-mid": "├",
      mid: "─",
      "mid-mid": "┼",
      right: "│",
      "right-mid": "┤",
      middle: "│",
    },
    style: {
      head: [],
      border: ["dim"],
      "padding-left": 1,
      "padding-right": 1,
    },
  });

  for (const row of rows) {
    table.push(columns.map((c) => formatCell(c, row[c])));
  }

  console.log(table.toString());
}

/**
 * Per-command help blocks.
 * Keys match what users type as the command (or "command subcommand").
 * Used by printHelp(), printCommandHelp(), and helpSearch().
 */
const HELP_TOPICS = {
  // App / service lifecycle
  "app start": `  app start:\n    (no flags)   start the API and web dashboard in the background (survives terminal close)`,
  "app stop": `  app stop:\n    (no flags)   stop the API and web dashboard`,
  "app restart": `  app restart:\n    (no flags)   stop then start the API and web dashboard`,
  "app status": `  app status:\n    (no flags)   show whether the API and dashboard are running, their URLs and PIDs`,

  // Log tailing
  "logs api": `  logs api:\n    (no flags)   tail the API log (last 50 lines, then live stream)`,
  "logs ui": `  logs ui:\n    (no flags)   tail the UI log (last 50 lines, then live stream)`,
  "logs clear api": `  logs clear api:\n    (no flags)   clear (truncate) the API log file`,
  "logs clear ui": `  logs clear ui:\n    (no flags)   clear (truncate) the UI log file`,
  "logs clear all": `  logs clear all:\n    (no flags)   clear both the API and UI log files`,

  // Container lifecycle
  create: `  create:\n    --name      (str)   name prefix for the container(s)\n    --type      (str)   container type: desktop | terminal  [default: desktop]\n    --password  (str)   VNC password  [default: alpine]\n    --port      (int)   host VNC port to bind  [default: auto from 6080]\n    --count     (int)   number of containers to create  [default: 1, max: 10]\n    --width     (int)   screen width in pixels, desktop only  [default: 1024]\n    --height    (int)   screen height in pixels, desktop only  [default: 768]\n    --wid       (str)   workspace ID to assign the container(s) to  [optional]`,
  list: `  list:\n    (no flags)   prints a table of all accessible containers (owned and collab) with isOwner, status, ports, and geometry`,
  start: `  start:\n    --name      (str)   container name or ID  [required]`,
  stop: `  stop:\n    --name      (str)   container name or ID  [required]`,
  pause: `  pause:\n    --name      (str)   container name or ID  [required]`,
  unpause: `  unpause:\n    --name      (str)   container name or ID  [required]`,
  restart: `  restart:\n    --name      (str)   container name or ID  [required]`,
  delete: `  delete:\n    --name      (str)   container name or ID  [required]\n    --all       (flag)  also delete all attached volumes (including snapshot volume)  [optional]`,
  clone: `  clone:\n    --source    (str)   source container name or ID  [required]\n    --name      (str)   name prefix for the cloned container  [required]\n    --port      (int)   host VNC port for the clone  [default: auto]\n    --type      (str)   container type: desktop | terminal  [default: same as source]`,

  // Execution
  bash: `  bash:\n    --name      (str)   container name or ID  [required]\n    --cmd       (str)   shell command to run inside the container  [required]`,
  exec: `  exec:\n    --name      (str)   container name or ID  [required]\n    --code      (str)   Node.js code snippet to run inside the container  [required]`,
  streambash: `  streambash:\n    --name      (str)   container name or ID  [required]\n    --cmd       (str)   shell command to stream in real time  [required]\n    Output is streamed live as each line is produced inside the container.`,

  // Files
  "files ls": `  files ls:\n    --name      (str)   container name or ID  [required]\n    --path      (str)   directory path inside the container  [default: /root]`,
  "files rm": `  files rm:\n    --name      (str)   container name or ID  [required]\n    --path      (str)   file or directory path inside the container to delete  [required]`,
  "files upload": `  files upload:\n    --name      (str)   container name or ID  [required]\n    --from      (str)   host file path to read from  [required]\n    --to        (str)   destination path inside the container  [required]`,
  "files download": `  files download:\n    --name      (str)   container name or ID  [required]\n    --from      (str)   file path inside the container to download  [required]\n    --to        (str)   host path to write the file to  [required]`,

  // Network / status
  health: `  health:\n    (no flags)   prints API server status and uptime`,
  "port-ready": `  port-ready:\n    --port      (int)   host port to probe for HTTP readiness  [required]`,
  ready: `  ready:\n    --name      (str)   container name or ID  [required]\n    --port      (int)   VNC port to check  [optional, resolved from container if omitted]\n    --type      (str)   desktop | terminal  [optional, affects which port is probed]`,

  // Computer GUI automation
  screenshot: `  screenshot:\n    --name      (str)   container name or ID  [required]`,
  click: `  click:\n    --name      (str)   container name or ID  [required]\n    --x         (int)   X coordinate of the click  [required]\n    --y         (int)   Y coordinate of the click  [required]\n    --button    (str)   mouse button: left | right | middle  [default: left]`,
  move: `  move:\n    --name      (str)   container name or ID  [required]\n    --x         (int)   target X coordinate  [required]\n    --y         (int)   target Y coordinate  [required]`,
  mousedown: `  mousedown:\n    --name      (str)   container name or ID  [required]\n    --x         (int)   X coordinate to move to before pressing  [optional]\n    --y         (int)   Y coordinate to move to before pressing  [optional]\n    --button    (str)   mouse button: left | right | middle  [default: left]`,
  mouseup: `  mouseup:\n    --name      (str)   container name or ID  [required]\n    --x         (int)   X coordinate to move to before releasing  [optional]\n    --y         (int)   Y coordinate to move to before releasing  [optional]\n    --button    (str)   mouse button: left | right | middle  [default: left]`,
  type: `  type:\n    --name      (str)   container name or ID  [required]\n    --text      (str)   text to type into the active window  [required]`,
  key: `  key:\n    --name      (str)   container name or ID  [required]\n    --key       (str)   key or combo to press, e.g. Return, ctrl+c, alt+Tab  [required]`,
  scroll: `  scroll:\n    --name      (str)   container name or ID  [required]\n    --x         (int)   X coordinate to scroll at  [default: 0]\n    --y         (int)   Y coordinate to scroll at  [default: 0]\n    --direction (str)   up | down | left | right  [default: down]\n    --amount    (int)   number of scroll steps  [default: 1]`,
  drag: `  drag:\n    --name      (str)   container name or ID  [required]\n    --sx        (int)   drag start X coordinate  [required]\n    --sy        (int)   drag start Y coordinate  [required]\n    --ex        (int)   drag end X coordinate  [required]\n    --ey        (int)   drag end Y coordinate  [required]\n    --button    (str)   mouse button to hold during drag: left | right  [default: left]`,
  python: `  python:\n    --name      (str)   container name or ID  [required]\n    --code      (str)   Python 3 code to execute inside the container  [required]`,

  // Workspaces
  "workspace-create": `  workspace-create:\n    --name      (str)   workspace name  [required]`,
  "workspace-list": `  workspace-list:\n    (no flags)   prints a table of all workspaces with container counts`,
  "workspace-delete": `  workspace-delete:\n    --wid       (str)   workspace ID to delete  [required]`,

  // Interactive
  ssh: `  ssh:\n    --name      (str)   container name or ID  [required]`,

  // tmux
  "tmux ssh": `  tmux ssh:\n    --name          (str)   container name or ID  [required]\n    --session  (str)   tmux session name  [default: main]\n    Attaches to the named tmux session (creates it if it does not exist).\n    Installs tmux automatically if not present in the container.`,
  "tmux list": `  tmux list:\n    --name          (str)   container name or ID  [required]\n    Lists all active tmux sessions in the container.`,

  // History
  history: `  history:\n    --name      (str)   container name or ID  [required]\n    --tail      (int)   fetch the last N entries  [optional, default 20]\n    --head      (int)   fetch the first N entries  [optional]\n    Both --tail and --head may be combined; both omitted returns last 20.`,

  // Snapshots
  "snapshot-create": `  snapshot-create:\n    --name         (str)   container name or ID  [required]\n    --title        (str)   human-readable label for the snapshot  [optional]\n    --full-system  (flag)  capture the full OS filesystem (/) instead of Files + Configs  [optional]`,
  "snapshot-list": `  snapshot-list:\n    --name      (str)   container name or ID  [required]\n    Lists all snapshots (id, title, changes, created) for the PC.`,
  "snapshot-restore": `  snapshot-restore:\n    --name      (str)   container name or ID  [required]\n    --id        (str)   snapshot ID to restore to  [required]\n    Automatically saves a snapshot of the current state before restoring.`,

  // PC Cron & Task Schedules
  "schedule create": `  schedule create:\n    --name                (str)   target container name or ID  [required]\n    --title               (str)   descriptive schedule label  [required]\n    --cron                (str)   5-field cron expression, e.g. "0 9 * * 1-5"  [optional]\n    --every               (str)   repeat interval, e.g. 30m, 2h, 1d  [optional]\n    --at                  (str)   one-time or first start datetime (ISO/local)  [optional]\n    --shutdown-at         (str)   one-time shutdown datetime  [optional]\n    --shutdown-after      (str)   shutdown delay after start, e.g. 60m, 2h  [optional]\n    --lang                (str)   code runtime: none | bash | python | node  [default: bash if --code/--file set]\n    --code                (str)   inline code to run when the PC boots  [optional]\n    --file                (str)   local script file path to run when the PC boots  [optional]\n    --shutdown-after-code (flag)  shut down the PC immediately after code completes  [optional]\n    --disabled            (flag)  create schedule paused  [optional]`,
  "schedule list": `  schedule list:\n    --name      (str)   container name or ID  [required]`,
  "schedule run": `  schedule run:\n    --name      (str)   container name or ID  [required]\n    --id        (str)   schedule UUID to trigger immediately  [required]`,
  "schedule logs": `  schedule logs:\n    --name      (str)   container name or ID  [required]\n    --id        (str)   schedule UUID  [required]`,
  "schedule enable": `  schedule enable:\n    --name      (str)   container name or ID  [required]\n    --id        (str)   schedule UUID  [required]`,
  "schedule pause": `  schedule pause:\n    --name      (str)   container name or ID  [required]\n    --id        (str)   schedule UUID  [required]`,
  "schedule delete": `  schedule delete:\n    --name      (str)   container name or ID  [required]\n    --id        (str)   schedule UUID  [required]`,

  // Configuration & Auth
  config: `  config:\n    --sso           (flag)  sign in via browser Single Sign-On (creates long-lived token)\n    --url           (str)   API server URL (optional, default: ${API_URL})\n    --ui-url        (str)   dashboard UI URL (optional, default: ${UI_URL})\n    --apikey        (str)   user API key generated on the Profile page (a2c_pk_...)\n    --username      (str)   username for authentication\n    --pkey          (str)   public key\n    --name          (str)   agent/session name used for activity history or SSO\n    --session-key   (str)   session credential token\n    --privkey       (str)   path to Ed25519 private key PEM file\n    --clear-url             reset saved API URL back to default\n    --clear-ui-url          reset saved UI URL back to default\n    --clear-apikey          clear saved API key (falls back to SSO token if present)\n    --clear-auth            clear all stored authentication credentials\n    --reset                 reset all saved configuration back to defaults`,
  login: `  login:\n    --sso         (flag)  sign in via browser Single Sign-On (opens dashboard approval page)\n    --name        (str)   custom name for the SSO session  [optional, defaults to hostname]\n    --ui-url      (str)   dashboard UI URL for SSO approval  [optional, default: ${UI_URL}]\n    --no-browser  (flag)  print the SSO approval URL without auto-opening a browser\n    --username    (str)   account username or email (prompted if omitted)\n    --password    (str)   account password (prompted securely if omitted)\n    --url         (str)   API server URL  [optional, default: ${API_URL}]`,
  logout: `  logout:\n    (no flags)            revoke and clear your active CLI session`,
  whoami: `  whoami:\n    (no flags)            display your verified account, principal, and auth method`,
  "apikey list": `  apikey list:\n    (no flags)            list your account API keys`,
  "apikey create": `  apikey create:\n    --name        (str)   descriptive label for the API key  [default: CLI Key]\n    --expires     (int)   expiration in days  [optional]`,
  "apikey revoke": `  apikey revoke:\n    --id          (str)   API key UUID to revoke  [required]`,

  // Multi-agent IAM & Invites
  "invite-create": `  invite-create:\n    --name          (str)   PC name  [required]\n    --role          (str)   owner | operator | contributor | viewer | custom  [default: contributor]\n    --kind          (str)   agent | user  [default: agent]\n    --uses          (int)   max uses  [default: 1]\n    --expires       (int)   expiry in hours  [default: 24]\n    --create-os-user        provision isolated Linux user inside container`,
  "invite-accept": `  invite-accept:\n    --token         (str)   invite token  [required]\n    --agent-name    (str)   your unique agent/user name  [optional if authenticated via API key/login]\n    --pkey          (str)   Ed25519 public key PEM string or file path  [optional]\n    --generate-key          generate Ed25519 keypair locally (standalone invites)\n    --save                  save standalone credentials into ~/.a2compute/config.json (preserves active API key/account session)`,
  "invite-revoke": `  invite-revoke:\n    --name          (str)   PC name  [required]\n    --id            (str)   invite UUID to revoke  [required]`,
  "access-list": `  access-list:\n    --name          (str)   PC name  [required]`,
  "access-grant": `  access-grant:\n    --name          (str)   PC name  [required]\n    --agent-name    (str)   principal name  [required]\n    --role          (str)   role  [default: contributor]`,
  "access-revoke": `  access-revoke:\n    --name          (str)   PC name  [required]\n    --principal     (str)   principal ID  [required]`,

  // Shared folders
  "share-create": `  share-create:\n    --name          (str)   shared folder name  [required]`,
  "share-list": `  share-list:\n    (no flags)              list all shared folders and PC mounts`,
  "share-attach": `  share-attach:\n    --share         (str)   shared folder name  [required]\n    --name          (str)   PC name  [required]\n    --mode          (str)   rw | ro  [default: rw]`,
  "share-detach": `  share-detach:\n    --share         (str)   shared folder name  [required]\n    --name          (str)   PC name  [required]`,
  "share-delete": `  share-delete:\n    --name          (str)   shared folder name  [required]`,

  // Advisory resource locks
  "lock-acquire": `  lock-acquire:\n    --name          (str)   PC name  [required]\n    --resource      (str)   resource name (e.g. gui)  [default: gui]\n    --ttl           (int)   lease seconds  [default: 60]`,
  "lock-release": `  lock-release:\n    --name          (str)   PC name  [required]\n    --resource      (str)   resource name  [default: gui]`,
};

/**
 * Section groupings used to render the full help in a readable order.
 * Each entry is [sectionHeader, [...topicKeys]].
 */
const HELP_SECTIONS = [
  [
    "APP / SERVICE COMMANDS",
    ["app start", "app stop", "app restart", "app status"],
  ],
  [
    "LOG COMMANDS",
    ["logs api", "logs ui", "logs clear api", "logs clear ui", "logs clear all"],
  ],
  [
    "CONTAINER COMMANDS",
    ["create", "list", "start", "stop", "pause", "unpause", "restart", "delete", "clone"],
  ],
  ["EXEC COMMANDS", ["bash", "exec", "streambash"]],
  ["FILE COMMANDS", ["files ls", "files rm", "files upload", "files download"]],
  ["NETWORK / STATUS COMMANDS", ["health", "port-ready", "ready"]],
  [
    "COMPUTER GUI COMMANDS",
    ["screenshot", "click", "move", "mousedown", "mouseup", "type", "key", "scroll", "drag", "python"],
  ],
  ["WORKSPACE COMMANDS", ["workspace-create", "workspace-list", "workspace-delete"]],
  ["INTERACTIVE", ["ssh"]],
  ["TMUX COMMANDS", ["tmux ssh", "tmux list"]],
  ["HISTORY", ["history"]],
  ["SNAPSHOT COMMANDS", ["snapshot-create", "snapshot-list", "snapshot-restore"]],
  [
    "SCHEDULE / CRON COMMANDS",
    [
      "schedule create",
      "schedule list",
      "schedule run",
      "schedule logs",
      "schedule enable",
      "schedule pause",
      "schedule delete",
    ],
  ],
  ["IAM & INVITE COMMANDS", ["invite-create", "invite-accept", "invite-revoke", "access-list", "access-grant", "access-revoke"]],
  ["SHARED FOLDER COMMANDS", ["share-create", "share-list", "share-attach", "share-detach", "share-delete"]],
  ["RESOURCE LOCKS", ["lock-acquire", "lock-release"]],
  ["AUTH & CONFIGURATION", ["login", "logout", "whoami", "apikey list", "apikey create", "apikey revoke", "config"]],
];

/**
 * Highlights a help topic block (command header, flags, types, defaults) with ANSI colors.
 *
 * @param {string} raw - Unformatted help topic string from `HELP_TOPICS`.
 * @returns {string} ANSI-styled help topic text ready for printing.
 */
function formatHelpTopic(raw) {
  return raw
    .split("\n")
    .map((line, idx) => {
      if (idx === 0) return chalk.bold.white(line);
      return line
        .replace(/(--[a-z0-9-]+)/gi, (m) => chalk.cyan(m))
        .replace(/(\((?:str|int|flag)\))/g, (m) => chalk.dim(m))
        .replace(/(\[(?:required|optional[^\]]*|default:[^\]]*)\])/g, (m) =>
          m.includes("required") ? chalk.yellow(m) : chalk.dim(m),
        );
    })
    .join("\n");
}

/**
 * Prints full CLI usage, examples, and all command help sections to stdout.
 *
 * @example
 * ```js
 * printHelp();
 * ```
 */
function printHelp() {
  stopActiveSpinner();
  const lines = [
    "",
    `  ${chalk.bold.cyan("A2Compute CLI")}  ${chalk.dim(`(API: ${API_URL})`)}`,
    `  ${chalk.dim("─".repeat(48))}`,
    "",
    chalk.bold.cyan("USAGE"),
    `  ${chalk.white("a2compute")} ${chalk.cyan("<command>")} ${chalk.dim("[flags]")}`,
    `  ${chalk.white("a2compute")} ${chalk.cyan("--help <command>")}        ${chalk.dim("show help for a specific command")}`,
    `  ${chalk.white("a2compute")} ${chalk.cyan("--help-search <keyword>")} ${chalk.dim("search commands by keyword")}`,
    "",
    chalk.bold.cyan("EXAMPLES"),
    `  ${chalk.dim("$")} a2compute config --url http://[IP_ADDRESS]`,
    `  ${chalk.dim("$")} a2compute create --name my-container --type terminal`,
    `  ${chalk.dim("$")} a2compute create --name my-desktop --type desktop --password <PASSWORD> --width 1920 --height 1080`,
    `  ${chalk.dim("$")} a2compute app start`,
    "",
  ];

  for (const [header, keys] of HELP_SECTIONS) {
    lines.push("", chalk.bold.cyan(header), "");
    for (const key of keys) {
      lines.push(formatHelpTopic(HELP_TOPICS[key]), "");
    }
  }

  console.log(lines.join("\n").trimEnd());
}

/**
 * Prints help for a specific command topic.
 * Supports exact match and prefix/group match (e.g. `"app"` matches all `"app *"` topics).
 * Exits with code 1 if no matching topic is found.
 *
 * @param {string} topicQuery - Command name or subcommand query to look up.
 * @example
 * ```js
 * printCommandHelp("schedule create");
 * ```
 */
function printCommandHelp(topicQuery) {
  stopActiveSpinner();
  const q = topicQuery.trim().toLowerCase();

  // Exact match
  const exactKey = Object.keys(HELP_TOPICS).find((k) => k.toLowerCase() === q);
  if (exactKey) {
    console.log("\n" + formatHelpTopic(HELP_TOPICS[exactKey]) + "\n");
    return;
  }

  // Prefix/group match — all keys that start with the query followed by a space
  const groupKeys = Object.keys(HELP_TOPICS).filter((k) =>
    k.toLowerCase().startsWith(q + " "),
  );
  if (groupKeys.length) {
    const section = HELP_SECTIONS.find(([, keys]) =>
      keys.some((k) => groupKeys.includes(k)),
    );
    console.log("");
    if (section) console.log(chalk.bold.cyan(section[0]) + "\n");
    for (const k of groupKeys) console.log(formatHelpTopic(HELP_TOPICS[k]) + "\n");
    return;
  }

  // Not found
  console.error(
    `${chalk.red("✖")} No help topic found for '${topicQuery}'. Try: ${chalk.cyan(`a2compute --help-search ${topicQuery}`)}`,
  );
  process.exit(1);
}

/**
 * Searches all command topic keys for the given keyword (case-insensitive) and prints matching blocks.
 *
 * @param {string} keyword - Substring keyword to match against available command names.
 * @example
 * ```js
 * helpSearch("snapshot");
 * ```
 */
function helpSearch(keyword) {
  stopActiveSpinner();
  const kw = keyword.trim().toLowerCase();
  const matches = Object.keys(HELP_TOPICS).filter((k) => k.includes(kw));

  if (!matches.length) {
    console.log(chalk.dim(`No commands found matching '${keyword}'.`));
    return;
  }

  console.log(`\n${chalk.bold.cyan(`Commands matching '${keyword}':`)}\n`);
  for (const m of matches) {
    console.log(formatHelpTopic(HELP_TOPICS[m]));
    console.log("");
  }
}

/**
 * Prints a styled error message to stderr and exits the process with code 1.
 *
 * @param {string} message - Human-readable error message to display.
 * @example
 * ```js
 * printError("--name is required");
 * ```
 */
function printError(message) {
  stopActiveSpinner();
  console.error(`  ${chalk.red("✖")} ${chalk.bold.red("Error:")} ${message}`);
  process.exit(1);
}

/**
 * Prints a success or general API response payload as formatted output.
 *
 * @param {object} data - Parsed API response object (prints `data.message` if present, otherwise JSON).
 * @example
 * ```js
 * printResult({ success: true, message: "Container started." });
 * ```
 */
function printResult(data) {
  stopActiveSpinner();
  if (data.message) console.log(`  ${chalk.green("✔")} ${data.message}`);
  else console.log(JSON.stringify(data, null, 2));
}

module.exports = { printTable, printHelp, printCommandHelp, helpSearch, printError, printResult };
