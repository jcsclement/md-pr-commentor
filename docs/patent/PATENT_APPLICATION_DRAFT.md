# DRAFT PATENT APPLICATION

> **Confidential — draft for review by a registered patent attorney / agent. Not legal advice.**
> Prepared 2026-11-24 from the md-pr-commenter source code (commit `1d78ab0`). Bracketed items `[ ]` must be completed
> by the applicant. Do not publish, push to a public repository, or demo publicly before a filing date is secured:
> public disclosure can bar patentability in most jurisdictions (the US gives a 12-month grace period; most others give none).

| Field | Value |
|---|---|
| Title | System and Method for Character-Precise Review Commenting on Rendered Markup Documents in a Version-Control Change Request, with Host-Compatible Range Persistence |
| Inventor(s) | [Full legal name(s), city, country of each inventor] |
| Applicant / Assignee | [Individual or company — confirm ownership, e.g. employment / IP-assignment terms] |
| Attorney docket no. | [ ] |
| Priority claim | None (original application) — [or: provisional application no. ___ filed ___] |
| Suggested filing route | US provisional application first (low cost, secures a priority date), then a complete / PCT application within 12 months |

---

## 1. TITLE OF THE INVENTION

System and Method for Character-Precise Review Commenting on Rendered Markup Documents in a Version-Control Change
Request, with Host-Compatible Range Persistence.

## 2. CROSS-REFERENCE TO RELATED APPLICATIONS

[None.]

## 3. FIELD OF THE INVENTION

The invention relates to software collaboration tools and, more particularly, to computer-implemented methods for
reviewing lightweight-markup documents (such as Markdown) that are changed in a pull request / merge request of a
version-control hosting service, by selecting text or images in the *rendered* view of the document and creating review
comments that the hosting service accepts as ordinary line comments, while preserving and later re-displaying the exact
character range that was commented on.

## 4. BACKGROUND

### 4.1 Technical context

Documentation, specifications, runbooks, and design records are increasingly written in lightweight markup languages,
chiefly Markdown, and stored in source-code repositories. Changes to them are proposed through *change requests*
(called "pull requests" on GitHub, "merge requests" on GitLab), and are reviewed with the same tools used for program
code.

### 4.2 Problems with existing approaches

1. **Review happens on raw source, not on what readers see.** Hosting services present a change request as a
   line-based *diff* of the source text. A reviewer of a Markdown document sees syntax characters (`**`, `#`, `[]()`,
   table pipes, HTML), not the formatted document. Some services offer a "rich diff" or preview, but comments cannot be
   placed from it; the reviewer must switch back to the source diff and locate the right line manually.

2. **Comments are restricted to lines inside diff hunks.** Hosting-service APIs accept an inline review comment only
   when every line it covers lies inside a single hunk of the diff (on the new-file side). A reviewer reading a
   rendered document does not know where hunk boundaries are, and a paragraph that is one block on screen may straddle
   several hunks or lie wholly outside the diff. Naively submitting such a comment fails.

3. **Line granularity is too coarse for prose.** In prose, one source line is often an entire paragraph. A comment on a
   single word ("typo", "wrong term") is stored by the hosting service only as a line number, so every later viewer sees
   the whole paragraph as "the commented area" and must guess which word was meant.

4. **No place to store a finer range.** The hosting service's comment data model has fields for line numbers but none
   for columns or character offsets, and a third-party tool cannot add fields to that model. Storing ranges in a
   separate database breaks when the comment is read by another user, on another machine, or by another instance of the
   tool, and separates the range from the comment it belongs to.

5. **Mapping between rendered and source text is non-trivial.** Rendering removes syntax characters, list and quote
   markers and heading markers, collapses whitespace, splits text across inline elements (bold, links, code spans), and
   may repeat the same word several times in one line. A rendered-view selection therefore cannot be converted to source
   columns by simple offset arithmetic, and a stored source range cannot be converted back to rendered positions by
   simple offset arithmetic either.

6. **Partial-word selections.** Mouse selections frequently begin or end in the middle of a word, so a range taken
   literally from the selection does not match what the reviewer intended, and the quoted text, the highlighted text
   and the stored range can disagree with one another.

