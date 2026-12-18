/**
 * Data-driven documentation engine for A2Compute (`/docs`).
 *
 * Reads navigation & metadata from `ui/src/content/docs/manifest.json` and loads
 * every `.md` file from `ui/src/content/docs/` via Vite's `import.meta.glob`.
 * Nothing is hardcoded in Vue templates — editing or adding documentation is done
 * purely in `manifest.json` and `.md` files.
 *
 * Supported Markdown extensions (Mintlify / docs.orgo.ai style):
 *   - Standard Markdown (headings, paragraphs, lists, GFM tables, blockquotes, links, hr)
 *   - Fenced code blocks with optional filename/title (```bash title="terminal") + syntax highlight
 *   - Callouts:     :::note / :::tip / :::info / :::warning / :::caution [Optional Title] ... :::
 *   - Card grids:   :::cards [cols="2"] ... ::card{title="..." description="..." href="..." icon="..."} ... :::
 *   - Stepper:      :::steps ... ::step{title="..."} ... :::
 *   - Code tabs:    :::tabs ... ::tab{label="CLI"} ... :::
 *   - API Endpoint: :::endpoint{method="POST" path="/api/..." auth="API Key"} ... :::
 *   - API Params:   :::param{name="x" type="integer" required="true" default="0"} ... :::
 *   - Widgets:      :::widget{name="system-schematic"} ... ::: (mounted as interactive Vue components)
 */

import manifest from "../../content/docs/manifest.json";

const rawMarkdownFiles = import.meta.glob("../../content/docs/**/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

// Normalize glob keys to paths relative to `content/docs/`, e.g. "getting-started/quickstart.md"
const markdownByPath = {};
for (const [fullPath, raw] of Object.entries(rawMarkdownFiles)) {
  const marker = "/content/docs/";
  const idx = fullPath.lastIndexOf(marker);
  const rel = idx !== -1 ? fullPath.slice(idx + marker.length) : fullPath;
  markdownByPath[rel] = typeof raw === "string" ? raw : "";
}

// --- Utilities ---

/**
 * Converts arbitrary heading text into a lowercase URL-safe anchor slug.
 *
 * @param {string} text - Raw heading or label string.
 * @returns {string} Hyphen-separated alphanumeric slug.
 * @example
 * ```js
 * slugify("Getting Started (`CLI`)"); // "getting-started-cli"
 * ```
 */
export function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[`*_~[\]()]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

/**
 * Escapes HTML special characters (`&`, `<`, `>`, `"`, `'`) to prevent markup injection.
 *
 * @param {string} str - Untrusted or raw text string.
 * @returns {string} HTML-escaped string safe for interpolation into HTML elements and attributes.
 */
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Parses key-value directive attributes (e.g. `title="Hello" cols="2"`) into a plain object.
 *
 * @param {string} attrStr - Attribute substring extracted from a code fence or directive header.
 * @returns {Record<string, string>} Map of attribute names to unquoted string values.
 */
function parseAttrs(attrStr) {
  const attrs = {};
  if (!attrStr) return attrs;
  const re = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s}]+))/g;
  let m;
  while ((m = re.exec(attrStr)) !== null) {
    attrs[m[1]] = m[2] ?? m[3] ?? m[4] ?? "";
  }
  return attrs;
}

/**
 * Strips optional YAML frontmatter (`---\nkey: val\n---`) from a Markdown file
 * and parses single-line `key: value` metadata entries.
 *
 * @param {string} raw - Raw Markdown file contents.
 * @returns {{ data: Record<string, string>, body: string }} Parsed frontmatter key-value map and remaining Markdown body.
 * @example
 * ```js
 * const { data, body } = parseFrontmatter("---\ntitle: Intro\n---\nHello");
 * ```
 */
