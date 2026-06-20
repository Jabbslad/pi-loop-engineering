// report-loop-engineering: a 4-agent pipeline producing a report on
// implementing loop engineering in Pi.
//
// Pipeline: researcher -> synthesizer -> verifier -> reviewer
// Each stage transforms the previous output. Final output = the report.
//
// budgetTokens is set at the tool level (not here). The script checks budget
// implicitly via the runtime; agent() throws if the budget is exhausted.

export const meta = {
  name: "report-loop-engineering",
  description: "Generate a report on implementing loop engineering in Pi via a 4-agent team",
  phases: [
    { title: "Research" },
    { title: "Synthesize" },
    { title: "Verify" },
    { title: "Review" },
  ],
};

// Seed sources gathered in a prior research pass (June 2026). The researcher
// verifies/deepens these rather than starting blind, and can add more.
const SEED = `Primary sources (verified June 2026, focus: Cherny / Anthropic / Osmani):
- Addy Osmani, "Loop Engineering" (7 Jun 2026): https://addyosmani.com/blog/loop-engineering/
- Boris Cherny (Anthropic), Sequoia AI Ascent 2026 talk: https://www.youtube.com/watch?v=SlGRN8jh2PI
- The Pragmatic Engineer, "Building Claude Code with Boris Cherny" (4 Mar 2026)
- Anthropic "2026 Agentic Coding Trends Report" (PDF): https://resources.anthropic.com/hubfs/2026%20Agentic%20Coding%20Trends%20Report.pdf
- Anthropic docs: https://code.claude.com/docs/en/how-claude-code-works and https://code.claude.com/docs/en/workflows
- Claude Code /loop (v2.1.71, 7 Mar 2026) and /goal (v2.1.139, 11 May 2026) — /goal uses an independent Haiku evaluator each turn (the native maker/checker split).
- Empirical: "Loop engineering, tested: 47 Claude Code runs vs the hype" (8 Jun 2026): https://www.thedeepfeed.ai/posts/2026-06-08-loop-engineering-terminology-treadmill/

The 5 building blocks + memory (Osmani): automations, worktrees, skills (SKILL.md), plugins/connectors (MCP), sub-agents (maker/checker split), external memory.
The 4 stages of a loop: discover -> plan -> execute -> verify (repeat until a machine-verifiable stop condition).
Pi implementation surface (the user's @jabbslad/pi-workflows extension): agent(prompt, opts?), parallel(), pipeline(), phase(), log(), args, budget, workflow(); opts = { label, phase, schema, model, isolation: "worktree", agentType }. Skills live in skills/<name>/SKILL.md (auto-discovered via pi.skills). Agents live in .pi/agents/*.md (frontmatter: name, description, tools, model).`;

const PI = `Pi context for the report:
- The reader will implement loop engineering in Pi using the pi-workflows extension (the workflow tool, agent(), parallel(), pipeline(), phase(), log()).
- Pi skills: a directory with SKILL.md (frontmatter: name + description), auto-discovered from a package's skills/ via "pi.skills" in package.json, or .pi/skills/. Skills are loaded on-demand when the description matches a task.
- Pi agents: .pi/agents/*.md (or ~/.pi/agent/agents/), frontmatter with name, description, tools, model. Referenced from a workflow via agent(prompt, { agentType: "name" }) (project agents need PI_WORKFLOWS_ALLOW_PROJECT_AGENTS=1).
- The loop-engineering skill already exists at /home/jabbslad/dev/pi-workflows/skills/loop-engineering/SKILL.md and a worked test-fix workflow exists at /home/jabbslad/dev/loops/.pi/workflows/test-fix.js.`;

const CAP = args?.cap ?? 1; // each stage is a single agent; cap reserved for future retry loops.