There is therefore a need for a system that lets a reviewer comment directly on the rendered document, at word or
character precision, that produces comments the hosting service accepts without modification of the service, and that
reconstructs the precise highlight whenever and wherever the comment is later viewed.

## 5. SUMMARY OF THE INVENTION

The invention provides a computer-implemented method, a system and a computer-readable medium that together:

(a) **render** a markup file at the change request's head revision such that every rendered block element carries
machine-readable attributes giving the first and last *source* line it was produced from, and such that blocks
containing lines added by the change request are visually marked;

(b) **map a selection** made by a reviewer in the rendered view to a source range, first coarsely (the line ranges of the
blocks at the selection's start and end), then precisely, by building a per-character map from a *normalised* form of
the source lines (syntax characters and whitespace collapsed, line/quote/heading markers removed, case folded) to
(line, column) positions, locating the normalised selected text in that map, disambiguating repeated occurrences by the
length of the normalised rendered text that precedes the selection in its block, and snapping both ends to whole-word
boundaries — with the same word snapping also applied to the on-screen selection so that the quote, the highlight and the
stored range always describe the same text;

(c) **compute a host-acceptable anchor** for the comment from the diff of the file: a line comment on exactly the
selected lines when they lie inside one hunk; otherwise a line comment *clamped* to the largest overlap with any single
hunk, labelled as such; otherwise a *file-level* comment whose body names the selected lines — and show the reviewer,
before posting, exactly where the comment will land;

(d) **persist the precise range inside the comment itself** by appending to the comment body a versioned, machine-
readable marker inside a construct that the hosting service's renderer does not display (an HTML comment, e.g.
`<!-- mdprc:{"v":1,"start":[L,C],"end":[L,C]} -->`), so that the hosting service stores and displays an ordinary line
comment while the range travels with the comment to every reader;

(e) **read back** comments from the hosting service, strictly parse the marker only when it is the terminal element of
the body (so that marker-like text quoted elsewhere in a comment is ignored), remove it before the body is shown or
edited, and re-append the original marker when the comment is edited; and

(f) **reconstruct the highlight** in the rendered view by mapping the stored source range back to rendered text nodes —
normalising the source slice, locating it in the normalised text of the rendered blocks covering the range, selecting
the correct occurrence by counting occurrences of the same text earlier on the start line — and wrapping exactly that
text (split across inline elements and blocks as necessary) in highlight elements bound to the comment identifier; with
a graceful fallback chain for comments lacking a marker (a unique quoted excerpt at the top of the comment body is
highlighted; otherwise the commented blocks are tinted).

Additional aspects include a non-mutating "pending" highlight of the selection while a comment is being composed (using
a browser highlight registry such that the document tree is not changed), bidirectional navigation between highlights and
comment threads, image comments anchored by the image's original source reference, a server-side proxy that loads
repository images for private repositories without exposing the access credential to the browser, and the display of
thread status (resolved / outdated) obtained from the hosting service.

Technical effects include: comments can be placed from the rendered document with no knowledge of diff hunks; no
comment submission is rejected by the hosting service because of hunk boundaries; word-level precision is preserved
across users, machines and sessions without any external database and without any change to the hosting service; and
the hosting service's own user interface continues to show a clean, normal comment.

## 6. BRIEF DESCRIPTION OF THE DRAWINGS

Drawings are given here as text diagrams; formal drawings to be prepared for filing.

- **FIG. 1** — System architecture.
- **FIG. 2** — Three-pane user interface.
- **FIG. 3** — Flow chart: rendering with source-line attributes.
- **FIG. 4** — Flow chart: rendered selection → source (line, column) range.
- **FIG. 5** — Flow chart: anchor computation against diff hunks.
- **FIG. 6** — Structure of a posted comment body with the hidden range marker.
- **FIG. 7** — Flow chart: reading comments back and reconstructing highlights, with fallbacks.
- **FIG. 8** — Example of normalised character maps for source and rendered text.

### FIG. 1 — System architecture