export function parseFrontmatter(raw) {
  const text = String(raw || "").replace(/\r\n/g, "\n");
  if (!text.startsWith("---\n")) {
    return { data: {}, body: text };
  }
  const endIdx = text.indexOf("\n---\n", 4);
  if (endIdx === -1) {
    return { data: {}, body: text };
  }
  const fmBlock = text.slice(4, endIdx);
  const body = text.slice(endIdx + 5);
  const data = {};
  for (const line of fmBlock.split("\n")) {
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim();
    let val = line.slice(colon + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key) data[key] = val;
  }
  return { data, body };
}

// --- Lightweight Syntax Highlighter ---

/**
 * Applies lightweight regex-based syntax highlighting for JSON, shell, JS/TS, and Python code blocks.
 *
 * @param {string} code - Unescaped source code content.
 * @param {string} lang - Language identifier from the fenced code block header.
 * @returns {string} HTML string with `<span class="tok-*">` syntax highlighting tokens.
 */
function highlightCode(code, lang) {
  const l = String(lang || "").toLowerCase();
  const escaped = escapeHtml(code);

  if (l === "json") {
    return escaped.replace(
      /(&quot;(?:\\u[\da-fA-F]{4}|\\[^u]|[^\\&]|&(?!quot;))*&quot;(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
      (match) => {
        if (match.startsWith("&quot;")) {
          if (match.endsWith(":")) {
            return `<span class="tok-key">${match.slice(0, -1)}</span>:`;
          }
          return `<span class="tok-str">${match}</span>`;
        }
        if (/^(true|false|null)$/.test(match)) {
          return `<span class="tok-kw">${match}</span>`;
        }
        return `<span class="tok-num">${match}</span>`;
      },
    );
  }

  if (l === "bash" || l === "sh" || l === "shell" || l === "zsh" || l === "curl") {
    return escaped
      .split("\n")
      .map((line) => {
        if (/^\s*#/.test(line)) {
          return `<span class="tok-cm">${line}</span>`;
        }
        // Highlight inline trailing comments safely only when preceded by space
        const cmIdx = line.indexOf(" # ");
        const mainPart = cmIdx !== -1 ? line.slice(0, cmIdx) : line;
        const cmPart = cmIdx !== -1 ? `<span class="tok-cm">${line.slice(cmIdx)}</span>` : "";

        const colored = mainPart
          .replace(/^(\s*)(a2compute|curl|npm|npx|git|docker|cd|export|ssh)\b/, '$1<span class="tok-cmd">$2</span>')
          .replace(/(\s)(--?[a-zA-Z0-9_-]+)/g, '$1<span class="tok-flag">$2</span>')
          .replace(/(&quot;[^&]*?&quot;|&#39;[^&]*?&#39;)/g, '<span class="tok-str">$1</span>')
          .replace(/(\$[A-Z0-9_]+|\$\{[^}]+\})/g, '<span class="tok-var">$1</span>');
        return colored + cmPart;
      })
      .join("\n");
  }

  if (["js", "javascript", "ts", "typescript", "py", "python"].includes(l)) {
    const isPy = l === "py" || l === "python";
    const kwRe = isPy
      ? /\b(import|from|def|class|return|async|await|if|elif|else|for|in|while|try|except|with|as|True|False|None|and|or|not)\b/g
      : /\b(import|export|from|const|let|var|function|return|async|await|if|else|for|of|in|while|try|catch|new|true|false|null|undefined|type|interface)\b/g;

    return escaped
      .split("\n")
      .map((line) => {
        const cmRe = isPy ? /^(\s*)(#.*)$/ : /^(\s*)(\/\/.*)$/;
        if (cmRe.test(line)) {
          return line.replace(cmRe, '$1<span class="tok-cm">$2</span>');
        }
        // Tokenize strings first so keywords inside strings are not touched
        const tokens = [];
        const withoutStr = line.replace(
          /(&quot;[^&]*?&quot;|&#39;[^&]*?&#39;|`[^`]*?`)/g,
          (m) => {
            const idx = tokens.push(`<span class="tok-str">${m}</span>`) - 1;
            return `__TOK_${idx}__`;
          },
        );
        const withKw = withoutStr
          .replace(kwRe, '<span class="tok-kw">$1</span>')
          .replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
        return withKw.replace(/__TOK_(\d+)__/g, (_, i) => tokens[Number(i)]);
      })
      .join("\n");
  }

  return escaped;
}

// --- Inline Markdown Formatter ---

/**
 * Formats inline Markdown syntax (code spans, links, bold, italic, and strikethrough) into HTML.
 *
 * @param {string} text - Single line or paragraph of inline Markdown text.
 * @returns {string} Rendered inline HTML string.
 */
function formatInline(text) {
  const codeSpans = [];
  let s = String(text || "").replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeSpans.push(`<code class="doc-inline-code">${escapeHtml(code)}</code>`) - 1;
    return `\u0000CODE${idx}\u0000`;
  });

  s = escapeHtml(s);

  // Links: [label](url)
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    const isInternal = url.startsWith("/") || url.startsWith("#");
    const dataAttr = isInternal ? ` data-doc-link="${url}"` : ` target="_blank" rel="noopener noreferrer"`;
    return `<a href="${url}" class="doc-link"${dataAttr}>${label}</a>`;
  });

  // Bold, italic, strikethrough
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  s = s.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "<em>$1</em>");
  s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>");

  // Restore inline code spans
  // eslint-disable-next-line no-control-regex
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codeSpans[Number(i)]);
  return s;
}

