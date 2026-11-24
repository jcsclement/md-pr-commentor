// Markdown → sanitised HTML for the middle pane (WO-003). Pure module: no React, no fetching.
//
// Every rendered block element carries data-line-start / data-line-end (1-based, inclusive source lines; AC-5), the
// basis for anchoring comments (WO-005). "Leaf" blocks (headings, paragraphs, code, table rows, rules, HTML blocks and
// tight list items) also get the class md-block, and md-changed when they contain a line the PR changed (AC-6).
import DOMPurify from "dompurify";
import hljs from "highlight.js/lib/common";
import MarkdownIt, { type MarkdownIt as MarkdownItInstance, type StateCore, type Token } from "markdown-it";
import footnote from "markdown-it-footnote";

import { resolveRepoPath, isAbsoluteUrl } from "./paths";

/** How relative images and links in the file are resolved (WO-004). Without it they are left as written. */
export interface LinkContext {
  /** Repository path of the file being rendered, e.g. "docs/guide.md". */
  filePath: string;
  /** True for a Markdown file in this PR that can be opened in the middle pane. */
  isPrFile: (path: string) => boolean;
  /** URL that loads a repository image through the backend (private repos too). */
  rawUrl: (path: string) => string;
  /** URL of a repository file on GitHub at the PR's head commit. */
  blobUrl: (path: string) => string;
}

export interface RenderOptions {
  /** Source lines (1-based) added by the PR; blocks containing one are marked md-changed. */
  changedLines?: readonly number[];
  links?: LinkContext;
}

const LEAF_TYPES = new Set([
  "heading_open",
  "paragraph_open",
  "fence",
  "code_block",
  "hr",
  "html_block",
  "tr_open",
]);

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function highlight(code: string, lang: string): string {
  if (lang && hljs.getLanguage(lang)) {
    return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
  }
  return escapeHtml(code);
}

/** GitHub-style task lists: "- [ ] x" / "- [x] x" become disabled checkboxes. */
const taskLists = (md: MarkdownItInstance): void => {
  md.core.ruler.after("inline", "task_lists", (state: StateCore) => {
    const tokens = state.tokens;
    for (let i = 2; i < tokens.length; i++) {
      const inline = tokens[i];
      if (inline.type !== "inline" || tokens[i - 1].type !== "paragraph_open" || tokens[i - 2].type !== "list_item_open") {
        continue;
      }
      const m = /^\[([ xX])\]\s+/.exec(inline.content);
      const first = inline.children?.[0];
      if (!m || !first || first.type !== "text") continue;
      first.content = first.content.replace(/^\[([ xX])\]\s+/, "");
      const box = new state.Token("html_inline", "", 0);
      box.content = `<input type="checkbox" class="task-list-item-checkbox" disabled${m[1] === " " ? "" : " checked"}> `;
      inline.children!.unshift(box);
      tokens[i - 2].attrJoin("class", "task-list-item");
    }
  });
}

/** data-line-start/end on every block token with a source map; md-block / md-changed on leaf blocks. */
const sourceLines = (md: MarkdownItInstance): void => {
  md.core.ruler.push("source_lines", (state: StateCore) => {
    const changed: Set<number> = (state.env as { changedLines?: Set<number> })?.changedLines ?? new Set<number>();
    const listItems: Token[] = [];
    const mark = (token: Token) => {
      if (!token.map) return;
      token.attrJoin("class", "md-block");
      const [start, end] = [token.map[0] + 1, token.map[1]];
      for (let line = start; line <= end; line++) {
        if (changed.has(line)) {
          token.attrJoin("class", "md-changed");
          break;
        }
      }
    };
    for (const token of state.tokens) {
      if (token.map && token.nesting >= 0 && token.type !== "inline") {
        token.attrSet("data-line-start", String(token.map[0] + 1));
        token.attrSet("data-line-end", String(Math.max(token.map[0] + 1, token.map[1])));
      }
      if (token.type === "list_item_open") listItems.push(token);
      if (token.type === "list_item_close") listItems.pop();
      if (token.type === "paragraph_open" && token.hidden) {
        // Tight list: the paragraph renders no tag, so the list item is the leaf block.
        const item = listItems[listItems.length - 1];
        if (item && !String(item.attrGet("class") ?? "").includes("md-block")) mark(item);
        continue;
      }
      if (LEAF_TYPES.has(token.type)) mark(token);
    }
  });
}

/** GitHub-style heading ids ("## Images and links" → "images-and-links"), de-duplicated with -1, -2 … (WO-004). */
export function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

const headingIds = (md: MarkdownItInstance): void => {
  md.core.ruler.push("heading_ids", (state: StateCore) => {
    const seen = new Map<string, number>();
    state.tokens.forEach((token, i) => {
      if (token.type !== "heading_open") return;
      const base = slugify(state.tokens[i + 1]?.content ?? "");
      if (!base) return;
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      token.attrSet("id", n ? `${base}-${n}` : base);
    });
  });
};

