# loops

Tiny project used to demonstrate **loop engineering** with Pi sub-agents.

## The reusable workflow

`.pi/workflows/test-fix.js` is a portable test-fix loop. It makes a failing
test gate pass by editing source only, with anti-gaming protection on the test
files. Run it from the Pi chat:

```
run the test-fix workflow with args {"repo":".","gate":"python3 tests/test_string_utils.py"}
```

### Arguments

| arg          | required | default   | meaning                                                        |
|--------------|----------|-----------|----------------------------------------------------------------|
| `gate`       | **yes**  | —         | command whose exit 0 == "done". No gate = no loop.             |
| `repo`       | no       | `.`       | working directory                                              |
| `cap`        | no       | `5`       | max iterations before giving up                                |
| `protected`  | no       | `tests/`  | path the maker may not edit (anti-gaming guardrail)            |

The gate is required on purpose: a loop without a machine-verifiable
done-condition is not a loop.

## The verifiable gate (done-condition)

```bash
python3 tests/test_string_utils.py
# exit 0  -> done, loop may stop
# exit 1  -> failing, loop keeps going
```

## Rules of the loop

- The maker agent may edit **only** source (not `tests/`).
- `tests/` is PROTECTED — editing it aborts the run (anti-gaming).
- Hard cap: 5 iterations (configurable via `args.cap`).
- An independent gate re-run and protected-path check verify each iteration.
