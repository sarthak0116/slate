"""What text can be kept at all, whatever it says."""


def is_storable(text: str) -> bool:
    """False for null characters, which Postgres refuses, and for lone surrogates (half an emoji), which
    cannot be encoded as UTF-8."""
    return not any(c == "\x00" or "\ud800" <= c <= "\udfff" for c in text)
