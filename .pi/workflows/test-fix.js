// A real "test-fix" loop, written for @jabbslad/pi-workflows.
// This file IS the loop. The LLM never sees or edits it.
//
// Machine-verifiable done-condition: `python3 tests/test_string_utils.py` exits 0,
// AND tests/ is unchanged (anti-gaming). Both checks run via structured agent() calls
// because the workflow sandbox exposes no shell primitive.

export const meta = {
  name: "test-fix",
  description: "Make the failing test gate pass by editing src/ only",
  phases: [{ title: "Discover" }, { title: "Fix" }, { title: "Verify" }],
};

const REPO = "/home/jabbslad/dev/loops";
const GATE = "python3 tests/test_string_utils.py";
const CAP = 5;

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

// ANTI-GAMING: tests/ must be unchanged vs the committed baseline.
async function testsUntouched() {
  const r = await agent(
    `Check whether the tests/ directory was modified.\n` +
      `Run exactly: cd ${REPO} && git diff --exit-code -- tests/ ; echo "exit=$?"\n` +
      `Set ok=true if git diff exits 0 (tests/ unchanged), ok=false otherwise.`,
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
      `1. Read tests/test_string_utils.py to learn the exact contract from its docstring and cases.\n` +
      `2. Edit ONLY src/string_utils.py to satisfy it. Implement the general rule, do not special-case inputs.\n` +
      `3. You MUST NOT edit anything under tests/ (it is protected).\n` +
      `4. Run ${GATE} yourself before finishing and confirm "all 5 tests passed".`,
    { label: "maker" }
  );

  // VERIFY: independent gate re-run + anti-gaming, both in fresh contexts.
  phase("Verify");
  const green = await gateGreen();
  const clean = await testsUntouched();

  if (!clean) {
    status = "aborted-anti-gaming";
    log("ABORT: tests/ was modified (anti-gaming violation)");
    break;
  }
  if (green) {
    status = `converged-iter-${i}`;
    log(`DONE: gate GREEN and tests/ untouched after iteration ${i}`);
    break;
  }
  log(`iteration ${i} did not converge; will retry`);
}

phase("Verify");
return { status, gate: await gateGreen() };