const md = new MarkdownIt({ html: true, linkify: true, typographer: false, highlight })
  .use(footnote)
  .use(taskLists)
  .use(headingIds)
  .use(sourceLines);

// Fenced code: keep the source-line attributes on <pre> (the default renderer drops them).
md.renderer.rules.fence = (tokens, idx, options, _env, self) => {
  const token = tokens[idx];
  const lang = token.info.trim().split(/\s+/)[0] ?? "";
  if (lang === "mermaid") {
    // WO-011 AC-1: mermaid fence → <div class="md-mermaid …"> holding the highlighted source <pre>.
    // The outer div carries the block class and line attrs for anchoring; the inner pre carries them
    // for the Source view and word-range selection. The raw source is recovered via code.textContent
    // in DocumentPane — no data attribute needed (DOMPurify strips custom data-* values).
    const cls = token.attrGet("class") ?? "";
    const lineStart = token.attrGet("data-line-start") ?? "";
    const lineEnd = token.attrGet("data-line-end") ?? "";
    const divClass = cls ? `md-mermaid ${cls}` : "md-mermaid";
    const code = options.highlight ? options.highlight(token.content, "mermaid", "") : escapeHtml(token.content);
    const preAttrs = self.renderAttrs(token);
    return `<div class="${divClass}" data-line-start="${lineStart}" data-line-end="${lineEnd}"><pre${preAttrs}><code class="hljs language-mermaid">${code}</code></pre></div>\n`;
  }
  const code = options.highlight ? options.highlight(token.content, lang, "") : escapeHtml(token.content);
  const langClass = lang ? ` class="hljs language-${escapeHtml(lang)}"` : ` class="hljs"`;
  return `<pre${self.renderAttrs(token)}><code${langClass}>${code}</code></pre>\n`;
};
// Raw HTML blocks render as-is (no attributes), so wrap them to carry their source lines like any other block.
md.renderer.rules.html_block = (tokens, idx, _options, _env, self) =>
  `<div${self.renderAttrs(tokens[idx])}>${tokens[idx].content}</div>\n`;
md.renderer.rules.code_block = (tokens, idx, _options, _env, self) =>
  `<pre${self.renderAttrs(tokens[idx])}><code class="hljs">${escapeHtml(tokens[idx].content)}</code></pre>\n`;

/** Renders Markdown to HTML that is safe to insert: no scripts, no event handlers, no javascript: URLs (AC-4). */
export function renderMarkdown(source: string, options: RenderOptions = {}): string {
  const html = md.render(source, { changedLines: new Set(options.changedLines ?? []) });
  const links = options.links;
  if (links) DOMPurify.addHook("afterSanitizeAttributes", (node) => rewriteLink(node, links));
  try {
    return DOMPurify.sanitize(html, {
      ADD_ATTR: ["target"],
      FORBID_TAGS: ["style", "form", "iframe", "object", "embed"],
      FORBID_ATTR: ["style"],
    });
  } finally {
    if (links) DOMPurify.removeHook("afterSanitizeAttributes");
  }
}

const EXTERNAL_REL = "noopener noreferrer";

/**
 * Images: a relative src loads through the backend at the PR head; absolute images load directly.
 * Links: "#anchor" stays in the document; a Markdown file in the PR opens in the middle pane (data-pr-file);
 * any other relative link opens on GitHub at the head commit; absolute links open in a new tab. (WO-004 AC-3, AC-4)
 */
function rewriteLink(node: Element, links: LinkContext): void {
  if (node.tagName === "IMG") {
    const src = node.getAttribute("src") ?? "";
    if (src) node.setAttribute("data-source-src", src); // as written in the file, for comment anchoring (WO-005)
    if (!src || isAbsoluteUrl(src)) return;
    const path = resolveRepoPath(links.filePath, src);
    if (path) node.setAttribute("src", links.rawUrl(path));
    else node.removeAttribute("src");
    node.setAttribute("loading", "lazy");
    return;
  }
  if (node.tagName !== "A") return;
  const href = node.getAttribute("href");
  if (!href || href.startsWith("#")) return;
  if (isAbsoluteUrl(href)) {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", EXTERNAL_REL);
    return;
  }
  const path = resolveRepoPath(links.filePath, href);
  if (!path) {
    node.removeAttribute("href");
    return;
  }
  if (links.isPrFile(path)) {
    node.setAttribute("data-pr-file", path);
    node.setAttribute("href", links.blobUrl(path));
    return;
  }
  node.setAttribute("href", links.blobUrl(path));
  node.setAttribute("target", "_blank");
  node.setAttribute("rel", EXTERNAL_REL);
}