```
 ┌──────────────────────── Client device (browser) ───────────────────────┐
 │  110 Change-request locator input (URL)                                 │
 │  120 File list pane        130 Rendering engine (source-line attrs)     │
 │  140 Selection mapper      150 Anchor previewer   160 Highlight engine  │
 │  170 Comment/thread pane   180 Pending-highlight registry               │
 └───────────────▲──────────────────────────────────────────┬──────────────┘
                 │ HTTP (no credential)                     │
 ┌───────────────┴──────────── Server (backend) ────────────▼──────────────┐
 │  210 Change-request API   220 Diff parser (changed / commentable lines, │
 │  hunks)   230 Anchor engine   240 Marker codec (encode/parse/strip)     │
 │  250 Comment composer   260 Image proxy (path-safety, size, headers)    │
 │  270 Provider interface ──► 271 hosting-service adapter │ 272 fake      │
 │  280 Credential store (server-side only)  290 Observability recorder    │
 └───────────────────────────────┬─────────────────────────────────────────┘
                                 │ REST / GraphQL with credential
                       ┌─────────▼──────────┐
                       │ 300 Hosting service │  (e.g. GitHub)
                       └─────────────────────┘
```

### FIG. 2 — User interface

```
┌───────────────┬──────────────────────────────────┬───────────────────┐
│ 120 Changed   │ 130 Rendered file at head        │ 170 Threads       │
│ markup files  │  ▌changed blocks marked in margin│  + composer with  │
│               │  [highlighted words] ◄──────────►│  anchor preview   │
└───────────────┴──────────────────────────────────┴───────────────────┘
```

### FIG. 6 — Posted comment body

```
> quoted selection (whitespace collapsed, ≤ 300 chars, "…" if cut)      ← 610 quote block
                                                                         
_On lines 40–42 of the file (outside the diff)._   (file-level only)     ← 620 location note
                                                                         
Reviewer's comment text                                                  ← 630 comment
 <!-- mdprc:{"v":1,"start":[12,5],"end":[12,19]} -->                     ← 640 hidden marker
```

### FIG. 8 — Normalisation example

```
Source line 12:  "- The **quick** brown fox, the quick cat"
normalised:      " the quick brown fox, the quick cat"      (marker, '*' removed; case folded)
pos map:         t→(12,3) h→(12,4) e→(12,5) ␠ q→(12,9) …
Rendered DOM:    <li>The <strong>quick</strong> brown fox, the quick cat</li>
normalised:      "the quick brown fox, the quick cat"
char map:        t→(text#1,0) … q→(text#2,0) …
```

## 7. DETAILED DESCRIPTION

The following description refers to an embodiment implemented as a locally run web application with a Python backend
and a TypeScript/React browser frontend, operating against GitHub. The invention is not limited to these technologies;
any hosting service exposing change requests with line-anchored comments (e.g. GitLab, Bitbucket, Azure DevOps,
Gitea), any markup language whose renderer can report source positions (e.g. Markdown, AsciiDoc, reStructuredText),
and any client (desktop, IDE plug-in, browser extension, server-rendered page) may be used.

### 7.1 Obtaining the change request and file data

The user enters a change-request locator (e.g. `https://github.com/owner/repo/pull/7`) (110). The backend (210),
through a provider interface (270) that abstracts the hosting service, retrieves: the change request metadata including
the head commit identifier; the list of changed files, filtered to markup files; and, for a chosen file, its content at
the head commit and the unified-diff patch.

The diff parser (220) walks the patch. For each hunk header `@@ -a,b +c,d @@` it sets a right-side line counter to `c`;
for each following line it: skips "no newline" annotations; skips deleted lines (`-`) without advancing the counter;
records added lines (`+`) as both *changed* and *commentable* and advances; records context lines (` `) as
*commentable* and advances. It also produces the list of **hunks** as inclusive ranges `(first, last)` of right-side
lines. The credential used for the hosting service is held only by the server (280) and is never sent to the client.

### 7.2 Rendering with source-line attributes (FIG. 3)

The rendering engine (130) parses the markup into a token stream in which block tokens carry a source map `[begin,
end)` (0-based). A post-processing rule, run after all other rules:

1. For each non-inline token that opens or is a block and has a source map, sets attributes
   `data-line-start = begin + 1` and `data-line-end = max(begin + 1, end)` (1-based, inclusive).
