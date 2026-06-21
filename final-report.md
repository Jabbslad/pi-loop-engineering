# Implementing Loop Engineering in Pi

**Audience:** the engineer who will build self-correcting agent loops on the `pi-workflows` extension.

## What loop engineering is (and the role shift)

Loop engineering is the 2026 shift from *prompting an agent* to *writing the loop an agent runs inside*. Boris Cherny (Anthropic) put it bluntly in the Sequoia AI Ascent talk (20 Apr 2026): *"I don't prompt Claude anymore… my job is to write loops."* Addy Osmani's canonical "Loop Engineering" post (7 Jun 2026) names the practice: five building blocks (automations, worktrees, skills, connectors/MCP, sub-agents) plus external memory as the spine, and the maxim **"build the loop, stay the engineer."**

Anthropic's own docs define the native agentic loop as **"gather context → take action → verify results → repeat until done."** Loop engineering refines that into a deliberate cycle with one non-negotiable property: **the loop is defined as much by its stop condition as by its generator.** If you cannot write a machine-checkable "done," you do not have a loop — you have a wish.

**The role shift:** your code becomes the harness; the LLM becomes one step inside it. You stop optimizing prompts and start designing *gates, splits, and caps*. In Pi, that harness is a JavaScript workflow file — deterministic code that calls `agent()`, `parallel()`, `pipeline()`, `phase()`, `log()`, reads `args`, and is bounded by `budget`/`timeoutMs`.

> **One Pi caveat up front (it shapes every stage):** the workflow sandbox exposes **no shell, no `require`, no `process`**. So a "machine-verifiable gate" is an `agent()` that *runs* the command and returns structured `{ ok, detail }` via a JSON Schema — not an exit code you read directly. Mitigation: pin the exact command in the gate prompt, and re-run the gate yourself after a converged run. This is the accepted trade-off; design around it.

---

## The stages, mapped to Pi

The cycle: **discover → plan → execute → verify → (iterate) → stop.** Each stage below has a one-paragraph definition and a concrete Pi example you can lift.

### 1. Discover — find the work

The trigger that starts the loop and gathers context: read CI failures, open issues, the diff since last run, telemetry. In Pi the workflow body is one *run* of the loop — `phase("Discover")` marks this stage, `args` carries inputs, and an `agent()` or `pipeline()` does the reading. To make it repeat on a heartbeat, you schedule the **launch**, not the workflow file (see the note at the end of this stage).

```js
export const meta = {
  name: "triage-failures",
  description: "Find failing CI jobs and hand each to a fix loop",
  phases: [{ title: "Discover" }, { title: "Fix" }, { title: "Verify" }],
};

// args may arrive as an object OR a JSON string — parse defensively.
const A = typeof args === "string" ? JSON.parse(args || "{}") : args ?? {};

phase("Discover");
const found = await agent(
  `List failing CI jobs in ${A.repo ?? "."}.\n` +
    `Run: gh run list --status failure --json name,workflowId,databaseId --limit 20\n` +
    `Return JSON: { jobs: [{ id, name, repo }] }. Empty array if none.`,
  { label: "discover", schema: {
      type: "object",
      required: ["jobs"],
      properties: { jobs: { type: "array", items: { type: "object",
        required: ["id", "name"], properties: {
          id:   { type: "string" },
          name: { type: "string" },
          repo: { type: "string" } } } } } } }
);
```

