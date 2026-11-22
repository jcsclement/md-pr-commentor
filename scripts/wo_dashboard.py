"""Work order dashboard (copied from the agentic-crm factory, WO-010 there).

Reads every work order in ralph/work-orders/ (status, size, priority, open questions, acceptance-criteria progress,
dependencies, and the Branch / PR rows that are the source of truth for the work order -> branch -> PR mapping),
adds live state from git (branch exists, commits ahead of main, last commit) and GitHub through the `gh` CLI (PR
state, review decision, CI checks, merge time), and factory metrics from ralph/metrics/ledger.jsonl when the Ralph
loop has written one. Writes:

  ralph/work-orders/DASHBOARD.md     committed; renders on GitHub
  ralph/work-orders/dashboard.html   local, richer view (git-ignored)

  python scripts/wo_dashboard.py              full run (git + GitHub)
  python scripts/wo_dashboard.py --offline    work order files only (no git, no network)
  python scripts/wo_dashboard.py --record     also write PRs found on GitHub for a recorded branch into the
                                              work order's PR row (keeps the mapping current)

Standard library only. Exit code 0 even when GitHub is unreachable (the dashboard says so); 2 on a parse error.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WO_DIR = ROOT / "ralph" / "work-orders"
LEDGER = ROOT / "ralph" / "metrics" / "ledger.jsonl"
STATUSES = ("draft", "approved", "in-production", "in-review", "done", "rejected")
NONE_VALUES = {"", "—", "-", "none", "n/a"}


@dataclass
class WorkOrder:
    id: str
    title: str
    path: Path
    fields: dict[str, str]
    acs: list[tuple[str, bool]] = field(default_factory=list)
    open_questions: int = 0
    depends_on: list[str] = field(default_factory=list)
    # live state
    branch_exists: bool | None = None
    ahead: int | None = None
    last_commit: str | None = None
    pr: dict | None = None
    pr_found_unrecorded: dict | None = None
    metrics: dict = field(default_factory=dict)

    @property
    def status(self) -> str:
        return self.fields.get("Status", "").strip().lower()

    @property
    def branch(self) -> str | None:
        value = self.fields.get("Branch", "").strip().strip("`").strip()
        return None if value.split(" ")[0].lower() in NONE_VALUES else value.split(" ")[0].strip("`")

    @property
    def pr_ref(self) -> tuple[str | None, int | None]:
        m = re.search(r"(?:([\w.-]+/[\w.-]+))?#(\d+)", self.fields.get("PR", ""))
        return (m.group(1), int(m.group(2))) if m else (None, None)

    @property
    def size(self) -> str:
        return (self.fields.get("Size", "—").split(" (")[0].strip()) or "—"

    @property
    def approved_on(self) -> date | None:
        m = re.search(r"(\d{4}-\d{2}-\d{2})", self.fields.get("Approved by / on", ""))
        return date.fromisoformat(m.group(1)) if m else None


# --- parsing ----------------------------------------------------------------------------------------------------


def parse(path: Path) -> WorkOrder:
    text = path.read_text(encoding="utf-8")
    m = re.search(r"^# (WO-\d{3}): (.+)$", text, re.M)
    if not m:
        raise ValueError(f"{path.name}: no '# WO-nnn: title' heading")
    fields = {k.strip(): v.strip() for k, v in re.findall(r"^\| \*\*(.+?)\*\* \| (.*?) \|\s*$", text, re.M)}
    wo = WorkOrder(m.group(1), m.group(2).strip(), path, fields)
    if fields.get("Id") != wo.id:
        raise ValueError(f"{path.name}: Id row '{fields.get('Id')}' doesn't match the heading {wo.id}")
    if wo.status not in STATUSES:
        raise ValueError(f"{path.name}: status '{wo.status}' is not one of {', '.join(STATUSES)}")
    for key in ("Branch", "PR"):
        if key not in fields:
            raise ValueError(f"{path.name}: missing the **{key}** row (work order -> branch/PR mapping)")
    for row in re.findall(r"^\| (AC-\d+) \|(.*)$", text, re.M):
        last = row[1].rstrip().rstrip("|").split("|")[-1].strip()
        wo.acs.append((row[0], "✅" in last or last.lower() in ("done", "yes", "x", "[x]")))
    oq = re.search(r"^## \d+\. Open questions\s*$(.*?)(?=^## |\Z)", text, re.M | re.S)
    if oq:
        wo.open_questions = len(re.findall(r"^\d+\. ", oq.group(1), re.M))
    wo.depends_on = sorted(set(re.findall(r"WO-\d{3}", fields.get("Stage", ""))) - {wo.id})
    return wo


def load_all() -> list[WorkOrder]:
    return [parse(p) for p in sorted(WO_DIR.glob("WO-*.md"))]


# --- live state -------------------------------------------------------------------------------------------------


def _run(args: list[str]) -> str | None:
    try:
        out = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=60, encoding="utf-8")
    except (OSError, subprocess.TimeoutExpired):
        return None
    return out.stdout.strip() if out.returncode == 0 else None


def _gh() -> str | None:
    found = shutil.which("gh")
    if found:
        return found
    for candidate in (Path(r"C:\Program Files\GitHub CLI\gh.exe"),):
        if candidate.exists():
            return str(candidate)
    return None


def _repo() -> str | None:
    url = _run(["git", "remote", "get-url", "origin"]) or ""
    m = re.search(r"github\.com[:/]([\w.-]+/[\w.-]+?)(?:\.git)?$", url)
    return m.group(1) if m else None


PR_FIELDS = "number,url,title,state,isDraft,reviewDecision,mergedAt,createdAt,statusCheckRollup,headRefName"


def add_live_state(wos: list[WorkOrder]) -> list[str]:
    notes: list[str] = []
    gh, repo = _gh(), _repo()
    if not gh:
        notes.append("GitHub CLI (`gh`) not found: PR, review and CI state not shown.")
    elif not repo:
        notes.append("No GitHub `origin` remote: PR state not shown.")
    for wo in wos:
        b = wo.branch
        if b:
            wo.branch_exists = _run(["git", "rev-parse", "--verify", "--quiet", f"refs/heads/{b}"]) is not None \
                or _run(["git", "rev-parse", "--verify", "--quiet", f"refs/remotes/origin/{b}"]) is not None
            if wo.branch_exists:
                ref = b if _run(["git", "rev-parse", "--verify", "--quiet", f"refs/heads/{b}"]) else f"origin/{b}"
                ahead = _run(["git", "rev-list", "--count", f"main..{ref}"])
                wo.ahead = int(ahead) if ahead and ahead.isdigit() else None
                wo.last_commit = _run(["git", "log", "-1", "--format=%cs %h %s", ref])
        if not (gh and repo):
            continue
        owner_repo, number = wo.pr_ref
        if number:
            out = _run([gh, "pr", "view", str(number), "--repo", owner_repo or repo, "--json", PR_FIELDS])
            if out:
                wo.pr = json.loads(out)
            else:
                notes.append(f"{wo.id}: PR #{number} could not be read from GitHub.")
        elif b:
            out = _run([gh, "pr", "list", "--repo", repo, "--head", b, "--state", "all", "--json", PR_FIELDS])
            found = json.loads(out) if out else []
            if found:
                wo.pr_found_unrecorded = found[0]
    return notes


def add_metrics(wos: list[WorkOrder]) -> bool:
    """Factory metrics from the Ralph loop's ledger, when it exists."""
    if not LEDGER.exists():
        return False
    by_wo: dict[str, list[dict]] = {}
    for line in LEDGER.read_text(encoding="utf-8").splitlines():
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            continue
        if row.get("work_order"):
            by_wo.setdefault(row["work_order"], []).append(row)
    for wo in wos:
        rows = by_wo.get(wo.id, [])
        items = [r for r in rows if r.get("kind", "item") == "item"]
        if items:
            wo.metrics = {
                "items": len(items),
                "iterations": sum(int(r.get("iterations", 0)) for r in items),
                "first_pass": sum(1 for r in items if r.get("first_pass")),
                "cost_usd": round(sum(float(r.get("cost_usd", 0) or 0) for r in items), 2),
            }
    return True