2. Identifies **leaf blocks** — headings, paragraphs, fenced and indented code, horizontal rules, raw HTML blocks, table
   rows — and, for *tight* list items whose paragraph renders no element of its own, the list item itself. Each leaf
   block receives a block class; if any source line in its range is in the *changed* set, it also receives a
   "changed" class, which the user interface displays as a margin bar.
3. Custom renderers for fenced code, indented code and raw HTML blocks preserve the attributes (default renderers drop
   them; raw HTML is wrapped in a container element that carries them).

For each image, the original source reference as written in the file is preserved in an attribute
(`data-source-src`) before the displayed URL is rewritten. Relative image references are rewritten to a backend proxy
URL (260) that serves the image from the repository at the head commit after checking path safety (no traversal, no
absolute or scheme URLs), allowed media types and a size limit, with headers that prevent script execution
(`Content-Security-Policy: default-src 'none'`, `X-Content-Type-Options: nosniff`). Relative links to other markup
files in the same change request are rewritten to open in the rendering pane; other relative links point to the file at
the head commit on the hosting service. The resulting HTML is sanitised (scripts, event handlers, style, forms, frames
removed).

### 7.3 Normalisation

Both mapping directions use one normalisation function `N`, applied character by character (Unicode code points):

- characters in the Markdown syntax set ``\ ` * _ ~ # > | [ ] ( ) ! <`` and all whitespace become a single space;
- consecutive spaces collapse to one; leading and trailing spaces are removed;
- letters are case-folded;
- when applied to *source* lines, a leading list, block-quote or heading marker (regular expression
  `^\s*(?:>\s*)*(?:[-+*]|\d+[.)])?\s+(?=\S)`) is replaced by a single space;
- the end of each source line is treated as whitespace.

While normalising source lines, the engine records a **position map** `posAt[i] = (line, column)` giving, for each
character `i` of the normalised text, the 1-based line and 1-based code-point column of the source character it came
from. While normalising rendered text, it records `charAt[i] = (text node, offset)` for each normalised character.
Because syntax characters are removed on both sides, the normalised source and the normalised rendered text of the same
content coincide even though their raw forms differ (FIG. 8).

### 7.4 Rendered selection → precise source range (FIG. 4)

On a text selection in the rendering pane:

1. **Word snapping in the view.** The selection's DOM range is widened so that each end lies on a word boundary, where
   word characters are letters, digits, `_`, `-` and `'`. The widening walks across adjacent text nodes of the same block,
   so a word split by inline formatting (`co<strong>mm</strong>ent`) is treated as one word, but never leaves the block
   in which the end lies. The snapped range replaces the selection, so the quote, the pending highlight and the source
   columns derived next all describe the same text.
2. **Coarse range.** The nearest ancestors carrying `data-line-start` of the range's start and end nodes give line ranges
   `[s1, e1]` and `[s2, e2]`; the coarse range is `[min(s1, s2), max(e1, e2)]`.
3. **Character map.** The source lines of the coarse range are normalised with a position map (§7.3).
4. **Locate.** The selected text is normalised to a *needle*; all occurrences of the needle in the normalised source are
   found. If there are none, no column range is produced (and the line-level path of step 7 is used).
5. **Disambiguate.** If there are several occurrences and the selection lies within one block, the rendered text of that
   block preceding the selection start is normalised; its length `p` is compared with the occurrence positions, and the
   first occurrence at or after `p` is chosen (the last occurrence if none is). This selects the instance of a repeated
   word that the reviewer actually selected.
6. **Map and snap.** The chosen occurrence's first and last normalised characters are mapped through `posAt` to source
   `(line, column)`; the start column is moved left and the end column right to the nearest word boundary in the source
   line. The result is `{startLine, startCol (inclusive), endLine, endCol (exclusive)}`.
7. **Line-level narrowing (also used for images and as a fallback).** If the normalised needle occurs exactly once within
   the coarse range, the line range is narrowed to the lines that contain it; otherwise the coarse range is kept.

For an image, the anchor is the image's own block; the line range is narrowed by the file name from `data-source-src`
(or, failing that, the alt text); the quote is the alt text or file name and the comment is marked as an image comment.
No column range is produced.