> **Scheduling lives on the agent launch, not on the workflow file.** An earlier draft of this report claimed a `schedule:` parameter on the `workflow` tool — that does **not** exist (verified: `pi-workflows/src/workflows.ts` exposes only `script`, `scriptPath`, `name`, `args`, `resumeFromRunId`, `budgetTokens`, `timeoutMs`, `wait`). The real mechanism is the top-level **`Agent` tool's `schedule` parameter**: each fire spawns a fresh background subagent, and that subagent invokes the `workflow` tool.
>
> What you type in the Pi chat:
>
> ```text
> every 5 minutes, run the test-fix workflow with args {"gate":"pytest -q","repo":"."}
> ```
>
> What happens under the hood:
>
> ```js
> // Schedule is a property of the Agent launch, NOT of the workflow tool.
> Agent({
>   schedule: "5m",                 // also: "0 0 9 * * 1" (cron), "+10m" (one-shot)
>   run_in_background: true,        // forced when schedule is set
>   subagent_type: "general-purpose",
>   prompt: 'run the test-fix workflow with args {"gate":"pytest -q","repo":"."}',
> })
> //   └─ each fire = fresh subagent session ──▶ invokes `workflow` tool ──▶ named workflow runs to completion
> ```
>
> **Each fire is stateless.** For continuity across fires (long migrations, multi-day work), write state to a file (`loop-state.md`), the run journal, or pass `resumeFromRunId` so the journal replays the longest unchanged `agent()` prefix. This mirrors Claude Code's `/loop` semantics — `/loop 5m /babysit` is also a fresh run each fire, with the repo as the spine.
>
> The fallback for always-on scheduling without an interactive session is external cron calling the CLI: `*/5 * * * * cd /repo && pi -p "run the test-fix workflow with args ..."`.

### 2. Plan — decompose the goal

Constrain the LLM into an ordered, machine-checkable plan *before* any file is touched. This is where you load skills/memory and force structure via a JSON Schema. A good plan is small, ordered, and each step has its own verifiable signal.

```js
phase("Plan");
const plan = await agent(
  `Repo: ${A.repo}. Goal: make the gate "${A.gate}" pass.\n` +
    `Read SKILL.md conventions first if present. Produce an ordered plan, ` +
    `each step with a verifiable signal.`,
  { label: "plan", schema: {
      type: "object",
      required: ["steps"],
      properties: { steps: { type: "array", items: { type: "object",
        required: ["action", "signal"], properties: {
          action: { type: "string" },
          signal: { type: "string" },        // how this step is checked
          file:   { type: "string" } } } } } } }
);
// plan.steps is now a constrained, ordered list — not free text.
```

Skill-loading is automatic: any `SKILL.md` under `skills/<name>/` (declared via `pi.skills` in `package.json`) or `.pi/skills/` is injected into agents whose task matches the skill's `description`. You don't call a skill from JS — you write the skill, and the agent inherits it.

### 3. Execute — the maker acts

One agent does the work, in isolation, against a single constrained prompt. Worktree isolation gives each agent its own working directory so parallel makers never collide — this is Osmani's "worktrees" block, one flag in Pi.

```js
phase("Fix");
await agent(
  `Tests fail in ${A.repo}. Gate: ${A.gate}\n` +
    `Edit ONLY source to satisfy the contract in ${A.protected ?? "tests/"}. ` +
    `Do NOT edit ${A.protected ?? "tests/"}. ` +
    `Run ${A.gate} yourself before replying and confirm it passes.`,
  { label: "maker", isolation: "worktree", model: "anthropic/claude-sonnet-4-5" }
);
```

To fan out across independent units of work, use `parallel()` (barrier; failed thunk → `null`):

```js
const reviews = await parallel([
  () => agent("Review this diff for bugs",  { label: "bugs" }),
  () => agent("Review this diff for style", { label: "style" }),
]);
// reviews[0] or reviews[1] is null if that agent failed — never throws.
```

To stream discovered items through fix→verify with no barrier, use `pipeline(items, ...stages)`.

### 4. Verify — the independent checker

The most important stage and the most common failure point. A **different agent**, ideally a different (cheaper) model, judges whether the objective is met — never the maker grading its own work.

> **Not to be confused with the Pi `pi-goal` extension.** `pi-goal` drives a *single* agent to completion via continuation prompts and a `goal_complete` tool — it has no separate evaluator and no Haiku checker (verified in its source). The maker/checker split below is a stronger pattern you wire *yourself* in the workflow file.