// --- Code Block Renderer ---

let blockUid = 0;

/**
 * Renders a fenced code block with language badge, optional title, copy button, and syntax highlighting.
 *
 * @param {string} code - Raw code block text.
 * @param {string} metaLine - Info string following the opening triple backticks (e.g. `bash title="terminal"`).
 * @returns {string} Rendered `.doc-codeblock` HTML markup.
 */
function renderCodeBlock(code, metaLine) {
  const parts = String(metaLine || "").trim().split(/\s+/);
  const lang = (parts[0] || "text").toLowerCase();
  const attrStr = parts.slice(1).join(" ");
  const attrs = parseAttrs(attrStr);
  const title = attrs.title || attrs.filename || "";
  const id = `code-${++blockUid}`;
  const trimmed = code.replace(/\n$/, "");
  const encodedRaw = encodeURIComponent(trimmed);
  const highlighted = highlightCode(trimmed, lang);

  return `
<div class="doc-codeblock" data-code-id="${id}">
  <div class="doc-codeblock-head">
    <div class="doc-codeblock-meta">
      <span class="doc-codeblock-lang">${escapeHtml(title || lang)}</span>
      ${title && lang ? `<span class="doc-codeblock-badge">${escapeHtml(lang)}</span>` : ""}
    </div>
    <button type="button" class="doc-copy-btn" data-copy-code="${encodedRaw}" title="Copy code">
      <span class="doc-copy-label">Copy</span>
    </button>
  </div>
  <pre class="doc-pre"><code class="language-${escapeHtml(lang)}">${highlighted}</code></pre>
</div>`.trim();
}

// --- Block Markdown + Mintlify Directive Parser ---

/**
 * Recursively compiles block-level Markdown and Mintlify-style directives
 * (`:::note`, `:::cards`, `:::steps`, `:::tabs`, `:::endpoint`, `:::param`, `:::widget`)
 * into HTML while optionally collecting H2/H3 table-of-contents entries.
 *
 * @param {string} markdown - Markdown source text to compile.
 * @param {Array<{ id: string, level: number, text: string }>|null} tocOut - Optional array mutated in-place with extracted H2/H3 headings.
 * @param {number} [depth=0] - Current recursion depth for nested directives.
 * @returns {string} Compiled HTML markup for all blocks.
 */