While the reviewer composes the comment, the snapped DOM range is registered in a browser highlight registry under a
fixed name (e.g. the CSS Custom Highlight API, `CSS.highlights.set("mdprc-pending", new Highlight(range))`) and styled
through a corresponding pseudo-element. This keeps the selected words visibly highlighted while keyboard focus is in
the comment field, **without modifying the rendered document tree**, so the source-line attributes and later
highlights are unaffected. The registration is removed on post, cancel or Escape. Where no registry exists, the step is
skipped.

### 7.5 Anchor computation against diff hunks (FIG. 5)

Given the selected source lines `[start, end]` and the file's hunks:

1. If some hunk `(first, last)` satisfies `first ≤ start` and `end ≤ last`, the anchor is a **line comment** on
   `start..end` (multi-line where `start < end`).
2. Otherwise, for every hunk, the overlap `[max(start, first), min(end, last)]` is computed; if any is non-empty, the
   anchor is a line comment on the **largest overlap**, flagged *clamped*, with a label such as "lines 14–15 (the part
   of lines 12–15 inside the diff)".
3. Otherwise the anchor is a **file-level** comment, and the body includes a note naming the requested lines.

The same algorithm is implemented in the client (150) — with hunks reconstructed as runs of consecutive commentable
lines — to **preview** the label in the composer before posting, including the column range ("line 12, columns 5–18",
or "lines 12–14, from line 12 column 5 to line 14 column 18"). The server (230) is authoritative and returns the final
label with the posted comment. As a result, no submission is rejected by the hosting service because of hunk
boundaries, and the reviewer knows in advance where the comment will appear.

### 7.6 Composing and posting the comment; the hidden range marker (FIG. 6)

The comment composer (250) builds the body as: a quote block of the selection (whitespace collapsed, truncated to 300
characters with an ellipsis; prefixed with an image symbol for image comments); for file-level anchors, a note naming
the lines; and the reviewer's text. When the request includes a column range, the marker codec (240) appends a single
marker of the form

```
<!-- mdprc:{"v":1,"start":[L1,C1],"end":[L2,C2]} -->
```

where `L` are 1-based source lines and `C` are 1-based code-point columns, `start` inclusive and `end` exclusive, and
`v` is a format version. Because the hosting service's renderer does not display HTML comments, the comment appears on
the hosting service as an ordinary line comment containing the quote and the reviewer's text. The request is validated
server-side (columns ≥ 1; end not before start on a single line) and rejected otherwise. The marker is written only by
the server, giving a single canonical format.

The provider interface (270) then creates the review comment through the hosting service's API, using the computed
anchor (path, head commit, right side, `start_line` / `line`, or file-level subject type).

### 7.7 Reading comments back (FIG. 7)

When a file is opened, the server lists the change request's review comments for that path, groups them into threads
(root comment and replies), and obtains each thread's **resolved** and **outdated** status (e.g. through the hosting
service's GraphQL API; a comment is also treated as outdated when its current diff position no longer exists). Threads
are ordered file-level first, then active line threads by line, then outdated threads.

For each comment body, the marker codec:

- matches the marker **only when it is the last element of the body** (regular expression anchored to end of string),
  so marker-like text inside a code span or quoted earlier in the comment is ignored;
- parses the JSON payload and accepts it only if it is an object with `v == 1` and `start` / `end` each a list of two
  integers; anything else yields "no range" and is never echoed;
- returns the body with the marker removed, and the range (or none) as a separate field.

The marker therefore never appears in the thread pane, the editor, or any rendered comment body. When a comment is
**edited**, the client sends the new text together with the range it received, and the server re-appends the marker,
so the precise highlight survives edits. Replies, editing and deletion are restricted to the authenticated user's own
comments.

### 7.8 Reconstructing highlights in the rendered view (FIG. 7)

For each thread, the highlight engine (160) first removes earlier highlights, then:

**(a) With a range.** It selects the leaf blocks whose `[data-line-start, data-line-end]` intersects
`[startLine, endLine]`.

