"""
Resume PDF — clean, professional, ATS-friendly layout.

Layout:
  - Name + contact header (drawn directly on canvas)
  - Thin accent rule under header
  - Section headers: CAPS, colored, with underline rule
  - Job: title bold left, date right on same row
  - Bullets: standard hyphen, no decorative symbols (ATS safe)
  - AI-rewritten bullets: same style, no tag (clean for ATS)
  - Tight but readable spacing
"""
import io
from fastapi import APIRouter, Depends, HTTPException, Body
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel
from typing import Optional

from app.core.database import get_db
from app.models.resume import Resume

router = APIRouter()


class ResumeSection(BaseModel):
    candidate_name: str
    email: str
    phone: str
    linkedin: Optional[str] = ""
    candidate_level: str
    experience_years: float
    skills: list[str]
    education: list[dict]
    work_history: list[dict]
    certifications: list[str]
    rewritten_bullets: Optional[dict] = None


def build_pdf(data: ResumeSection) -> bytes:
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import inch
    from reportlab.lib import colors
    from reportlab.platypus import (
        BaseDocTemplate, PageTemplate, Frame,
        Paragraph, Spacer, HRFlowable,
        Table, TableStyle, KeepTogether,
    )
    from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_RIGHT

    PAGE_W, PAGE_H = letter
    LM = 0.70 * inch   # left margin
    RM = 0.70 * inch   # right margin
    TM = 1.10 * inch   # top margin (space for header)
    BM = 0.55 * inch   # bottom margin
    CW = PAGE_W - LM - RM  # content width

    # ── Colors ─────────────────────────────────────────────────────────────────
    NAVY    = colors.HexColor("#1e3a5f")
    ACCENT  = colors.HexColor("#1d4ed8")
    BLACK   = colors.HexColor("#111111")
    DARK    = colors.HexColor("#1f2937")
    MID     = colors.HexColor("#374151")
    GRAY    = colors.HexColor("#6b7280")
    LGRAY   = colors.HexColor("#d1d5db")
    WHITE   = colors.white

    # ── Styles ─────────────────────────────────────────────────────────────────
    def S(name, **kw):
        return ParagraphStyle(name, **kw)

    section_hdr = S("SH",
        fontSize=9.5, fontName="Helvetica-Bold",
        textColor=ACCENT, spaceBefore=10, spaceAfter=2, leading=12,
    )
    job_title = S("JT",
        fontSize=10.5, fontName="Helvetica-Bold",
        textColor=BLACK, spaceBefore=7, spaceAfter=0, leading=13,
    )
    job_date = S("JD",
        fontSize=9, fontName="Helvetica",
        textColor=GRAY, alignment=TA_RIGHT, leading=13,
    )
    job_company = S("JC",
        fontSize=9.5, fontName="Helvetica-Oblique",
        textColor=MID, spaceAfter=3, leading=12,
    )
    bullet_s = S("BL",
        fontSize=9.5, fontName="Helvetica",
        textColor=DARK, leftIndent=10, firstLineIndent=0,
        spaceAfter=2, leading=13,
    )
    skills_s = S("SK",
        fontSize=9.5, fontName="Helvetica",
        textColor=DARK, leading=14, spaceAfter=1,
    )
    edu_deg = S("ED",
        fontSize=10, fontName="Helvetica-Bold",
        textColor=BLACK, spaceBefore=5, spaceAfter=1, leading=13,
    )
    edu_school = S("ES",
        fontSize=9.5, fontName="Helvetica",
        textColor=MID, spaceAfter=2, leading=12,
    )
    cert_s = S("CS",
        fontSize=9.5, fontName="Helvetica",
        textColor=DARK, leftIndent=10,
        spaceAfter=2, leading=13,
    )

    # ── Header drawn on canvas ─────────────────────────────────────────────────
    def draw_page(canvas, doc):
        canvas.saveState()

        # White background (clean)
        canvas.setFillColor(WHITE)
        canvas.rect(0, 0, PAGE_W, PAGE_H, fill=1, stroke=0)

        # Top accent bar (thin, 4px)
        canvas.setFillColor(ACCENT)
        canvas.rect(0, PAGE_H - 4, PAGE_W, 4, fill=1, stroke=0)

        # Name
        canvas.setFillColor(NAVY)
        canvas.setFont("Helvetica-Bold", 24)
        name_y = PAGE_H - 0.38 * inch
        canvas.drawString(LM, name_y, data.candidate_name or "Candidate")

        # Contact line — email | phone | linkedin
        contact_parts = []
        if data.email:    contact_parts.append(data.email)
        if data.phone:    contact_parts.append(data.phone)
        if data.linkedin: contact_parts.append(data.linkedin)
        contact_str = "   |   ".join(contact_parts)

        canvas.setFont("Helvetica", 9)
        canvas.setFillColor(MID)
        canvas.drawString(LM, PAGE_H - 0.56 * inch, contact_str)

        # Level + years line
        level_map = {
            "junior": "Junior", "mid": "Mid-level",
            "senior": "Senior", "staff": "Staff / Principal",
        }
        level_label = level_map.get(data.candidate_level, data.candidate_level.title())
        summary = f"{level_label} Professional  •  {data.experience_years:.0f}+ years of experience"
        canvas.setFont("Helvetica", 8.5)
        canvas.setFillColor(GRAY)
        canvas.drawString(LM, PAGE_H - 0.72 * inch, summary)

        # Divider line under header
        canvas.setStrokeColor(LGRAY)
        canvas.setLineWidth(0.8)
        canvas.line(LM, PAGE_H - 0.85 * inch, PAGE_W - RM, PAGE_H - 0.85 * inch)

        canvas.restoreState()

    # ── Document setup ─────────────────────────────────────────────────────────
    buffer = io.BytesIO()

    frame = Frame(LM, BM, CW, PAGE_H - TM - BM, id="main", leftPadding=0, rightPadding=0)
    template = PageTemplate(id="main", frames=[frame], onPage=draw_page)
    doc = BaseDocTemplate(
        buffer,
        pagesize=letter,
        pageTemplates=[template],
        rightMargin=RM,
        leftMargin=LM,
        topMargin=TM,
        bottomMargin=BM,
    )

    story = []
    rewrite_map: dict[str, str] = data.rewritten_bullets or {}

    def section(title: str):
        story.append(Paragraph(title, section_hdr))
        story.append(HRFlowable(width="100%", thickness=0.8, color=ACCENT, spaceAfter=3))

    # ── Skills ─────────────────────────────────────────────────────────────────
    if data.skills:
        section("SKILLS")
        # Rows of 7 skills
        rows = [data.skills[i:i+7] for i in range(0, len(data.skills), 7)]
        for row in rows:
            story.append(Paragraph("  •  ".join(row), skills_s))
        story.append(Spacer(1, 3))

    # ── Experience ─────────────────────────────────────────────────────────────
    if data.work_history:
        section("EXPERIENCE")

        for job in data.work_history:
            title    = job.get("title", "")
            company  = job.get("company", "")
            duration = job.get("duration", "")
            bullets  = job.get("bullets") or []

            # Title (left) + Date (right) on one row
            row = Table(
                [[Paragraph(title, job_title), Paragraph(duration, job_date)]],
                colWidths=[CW * 0.72, CW * 0.28],
            )
            row.setStyle(TableStyle([
                ("VALIGN",       (0, 0), (-1, -1), "BOTTOM"),
                ("LEFTPADDING",  (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING",   (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING",(0, 0), (-1, -1), 0),
            ]))

            block = [row, Paragraph(company, job_company)]

            for bullet in bullets:
                # Use rewritten version if available, otherwise original
                text = rewrite_map.get(bullet, bullet)
                block.append(Paragraph(f"- {text}", bullet_s))

            block.append(Spacer(1, 4))
            story.append(KeepTogether(block))

    # ── Education ──────────────────────────────────────────────────────────────
    if data.education:
        section("EDUCATION")
        for edu in data.education:
            degree = edu.get("degree", "")
            school = edu.get("school", "")
            year   = edu.get("year", "")
            block = [Paragraph(degree, edu_deg)]
            meta = "  •  ".join(filter(None, [school, year]))
            if meta:
                block.append(Paragraph(meta, edu_school))
            story.append(KeepTogether(block))

    # ── Certifications ─────────────────────────────────────────────────────────
    if data.certifications:
        section("CERTIFICATIONS")
        for cert in data.certifications:
            story.append(Paragraph(f"- {cert}", cert_s))

    doc.build(story)
    buffer.seek(0)
    return buffer.read()


# ── Route ──────────────────────────────────────────────────────────────────────

class DownloadPdfRequest(BaseModel):
    rewritten_bullets: Optional[dict] = None


@router.post("/{resume_id}/download-pdf")
async def download_resume_pdf(
    resume_id: str,
    body: DownloadPdfRequest = Body(default=DownloadPdfRequest()),
    db: AsyncSession = Depends(get_db),
):
    """Generate and stream a professional ATS-friendly PDF resume."""
    result = await db.execute(select(Resume).where(Resume.id == resume_id))
    resume = result.scalar_one_or_none()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found")

    section = ResumeSection(
        candidate_name=resume.candidate_name or "Candidate",
        email=resume.email or "",
        phone=resume.phone or "",
        linkedin="",
        candidate_level=resume.candidate_level or "mid",
        experience_years=resume.experience_years or 0,
        skills=resume.skills or [],
        education=resume.education or [],
        work_history=resume.work_history or [],
        certifications=resume.certifications or [],
        rewritten_bullets=body.rewritten_bullets,
    )

    pdf_bytes = build_pdf(section)
    safe_name = (resume.candidate_name or "resume").replace(" ", "_").replace("/", "_")
    filename = f"{safe_name}_JobPilot.pdf"

    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
