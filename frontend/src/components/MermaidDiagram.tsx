// WO-011 AC-3..AC-5: per-diagram render, Diagram/Source toggle, error fallback, zoom and pan.
import { useEffect, useRef, useState } from "react";
import { renderMermaid } from "../markdown/mermaid";

export interface MermaidDiagramProps {
  id: string;
  source: string;
  lineStart: number;
  lineEnd: number;
  /** outerHTML of the highlighted <pre> from renderMarkdown; shown in Source view. */
  highlightedSourceHtml: string;
}

type View = "diagram" | "source";
type DiagramState = { kind: "loading" } | { kind: "ready"; svgHtml: string } | { kind: "error"; message: string };

const ZOOM_STEP = 25;
const ZOOM_MIN = 50;
const ZOOM_MAX = 400;
const PAN_THRESHOLD = 4;

export function MermaidDiagram({ id, source, lineStart, lineEnd, highlightedSourceHtml }: MermaidDiagramProps) {
  const [view, setView] = useState<View>("diagram");
  const [diagState, setDiagState] = useState<DiagramState>({ kind: "loading" });
  const [zoom, setZoom] = useState(100);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragOrigin = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);
  const didPan = useRef(false);

  useEffect(() => {
    let alive = true;
    renderMermaid(id, source).then(
      (svg) => { if (alive) setDiagState({ kind: "ready", svgHtml: svg }); },
      (err: unknown) => {
        if (!alive) return;
        const msg = err instanceof Error ? err.message : String(err);
        setDiagState({ kind: "error", message: msg.split("\n")[0] ?? "Unknown error" });
      },
    );
    return () => { alive = false; };
  }, [id, source]);

  function handleZoomIn() { setZoom((z) => Math.min(z + ZOOM_STEP, ZOOM_MAX)); }
  function handleZoomOut() { setZoom((z) => Math.max(z - ZOOM_STEP, ZOOM_MIN)); }
  function handleFit() { setZoom(100); setPan({ x: 0, y: 0 }); }

  function onMouseDown(e: React.MouseEvent) {
    if (zoom <= 100) return;
    dragOrigin.current = { clientX: e.clientX, clientY: e.clientY, panX: pan.x, panY: pan.y };
    didPan.current = false;
  }

  function onMouseMove(e: React.MouseEvent) {
    if (!dragOrigin.current) return;
    const dx = e.clientX - dragOrigin.current.clientX;
    const dy = e.clientY - dragOrigin.current.clientY;
    if (Math.abs(dx) > PAN_THRESHOLD || Math.abs(dy) > PAN_THRESHOLD) {
      didPan.current = true;
      e.stopPropagation();
      setPan({ x: dragOrigin.current.panX + dx, y: dragOrigin.current.panY + dy });
    }
  }

  function onMouseUp(e: React.MouseEvent) {
    if (didPan.current) e.stopPropagation();
    dragOrigin.current = null;
    didPan.current = false;
  }

  function onMouseLeave(e: React.MouseEvent) {
    if (didPan.current) e.stopPropagation();
    dragOrigin.current = null;
    didPan.current = false;
  }

  const isError = diagState.kind === "error";
  const showSource = view === "source" || isError;
  const showDiagram = view === "diagram" && !isError;

  return (
    <>
      <div className="mermaid-toolbar">
        <div className="mermaid-view-toggle">
          <button
            type="button"
            className={`mermaid-toggle-btn${view === "diagram" ? " active" : ""}`}
            onClick={() => setView("diagram")}
            data-testid="mermaid-btn-diagram"
          >
            Diagram
          </button>
          <button
            type="button"
            className={`mermaid-toggle-btn${view === "source" ? " active" : ""}`}
            onClick={() => setView("source")}
            data-testid="mermaid-btn-source"
          >
            Source
          </button>
        </div>
        <div className="mermaid-zoom-controls">
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Zoom out"
            disabled={zoom <= ZOOM_MIN}
            data-testid="mermaid-zoom-out"
          >
            −
          </button>
          <button type="button" onClick={handleFit} aria-label="Fit diagram" data-testid="mermaid-zoom-fit">
            Fit
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Zoom in"
            disabled={zoom >= ZOOM_MAX}
            data-testid="mermaid-zoom-in"
          >
            +
          </button>
          <span className="mermaid-zoom-level" data-testid="mermaid-zoom-level">
            {zoom}%
          </span>
        </div>
      </div>
      {diagState.kind === "error" && (
        <p className="mermaid-error" data-testid="mermaid-error">
          Diagram could not be rendered: {diagState.message}
        </p>
      )}
      {showSource && (
        <div
          dangerouslySetInnerHTML={{ __html: highlightedSourceHtml }}
          data-testid="mermaid-source-view"
        />
      )}
      {showDiagram && diagState.kind === "loading" && (
        <div className="mermaid-loading" data-testid="mermaid-loading">
          Rendering diagram…
        </div>
      )}
      {showDiagram && diagState.kind === "ready" && (
        <div
          className={`mermaid-diagram-outer${zoom > 100 ? " is-panning" : ""}`}
          data-testid="mermaid-diagram"
          data-line-start={lineStart}
          data-line-end={lineEnd}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseLeave}
        >
          <div
            className="mermaid-diagram-inner"
            style={
              zoom !== 100
                ? { transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom / 100})`, transformOrigin: "top left" }
                : undefined
            }
            dangerouslySetInnerHTML={{ __html: diagState.svgHtml }}
          />
        </div>
      )}
    </>
  );
}
