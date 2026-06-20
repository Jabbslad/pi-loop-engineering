"""Test gate for the string_utils module.

Exit code is the loop's verifiable done-condition:
  0 -> all cases pass   (loop may stop)
  1 -> at least one fail (loop must keep going)

This file is PROTECTED: the maker agent may not edit it.
Anti-gaming: if this file changes during a loop run, the run is invalid.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.string_utils import is_palindrome

CASES = [
    ("racecar", True),
    ("Race car", True),                       # case + space
    ("A man a plan a canal Panama", True),    # phrase
    ("hello", False),
    ("", True),
]


def main():
    failures = 0
    for text, expected in CASES:
        got = is_palindrome(text)
        status = "pass" if got == expected else "FAIL"
        print(f"{status}: is_palindrome({text!r}) -> {got}, expected {expected}")
        failures += 0 if got == expected else 1
    print(f"\n{failures} test(s) failed" if failures else f"\nall {len(CASES)} tests passed")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
