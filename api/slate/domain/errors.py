"""The one error type the domain layer raises, so the API layer can map it to its error shape."""


class DomainError(Exception):
    """A user-facing domain failure: `code` is snake_case, `message` is one sentence."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