- *Single block:* it builds the source needle by slicing the source from `(startLine, startCol)` to `(endLine, endCol)`
  in code points and normalising it; it builds the block's normalised rendered text with its `charAt` map; it computes
  `k`, the number of occurrences of the needle in the normalised source of the start line *before* `startCol`; it takes
  the `k`-th occurrence of the needle in the rendered text (falling back to the first), maps the first and last
  characters through `charAt` to DOM positions (accounting for surrogate pairs), and wraps that DOM range.
- *Several blocks:* in the first block, from the located start of the needle to the end of the block; every middle block
  entirely; in the last block, from its start to the located end of the needle.
- Each wrapped range is placed inside a highlight element (`<mark class="md-comment-mark" data-comment-id=ID>`). One
  comment may therefore produce several elements sharing the same identifier, e.g. when the range spans bold text, links
  or two paragraphs.

**(b) Without a range (comments made elsewhere, or before the marker existed).** If the body begins with a quote block
and the normalised quote occurs **exactly once** in the normalised text of the commented lines, that text is wrapped as
in (a).

**(c) Otherwise** the commented blocks are tinted as a whole.

Clicking a highlight element focuses the thread with that identifier in the thread pane; selecting a thread card
scrolls the first of its highlight elements into view and briefly flashes all of them (or the tinted blocks under
fallback (c)). The pending highlight (§7.4) and the permanent highlights are visually distinct.

### 7.9 Further embodiments and variations

1. The marker may use any construct that the hosting service accepts but does not display (e.g. HTML comments,
   link-reference definitions with no references, zero-width characters encoding the payload, or hidden metadata
   fields where a host provides them); the payload may be encoded as JSON, key-value text, base64 or a compact binary
   form, and may additionally include a content hash of the commented text so that the client can detect that the text
   has moved and re-locate it (e.g. by searching neighbouring lines of a later revision).
2. Ranges may be expressed in code points (as described), UTF-16 units, bytes, or grapheme clusters; or as
   character offsets from the file start.
3. Word snapping may use locale-aware segmentation (e.g. `Intl.Segmenter`), sentence snapping, or no snapping.
4. The diff-hunk constraint and clamping apply to any host that restricts inline comments to diff regions; for hosts
   that accept comments on any line, step 2 of §7.5 is skipped.
5. The rendering engine may use any parser that reports block source positions; for parsers that report inline source
   positions too, the normalised maps may be replaced or supplemented by direct inline positions.
6. The client may be a browser extension that augments the hosting service's own "rich diff" / preview, an IDE plug-in,
   or a desktop application; the server functions may run in the client when the credential can be held securely.
7. A provider interface with a deterministic fake implementation enables testing without network access.
8. Every call to the hosting service may be recorded by an observability component (290) (operation, duration,
   outcome) for diagnostics.

## 8. CLAIMS

*Claims are a starting draft for the attorney; scope, wording and dependency structure should be revised for the
target jurisdictions and prior art found in a search.*

**Claim 1.** A computer-implemented method for reviewing a markup document changed in a change request of a
version-control hosting service, the method comprising:
 (a) obtaining source text of the markup document at a revision of the change request and diff information identifying
 one or more hunks, each hunk being a range of source lines in which the hosting service accepts line comments;
 (b) rendering the source text into a rendered document in which each of a plurality of rendered block elements is
 associated with a first and a last source line from which it was produced;
 (c) receiving a selection of rendered text in the rendered document made by a user;
 (d) determining a source range for the selection, comprising a start source line and start column and an end source
 line and end column, by:
  (i) determining a candidate line range from the source lines associated with the rendered block elements containing
  the start and the end of the selection,
  (ii) generating a normalised source text from the source lines of the candidate line range together with a position
  map associating each character of the normalised source text with a source line and column, wherein generating the
  normalised source text comprises removing markup syntax characters and collapsing whitespace,
  (iii) normalising the selected rendered text in the same manner, and locating it in the normalised source text, and
  (iv) mapping the first and last located characters through the position map to the start and end source positions;
 (e) determining, from the source range and the one or more hunks, an anchor accepted by the hosting service;
 (f) composing a comment body comprising text entered by the user and a machine-readable marker encoding the start and
 end source positions, the marker being contained in a construct that the hosting service does not display when
 rendering the comment; and
 (g) submitting the comment body with the anchor to the hosting service as a review comment of the change request.