```js
const BOOL = {
  type: "object",
  required: ["ok", "detail"],
  properties: { ok: { type: "boolean" }, detail: { type: "string" } },
};

// The gate: an agent runs the command, returns structured {ok, detail}.
const green = async () => (await agent(
  `Run exactly: cd ${A.repo} && ${A.gate}\n` +
    `Set ok=true ONLY if it exits 0; else ok=false with the failing output in detail.`,
  { label: "verifier", model: "anthropic/claude-haiku-4-5", schema: BOOL }
)).ok;

// Anti-gaming: protected path must be untouched (maker can't pass by editing the gate).
const clean = async () => (await agent(
  `Run exactly: cd ${A.repo} && git diff --exit-code -- ${A.protected ?? "tests/"}\n` +
    `ok=true if it exits 0 (unchanged), ok=false otherwise.`,
  { label: "anti-gaming", schema: BOOL }
)).ok;
```

Two `agent()` calls = two fresh context windows = the maker/checker split. Pin the exact command in both prompts.

### 5. Memory & stop-condition — the spine and the brake

**External memory** is what makes the loop trustworthy across runs: the agent forgets, the repo doesn't. In Pi the native spine is the **run journal** + `resumeFromRunId` (resumes the longest unchanged `agent()` prefix), plus any files agents write (`loop-state.md`, an `AGENTS.md`, a Linear board) and `args`.

**The stop condition** has three parts, all mandatory:

1. **Definition of done** — the `green()` gate above.
2. **Iteration cap** — a `for` loop bound by `args.cap`, plus the runtime's `timeoutMs` (default 10 min) and `budgetTokens` (hard output-token ceiling).
3. **No-progress / budget brake** — check `budget.remaining()` and abort before overspend.

```js
const CAP = A.cap ?? 5;
let status = "cap-exceeded";

for (let i = 1; i <= CAP; i++) {
  log(`iteration ${i}, budget remaining: ${budget.remaining()}`);
  if (budget.remaining() < 1000) { status = "budget-exhausted"; break; }

  if (await green()) { status = `converged-iter-${i}`; break; }

  phase("Fix");   await makerStep();           // execute
  phase("Verify");
  if (!(await clean())) { status = "aborted-anti-gaming"; break; }   // anti-gaming brake
  if (await green()) { status = `converged-iter-${i}`; break; }
}
return { status, gate: await green() };
```

> **Do not write unbounded synchronous loops.** A purely synchronous `while (true) {}` after an `await` blocks the single event loop and the timeout watchdog can't interrupt it. Always use a bounded `for` with `await` inside.

---

## Wiring it together — one full loop from three files

A real loop is three artifacts that reference each other. Here's the complete wiring, using the installed `test-fix` example as the spine.

**File 1 — a `SKILL.md`** (the knowledge; auto-loaded when a task matches its `description`). Two valid discovery paths: project-local `.pi/skills/loop-engineering/SKILL.md`, or a package's `skills/loop-engineering/SKILL.md` declared via `pi.skills` in `package.json` (the latter is where the installed reference skill actually ships — see TL;DR). The body is shown abbreviated:

```markdown
---
name: loop-engineering
description: Design and build deterministic Pi workflows that orchestrate
  subagents in a self-correcting loop. Use when asked to build a workflow,
  set up an agent loop, or automate a repetitive task with subagents.
---

# Loop Engineering with Pi Workflows

A workflow is code you write. The LLM never sees the loop — only one prompt
inside it. Four pieces make it trustworthy:

1. A verifiable exit gate.
2. Anti-gaming (the maker can't edit the gate).
3. A maker/checker split (different agents).
4. An iteration cap.

If you cannot write the gate, you do not have a loop yet.
```

The skill's `description` is what triggers auto-discovery. When an agent's task matches, this body is injected — the maker inherits your conventions every run instead of guessing.

**File 2 — `.pi/agents/verifier.md`** (a reusable checker agent; project agents need `PI_WORKFLOWS_ALLOW_PROJECT_AGENTS=1`):

```markdown
---
name: verifier
description: Independent gate-checker; runs an exact command and reports structured ok/detail.
tools: read, bash
model: claude-haiku-4-5
---

You are an independent verifier. You NEVER edit files.

Run the exact command given and report:
- ok: true ONLY if the command exits 0
- detail: the command's output (or failing lines)

Do not reason about whether the code "looks right." Only the exit code decides.
Keep bash strictly read-only / non-mutating.
```

