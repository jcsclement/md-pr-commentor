// WO-011 AC-7: parse flowchart and sequence diagram source into node position maps.
// Pure module — no DOM, no network. Used by MermaidDiagram for SVG element tagging.

export interface DiagramNode {
  id: string;
  line: number;      // 1-based file line
  startCol: number;  // 1-based Unicode code-point column, inclusive
  endCol: number;    // 1-based Unicode code-point column, exclusive
  label: string;
  kind: "flowchart" | "sequence";
}

/** Extract the diagram type keyword from the first non-comment, non-empty source line. */
export function diagramType(source: string): string {
  for (const line of source.split("\n")) {
    const t = line.trim();
    if (t && !t.startsWith("%%")) return t.split(/\s+/)[0] ?? "";
  }
  return "";
}

/** Unicode code-point column (1-based) of the character at byte index `byteIdx` in `line`. */
function colAt(line: string, byteIdx: number): number {
  return [...line.slice(0, byteIdx)].length + 1;
}

// Matches shaped node definitions: id[...], id(...), id{...}, id((...)}, id>...], id([...])
// Longer openers checked first to avoid partial matches (e.g. "((" before "(").
const SHAPE_RE =
  /\b([A-Za-z_][\w$]*)(?:\(\(([^)]*)\)\)|\(\[([^\]]*)\]\)|\[([^\]]*)\]|\(([^)]*)\)|\{([^}]*)\}|>([^\]]*)\])/g;

function parseFlowchartNodes(srcLines: string[], lineOffset: number): DiagramNode[] {
  const seen = new Set<string>();
  const nodes: DiagramNode[] = [];
  for (let i = 1; i < srcLines.length; i++) {
    const line = srcLines[i];
    const t = line.trimStart();
    if (t.startsWith("%%") || t.startsWith("subgraph") || t === "end") continue;
    SHAPE_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = SHAPE_RE.exec(line)) !== null) {
      const id = m[1];
      if (seen.has(id)) continue;
      const label = (m[2] ?? m[3] ?? m[4] ?? m[5] ?? m[6] ?? m[7] ?? id).trim();
      const startCol = colAt(line, m.index);
      const endCol = startCol + [...m[0]].length;
      seen.add(id);
      nodes.push({ id, line: lineOffset + i, startCol, endCol, label, kind: "flowchart" });
    }
  }
  return nodes;
}

const SEQ_PARTICIPANT_RE = /^\s*(participant|actor)\s+(\S+)(?:\s+as\s+(.+))?$/;
// Participant IDs are identifiers ([A-Za-z_][\w$]*) so the regex doesn't consume arrow chars.
// Common mermaid sequence arrows: ->>, -->, -->>, -), --), ->, etc.
const SEQ_MSG_RE = /^\s*([A-Za-z_][\w$]*)\s*(-{1,2}>?>?|-{1,2}\))\s*([A-Za-z_][\w$]*)\s*:\s*(.+)$/;