def record_found_prs(wos: list[WorkOrder]) -> list[str]:
    changed = []
    for wo in wos:
        pr = wo.pr_found_unrecorded
        if not pr:
            continue
        repo = _repo()
        text = wo.path.read_text(encoding="utf-8")
        new = re.sub(r"^\| \*\*PR\*\* \| .*? \|\s*$", f"| **PR** | {repo}#{pr['number']} |", text, count=1, flags=re.M)
        if new != text:
            wo.path.write_text(new, encoding="utf-8", newline="\n")
            wo.fields["PR"], wo.pr, wo.pr_found_unrecorded = f"{repo}#{pr['number']}", pr, None
            changed.append(f"{wo.id} -> {repo}#{pr['number']}")
    return changed


# --- derived values ---------------------------------------------------------------------------------------------


def ci_summary(pr: dict | None) -> str:
    if not pr:
        return "—"
    checks = pr.get("statusCheckRollup") or []
    if not checks:
        return "no checks"
    counts: dict[str, int] = {}
    for c in checks:
        state = (c.get("conclusion") or c.get("state") or c.get("status") or "unknown").lower()
        state = {"success": "pass", "neutral": "pass", "skipped": "skip", "failure": "fail", "cancelled": "fail",
                 "timed_out": "fail", "action_required": "fail", "in_progress": "pending", "queued": "pending",
                 "pending": "pending", "expected": "pending"}.get(state, state)
        counts[state] = counts.get(state, 0) + 1
    order = ("fail", "pending", "pass", "skip")
    return " · ".join(f"{counts[k]} {k}" for k in order if k in counts) or "—"