// --- Stage 1: RESEARCH ---
phase("Research");
const findings = await agent(
  `You are the RESEARCHER on a 4-agent team producing a report on how to implement LOOP ENGINEERING in Pi.\n\n` +
    `Find articles published AFTER 1 June 2026 on loop engineering, prioritising Boris Cherny (Anthropic / Claude Code), Anthropic's own posts/docs, and Addy Osmani. Use perplexity_web_search.\n\n` +
    `Seed sources to verify and deepen (do not just repeat them — confirm dates, extract concrete primitives, stages, and Pi-relevant implementation detail):\n${SEED}\n\n` +
    `Deliver a structured digest (markdown) with:\n` +
    `1. SOURCES: a table of {title, author, date, url, one-line relevance} for every article you used (June 2026 onwards preferred).\n` +
    `2. PRIMITIVES: the building blocks of a loop (e.g. automations, worktrees, skills, connectors, sub-agents, memory) with a one-line definition each, grounded in the sources.\n` +
    `3. STAGES: the phases a loop cycles through (discover/plan/execute/verify) and the stop condition, with evidence.\n` +
    `4. PITFALLS: at least 4 concrete failure modes cited from the research (cost runaway, weak verifier, gaming, comprehension debt, etc.).\n` +
    `5. PI HOOKS: for each primitive/stage, note any Pi or pi-workflows mechanism that maps to it.\n\n` +
    `Be concrete and cite URLs inline. Do not invent sources.`,
  { label: "researcher" }
);

// --- Stage 2: SYNTHESIZE ---
phase("Synthesize");
const draft = await agent(
  `You are the SYNTHESIZER. Turn the researcher's digest into a draft report for an engineer who will IMPLEMENT loop engineering in Pi.\n\n` +
    `${PI}\n\n` +
    `Researcher's digest:\n"""\n${findings}\n"""\n\n` +
    `Write a markdown report titled "Implementing Loop Engineering in Pi" with:\n` +
    `- A short intro (what loop engineering is, the role shift).\n` +
    `- A section per LOOP STAGE (discover, plan, execute, verify, + memory/stop-condition). For EACH stage: one paragraph of what it is, then a concrete Pi EXAMPLE (real code/config: a workflow snippet, a skill excerpt, or an agent file) showing that stage. Use the pi-workflows API (agent, parallel, pipeline, phase, log, args, isolation: "worktree", schema).\n` +
    `- A "wiring it together" section showing how a SKILL.md and a .pi/agents/*.md file and a .pi/workflows/*.js file reference each other to form one full loop.\n` +
    `- A "pitfalls & guardrails" section.\n` +
    `Keep it tight and example-heavy, not a wall of prose.`,
  { label: "synthesizer" }
);

// --- Stage 3: VERIFY (correctness: cross-refs + full-stage coverage) ---
phase("Verify");
const verified = await agent(
  `You are the VERIFIER. Check the draft for correctness, specifically what the requester cares about most: "ensure the skills and agents files reference each other correctly and it's clear how they relate to cover the full stages within a loop."\n\n` +
    `${PI}\n\n` +
    `Draft report:\n"""\n${draft}\n"""\n\n` +
    `Verify and FIX:\n` +
    `1. Does every stage (discover/plan/execute/verify/memory) have a concrete Pi example? If any is missing or vague, add one.\n` +
    `2. Are the SKILL.md <-> .pi/agents/*.md <-> .pi/workflows/*.js cross-references CORRECT? (e.g. an agent is invoked via agent(prompt, { agentType: "name" }); a skill is auto-discovered from skills/ via pi.skills, NOT invoked like a function; project agents need PI_WORKFLOWS_ALLOW_PROJECT_AGENTS=1.) Fix any wrong references.\n` +
    `3. Is it clear how these three artifact types chain into ONE complete loop covering all stages?\n` +
    `4. Are API names correct (agent, parallel, pipeline, phase, log, args, budget, isolation: "worktree", schema)?\n` +
    `Output the FULL corrected report (markdown), with a short "## Verifier notes" section at the end listing the concrete fixes you made.`,
  { label: "verifier" }
);

// --- Stage 4: REVIEW (structure & clarity) ---
phase("Review");
const report = await agent(
  `You are the REVIEWER. Polish the verified report for structure and clarity. Do NOT remove concrete examples or the cross-reference explanation (those are the point). Tighten prose, fix ordering, ensure headings are consistent, remove redundancy, and make sure a reader can follow the full loop from skill -> agent -> workflow -> verified output.\n\n` +
    `Verified report:\n"""\n${verified}\n"""\n\n` +
    `Output the FINAL report as markdown. Keep the "## Verifier notes" section at the end (rename to "## Revision history" if you prefer). Add nothing speculative.`,
  { label: "reviewer" }
);

return { report, agentCount: 4 };