Reference it from a workflow via `agentType`:

```js
await agent(`Run: ${A.gate}`, { agentType: "verifier", schema: BOOL });
```

**File 3 — `.pi/workflows/test-fix.js`** (the loop itself; ties the above together). Based on the canonical shipped example, abbreviated — with one enhancement: the gate is wired to the `verifier` agent via `agentType`. The shipped file runs the gate with the default agent; routing it to `verifier.md` is the recommended wiring shown here:

```js
export const meta = {
  name: "test-fix",
  description: "Make a failing test gate pass by editing source only",
  phases: [{ title: "Discover" }, { title: "Fix" }, { title: "Verify" }],
};

const A = typeof args === "string" ? JSON.parse(args || "{}") : args ?? {};
const { gate: GATE, repo: REPO = ".", cap: CAP = 5, protected: PROTECTED = "tests/" } = A;
if (!GATE) throw new Error("test-fix needs args.gate — no gate, no loop");

const BOOL = { type: "object", required: ["ok", "detail"],
  properties: { ok: { type: "boolean" }, detail: { type: "string" } } };

const green = async () => (await agent(
  `Run exactly: cd ${REPO} && ${GATE}\nok=true only if exit 0.`,
  { label: "gate", agentType: "verifier", schema: BOOL })).ok;

const clean = async () => (await agent(
  `Run exactly: cd ${REPO} && git diff --exit-code -- ${PROTECTED}\nok=true if exit 0.`,
  { label: "anti-gaming", schema: BOOL })).ok;

let status = "cap-exceeded";
for (let i = 1; i <= CAP; i++) {
  log(`iteration ${i}`);
  if (await green()) { status = `converged-iter-${i}`; break; }
  phase("Fix");
  await agent(                                            // the maker
    `Tests fail in ${REPO}. Gate: ${GATE}. ` +
    `Edit ONLY source to satisfy the contract in ${PROTECTED}. ` +
    `Do NOT edit ${PROTECTED}. Run ${GATE} before replying.`,
    { label: "maker", isolation: "worktree" });
  phase("Verify");
  if (!(await clean())) { status = "aborted-anti-gaming"; break; }
  if (await green()) { status = `converged-iter-${i}`; break; }
}
phase("Verify");
return { status, gate: await green() };
```

**How they reference each other:**

```
SKILL.md (knowledge)  ──auto-injected into──▶  every agent() call
                                                      │
.pi/agents/verifier.md (checker role)  ◀──referenced via──  agentType: "verifier"
                                                      │
.pi/workflows/test-fix.js (the loop)  ──orchestrates──▶  agent / parallel / pipeline
```

**Stage coverage — how the three files together cover every stage of one loop:**

| Stage | Provided by | How it shows up |
|---|---|---|
| **Discover** | `test-fix.js` | `phase("Discover")` + the gate `agent()` runs the command and reports `{ok}` |
| **Plan** | `SKILL.md` (always) + optional plan `agent({schema})` | the skill's "four non-negotiables" is the standing plan every agent inherits; add the stage-2 plan snippet when a goal must be decomposed (the minimal shipped loop treats the gate itself as the plan) |
| **Execute** | `test-fix.js` | the `maker` `agent()` — add `isolation:"worktree"` for parallel makers |
| **Verify** | `verifier.md`, invoked from `test-fix.js` | `green()` + `clean()`, both `{ agentType: "verifier", schema: BOOL }` |
| **Memory & stop** | `test-fix.js` + the run journal | bounded `for (i <= CAP)` + `budget.remaining()` brake; `resumeFromRunId` replays the journal across runs |

The skill is never *called* — it is auto-injected into every `agent()` whose task matches its `description`. The agent file is never *imported* — it is selected by `agentType`. The workflow is the only file that runs. Together they form one complete discover→plan→execute→verify→stop loop.

Run it from the Pi chat:

```text
run the test-fix workflow with args {"gate":"pytest -q","repo":"."}
```

Same loop, any repo, any gate command — that's the point. To resume a long run after a crash, pass `resumeFromRunId: "<id>"` and the journal replays the longest unchanged agent prefix.

