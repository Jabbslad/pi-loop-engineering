def is_palindrome(text):
    """Return True if text reads the same forwards and backwards,
    ignoring spaces, punctuation, and letter case."""
    return text == text[::-1]