def pr_state(pr: dict | None) -> str:
    if not pr:
        return "—"
    if pr.get("mergedAt"):
        return "merged"
    state = (pr.get("state") or "").lower()
    return "draft" if state == "open" and pr.get("isDraft") else state or "—"


def lead_time(wo: WorkOrder, today: date) -> str:
    start = wo.approved_on
    if not start:
        return "—"
    if wo.pr and wo.pr.get("mergedAt"):
        end = datetime.fromisoformat(wo.pr["mergedAt"].replace("Z", "+00:00")).date()
        return f"{(end - start).days} d (merged)"
    if wo.status in ("done", "rejected"):
        return "—"
    return f"{(today - start).days} d open"


def problems(wo: WorkOrder, live: bool) -> list[str]:
    out = []
    if wo.status in ("in-production", "in-review") and not wo.branch:
        out.append("in progress but no branch recorded")
    if wo.status == "in-review" and not wo.pr_ref[1] and not wo.pr_found_unrecorded:
        out.append("in review but no PR")
    if wo.status == "done":
        if live and wo.pr_ref[1] and pr_state(wo.pr) != "merged":
            out.append("done but its PR is not merged")
        if wo.acs and not all(d for _, d in wo.acs):
            out.append("done but not every acceptance criterion is ticked")
    if wo.status in ("approved", "in-production", "in-review", "done") and wo.open_questions:
        out.append(f"{wo.status} with {wo.open_questions} open question(s)")
    if live and wo.branch and wo.branch_exists is False:
        out.append(f"branch `{wo.branch}` not found")
    if wo.pr_found_unrecorded:
        out.append(f"PR #{wo.pr_found_unrecorded['number']} found for the branch but not recorded (run with --record)")
    return out


# --- rendering --------------------------------------------------------------------------------------------------


def _pr_link(wo: WorkOrder, repo: str | None) -> str:
    owner_repo, number = wo.pr_ref
    if not number:
        return "—"
    url = (wo.pr or {}).get("url") or (f"https://github.com/{owner_repo or repo}/pull/{number}" if (owner_repo or repo) else None)
    return f"[#{number}]({url})" if url else f"#{number}"