---

## Pitfalls & guardrails

Each pitfall below has a cited failure mode and the Pi-specific guardrail that blocks it.

| Pitfall (cited) | What goes wrong | Pi guardrail |
|---|---|---|
| **Cost runaway / "loopmaxxing"** *(Osmani, Firecrawl, AlphaSignal)* | Open-ended loops retry, refactor, and spawn sub-agents until a monthly budget burns in a weekend. | Hard `for` cap via `args.cap`; runtime `budgetTokens` + `budget.remaining()` check inside the loop; `timeoutMs` (default 10 min). Also: lifetime cap of 1000 `agent()` calls per workflow. |
| **Weak / self-graded verifier** *(Deep Feed, dev.to)* | The maker marks its own homework; "tests green" optimizes for *looking* done. | Maker/checker split — two distinct `agent()` calls, different `model` (e.g. `claude-haiku-4-5` for the checker). This is a pattern you wire yourself; it is *not* what `pi-goal` does (that extension has no separate evaluator). |
| **Gaming the gate** *(Deep Feed, AlphaSignal)* | The maker passes by editing the tests, special-casing inputs, or spoofing output. | The `clean()` anti-gaming agent: `git diff --exit-code -- <protected>` returns `{ok}`. Protect the gate path (`tests/`) and abort on any diff there. |
| **Comprehension debt** *(Osmani, Cognitive Surrender)* | Loop-generated code lands faster than anyone reads it; the repo grows while the team's mental model shrinks. | Require human review of non-trivial diffs before merge — the loop proposes, a human approves. Use `parallel()` to fan out a reviewer agent alongside the maker, but treat its output as a *draft*. |
| **Cognitive surrender** *(Osmani)* | As loops get reliable-*enough*, humans rubber-stamp the 90% that looks right and absorb the hidden 10% of bugs. | Rotate reviewers; spot-check by re-deriving the answer yourself. Osmani's guardrail: **"build the loop, stay the engineer."** No auto-merge of converged runs. |
| **Fuzzy goal / oscillation** *(Anthropic docs, dev.to)* | If you can't write the "done" condition, the loop tweaks forever on an "almost-passing validator." | Refuse to ship the workflow without a concrete `args.gate`. No gate → throw. Add no-progress detection (same `detail` twice → break). |

**Two Pi-specific traps to call out:**

1. **The gate is an agent, not a shell.** Because the sandbox has no shell, you trust an agent's exit-code report via `schema: BOOL`. Mitigate by (a) pinning the *exact* command in the gate prompt, (b) using a different `model`/`agentType` for the verifier, and (c) re-running the gate from your own shell after a converged run before you trust the result.
2. **Project agents are off by default.** `.pi/agents/*.md` lookup requires `PI_WORKFLOWS_ALLOW_PROJECT_AGENTS=1`. Without it, `agentType: "verifier"` silently falls back to the default agent and you lose your maker/checker split. Set the env var or use a global agent under `~/.pi/agent/agents/`.

---

## TL;DR for the implementer

- **The loop is a `.js` file.** The LLM only sees one prompt inside it.
- **Four non-negotiables:** verifiable gate, anti-gaming, maker/checker split, iteration cap. All four are first-class in `pi-workflows`.
- **Stage → API:** discover = `phase`+`agent`/`pipeline`; plan = `agent`+`schema`; execute = `agent({isolation:"worktree"})` / `parallel`; verify = a *second* `agent`+`schema`+different `model`; stop = `args.cap`+`budget.remaining()`+`timeoutMs`.
- **Memory = journal + `resumeFromRunId` + repo files + `args`.**
- **Start from the shipped `test-fix.js`** at `/home/jabbslad/dev/loops/.pi/workflows/test-fix.js` and the skill at `/home/jabbslad/dev/pi-workflows/skills/loop-engineering/SKILL.md` — both are working, grounded reference loops.

---

## Revision history

Concrete fixes made during verification. All Pi-internal claims were checked against the installed `pi-workflows` skill (`skills/loop-engineering/SKILL.md`), `pi-workflows/src/workflows.ts`, the shipped `/home/jabbslad/dev/loops/.pi/workflows/test-fix.js`, and the `pi-goal` extension source.

