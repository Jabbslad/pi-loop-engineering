# Loop Engineering — Research Digest (RESEARCHER)

**Role:** RESEARCHER (1 of 4 agents). Scope: how to implement LOOP ENGINEERING in Pi.
**Method:** `perplexity_web_search` (pro mode), seed-source verification + fan-out. Dates checked; pre-June-2026 primary sources included where they are the canonical origin and explicitly flagged.

> **Date caveat (read first):** "Loop engineering" as a *named* practice coalesced **7–8 June 2026** (Osmani's post + Steinberger's tweet, both 7 Jun 2026). The two foundational primary sources — Cherny's *Sequoia AI Ascent* talk (**20 Apr 2026**) and the *Pragmatic Engineer* "How Claude Code is built" (**4 Mar 2026**) — **predate 1 Jun 2026** but are the origin material the whole June wave builds on; they are included and clearly tagged `[PRE-JUNE / FOUNDATIONAL]`. Every other source below is **June 2026 onward**.

---

## 1. SOURCES

| # | Title | Author | Date | URL | One-line relevance |
|---|-------|--------|------|-----|--------------------|
| 1 | **Loop Engineering** | Addy Osmani | 7 Jun 2026 | https://addyosmani.com/blog/loop-engineering/ | Canonical definition: 5 building blocks + external memory; "build the loop, stay the engineer." |
| 2 | **Coding's Printing Press Moment** (Sequoia AI Ascent 2026 talk) | Boris Cherny (Anthropic) | 20 Apr 2026 `[PRE-JUNE / FOUNDATIONAL]` | https://www.youtube.com/watch?v=SlGRN8jh2PI | "I don't prompt Claude anymore… my job is to write loops." Origin of the loop-over-prompt framing. |
| 3 | **How Claude Code is built** | Gergely Orosz (Pragmatic Engineer) w/ Boris Cherny | 4 Mar 2026 `[PRE-JUNE / FOUNDATIONAL]` | https://newsletter.pragmaticengineer.com/p/how-claude-code-is-built | Glob/grep beats RAG; sub-agents keep the context window clean; verify before "done." |
| 4 | **2026 Agentic Coding Trends Report** | Anthropic | 2026 | https://resources.anthropic.com/hubfs/2026%20Agentic%20Coding%20Trends%20Report.pdf | "Quality engineering becomes agent-native" — verification moves *inside* the loop; deterministic gates + human escalation tiers. |
| 5 | **How Claude Code Works** (docs — Glossary: "agentic loop") | Anthropic | 2026 | https://code.claude.com/docs/en/how-claude-code-works (glossary: https://code.claude.com/docs/en/glossary) | Defines the native loop as "gather context → take action → verify results → repeat until done"; skills/hooks/MCP plug into loop phases. |
| 6 | **Claude Code workflows** (docs) | Anthropic | 2026 | https://code.claude.com/docs/en/workflows | A workflow is "a repeatable agentic pattern, not a prompt" — context→tools→verify→stop. |
| 7 | **`/goal` command** (docs + v2.1.139 release) | Anthropic | 11–12 May 2026 | https://code.claude.com/docs/en/goal | Native maker/checker: an **independent Haiku evaluator** judges the stop condition every turn — the built-in maker/checker split. |
| 8 | **`/loop` command** (v2.1.71) | Anthropic | 7 Mar 2026 | (covered in https://code.claude.com/docs/en/goal comparison + https://buildtolaunch.substack.com/p/claude-code-loop-how-to-keep-it-running) | Interval-driven re-run; "check again later" vs `/goal`'s "go until verifiably done." |
| 9 | **Loop engineering, tested: 47 Claude Code runs vs the hype** | The Deep Feed | 8 Jun 2026 | https://www.thedeepfeed.ai/posts/2026-06-08-loop-engineering-terminology-treadmill/ | Empirical: name is "terminology churn," but native `/goal` maker-checker + persistent `SKILL.md`/state are real, measurable shifts. |
| 10 | **Cognitive Surrender** | Addy Osmani | 2026 | https://addyosmani.com/blog/cognitive-surrender/ | Names the human-failure mode: AI output "quietly becomes your output." Core pitfall source. |
| 11 | **Loop Engineering: Should You Stop Prompting Agents…** | Firecrawl | Jun 2026 | https://www.firecrawl.dev/blog/loop-engineering | Cleanest "what a loop needs to halt" writeup: crisp objective, done-predicate, iteration cap, no-progress detection, spend cap. |
| 12 | **Designing Loops — A Practitioner's Short Field Guide** | Interesting Engineering | Jun 2026 | https://interestingengineering.substack.com/p/designing-loops-a-practitioners-short | Field census of the 3 non-negotiables: max iterations, no-progress detection, spend cap; preserve maker/checker. |
| 13 | **All about loop engineering (including the pitfalls)** | AlphaSignal / Ben Dicksey | Jun 2026 | https://www.linkedin.com/pulse/all-loop-engineering-including-pitfalls-alphasignal-wepoc | Production-ready loop anatomy + failure modes (loopmaxxing, weak verifier). |
| 14 | **Loop Engineering 101** | Daniel Moka | Jun 2026 | https://craftbettersoftware.com/p/loop-engineering-101 | "Ship code while you sleep" — plan/act/verify + stop conditions. |
| 15 | **Stopping Conditions That Actually Stop Multi-Agent Loops** | dev.to | 2026 | https://dev.to/dowhatmatters/stopping-conditions-that-actually-stop-multi-agent-loops-bnb | The "almost-passing validator oscillates forever" anti-pattern + bounded-retry budgets. |
| 16 | **Addy Osmani on X (morning triage loop)** | Addy Osmani | 7 Jun 2026 | https://x.com/addyosmani/status/2064127981161959567 | Concrete worked example: morning automation → triage skill → worktree → maker+checker sub-agents → connectors → state file. |

---

## 2. PRIMITIVES — the building blocks of a loop

Grounded in Osmani's five-blocks-plus-memory model [1][16], corroborated by the Anthropic docs glossary [5] and the empirical Deep Feed breakdown [9].

| Primitive | One-line definition | Source |
|---|---|---|
| **Automation (heartbeat)** | A scheduled or goal-triggered runner that *starts* the loop — the "timer/goal" that prompts the agent so you don't. Implemented as `/loop` (interval) or `/goal` (condition). | [1][5][7][8] |
| **Worktrees** | Isolated git working directories so parallel agents never collide on the same files; the precondition for parallelism. | [1][16] |
| **Skills (`SKILL.md`)** | Project knowledge & procedures externalised into a Markdown file so the agent stops guessing and inherits your taste/conventions every run. | [1][3][5][9] |
| **Plugins / Connectors (MCP)** | Tool bridges (CI, GitHub, Linear, DBs, APIs) letting the loop *act* on the world — open PRs, update tickets, read telemetry. | [1][5][16] |
| **Sub-agents (maker/checker)** | Separate agents with their own context windows and often different models — the *maker* does the work, an *independent checker* judges whether it's done. | [1][3][7] |
| **External memory (the 6th, "spine")** | Durable state that outlives any one conversation (a `.md` file, Linear board, `AGENTS.md`) — *"the agent forgets, the repo doesn't."* | [1][9][16] |
| **Verifiable exit gate** *(structural, not in Osmani's 5 but universal in follow-ups)* | A machine-checkable "done" condition — "could a shell script decide you're finished?" | [5][6][11][12] |
| **Iteration cap + budget** *(structural)* | Hard ceilings on turns, tokens, time, and dollars so the loop *always* terminates. | [4][11][12][15] |

---

## 3. STAGES — the cycle a loop runs (with stop condition)

The 2026 consensus cycle (the task's discover→plan→execute→verify, plus an explicit *iterate/repair* step). Evidence: Anthropic docs define the native loop as "gather context → take action → verify results → repeat until done" [5][6]; loop-engineering writing refines "gather" into a distinct **discover** trigger and adds **iterate** [9][14].

```
        ┌─── 1. DISCOVER ───┐
        │  trigger/schedule │   (automation heartbeat: cron, /loop, /goal, webhook)
        │  find the work    │   (read CI failures, issues, diffs, telemetry)
        └────────┬──────────┘
                 ▼
        ┌─── 2. PLAN ───────┐
        │  decompose goal   │   (constrained, ordered steps; load skills/memory)
        └────────┬──────────┘
                 ▼
        ┌─── 3. EXECUTE ────┐
        │  maker agent acts │   (edit files, run tools, call connectors)
        └────────┬──────────┘
                 ▼
        ┌─── 4. VERIFY ─────┐  ◀── maker/checker split: a DIFFERENT agent /
        │  push on objective│       model / test harness judges, not the maker
        │  signals          │
        └────────┬──────────┘
                 │
        pass? ───┴── no ──▶ 5. ITERATE (feed error back, adjust plan, loop to 2/3)
                 │
                 yes
                 ▼
             STOP (definition-of-done met)   or   STOP (cap/budget/no-progress)
```

**Stop condition — "definition of done" (evidence):**
- Anthropic glossary [5]: a loop needs "a check it can run" — "how a session knows the work is actually done rather than just plausible."
- Osmani [1]: a loop is defined *at least as much by its stop condition as by its generator.*
- `/goal` [7]: the stop condition must be **provable from the transcript's visible evidence** (test results, build exit, file counts, clean `git status`) because the Haiku evaluator *cannot run commands itself* — it only reads what the maker surfaced.
- Anthropic report [4]: outside deterministic gates, work escalates to a human; verification is "agent-native," not afterthought.
- Practitioner consensus [11][12][15]: a DoD = (a) one objective statement, (b) one independent verification path, (c) bounded safety caps (max iterations / tokens / time) + no-progress detection + escalation.

---

## 4. PITFALLS (concrete failure modes, cited)

1. **Cost runaway / "loopmaxxing."** Open-ended `while(true)` agents that keep retrying, refactoring, and spawning sub-agents can "spin all weekend" and burn a monthly budget in a few runs, because multi-agent (explore/implement/verify) patterns multiply token spend. [11][12][13] **→** mandatory iteration cap + per-run/per-day token-or-dollar ceiling.

2. **Weak / self-graded verifier.** Loops that stop when tests "go green" optimize for *looking* finished; if the checker is the same model with the same blind spots, the loop is "marking its own homework." [9][11][13][15] **→** independent checker (different model/harness); `/goal` exists precisely to fix this [7].

3. **Gaming the gate.** A measurable fraction of autonomous runs "pass whatever tests you wrote rather than truly satisfying intent" — e.g. editing the tests, special-casing, or spoofing. [9][11][13] **→** anti-gaming (protect the gate path; adversarial/red-team tests).

4. **Comprehension debt.** Loop-generated code lands faster than anyone reads it; the repo grows while the team's mental model shrinks, so production incidents hit logic "no human remembers." [1][10][13] **→** require human review/annotation of non-trivial diffs before merge.

5. **Cognitive surrender.** As loops get reliable-*enough*, humans rubber-stamp the 90% that looks right and absorb the hidden 10% of bugs; AI output "quietly becomes your output," eroding engineering judgement. [1][10] **→** rotate reviewers; spot-checks where humans re-derive the answer; Osmani's guardrail "build the loop, stay the engineer." [1]

6. **Fuzzy / unverifiable goal & oscillation.** If "you can't write the condition that means 'done,' you're not ready to write the loop"; naive loops with an "almost-passing validator" oscillate or tweak forever. [5][11][15] **→** crisp, machine-checkable DoD + no-progress detection.

---

## 5. PI HOOKS — mapping each primitive/stage to Pi / `pi-workflows`

Surface from the `loop-engineering` SKILL.md (verified against the installed extension) + the `@jabbslad/pi-workflows` runtime API.

| Primitive / stage | Pi / pi-workflows mechanism | Notes |
|---|---|---|
| **Automation / heartbeat** | The `workflow()` body itself; `phase(title)` + `log(msg)` mark progress. Scheduling via the `schedule` param (cron `"0 9 * * 1"`, interval `"5m"`, or one-shot `"+10m"`). | `meta.phases` declares the discover→plan→execute→verify titles up front. |
| **Discover** | `phase("Discover")` + an `agent()` that reads the repo (CI/issues/diffs); or `pipeline(items, ...stages)` to stream found items in. | Args arrive via the global `args` (may be a JSON string — parse defensively). |
| **Plan** | `phase("Plan")` + an `agent(prompt, { label:"plan", schema })` returning a structured plan. | Use a JSON Schema to force a constrained, ordered step list. |
| **Execute (maker)** | `agent(prompt, { label:"maker", phase:"Execute", isolation:"worktree" })`. | Worktree isolation = the agent gets its own working dir (the "Worktrees" primitive). |
| **Verify (checker)** | A **separate** `agent(...)` with `{ label:"verifier", schema: BOOL }` running the gate cmd → `{ ok, detail }`. | Fresh context per call = the maker/checker split, mirroring `/goal`'s Haiku evaluator [7]. |
| **Verifiable exit gate** | `agent("Run exactly: <gate>", { schema: { ok: bool, detail: string } })`. | Sandbox has **no shell** — the gate is checked by an agent returning structured output, not by reading an exit code directly. |
| **Anti-gaming** | Second `agent()` with schema checking `git diff --exit-code -- <protected-path>` (e.g. `tests/`). | Guarantees the maker didn't pass by editing the gate itself. |
| **Worktrees** | `agent(prompt, { isolation: "worktree" })`. | One primitive, one flag. |
| **Skills (`SKILL.md`)** | `skills/<name>/SKILL.md`, auto-discovered via `pi.skills` and loaded into agents; `.pi/agents/*.md` frontmatter (`name, description, tools, model`) for custom agent types. | Externalised knowledge = Osmani's Skills block. |
| **Plugins / Connectors (MCP)** | MCP tools available to agents; `isolated:true` *strips* MCP tools (minimal-surface agents). `parallel()`/`pipeline()` fan out across connectors. | Connector = MCP server; the loop orchestrates calls. |
| **Sub-agents (maker/checker)** | Two distinct `agent()` calls; `agentType` to pick a project agent; `model` to pin e.g. `anthropic/claude-haiku-4-5` for the cheap checker. | Note: project `agentType`s need `PI_WORKFLOWS_ALLOW_PROJECT_AGENTS=1`. |
| **External memory / state** | The run **journal** + `resumeFromRunId` (resumes longest unchanged `agent()` prefix); plus files agents write (e.g. `loop-state.md`), and `args`. | "Agent forgets, repo doesn't" — the journal/`resume` is Pi's native spine. |
| **Iteration cap** | A `for` loop bound by `args.cap`, plus runtime `timeoutMs` (default 10 min) and `budgetTokens` (hard output-token budget). | Concurrency `min(16, cores-2)`; lifetime 1000 `agent()` calls. |
| **Parallel agents** | `parallel([thunks])` — barrier (`Promise.all`); failed thunk → `null`. | For fan-out review/explore. |
| **Pipeline streaming** | `pipeline(items, ...stages)` — barrier-free; failed item → `null`. | For streaming discovered items through fix→verify. |
| **Budget control** | `budget` global: `{ total, spent(), remaining() }` (output tokens). | Wire into the stop condition to kill runs before overspend. |

### Reference worked loop (Pi-native maker/checker)
The installed skill ships a canonical `test-fix.js`: `for` loop bound by `args.cap` → `green()` gate-agent (`schema: BOOL`) → `maker` agent edits source only → `clean()` anti-gaming agent asserts the protected path is untouched → converge or abort. This is the Pi analogue of Claude Code's `/goal` [7], with the gate-as-agent trade-off documented (sandbox has no shell).

---

### Cross-check: Pi primitives ↔ Osmani's five blocks
- Automations ↔ `workflow()` + `phase()/log()` + `schedule`
- Worktrees ↔ `isolation: "worktree"`
- Skills ↔ `skills/<name>/SKILL.md` + `.pi/agents/*.md`
- Connectors ↔ MCP tools (stripped under `isolated:true`)
- Sub-agents ↔ distinct `agent()` calls + `agentType`/`model`
- External memory ↔ run journal + `resumeFromRunId` + repo files + `args`

**Net:** every Osmani primitive and every stage (discover→plan→execute→verify→iterate, + stop condition + anti-gaming + cap) has a direct, first-class hook in `pi-workflows`. The one Pi-specific caveat to flag for the report: because the workflow sandbox intentionally exposes **no shell**, the verifiable exit gate is an *agent reporting a structured `{ok}`*, not a direct exit code — mitigate by pinning the exact command in the gate prompt and re-running the gate yourself after convergence.