def render_md(wos: list[WorkOrder], notes: list[str], live: bool, has_ledger: bool, now: datetime) -> str:
    repo = _repo() if live else None
    today = now.date()
    counts = {s: sum(1 for w in wos if w.status == s) for s in STATUSES}
    L = [
        "# Work order dashboard",
        "",
        f"Generated {now.strftime('%Y-%m-%d %H:%M')} UTC by `scripts/wo_dashboard.py`"
        f"{'' if live else ' (offline: work order files only)'}. Do not edit by hand; re-run "
        "`.\\scripts\\wo-dashboard.ps1`. Source of truth for the mapping: each work order's **Branch** and **PR** rows.",
        "",
        "**" + " · ".join(f"{counts[s]} {s}" for s in STATUSES if counts[s]) + f"** · {len(wos)} work orders",
        "",
        "## Work orders",
        "",
        "| WO | Title | Status | Size | Priority | Open questions | Acceptance criteria | Depends on |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for w in wos:
        done = sum(1 for _, d in w.acs if d)
        L.append(f"| [{w.id}]({w.path.name}) | {w.title} | {w.status} | {w.size} | "
                 f"{w.fields.get('Priority', '—')} | {w.open_questions or '—'} | {done}/{len(w.acs)} | "
                 f"{', '.join(w.depends_on) or '—'} |")
    L += [
        "",
        "## Branch, PR and CI",
        "",
        "| WO | Branch | Ahead of main | Last commit | PR | PR state | Review | CI | Lead time |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for w in wos:
        branch = f"`{w.branch}`" + ("" if not live or w.branch_exists else " ⚠ missing") if w.branch else "—"
        review = ((w.pr or {}).get("reviewDecision") or "—").replace("_", " ").lower() if w.pr else "—"
        L.append(f"| {w.id} | {branch} | {w.ahead if w.ahead is not None else '—'} | "
                 f"{(w.last_commit or '—').replace('|', '/')} | {_pr_link(w, repo)} | {pr_state(w.pr)} | {review} | "
                 f"{ci_summary(w.pr)} | {lead_time(w, today)} |")
    L += ["", "## Factory metrics", ""]
    if has_ledger:
        L += ["| WO | Items | Iterations | First-pass items | Agent cost (USD) |", "|---|---|---|---|---|"]
        for w in wos:
            m = w.metrics
            L.append(f"| {w.id} | {m.get('items', '—')} | {m.get('iterations', '—')} | {m.get('first_pass', '—')} | "
                     f"{m.get('cost_usd', '—')} |")
    else:
        L.append("No Ralph metrics ledger yet (`ralph/metrics/ledger.jsonl`, written by the loop driver once it "
                 "exists). Lead time above is computed from the approval date and the PR merge time.")
    issues = [(w.id, p) for w in wos for p in problems(w, live)]
    L += ["", "## Mapping and consistency checks", ""]
    L += [f"- **{i}**: {p}" for i, p in issues] or ["None."]
    if notes:
        L += ["", "## Notes", ""] + [f"- {n}" for n in notes]
    return "\n".join(L) + "\n"


STATUS_COLORS = {"draft": "#8a94a6", "approved": "#2f6fdf", "in-production": "#c27b00", "in-review": "#7a4fd1",
                 "done": "#1f8a4c", "rejected": "#b23a3a"}


def render_html(wos: list[WorkOrder], notes: list[str], live: bool, has_ledger: bool, now: datetime) -> str:
    repo = _repo() if live else None
    today = now.date()
    e = html.escape
    cards = []
    for w in wos:
        done = sum(1 for _, d in w.acs if d)
        pct = int(100 * done / len(w.acs)) if w.acs else 0
        owner_repo, number = w.pr_ref
        pr_url = (w.pr or {}).get("url") or (f"https://github.com/{owner_repo or repo}/pull/{number}" if number and (owner_repo or repo) else None)
        pr = f'<a href="{e(pr_url)}">#{number}</a> · {e(pr_state(w.pr))}' if number and pr_url else ("#" + str(number) if number else "—")
        issues = "".join(f"<li>{e(p)}</li>" for p in problems(w, live))
        m = w.metrics
        cards.append(f"""
<article>
  <header><span class="id">{e(w.id)}</span><span class="st" style="background:{STATUS_COLORS.get(w.status, '#666')}">{e(w.status)}</span></header>
  <h2><a href="{e(w.path.name)}">{e(w.title)}</a></h2>
  <div class="meta">{e(w.fields.get('Priority', '—'))} · size {e(w.size)}{' · depends on ' + e(', '.join(w.depends_on)) if w.depends_on else ''}{' · <b>' + str(w.open_questions) + ' open question(s)</b>' if w.open_questions else ''}</div>
  <div class="bar" title="{done} of {len(w.acs)} acceptance criteria done"><i style="width:{pct}%"></i></div>
  <div class="small">Acceptance criteria {done}/{len(w.acs)}</div>
  <dl>
    <dt>Branch</dt><dd>{('<code>' + e(w.branch) + '</code>' + ('' if not live or w.branch_exists else ' ⚠ missing')) if w.branch else '—'}{f' · {w.ahead} ahead of main' if w.ahead is not None else ''}</dd>
    <dt>Last commit</dt><dd>{e(w.last_commit or '—')}</dd>
    <dt>PR</dt><dd>{pr}</dd>
    <dt>Review</dt><dd>{e(((w.pr or {}).get('reviewDecision') or '—').replace('_', ' ').lower())}</dd>
    <dt>CI</dt><dd>{e(ci_summary(w.pr))}</dd>
    <dt>Lead time</dt><dd>{e(lead_time(w, today))}</dd>
    <dt>Factory</dt><dd>{e(f"{m['items']} items · {m['iterations']} iterations · {m['first_pass']} first-pass · ${m['cost_usd']}") if m else '—'}</dd>
  </dl>
  {f'<ul class="warn">{issues}</ul>' if issues else ''}
</article>""")
    counts = " · ".join(f"{sum(1 for w in wos if w.status == s)} {s}" for s in STATUSES if any(w.status == s for w in wos))
    note_html = "".join(f"<li>{e(n)}</li>" for n in notes)
    return f"""<!doctype html><html><head><meta charset="utf-8"><title>Work order dashboard</title>
<style>
body{{font:14px system-ui,Segoe UI,sans-serif;margin:24px;background:#f5f6f8;color:#1d2330}}
h1{{margin:0 0 4px}} .muted{{color:#5b6573}} .grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:14px;margin-top:16px}}
article{{background:#fff;border:1px solid #e2e5ea;border-radius:10px;padding:14px}} article header{{display:flex;justify-content:space-between;align-items:center}}
.id{{font-weight:700}} .st{{color:#fff;border-radius:999px;padding:2px 10px;font-size:12px}} h2{{font-size:15px;margin:8px 0 4px}} h2 a{{color:inherit;text-decoration:none}}
.meta,.small{{color:#5b6573;font-size:12.5px}} .bar{{height:6px;background:#eef1f5;border-radius:4px;margin:10px 0 2px;overflow:hidden}} .bar i{{display:block;height:100%;background:#1f8a4c}}
dl{{display:grid;grid-template-columns:90px 1fr;gap:3px 8px;margin:10px 0 0;font-size:13px}} dt{{color:#5b6573}} dd{{margin:0}} code{{background:#eef1f5;padding:1px 4px;border-radius:3px}}
.warn{{margin:10px 0 0;padding-left:18px;color:#9a5b00;font-size:12.5px}}
</style></head><body>
<h1>Work order dashboard</h1>
<div class="muted">Generated {now.strftime('%Y-%m-%d %H:%M')} UTC{'' if live else ' (offline)'} · {e(counts)} · re-run <code>.\\scripts\\wo-dashboard.ps1</code></div>
{f'<ul class="warn">{note_html}</ul>' if note_html else ''}
<div class="grid">{''.join(cards)}</div>
</body></html>
"""


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--offline", action="store_true", help="work order files only: no git, no GitHub")
    ap.add_argument("--record", action="store_true", help="write PRs found on GitHub into the work orders' PR rows")
    ap.add_argument("--out-dir", type=Path, default=WO_DIR, help="where to write DASHBOARD.md and dashboard.html")
    args = ap.parse_args(argv)
    try:
        wos = load_all()
    except ValueError as exc:
        print(f"wo-dashboard: {exc}", file=sys.stderr)
        return 2
    live = not args.offline
    notes = add_live_state(wos) if live else []
    if live and args.record:
        for change in record_found_prs(wos):
            print(f"recorded {change}")
    has_ledger = add_metrics(wos)
    now = datetime.now(timezone.utc)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    (args.out_dir / "DASHBOARD.md").write_text(render_md(wos, notes, live, has_ledger, now), encoding="utf-8", newline="\n")
    (args.out_dir / "dashboard.html").write_text(render_html(wos, notes, live, has_ledger, now), encoding="utf-8", newline="\n")
    issues = sum(len(problems(w, live)) for w in wos)
    print(f"{len(wos)} work orders, {issues} mapping/consistency issue(s); wrote {args.out_dir / 'DASHBOARD.md'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
