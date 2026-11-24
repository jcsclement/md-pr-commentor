// WO-011 AC-2: lazy mermaid renderer — the mermaid npm package is imported only when a file has
// mermaid blocks. Tests inject a fake renderer with setMermaidRenderer so the library never loads.
import DOMPurify from "dompurify";

export type MermaidRenderer = (id: string, source: string) => Promise<string>;

let _renderer: MermaidRenderer | null = null;

export function setMermaidRenderer(r: MermaidRenderer | null): void {
  _renderer = r;
}

function sanitizeSVG(svg: string): string {
  // Strip foreignObject (embeds arbitrary HTML), script, and DOM event handlers.
  return DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ["foreignObject", "script"],
    FORBID_ATTR: ["onerror", "onload", "onclick"],
  });
}

let _initialized = false;

/** Renders mermaid source to a sanitised SVG string. Throws when the source is invalid. */
export async function renderMermaid(id: string, source: string): Promise<string> {
  if (_renderer) {
    return sanitizeSVG(await _renderer(id, source));
  }
  const { default: mermaid } = await import("mermaid");
  if (!_initialized) {
    _initialized = true;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "default",
      flowchart: { htmlLabels: false },
    });
  }
  const { svg } = await mermaid.render(id, source);
  return sanitizeSVG(svg);
}
