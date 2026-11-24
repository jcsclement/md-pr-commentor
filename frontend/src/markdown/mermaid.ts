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
let _renderCount = 0;

/** A render id mermaid can use in CSS selectors and element ids: letters, digits, "-" and "_" only, and unique
 *  per call (owner / repo names may contain dots; the same file can render twice while React re-mounts). */
function safeRenderId(id: string): string {
  return `${id.replace(/[^A-Za-z0-9_-]/g, "-")}-r${++_renderCount}`;
}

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
      // Plain SVG text for every label: mermaid 11 still draws flowchart node labels as HTML in <foreignObject>
      // unless the top-level flag is off too, and the sanitiser strips foreignObject (empty node boxes).
      htmlLabels: false,
      flowchart: { htmlLabels: false },
    });
  }
  const renderId = safeRenderId(id);
  try {
    const { svg } = await mermaid.render(renderId, source);
    return sanitizeSVG(svg);
  } finally {
    // On a syntax error mermaid leaves its scratch container ("d" + id) at the end of <body>.
    document.getElementById(`d${renderId}`)?.remove();
  }
}