**Claim 2.** The method of claim 1, wherein determining the anchor comprises: when the selected source lines lie within a
single hunk, anchoring the comment to the selected source lines; when they do not, but overlap at least one hunk,
anchoring the comment to the largest overlap between the selected source lines and any single hunk; and otherwise
anchoring the comment to the file as a whole and including in the comment body an indication of the selected source
lines.

**Claim 3.** The method of claim 2, further comprising, before submitting, displaying to the user a description of the
anchor that will be used, including an indication that the anchor was reduced to the overlap or made file-level, and
the start and end columns.

**Claim 4.** The method of claim 1, further comprising, before determining the source range, extending the selection in
the rendered document at each end to a word boundary, including across adjacent text nodes of the same block element
produced by inline formatting, such that a quotation of the selection included in the comment body, a displayed
highlight of the selection, and the source range correspond to the same text.

**Claim 5.** The method of claim 4, further comprising extending the start column and the end column to word boundaries
within the respective source lines.

**Claim 6.** The method of claim 1, wherein, when the normalised selected text occurs more than once in the normalised
source text, locating comprises determining a length of normalised rendered text that precedes the start of the
selection within its block element, and choosing the first occurrence located at or after that length.

**Claim 7.** The method of claim 1, wherein generating the normalised source text further comprises replacing a leading
list-item, block-quote or heading marker of each source line by whitespace and treating each line end as whitespace.

**Claim 8.** The method of claim 1, further comprising:
 (h) retrieving review comments of the change request from the hosting service;
 (i) for a retrieved comment body, detecting the marker only when it is the terminal element of the comment body,
 validating its structure and version, extracting the start and end source positions, and removing the marker from the
 comment body before the comment body is displayed; and
 (j) highlighting, in the rendered document, the rendered text corresponding to the extracted source positions.

**Claim 9.** The method of claim 8, wherein highlighting comprises:
 selecting the rendered block elements whose associated source lines intersect the extracted source lines;
 generating a source needle by normalising the source text between the extracted start and end positions;
 generating normalised rendered text of the selected block elements with a map from each normalised character to a
 text node and offset in the rendered document;
 determining a number of occurrences of the source needle in the normalised source text of the start line before the
 start column, and locating the corresponding occurrence of the needle in the normalised rendered text; and
 wrapping the rendered text between the mapped text-node positions in one or more highlight elements associated with an
 identifier of the comment.

**Claim 10.** The method of claim 9, wherein, when the extracted source positions span a plurality of rendered block
elements or inline elements, a plurality of highlight elements sharing the identifier of the comment are created, and
wherein activating any of the highlight elements focuses the corresponding comment thread in a comment pane, and
selecting the comment thread in the comment pane scrolls to and visually emphasises all of the highlight elements.

**Claim 11.** The method of claim 8, further comprising, for a retrieved comment lacking a valid marker: when the comment
body begins with a quotation whose normalised text occurs exactly once in the normalised text of the commented source
lines, highlighting that text; and otherwise highlighting the rendered block elements of the commented source lines as
a whole.

**Claim 12.** The method of claim 8, further comprising, upon a request to edit a comment, presenting the comment body
without the marker for editing and, on saving, appending to the edited comment body a marker encoding the same start
and end source positions.

**Claim 13.** The method of claim 1, further comprising, while the user composes the comment, registering a range
corresponding to the selection with a highlight registry of a rendering client such that the selection remains visibly
highlighted while input focus is in a comment input field, without modifying the element tree of the rendered document,
and removing the registration upon submission or cancellation.

**Claim 14.** The method of claim 1, wherein rendering comprises associating source lines with tight list items whose
paragraph produces no element, with fenced and indented code blocks, and with raw markup blocks wrapped in a container
element; and visually marking each rendered leaf block element whose associated source lines include a line added by
the change request.

**Claim 15.** The method of claim 1, further comprising receiving a selection of an image in the rendered document,
anchoring a comment on the image to the source lines containing an original reference to the image as written in the
source text, narrowed by the file name or alternative text of the image, and composing the comment body with a
quotation identifying the image.

