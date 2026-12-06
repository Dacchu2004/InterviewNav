"""Check for résumé evidence locally before sending any upload to the interview provider."""

import re
import unicodedata


_IDENTITY_HEADING = re.compile(
    r"^(?:aadhaar(?: card)?\s*$|aadhaar (?:no|number)|आधार\s*$|enrol[ml]ent (?:no|number)|"
    r"permanent account number card|passport no|driving licen[cs]e|voter identity card)\b"
)
_UID_AUTHORITY = re.compile(r"unique identification authority of india|\buidai\b|भारतीय विशिष्ट पहचान प्राधिकरण")
_OTHER_DOCUMENT_HEADING = re.compile(
    r"^(?:chapter\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten)\b|"
    r"(?:question|exam(?:ination)?|test|answer)\s+paper\b|"
    r"(?:bank statement|tax invoice|salary slip|purchase order|trial balance|lab results?|"
    r"discharge summary|medical report|annual report|financial statements?|"
    r"attendance register|school transcript|academic transcript|minutes of (?:the )?meeting)\b)"
)
_SECTIONS = tuple(map(re.compile, [
    r"^(?:professional |personal |career |executive )?(?:summary|profile|objective|about me)\b",
    r"^(?:(?:professional|work|employment|clinical|relevant|volunteer(?:ing)?) )?(?:experience|employment|work history|career history|internships?|placements?|volunteering)\b",
    r"^(?:(?:academic|educational) )?(?:education|qualifications?|academics|academic background|studies)\b",
    r"^(?:(?:core|key|technical|professional|clinical|computer) )?(?:skills|competenc(?:ies|e)|expertise|tools|technologies)\b",
    r"^(?:(?:academic|personal|selected) )?(?:projects?|research|publications|portfolio)\b",
    r"^(?:(?:professional|academic) )?(?:certifications?|licenses?|licences?|awards|achievements|training)\b",
]))
_CONTACT = re.compile(r"\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|\b(?:linkedin\.com/in|github\.com)/")
_DEGREE = re.compile(r"\b(?:bachelor|diploma|master of|b\.?\s?(?:com|sc|tech|ba)|m\.?\s?(?:sc|tech|ba)|mbbs|ph\.?d)\b")
_CAREER_ACTION = re.compile(
    r"\b(?:managed|led|developed|built|designed|assisted|trained|prepared|maintained|"
    r"implemented|coordinated|organized|analysed|analyzed|served|completed|supported|"
    r"reconciled|treated|documented|volunteered|supervised|recruited|edited|taught|"
    r"installed|repaired|operated|shipped|published|wrote|delivered|reduced|improved|"
    r"mentored|conducted|evaluated|negotiated|processed|produced|graduated)\b"
)
_RESUME_TITLE = re.compile(r"^(?:résumé|resume|curriculum vitae|cv)$")
_TIMELINE = re.compile(r"\b(?:19|20)\d{2}\s*(?:[-–—]|to)\s*(?:(?:19|20)\d{2}|present|current|now)\b")
_CANDIDATE_ROLE = re.compile(
    r"\b(?:intern|apprentice|trainee|student|graduate|volunteer|assistant|associate|technician|"
    r"engineer|developer|manager|coordinator|consultant|teacher|nurse|accountant|analyst|designer)\b"
)
_PERSONAL_NARRATIVE = re.compile(
    r"\b(?:i (?:am|work|worked|studied|study|have|led|built|designed|was)|my (?:work|experience|studies|degree))\b"
)


def is_likely_resume(text):
    lines = [
        line.strip(" \t•–—-*").casefold()
        for line in unicodedata.normalize("NFKC", text).splitlines()
        if line.strip()
    ]
    header = lines[:8]
    body = "\n".join(lines)
    if any(_IDENTITY_HEADING.match(line) for line in lines) or (
        _UID_AUTHORITY.search(body) and re.search(r"\b\d{4}[ -]\d{4}[ -]\d{4}\b", body)
    ):
        return False
    if any(_OTHER_DOCUMENT_HEADING.match(line) for line in header):
        return False

    sections = sum(any(pattern.match(line) for line in lines) for pattern in _SECTIONS)
    if len(re.findall(r"[^\W\d_]{2,}", body)) < 15:
        return False
    has_contact = bool(_CONTACT.search(body))
    has_title = any(_RESUME_TITLE.fullmatch(line) for line in header)
    has_degree = bool(_DEGREE.search(body))
    career_actions = len(set(_CAREER_ACTION.findall(body)))
    has_career_evidence = career_actions >= 2
    has_timeline = bool(_TIMELINE.search(body))
    has_role = bool(_CANDIDATE_ROLE.search(body))
    has_narrative = bool(_PERSONAL_NARRATIVE.search(body))
    candidate_evidence = has_contact or has_title or has_narrative
    # Headings are optional. Read for a person's qualifications or work history
    # using independent signals so a file extension or a single keyword is insufficient.
    return (
        sections >= 2 and (candidate_evidence or has_degree or has_career_evidence)
        or sections >= 1 and candidate_evidence and (has_degree or has_role or has_career_evidence)
        or candidate_evidence and has_role and (has_degree or has_career_evidence or (has_timeline and career_actions))
        or has_timeline and has_role and has_career_evidence
    )