function parseSequenceNodes(srcLines: string[], lineOffset: number): DiagramNode[] {
  const nodes: DiagramNode[] = [];
  const seenParticipants = new Set<string>();
  let msgCount = 0;

  // Pass 1: explicit participants (preserves declaration order)
  for (let i = 1; i < srcLines.length; i++) {
    const line = srcLines[i];
    const m = SEQ_PARTICIPANT_RE.exec(line);
    if (!m) continue;
    const keyword = m[1];
    const id = m[2];
    const label = (m[3] ?? id).trim();
    const keyIdx = line.indexOf(keyword);
    const startCol = colAt(line, keyIdx);
    const endCol = startCol + [...line.trim()].length;
    seenParticipants.add(id);
    nodes.push({ id, line: lineOffset + i, startCol, endCol, label, kind: "sequence" });
  }

  // Pass 2: messages and implicit participants
  for (let i = 1; i < srcLines.length; i++) {
    const line = srcLines[i];
    const m = SEQ_MSG_RE.exec(line);
    if (!m) continue;
    const [, from, , to, msgRaw] = m;
    const msg = msgRaw.trim();

    // Implicit "from" participant
    if (!seenParticipants.has(from)) {
      const fromIdx = line.indexOf(from);
      const fromStart = colAt(line, fromIdx < 0 ? 0 : fromIdx);
      const fromEnd = fromStart + [...from].length;
      seenParticipants.add(from);
      nodes.push({ id: from, line: lineOffset + i, startCol: fromStart, endCol: fromEnd, label: from, kind: "sequence" });
    }

    // Implicit "to" participant
    if (!seenParticipants.has(to)) {
      const colonIdx = line.indexOf(":");
      const toIdx = colonIdx >= 0 ? line.lastIndexOf(to, colonIdx) : line.lastIndexOf(to);
      const toStart = colAt(line, toIdx < 0 ? 0 : toIdx);
      const toEnd = toStart + [...to].length;
      seenParticipants.add(to);
      nodes.push({ id: to, line: lineOffset + i, startCol: toStart, endCol: toEnd, label: to, kind: "sequence" });
    }

    // Message text position
    const colonIdx = line.indexOf(":");
    const afterColon = line.slice(colonIdx + 1);
    const msgIdx = colonIdx + 1 + (afterColon.length - afterColon.trimStart().length);
    const msgStartCol = colAt(line, msgIdx);
    const msgEndCol = msgStartCol + [...msg].length;
    nodes.push({ id: `msg-${msgCount++}`, line: lineOffset + i, startCol: msgStartCol, endCol: msgEndCol, label: msg, kind: "sequence" });
  }

  return nodes;
}

/** Parse flowchart / sequenceDiagram source into node position maps.
 *  `lineStart` is the 1-based file line of the opening fence (``` ```mermaid ```). */
export function parseDiagramNodes(source: string, lineStart: number): DiagramNode[] {
  const type = diagramType(source).toLowerCase();
  const srcLines = source.split("\n");
  const lineOffset = lineStart + 1;  // source body starts one line after the fence
  if (type === "flowchart" || type === "graph") return parseFlowchartNodes(srcLines, lineOffset);
  if (type === "sequencediagram") return parseSequenceNodes(srcLines, lineOffset);
  return [];
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function applyNodeAttrs(el: Element, node: DiagramNode): void {
  el.setAttribute("data-mdprc-node", node.label);
  el.setAttribute("data-line", String(node.line));
  el.setAttribute("data-start-col", String(node.startCol));
  el.setAttribute("data-end-col", String(node.endCol));
}

function tagFlowchartSvgNodes(svgRoot: Element, nodes: DiagramNode[]): void {
  for (const node of nodes) {
    // Mermaid prefixes each node's domId with the diagram render id when one is set:
    // id = "{renderId}-flowchart-{nodeId}-{n}" or "flowchart-{nodeId}-{n}".
    // Use a suffix regex to match both forms.
    const domIdSuffix = `flowchart-${escapeRegExp(node.id)}-\\d+`;
    const re = new RegExp(`(?:^|-)${domIdSuffix}$`);
    for (const g of svgRoot.querySelectorAll("g")) {
      const id = g.getAttribute("id") ?? "";
      if (re.test(id) || id === node.id) {
        applyNodeAttrs(g, node);
        break;
      }
    }
  }
}

function tagSequenceSvgNodes(svgRoot: Element, nodes: DiagramNode[]): void {
  const participants = nodes.filter((n) => !n.id.startsWith("msg-"));
  const messages = nodes.filter((n) => n.id.startsWith("msg-"));

  for (const actor of svgRoot.querySelectorAll("g.actor")) {
    const label = actor.querySelector("text")?.textContent?.trim() ?? "";
    const p = participants.find((n) => n.label === label || n.id === label);
    if (p) applyNodeAttrs(actor, p);
  }

  const msgEls = [...svgRoot.querySelectorAll("text.messageText")];
  messages.forEach((msg, i) => {
    const el = msgEls[i];
    if (el) applyNodeAttrs(el, msg);
  });
}

/** Tag SVG elements with data-mdprc-node/line/col attributes so the click handler can find them. */
export function tagSvgNodes(svgRoot: Element, nodes: DiagramNode[]): void {
  if (nodes.length === 0) return;
  if (nodes[0].kind === "flowchart") tagFlowchartSvgNodes(svgRoot, nodes);
  else tagSequenceSvgNodes(svgRoot, nodes);
}