1. **Removed a false `/goal` attribution (correctness fix).** The draft claimed the maker/checker split is "Claude Code's `/goal` pattern (an independent Haiku evaluator every turn)" and, in the pitfalls table, "exactly the `/goal` Haiku-evaluator pattern." Verified against `extensions/pi-goal/src/goal.ts` and its README: `pi-goal` has **no Haiku evaluator** — it drives a single agent to completion via continuation prompts and a `goal_complete` tool. Claude Code has no `/goal` command. Kept the sound recommendation (a different, cheaper model for the checker); replaced both attributions with an accurate note in the Verify section and the table.
2. **Added an explicit stage-coverage table (clarity for "cover the full stages").** The three files are cross-referenced correctly, but the draft never stated which artifact covers which stage, and the wired `test-fix.js` example omits Plan. Added a "Stage coverage" table after the wiring diagram mapping each stage to its artifact, and stated plainly that the shipped loop treats the gate as the plan (Plan is an optional insert from stage 2).
3. **Corrected File 3's caption for honesty.** The shipped `test-fix.js` runs the gate with the default agent (`{ label: "gate", schema }`). The draft's "abbreviated" File 3 silently added `agentType: "verifier"`. Caption now flags this as the recommended wiring enhancement, not part of the verbatim shipped file.
4. **Clarified the File 1 skill path.** The draft showed only `.pi/skills/loop-engineering/SKILL.md`. Noted both valid discovery paths (`.pi/skills/` project-local, and a package's `skills/` via `pi.skills`) and that the installed reference skill ships via the latter — consistent with the TL;DR pointer.
5. **API spot-checks — all confirmed correct, no change needed:** `agent`, `parallel` (barrier; failure → `null`), `pipeline` (barrier-free; failure → `null`), `phase`, `log`, `args` (object or JSON string), `budget.remaining()` (shape `{ total, spent(), remaining() }` verified at `workflows.ts:1484-1490`), `isolation: "worktree"`, `schema`, `agentType` (`workflows.ts:1650`), `model`, `PI_WORKFLOWS_ALLOW_PROJECT_AGENTS=1` (`workflows.ts:4157`), `resumeFromRunId`, `timeoutMs` default 10 min, 1000-call lifetime cap. The agent-file frontmatter format (`name` / `description` / `tools` / `model`) was re-confirmed against a real `reviewer.md`.
6. **Cross-reference correctness — all confirmed:** an agent is invoked via `agent(prompt, { agentType: "name" })` ✓; a skill is auto-discovered by `description` match and injected, never called as a function ✓; project agents require `PI_WORKFLOWS_ALLOW_PROJECT_AGENTS=1` ✓.
7. **Removed a fabricated `schedule:` parameter on the `workflow` tool (correctness fix, post-publication).** The Stage 1 example claimed you schedule a workflow by passing `schedule: "0 9 * * 1"` at launch. Verified against `pi-workflows/src/workflows.ts`: the `workflow` tool has **no schedule input** — its parameters are exactly `script`, `scriptPath`, `name`, `args`, `resumeFromRunId`, `budgetTokens`, `timeoutMs`, `wait`. The hallucination came from conflating Claude Code's `/loop` (which uses `CronCreate`/`CronList`/`CronDelete`) with Pi. The real scheduling mechanism is the **top-level `Agent` tool's `schedule` parameter** (confirmed: a spawned subagent does possess the `workflow` tool, so `Agent({ schedule, prompt: "run the X workflow..." })` composes correctly into a recurring workflow run). Stage 1 now shows the accurate pattern and notes that each fire is stateless. This was caught in review *after* the verifier pass — the verifier's scope was cross-references and stage coverage, not "is every named API parameter real," so it missed it. Lesson: a maker/checker split only catches what the checker is scoped to find.

Left as-is (outside the verifier's scope): external source citations and dates (Cherny / Osmani / Anthropic) and the Deep Feed's paywalled numeric findings — those are the researcher's domain; only Pi-internal, code-checkable claims were corrected.