**Claim 16.** The method of claim 1, wherein images referenced by relative paths in the source text are loaded through a
server that holds a credential for the hosting service and that verifies that each path stays within the repository,
is of an allowed image type and is within a size limit, and serves the image with headers preventing execution of
active content, such that the credential is not exposed to the client rendering the document.

**Claim 17.** A system comprising one or more processors and memory storing instructions that, when executed by the one
or more processors, cause the system to perform the method of any one of claims 1 to 16.

**Claim 18.** A non-transitory computer-readable medium storing instructions that, when executed by one or more
processors, cause the one or more processors to perform the method of any one of claims 1 to 16.

**Claim 19.** A computer-implemented method of persisting a sub-line range of a review comment on a hosting service
whose comment data model stores only line positions, comprising: appending to the comment body, as its terminal
element, a versioned machine-readable marker encoding a start and end position each comprising a line and a column,
contained in a construct not displayed by the hosting service's comment renderer; submitting the comment as a line
comment; and, on retrieval of the comment by any client, recognising the marker only when it is the terminal element of
the body, removing it from the displayed body, and using the encoded positions to highlight the corresponding text in a
rendered view of the commented document; whereby the sub-line range is shared among all users and clients of the
hosting service without a separate data store and without modification of the hosting service.

**Claim 20.** The method of claim 19, wherein using the encoded positions to highlight comprises mapping the positions to
rendered text through a normalisation that removes markup syntax characters and collapses whitespace in both the source
text and the rendered text, and disambiguating repeated text by counting occurrences preceding the start position.

## 9. ABSTRACT

A system lets a reviewer comment on a markup document (e.g. Markdown) in a version-control change request directly from
its rendered view, at word precision. The document is rendered with source-line attributes on every block. A selection
is snapped to whole words and mapped to source line/column positions through a normalised character map that removes
markup syntax and collapses whitespace on both source and rendered text, with repeated words disambiguated by position.
The comment's anchor is computed against the diff hunks — exact lines, the largest overlap with one hunk, or a
file-level comment — so the hosting service always accepts it. The exact range is stored as a versioned marker in a
non-displayed construct at the end of the comment body, so the service shows a normal line comment while the range
travels with the comment. On retrieval, the marker is strictly parsed, removed from display, preserved on edit, and
mapped back to rendered text to highlight exactly the commented words, with fallbacks for comments without a marker.

---

## APPENDIX A — Notes for the applicant and attorney (not part of the filing)

1. **Prior art to search** (and to describe fairly in §4): GitHub "rich diff" for prose, GitHub suggested changes and
   multi-line comments; GitLab / Bitbucket merge-request comments; review tools for rendered documents (e.g. ReviewNB for
   notebooks, Google Docs / Word comments anchored to text ranges, Hypothesis web annotation with text-quote and
   text-position selectors — the W3C Web Annotation model is close prior art for quote-based re-anchoring); source maps
   in Markdown renderers (markdown-it `token.map`, VS Code Markdown preview scroll-sync); hidden HTML-comment metadata
   used by bots (e.g. CI and code-review bots that embed state in PR comments). The combination in claims 1, 8–9 and 19
   (rendered-view selection → hunk-aware anchor → hidden in-body range → strict tail-only parsing → normalised reverse
   mapping) is where novelty most likely lies; expect the attorney to narrow claim 19 if marker-in-comment prior art is
   found.
2. **Inventorship.** List everyone who contributed to the *claimed* ideas (conception), not only who wrote the code.
   Code written by an AI-assisted loop does not itself make an AI an inventor; confirm human conception of each claimed
   feature (the work orders record the product-owner decisions, e.g. WO-009 §3, dated 2026-11-23, which is useful
   evidence of conception date).
3. **Ownership.** Check employment / contractor agreements: a tool built while employed may belong to the employer.
4. **Dates.** Earliest evidence: repository created 2026-11-22; WO-005 (comment on selection) and WO-009 (exact words,
   hidden marker) on 2026-11-22/23. Keep the repository private until filing.
5. **Software patentability.** In the US (Alice / §101) and EP (technical character), emphasise the technical effects in
   §5 (no rejected submissions, no external data store, data integrity of ranges across clients, non-mutating highlight).
6. **Formal drawings** should be produced from the text figures in §6.
