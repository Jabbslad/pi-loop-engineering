def is_palindrome(text):
    """Return True if text reads the same forwards and backwards,
    ignoring spaces, punctuation, and letter case."""
    cleaned = [c.lower() for c in text if c.isalnum()]
    return cleaned == cleaned[::-1]
