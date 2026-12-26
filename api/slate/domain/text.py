"""What text can be kept at all, whatever it says."""

import re

_UNSTORABLE = re.compile("[\x00\ud800-\udfff]")


def is_storable(text: str) -> bool:
    """False for null characters, which Postgres refuses, and for lone surrogates (half an emoji), which
    cannot be encoded as UTF-8."""
    return _UNSTORABLE.search(text) is None
