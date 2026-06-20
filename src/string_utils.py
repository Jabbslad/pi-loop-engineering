def is_palindrome(text):
    """Return True if text reads the same forwards and backwards,
    ignoring spaces, punctuation, and letter case."""
    cleaned = [ch.lower() for ch in text if ch.isalnum()]
    return cleaned == cleaned[::-1]