function renderMarkdownBlocks(markdown, tocOut, depth = 0) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;

  const nextUid = () => ++blockUid;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (!line.trim()) {
      i++;
      continue;
    }

    // 1. Fenced code block ```lang
    const fenceMatch = line.match(/^```(.*)$/);
    if (fenceMatch) {
      const meta = fenceMatch[1];
      i++;
      const buf = [];
      while (i < lines.length && !lines[i].startsWith("```")) {
        buf.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // consume closing ```
      out.push(renderCodeBlock(buf.join("\n"), meta));
      continue;
    }

    // 2. Mintlify-style container directives: :::type{attrs} or :::type Optional Title
    const dirMatch = line.match(/^:::([a-zA-Z0-9_-]+)(?:\{([^}]*)\})?(?:\s+(.*))?$/);
    if (dirMatch) {
      const dirType = dirMatch[1].toLowerCase();
      const attrs = parseAttrs(dirMatch[2] || "");
      const trailingTitle = (dirMatch[3] || "").trim();
      i++;
      const innerLines = [];
      let nested = 0;
      while (i < lines.length) {
        const cur = lines[i];
        if (/^:::[a-zA-Z0-9_-]+/.test(cur)) {
          nested++;
          innerLines.push(cur);
        } else if (cur.trim() === ":::") {
          if (nested === 0) {
            i++;
            break;
          }
          nested--;
          innerLines.push(cur);
        } else {
          innerLines.push(cur);
        }
        i++;
      }
      const innerText = innerLines.join("\n");

      // Callout boxes: note, tip, info, warning, caution
      if (["note", "tip", "info", "warning", "caution"].includes(dirType)) {
        const defaultTitles = {
          note: "Note",
          tip: "Tip",
          info: "Info",
          warning: "Warning",
          caution: "Caution",
        };
        const title = attrs.title || trailingTitle || defaultTitles[dirType];
        const innerHtml = renderMarkdownBlocks(innerText, null, depth + 1);
        out.push(
          `<div class="doc-callout doc-callout-${dirType}">
            <div class="doc-callout-title"><span class="doc-callout-dot"></span>${escapeHtml(title)}</div>
            <div class="doc-callout-body">${innerHtml}</div>
          </div>`,
        );
        continue;
      }

      // Card grid: :::cards{cols="2"} with ::card{title="..." description="..." href="..." badge="..."}
      if (dirType === "cards") {
        const cols = Number(attrs.cols || 2);
        const cardItems = [];
        for (const cl of innerLines) {
          const cm = cl.trim().match(/^::card\{([^}]*)\}$/);
          if (cm) cardItems.push(parseAttrs(cm[1]));
        }
        const cardsHtml = cardItems
          .map((c) => {
            const href = c.href || "#";
            const isInternal = href.startsWith("/") || href.startsWith("#");
            const linkAttrs = isInternal
              ? `data-doc-link="${escapeHtml(href)}"`
              : `target="_blank" rel="noopener noreferrer"`;
            const badgeHtml = c.badge
              ? `<span class="doc-card-badge">${escapeHtml(c.badge)}</span>`
              : "";
            return `<a href="${escapeHtml(href)}" class="doc-nav-card" ${linkAttrs}>
              <div class="doc-nav-card-top">
                <span class="doc-nav-card-title">${escapeHtml(c.title || "")}</span>
                ${badgeHtml}
              </div>
              <p class="doc-nav-card-desc">${escapeHtml(c.description || "")}</p>
              <span class="doc-nav-card-arrow">Explore →</span>
            </a>`;
          })
          .join("");
        out.push(`<div class="doc-cards-grid cols-${cols}">${cardsHtml}</div>`);
        continue;
      }

      // Steps: :::steps with ::step{title="..."} sections
      if (dirType === "steps") {
        const steps = [];
        let curStep = null;
        for (const sl of innerLines) {
          const sm = sl.trim().match(/^::step(?:\{([^}]*)\})?(?:\s+(.*))?$/);
          if (sm) {
            if (curStep) steps.push(curStep);
            const sAttrs = parseAttrs(sm[1] || "");
            curStep = { title: sAttrs.title || (sm[2] || "").trim(), lines: [] };
          } else if (curStep) {
            curStep.lines.push(sl);
          }
        }
        if (curStep) steps.push(curStep);

        const stepsHtml = steps
          .map((st, idx) => {
            const bodyHtml = renderMarkdownBlocks(st.lines.join("\n"), null, depth + 1);
            return `<div class="doc-step">
              <div class="doc-step-rail">
                <span class="doc-step-num">${idx + 1}</span>
                <span class="doc-step-line"></span>
              </div>
              <div class="doc-step-content">
                <h4 class="doc-step-title">${escapeHtml(st.title)}</h4>
                <div class="doc-step-body">${bodyHtml}</div>
              </div>
            </div>`;
          })
          .join("");
        out.push(`<div class="doc-steps">${stepsHtml}</div>`);
        continue;
      }

      // Tabs: :::tabs with ::tab{label="..."} panels
      if (dirType === "tabs") {
        const tabs = [];
        let curTab = null;
        for (const tl of innerLines) {
          const tm = tl.trim().match(/^::tab(?:\{([^}]*)\})?(?:\s+(.*))?$/);
          if (tm) {
            if (curTab) tabs.push(curTab);
            const tAttrs = parseAttrs(tm[1] || "");
            curTab = { label: tAttrs.label || (tm[2] || "").trim() || "Tab", lines: [] };
          } else if (curTab) {
            curTab.lines.push(tl);
          }
        }
        if (curTab) tabs.push(curTab);

        const groupId = `tabs-${nextUid()}`;
        const headers = tabs
          .map(
            (t, idx) =>
              `<button type="button" class="doc-tab-btn${idx === 0 ? " active" : ""}" data-tab-group="${groupId}" data-tab-idx="${idx}">${escapeHtml(t.label)}</button>`,
          )
          .join("");
        const panels = tabs
          .map(
            (t, idx) =>
              `<div class="doc-tab-panel${idx === 0 ? " active" : ""}" data-tab-group="${groupId}" data-tab-panel="${idx}">${renderMarkdownBlocks(t.lines.join("\n"), null, depth + 1)}</div>`,
          )
          .join("");
        out.push(
          `<div class="doc-tabs" data-tab-root="${groupId}">
            <div class="doc-tabs-bar">${headers}</div>
            <div class="doc-tabs-panels">${panels}</div>
          </div>`,
        );
        continue;
      }

      // API Endpoint Banner: :::endpoint{method="POST" path="/api/..." auth="Bearer / API Key"}
      if (dirType === "endpoint") {
        const method = (attrs.method || "GET").toUpperCase();
        const epPath = attrs.path || "/";
        const auth = attrs.auth || "";
        const methodCls = method.toLowerCase();
        const encodedPath = encodeURIComponent(epPath);
        const bodyHtml = innerText.trim() ? renderMarkdownBlocks(innerText, null, depth + 1) : "";
        out.push(
          `<div class="doc-endpoint">
            <div class="doc-endpoint-bar">
              <span class="doc-method doc-method-${methodCls}">${escapeHtml(method)}</span>
              <code class="doc-endpoint-path">${escapeHtml(epPath)}</code>
              ${auth ? `<span class="doc-endpoint-auth">${escapeHtml(auth)}</span>` : ""}
              <button type="button" class="doc-copy-btn doc-endpoint-copy" data-copy-code="${encodedPath}" title="Copy endpoint path">
                <span class="doc-copy-label">Copy</span>
              </button>
            </div>
            ${bodyHtml ? `<div class="doc-endpoint-desc">${bodyHtml}</div>` : ""}
          </div>`,
        );
        continue;
      }

      // API Parameter block: :::param{name="x" type="integer" required="true" default="0"}
      if (dirType === "param") {
        const name = attrs.name || "param";
        const type = attrs.type || "string";
        const required = attrs.required === "true";
        const defVal = attrs.default;
        const bodyHtml = renderMarkdownBlocks(innerText, null, depth + 1);
        out.push(
          `<div class="doc-param">
            <div class="doc-param-head">
              <code class="doc-param-name">${escapeHtml(name)}</code>
              <span class="doc-param-type">${escapeHtml(type)}</span>
              ${required ? `<span class="doc-param-req">required</span>` : `<span class="doc-param-opt">optional</span>`}
              ${defVal !== undefined ? `<span class="doc-param-def">default: <code>${escapeHtml(defVal)}</code></span>` : ""}
            </div>
            <div class="doc-param-body">${bodyHtml}</div>
          </div>`,
        );
        continue;
      }

      // Interactive Vue widget mount point: :::widget{name="system-schematic" ...}
      if (dirType === "widget") {
        const widgetName = attrs.name || trailingTitle || "";
        if (widgetName) {
          const encodedProps = encodeURIComponent(JSON.stringify(attrs));
          out.push(
            `<!--DOC_WIDGET:${escapeHtml(widgetName)}:${encodedProps}-->`,
          );
        }
        continue;
      }

      // Fallback: render inner markdown
      out.push(renderMarkdownBlocks(innerText, tocOut, depth + 1));
      continue;
    }

    // 3. Headings (# .. ####)
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawText = headingMatch[2].trim();
      const id = slugify(rawText);
      if (tocOut && (level === 2 || level === 3)) {
        tocOut.push({ id, level, text: rawText.replace(/`/g, "") });
      }
      out.push(
        `<h${level} id="${id}" class="doc-h${level}"><a class="doc-anchor" href="#${id}" aria-hidden="true">#</a>${formatInline(rawText)}</h${level}>`,
      );
      i++;
      continue;
    }

    // 4. Horizontal Rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      out.push(`<hr class="doc-hr" />`);
      i++;
      continue;
    }

    // 5. Blockquote
    if (/^>\s?/.test(line)) {
      const bq = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        bq.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      out.push(`<blockquote class="doc-blockquote">${renderMarkdownBlocks(bq.join("\n"), null, depth + 1)}</blockquote>`);
      continue;
    }

    // 6. GFM Table
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])
    ) {
      const parseRow = (row) =>
        row
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());

      const headers = parseRow(line);
      i += 2; // skip header + separator
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${formatInline(h)}</th>`).join("")}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${headers.map((_, ci) => `<td>${formatInline(r[ci] ?? "")}</td>`).join("")}</tr>`)
        .join("")}</tbody>`;
      out.push(`<div class="doc-table-wrap"><table class="doc-table">${thead}${tbody}</table></div>`);
      continue;
    }

    // 7. Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ""));
        i++;
      }
      out.push(`<ul class="doc-ul">${items.map((it) => `<li>${formatInline(it)}</li>`).join("")}</ul>`);
      continue;
    }

    // 8. Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
        i++;
      }
      out.push(`<ol class="doc-ol">${items.map((it) => `<li>${formatInline(it)}</li>`).join("")}</ol>`);
      continue;
    }

    // 9. Paragraph (collect until blank line or block starter)
    const para = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4}\s|```|:::|>\s?|\s*[-*+]\s+|\s*\d+\.\s+|(-{3,}|\*{3,})$)/.test(lines[i])
    ) {
      para.push(lines[i]);
      i++;
    }
    out.push(`<p class="doc-p">${formatInline(para.join(" "))}</p>`);
  }

  return out.join("\n");
}

