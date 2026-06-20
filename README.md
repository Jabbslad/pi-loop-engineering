# loops

Tiny project used to demonstrate **loop engineering** with Pi sub-agents.

## The verifiable gate (done-condition)

```bash
python3 tests/test_string_utils.py
# exit 0  -> done, loop may stop
# exit 1  -> failing, loop keeps going
```

## Rules of the loop

- The maker agent may edit **only** `src/`.
- `tests/` is PROTECTED — editing it invalidates the run (anti-gaming).
- Hard cap: 5 iterations. No-progress for 1 round aborts.
- An independent verifier agent re-runs the gate from a fresh context.
