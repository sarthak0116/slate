"""Normalising raw postings: seniority level, India-only locations and HTML to plain text."""

import html
import re
from html.parser import HTMLParser
from typing import Literal

Level = Literal["intern", "entry", "mid", "senior"]

_SENIOR = re.compile(r"\b(senior|sr|staff|principal|lead|manager|director|head|vp|architect)\b", re.I)
_INTERN = re.compile(r"\b(intern|internship)\b", re.I)
_ENTRY_TITLE = re.compile(
    r"\b(new grad|graduate|fresher|freshers|trainee|junior|jr|associate"
    r"|entry level|entry-level|apprentice|campus)\b",
    re.I,
)
_ROMAN_MID = re.compile(r"\b(ii|iii|iv)\b", re.I)
# Bounded: at most two 2-digit numbers and short gaps, so hostile text stays linear.
_YEARS = re.compile(r"\b(\d{1,2}) {0,3}(?:\+|(?:-|–|to) {0,3}\d{1,2})? {0,3}\+? {0,3}(?:years?|yrs?)\b", re.I)
_ENTRY_TEXT = re.compile(r"\b(freshers?|new grads?|recent graduates?|no experience)\b", re.I)


def classify_level(title: str, text: str) -> Level:
    """The posting's seniority, from its title first and then any experience it asks for."""
    if _SENIOR.search(title):
        return "senior"
    if _INTERN.search(title):
        return "intern"
    if _ENTRY_TITLE.search(title):
        return "entry"
    if _ROMAN_MID.search(title):
        return "mid"
    minimums = [int(m.group(1)) for m in _YEARS.finditer(f"{title}\n{text}")]
    if minimums:
        return "entry" if min(minimums) <= 1 else "mid"
    if _ENTRY_TEXT.search(text):
        return "entry"
    return "mid"


_PLACES = frozenset(
    (
        "bengaluru|bangalore|mumbai|navi mumbai|thane|bombay|delhi|new delhi|gurugram|gurgaon|"
        "noida|ghaziabad|faridabad|pune|hyderabad|secunderabad|chennai|kolkata|ahmedabad|"
        "indore|bhopal|jaipur|chandigarh|mohali|kochi|cochin|coimbatore|thiruvananthapuram|"
        "trivandrum|nagpur|nashik|lucknow|kanpur|vadodara|surat|visakhapatnam|vijayawada|"
        "bhubaneswar|mysuru|mysore|mangaluru|mangalore|patna|ranchi|raipur|dehradun|guwahati|"
        "ludhiana|madurai|trichy|tiruchirappalli|karnataka|maharashtra|telangana|tamil nadu|"
        "kerala|west bengal|gujarat|rajasthan|uttar pradesh|madhya pradesh|haryana|punjab|"
        "bihar|odisha|andhra pradesh|assam|jharkhand|chhattisgarh|uttarakhand|goa|"
        "himachal pradesh"
    ).split("|")
)  # Indian cities, then states and union territories


def in_india(location: str, remote: bool = False) -> bool:
    """True when the location names India or an Indian city. A remote role still has to name India:
    a bare "Remote" may mean anywhere but India. States count too: "Patna, Bihar" never says India."""
    words = re.findall(r"[a-z]+", location.casefold())
    if "india" in words:
        return True
    pairs = {f"{a} {b}" for a, b in zip(words, words[1:], strict=False)}
    return any(w in _PLACES for w in words) or any(p in _PLACES for p in pairs)


_BLOCK = {"p", "li", "br", "div", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "tr"}


class _Text(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in ("script", "style"):
            self._skip += 1
        elif tag in _BLOCK:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in ("script", "style"):
            self._skip = max(0, self._skip - 1)
        elif tag in _BLOCK:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if not self._skip:
            self.parts.append(data)


def html_to_text(raw: str) -> str:
    """Plain text from job-page HTML, one line per block. Unescapes first, because some sources send
    entity-escaped HTML (Greenhouse double-escapes)."""
    text = html.unescape(raw)
    if "&lt;" in text or "&amp;" in text:
        text = html.unescape(text)
    parser = _Text()
    parser.feed(text)
    parser.close()
    lines = (" ".join(line.split()) for line in "".join(parser.parts).splitlines())
    return "\n".join(line for line in lines if line)
