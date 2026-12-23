from unittest.mock import patch

import pytest

from slate.domain.resume import (
    MAX_PDF_BYTES,
    MAX_PDF_PAGES,
    MAX_RESUME_CHARS,
    ResumeError,
    extract_pdf_text,
    parse_text,
)
from tests.domain.test_resume_parse import RETAIL, RETAIL_SKILLS

LINES = [
    "Asha Verma",
    "B.Tech Computer Science, IIITM Gwalior, 2027",
    "Intern at ExampleCo (3 months)",
    "Skills: Python, Git, Excel, communication",
]


def make_pdf(lines: list[str]) -> bytes:
    """Minimal one-page PDF with real extractable text (Helvetica, no compression)."""

    def esc(t: str) -> str:
        return t.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")

    ops = ["BT /F1 12 Tf 14 TL 72 720 Td"] + [f"({esc(line)}) Tj T*" for line in lines] + ["ET"]
    stream = "\n".join(ops).encode("latin-1")
    objs = [
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>",
        b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
        b"<</Length %d>>stream\n%s\nendstream" % (len(stream), stream),
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, body in enumerate(objs, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (i, body)
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    for off in offsets:
        out += b"%010d 00000 n \n" % off
    out += b"trailer\n<</Size %d/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % (len(objs) + 1, xref)
    return bytes(out)


def code_of(data: bytes) -> str:
    with pytest.raises(ResumeError) as caught:
        extract_pdf_text(data)
    assert caught.value.message
    return caught.value.code


def test_extract_pdf_text_roundtrip() -> None:
    text = extract_pdf_text(make_pdf(LINES))
    assert "Asha Verma" in text and "Python" in text
    parsed = parse_text(text)
    assert parsed.name == "Asha Verma"
    assert "python" in parsed.skill_names


def test_synthetic_retail_pdf_matches_text_parse() -> None:
    text = extract_pdf_text(make_pdf(RETAIL.splitlines()))
    assert "Customer service" in text
    assert set(parse_text(text).skill_names) == RETAIL_SKILLS


def test_extract_rejects_garbage() -> None:
    assert code_of(b"this is not a pdf at all, just some long garbage bytes") == "resume_unreadable"


def test_extract_rejects_truncated_pdf() -> None:
    assert code_of(make_pdf(LINES)[:200]) == "resume_unreadable"


def test_extract_rejects_empty_and_too_large() -> None:
    assert code_of(b"") == "resume_unreadable"
    assert code_of(b"%PDF-1.4\n" + b"0" * MAX_PDF_BYTES) == "pdf_too_large"


def test_extract_rejects_pdf_without_selectable_text() -> None:
    assert code_of(make_pdf([])) == "pdf_no_text"


class _Page:
    def __init__(self, text: str, calls: list[int]) -> None:
        self.text = text
        self.calls = calls

    def extract_text(self) -> str:
        self.calls.append(1)
        return self.text


class _Reader:
    def __init__(self, pages: list[_Page], encrypted: bool = False) -> None:
        self.pages = pages
        self.is_encrypted = encrypted


def test_encrypted_pdf_is_refused() -> None:
    with patch("slate.domain.resume.PdfReader", return_value=_Reader([], encrypted=True)):
        assert code_of(b"synthetic PDF container") == "pdf_encrypted"


def test_page_limit_checked_before_any_page_extraction() -> None:
    calls: list[int] = []
    reader = _Reader([_Page("text", calls)] * (MAX_PDF_PAGES + 1))
    with patch("slate.domain.resume.PdfReader", return_value=reader):
        with pytest.raises(ResumeError, match="20 max") as caught:
            extract_pdf_text(b"synthetic PDF container")
    assert caught.value.code == "pdf_too_many_pages"
    assert calls == []


def test_extracted_text_budget_stops_before_later_pages() -> None:
    calls: list[int] = []
    reader = _Reader([_Page("x" * (MAX_RESUME_CHARS // 2), calls)] * 5)
    with patch("slate.domain.resume.PdfReader", return_value=reader):
        with pytest.raises(ResumeError, match="200,000") as caught:
            extract_pdf_text(b"synthetic PDF container")
    assert caught.value.code == "resume_too_long"
    assert len(calls) == 2


def test_unexpected_reader_failure_becomes_domain_error() -> None:
    with patch("slate.domain.resume.PdfReader", side_effect=RecursionError("deep")):
        assert code_of(b"synthetic PDF container") == "resume_unreadable"


def test_null_characters_are_dropped() -> None:
    # Some fonts give them for letters they do not name, and the database cannot store them.
    text = extract_pdf_text(make_pdf([LINES[0] + "\x00", *LINES[1:]]))
    assert "\x00" not in text and LINES[0] in text