/**
 * Strips Markdown formatting and custom directive markers to build a clean searchable plain-text index.
 *
 * @param {string} markdown - Raw Markdown body text.
 * @returns {string} Normalized single-spaced plain-text string.
 */
function toPlainText(markdown) {
  return String(markdown || "")
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/```[a-zA-Z0-9_-]*/g, " "))
    .replace(/^:::.*$/gm, " ")
    .replace(/^::[a-z]+\{([^}]*)\}/gm, (_, a) => " " + a.replace(/[a-z]+=/g, " ") + " ")
    .replace(/[#*_`>|[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Splits compiled HTML around `<!--DOC_WIDGET:name:encodedProps-->` markers
 * into ordered segments so `DocsMarkdown.vue` can interleave prose HTML and
 * interactive Vue widget components seamlessly.
 *
 * @param {string} html - Compiled HTML string potentially containing widget placeholder comments.
 * @returns {Array<{ type: "html", html: string }|{ type: "widget", name: string, props: Record<string, string> }>} Ordered list of HTML and widget mount segments.
 */
function splitHtmlSegments(html) {
  const markerRe = /<!--DOC_WIDGET:([a-zA-Z0-9_-]+):([^>]*)-->/g;
  const segments = [];
  let lastIdx = 0;
  let match;

  while ((match = markerRe.exec(html)) !== null) {
    const before = html.slice(lastIdx, match.index).trim();
    if (before) {
      segments.push({ type: "html", html: before });
    }
    let props = {};
    try {
      props = JSON.parse(decodeURIComponent(match[2] || "%7B%7D"));
    } catch {
      props = {};
    }
    segments.push({ type: "widget", name: match[1], props });
    lastIdx = match.index + match[0].length;
  }

  const tail = html.slice(lastIdx).trim();
  if (tail) {
    segments.push({ type: "html", html: tail });
  }
  return segments;
}

// --- Build Compiled Docs Database from manifest.json + .md files ---

const allPages = [];
const pageBySlug = new Map();
const tabPagesMap = new Map();

for (const tab of manifest.tabs || []) {
  const flatTabPages = [];
  for (const group of tab.groups || []) {
    for (const item of group.pages || []) {
      const raw = markdownByPath[item.file] || "";
      const { data: fm, body } = parseFrontmatter(raw);
      const toc = [];
      const html = renderMarkdownBlocks(body, toc);
      const segments = splitHtmlSegments(html);
      const plainText = toPlainText(body);

      const page = {
        slug: item.slug,
        title: fm.title || item.title,
        description: fm.description || item.description || "",
        file: item.file,
        tabId: tab.id,
        tabLabel: tab.label,
        groupTitle: group.title,
        method: item.method || fm.method || null,
        badge: item.badge || fm.badge || null,
        tags: item.tags || [],
        rawMarkdown: body.trim(),
        html,
        segments,
        toc,
        plainText,
      };

      allPages.push(page);
      flatTabPages.push(page);
      pageBySlug.set(page.slug, page);
    }
  }
  tabPagesMap.set(tab.id, flatTabPages);
}

/**
 * Returns the parsed documentation navigation manifest loaded from `manifest.json`.
 *
 * @returns {object} Documentation manifest containing site metadata, default slug, and tabs.
 * @example
 * ```js
 * const manifest = getDocsManifest();
 * console.log(manifest.tabs);
 * ```
 */
export function getDocsManifest() {
  return manifest;
}

/**
 * Returns the default landing documentation page slug.
 *
 * @returns {string} Default page slug from the manifest, first available page, or `"introduction"`.
 * @example
 * ```js
 * const slug = getDefaultSlug();
 * ```
 */
export function getDefaultSlug() {
  return manifest.defaultSlug || allPages[0]?.slug || "introduction";
}

/**
 * Looks up a compiled documentation page by its URL slug.
 * Falls back to the default page when `slug` is empty.
 *
 * @param {string} slug - Page slug (leading and trailing slashes are stripped automatically).
 * @returns {object|null} Compiled page object (`slug`, `title`, `html`, `segments`, `toc`, etc.) or `null` if not found.
 * @example
 * ```js
 * const page = getDocPage("getting-started/quickstart");
 * ```
 */
export function getDocPage(slug) {
  const clean = String(slug || "").replace(/^\/+|\/+$/g, "");
  if (!clean) return pageBySlug.get(getDefaultSlug()) || allPages[0] || null;
  return pageBySlug.get(clean) || null;
}

/**
 * Returns the slug of the first documentation page belonging to a given top-level tab.
 *
 * @param {string} tabId - Tab identifier defined in `manifest.json`.
 * @returns {string} First page slug within that tab, or the default slug if the tab has no pages.
 * @example
 * ```js
 * const firstApiSlug = getTabFirstSlug("api");
 * ```
 */
export function getTabFirstSlug(tabId) {
  const pages = tabPagesMap.get(tabId);
  return pages?.[0]?.slug || getDefaultSlug();
}

/**
 * Returns the immediately preceding and following pages within the current page's tab
 * for bottom-of-page pagination links.
 *
 * @param {string} slug - Current documentation page slug.
 * @returns {{ prev: object|null, next: object|null }} Neighboring compiled page objects, or `null` at boundaries.
 * @example
 * ```js
 * const { prev, next } = getPrevNextPages("getting-started/quickstart");
 * ```
 */
export function getPrevNextPages(slug) {
  const page = getDocPage(slug);
  if (!page) return { prev: null, next: null };
  const list = tabPagesMap.get(page.tabId) || allPages;
  const idx = list.findIndex((p) => p.slug === page.slug);
  return {
    prev: idx > 0 ? list[idx - 1] : null,
    next: idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null,
  };
}

/**
 * Performs weighted full-text search across every documentation page's title,
 * description, headings, tags, and plain-text body.
 *
 * @param {string} query - User search string (returns top 8 pages when empty).
 * @returns {Array<{ page: object, snippet: string, score: number }>} Up to 14 ranked search matches with contextual snippets.
 * @example
 * ```js
 * const matches = searchDocs("snapshot restore");
 * ```
 */
export function searchDocs(query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) {
    return allPages.slice(0, 8).map((p) => ({
      page: p,
      snippet: p.description,
      score: 1,
    }));
  }

  const terms = q.split(/\s+/).filter(Boolean);
  const results = [];

  for (const page of allPages) {
    const titleL = page.title.toLowerCase();
    const descL = page.description.toLowerCase();
    const tagsL = page.tags.join(" ").toLowerCase();
    const tocL = page.toc.map((h) => h.text.toLowerCase()).join(" ");
    const bodyL = page.plainText.toLowerCase();

    let score = 0;
    let allMatched = true;
    for (const t of terms) {
      let termScore = 0;
      if (titleL.includes(t)) termScore += 12;
      if (titleL.startsWith(t)) termScore += 6;
      if (tagsL.includes(t)) termScore += 7;
      if (descL.includes(t)) termScore += 5;
      if (tocL.includes(t)) termScore += 4;
      if (bodyL.includes(t)) termScore += 2;
      if (termScore === 0) {
        allMatched = false;
        break;
      }
      score += termScore;
    }

    if (!allMatched) continue;

    // Extract contextual snippet around first match in body
    let snippet = page.description;
    const matchIdx = bodyL.indexOf(terms[0]);
    if (matchIdx !== -1) {
      const start = Math.max(0, matchIdx - 48);
      const end = Math.min(page.plainText.length, matchIdx + 120);
      snippet =
        (start > 0 ? "…" : "") +
        page.plainText.slice(start, end).trim() +
        (end < page.plainText.length ? "…" : "");
    }

    results.push({ page, snippet, score });
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, 14);
}

/**
 * Generates an `llms-full.txt`-style Markdown bundle containing the entire documentation database
 * for copying into LLM prompts.
 *
 * @returns {string} Concatenated Markdown document covering all documentation pages.
 * @example
 * ```js
 * const bundle = buildLlmsFullText();
 * await navigator.clipboard.writeText(bundle);
 * ```
 */
export function buildLlmsFullText() {
  const header = [
    `# ${manifest.site?.name || "A2Compute"} Documentation`,
    `> ${manifest.site?.description || ""}`,
    "",
  ].join("\n");

  const sections = allPages.map(
    (p) =>
      `---\n# ${p.title}\nSection: ${p.tabLabel} / ${p.groupTitle}\nURL: /docs/${p.slug}\n\n${p.rawMarkdown}\n`,
  );

  return header + sections.join("\n");
}
