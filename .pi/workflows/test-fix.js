// A reusable "test-fix" loop for @jabbslad/pi-workflows.
// This file IS the loop. The LLM never sees or edits it.
//
// Portable: pass args at invocation. The gate is REQUIRED — no verifiable
// done-condition means no loop.
//
//   args.gate      REQUIRED  the command whose exit 0 == "done"
//                            e.g. "pytest -q" or "python3 tests/test_string_utils.py"
//   args.repo      optional  working directory (default: current dir)
//   args.cap       optional  max iterations (default: 5)
//   args.protected optional  path the maker may not edit, anti-gaming (default: "tests/")
//
// Machine-verifiable done-condition: GATE exits 0 AND protected path unchanged.
// Both checks run via structured agent() calls (the workflow sandbox has no shell).

export const meta = {
  name: "test-fix",
  description: "Make a failing test gate pass by editing source only (anti-gaming protected)",
  phases: [{ title: "Discover" }, { title: "Fix" }, { title: "Verify" }],
};

// Accept args as either an object or a JSON string (callers may deliver either).
const ARGS =
  typeof args === "string"
    ? (() => {
        try {
          return JSON.parse(args);
        } catch {
          return {};
        }
      })()
    : (args ?? {});

const REPO = ARGS.repo ?? ".";
const GATE = ARGS.gate;
const CAP = ARGS.cap ?? 5;
const PROTECTED = ARGS.protected ?? "tests/";

if (!GATE) {
  throw new Error(
    "test-fix needs args.gate (the command whose exit 0 == done). " +
      'Example: args={"gate":"pytest -q","repo":"."}'
  );
}

// Structured-output contract: agent must reply with { ok, detail }.
const BOOL_SCHEMA = {
  type: "object",
  required: ["ok", "detail"],
  properties: {
    ok: { type: "boolean" },
    detail: { type: "string" },
  },
};

// DISCOVER: run the gate, report structured PASS/FAIL.
async function gateGreen() {
  phase("Discover");
  const r = await agent(
    `Run the test gate and report a machine-readable result.\n` +
      `Run exactly: cd ${REPO} && ${GATE}\n` +
      `Set ok=true ONLY if the command exits 0 (all tests passed).\n` +
      `Otherwise ok=false and put the failing output in detail.`,
    { label: "gate", schema: BOOL_SCHEMA }
  );
  return r.ok;
}

// ANTI-GAMING: the protected path must be unchanged vs the committed baseline.
async function protectedUntouched() {
  const r = await agent(
    `Check whether the protected path was modified.\n` +
      `Run exactly: cd ${REPO} && git diff --exit-code -- ${PROTECTED} ; echo "exit=$?"\n` +
      `Set ok=true if git diff exits 0 (${PROTECTED} unchanged), ok=false otherwise.`,
    { label: "anti-gaming", schema: BOOL_SCHEMA }
  );
  return r.ok;
}

let status = "cap-exceeded";

for (let i = 1; i <= CAP; i++) {
  log(`iteration ${i}`);

  if (await gateGreen()) {
    status = `already-green-before-iter-${i}`;
    break;
  }

  // EXECUTE: the maker. This single prompt is the ONLY thing the LLM sees.
  phase("Fix");
  await agent(
    `The test gate is failing in ${REPO}.\n` +
      `Gate command: ${GATE}\n` +
      `1. Read the test files under ${PROTECTED} to learn the exact contract (docstrings + cases).\n` +
      `2. Edit ONLY the source to satisfy it. Implement the general rule, do not special-case inputs.\n` +
      `3. You MUST NOT edit anything under ${PROTECTED} (it is protected).\n` +
      `4. Run ${GATE} yourself before finishing and confirm it passes.`,
    { label: "maker" }
  );

  // VERIFY: independent gate re-run + anti-gaming, both in fresh contexts.
  phase("Verify");
  const green = await gateGreen();
  const clean = await protectedUntouched();

  if (!clean) {
    status = "aborted-anti-gaming";
    log(`ABORT: ${PROTECTED} was modified (anti-gaming violation)`);
    break;
  }
  if (green) {
    status = `converged-iter-${i}`;
    log(`DONE: gate GREEN and ${PROTECTED} untouched after iteration ${i}`);
    break;
  }
  log(`iteration ${i} did not converge; will retry`);
}

phase("Verify");
return { status, gate: await gateGreen(), repo: REPO, gate_cmd: GATE };
