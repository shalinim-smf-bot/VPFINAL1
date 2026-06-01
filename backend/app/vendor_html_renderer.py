from datetime import datetime
from html import escape
from typing import Any, Dict, Iterable

TEMPLATE_THEMES: dict[str, dict[str, str]] = {
    "executive": {
        "primary": "#2563eb",
        "secondary": "#4f46e5",
        "accent": "#7c3aed",
        "background": "#f8fbff",
        "section_bg": "#ffffff",
        "border": "#cbd5e1",
        "text": "#0f172a",
        "muted": "#475569",
    },
    "modern": {
        "primary": "#06b6d4",
        "secondary": "#8b5cf6",
        "accent": "#ec4899",
        "background": "#f0fdfe",
        "section_bg": "#ffffff",
        "border": "#a7f3d0",
        "text": "#0f172a",
        "muted": "#475569",
    },
    "classic": {
        "primary": "#7c2d12",
        "secondary": "#92400e",
        "accent": "#f59e0b",
        "background": "#fcfaf8",
        "section_bg": "#ffffff",
        "border": "#d6d3d1",
        "text": "#1c1917",
        "muted": "#6b5a4d",
    },
    "minimal": {
        "primary": "#27272a",
        "secondary": "#4b5563",
        "accent": "#6366f1",
        "background": "#fafafa",
        "section_bg": "#ffffff",
        "border": "#e4e4e7",
        "text": "#18181b",
        "muted": "#71717a",
    },
}

TEMPLATE_ALIAS: dict[str, str] = {
    "software": "executive",
    "manufacturing": "modern",
    "consulting": "classic",
    "government": "minimal",
}


def _section_list(value: Any) -> list[str]:
    if isinstance(value, list):
        return [str(item) for item in value if str(item).strip()]
    if isinstance(value, str) and value.strip():
        return [value]
    return []


def _render_analysis_html(vendor_response: Dict[str, Any], timestamp: str) -> str:
    executive_summary = escape(str(vendor_response.get("executive_summary", "")))
    requirement_mapping = vendor_response.get("requirement_mapping", [])
    pricing_breakdown = vendor_response.get("pricing_breakdown", [])
    value_justification = escape(str(vendor_response.get("value_justification", "")))
    timeline = escape(str(vendor_response.get("timeline", "")))
    risk_mitigation = _section_list(vendor_response.get("risk_mitigation", []))
    stage_errors = _section_list(vendor_response.get("stage_errors", []))

    req_rows = ""
    for req in requirement_mapping if isinstance(requirement_mapping, list) else []:
        status = str(req.get("status", ""))
        status_color = {"MATCH": "#22c55e", "PARTIAL": "#eab308", "GAP": "#ef4444"}.get(status, "#999")
        req_rows += f"""
        <tr>
            <td>{escape(str(req.get('requirement', '')))}</td>
            <td>{escape(str(req.get('vendor_capability', '')))}</td>
            <td style="color: {status_color}; font-weight: bold;">{escape(status)}</td>
            <td style="text-align: center;">{escape(str(req.get('value_score', 0)))}</td>
            <td>{escape(str(req.get('rationale', '')))}</td>
        </tr>
        """

    price_rows = ""
    for price_item in pricing_breakdown if isinstance(pricing_breakdown, list) else []:
        amount = price_item.get("amount", "")
        price_rows += f"""
        <tr>
            <td>{escape(str(price_item.get('label', '')))}</td>
            <td style="text-align: right;">${escape(str(amount))}</td>
            <td>{escape(str(price_item.get('reason', '')))}</td>
        </tr>
        """

    risk_items = "".join(f"<li>{escape(item)}</li>" for item in risk_mitigation)
    errors_html = ""
    if stage_errors:
        errors_html = f"""
        <div style="background-color: #fee2e2; border-left: 4px solid #ef4444; padding: 12px; margin: 16px 0; font-size: 13px;">
            <strong style="color: #991b1b;">Generation Warnings:</strong>
            <ul style="margin: 8px 0 0 0; padding-left: 20px;">{''.join(f'<li>{escape(error)}</li>' for error in stage_errors)}</ul>
        </div>
        """

    return f"""
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Vendor Proposal</title>
        <style>
            @page {{ size: A4; margin: 18mm; }}
            * {{ margin: 0; padding: 0; box-sizing: border-box; }}
            body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #1f2937; line-height: 1.75; background: #fff; padding: 24px; }}
            @media print {{ body {{ padding: 12mm; }} }}

            /* Header and typography */
            .header {{ border-bottom: 3px solid #3b82f6; padding-bottom: 14px; margin-bottom: 26px; }}
            h1 {{ font-size: 30px; font-weight: 800; color: #1f2937; margin-bottom: 10px; }}
            .timestamp {{ font-size: 12px; color: #6b7280; margin-bottom: 12px; display: block; }}
            h2 {{ font-size: 20px; font-weight: 700; color: #1f2937; margin-top: 22px; margin-bottom: 12px; border-left: 4px solid #3b82f6; padding-left: 10px; }}
            p {{ margin-bottom: 14px; font-size: 15px; }}

            /* Tables: ensure headers repeat and avoid breaking rows */
            table {{ width: 100%; border-collapse: collapse; margin: 18px 0; font-size: 14px; }}
            thead {{ display: table-header-group; }}
            tbody {{ display: table-row-group; }}
            th, td {{ padding: 12px; text-align: left; border-bottom: 1px solid #e5e7eb; }}
            th {{ background-color: #f3f4f6; font-weight: 600; color: #1f2937; }}
            tr:nth-child(even) {{ background-color: #f9fafb; }}
            table {{ page-break-inside: avoid; }}

            ul, ol {{ margin-left: 24px; margin-bottom: 14px; font-size: 15px; }}
            li {{ margin-bottom: 8px; }}

            /* Sections: avoid forcing large min-heights that break layout */
            .section {{ page-break-inside: avoid; margin-bottom: 18px; }}
            .pdf-container {{ border: 1px solid #cbd5e1; border-radius: 16px; padding: 24px; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.05); }}
        </style>
    </head>
    <body>
        <div class="pdf-container">
            <div class="header">
                <h1>Vendor Proposal</h1>
                <div class="timestamp">Generated: {timestamp}</div>
            </div>
            {errors_html}
        <div class="section"><h2>Executive Summary</h2><p>{executive_summary}</p></div>
        <div class="section">
            <h2>Requirement Mapping</h2>
            <table><thead><tr><th>Requirement</th><th>Vendor Capability</th><th>Status</th><th>Score</th><th>Rationale</th></tr></thead><tbody>{req_rows}</tbody></table>
        </div>
        <div class="section">
            <h2>Pricing Breakdown</h2>
            <table><thead><tr><th>Item</th><th>Amount</th><th>Reason</th></tr></thead><tbody>{price_rows}</tbody></table>
        </div>
        <div class="section"><h2>Value Justification</h2><p>{value_justification}</p></div>
        <div class="section"><h2>Timeline</h2><p>{timeline}</p></div>
        <div class="section"><h2>Risk Mitigation</h2><ul>{risk_items}</ul></div>
        </div>
    </body>
    </html>
    """


def _normalize_template(template_value: Any) -> str:
    if not isinstance(template_value, str):
        return "executive"
    normalized = template_value.strip().lower()
    if normalized in TEMPLATE_THEMES:
        return normalized
    return TEMPLATE_ALIAS.get(normalized, "executive")


def _render_proposal_html(vendor_response: Dict[str, Any], timestamp: str) -> str:
    proposal_sections = vendor_response.get("sections") if isinstance(vendor_response.get("sections"), dict) else None
    proposal_title = str(vendor_response.get("title") or vendor_response.get("proposal_title") or "Vendor Proposal")
    vendor_name = str(vendor_response.get("vendorName") or vendor_response.get("vendor_name") or "Vendor")
    contract_title = str(vendor_response.get("contractTitle") or vendor_response.get("contract_title") or "Proposal")
    total_price = str(vendor_response.get("totalPrice") or vendor_response.get("total_price") or "TBD")
    timeline = str(vendor_response.get("timeline") or vendor_response.get("timeline_summary") or "TBD")
    executive_summary = escape(str(vendor_response.get("executiveSummary") or vendor_response.get("executive_summary") or ""))
    template_name = _normalize_template(vendor_response.get("template") or vendor_response.get("selected_template") or vendor_response.get("selectedTemplate"))
    theme = TEMPLATE_THEMES.get(template_name, TEMPLATE_THEMES["executive"])
    section_labels = {
        "vendor_information": "Vendor Information",
        "company_profile": "Company Profile",
        "project_understanding": "Project Understanding",
        "proposed_solution": "Proposed Solution",
        "deliverables": "Deliverables",
        "project_timeline": "Project Timeline",
        "cost_proposal": "Cost Proposal",
        "team_details": "Team Details",
        "past_experience": "Past Experience",
        "risk_management": "Risk Management",
        "support_maintenance": "Support & Maintenance",
        "graphs_visualizations": "Graphs / Visualizations",
        "terms_conditions": "Terms & Conditions",
        "document_uploads": "Document Uploads",
        "final_declaration": "Final Declaration",
    }

    sections_html = ""
    for index, (key, label) in enumerate(section_labels.items(), start=1):
        body = escape(str(proposal_sections.get(key, "") if proposal_sections else "")).replace("\n", "<br>")
        if not body.strip():
            body = "<em>Section content not provided in the uploaded proposal.</em>"
        sections_html += f"""
        <article class="proposal-section">
            <div class="section-heading">
                <div class="section-index">{index:02d}</div>
                <div>
                    <h2>{escape(label)}</h2>
                    <div class="section-meta">Aligned to {escape(contract_title)}</div>
                </div>
            </div>
            <div class="section-body">{body}</div>
            <div class="section-note"><strong>Source fidelity:</strong> This section preserves the uploaded proposal structure and is intended to mirror the source document as closely as possible.</div>
        </article>
        """

    return f"""
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>{escape(proposal_title)}</title>
        <style>
            @page {{ size: A4; margin: 18mm; }}
            * {{ margin: 0; padding: 0; box-sizing: border-box; }}
            body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: {theme['text']}; line-height: 1.75; background: {theme['background']}; padding: 22px; }}
            @media print {{ body {{ padding: 12mm; }} }}

            .header {{ border-bottom: 3px solid {theme['primary']}; padding-bottom: 14px; margin-bottom: 24px; }}
            h1 {{ font-size: 30px; font-weight: 800; color: {theme['text']}; margin-bottom: 10px; }}
            .timestamp {{ font-size: 12px; color: {theme['muted']}; margin-bottom: 12px; display: block; }}
            h2 {{ font-size: 20px; font-weight: 700; color: {theme['primary']}; margin-top: 22px; margin-bottom: 12px; border-left: 4px solid {theme['secondary']}; padding-left: 10px; }}
            p {{ margin-bottom: 14px; font-size: 15px; }}

            ul, ol {{ margin-left: 24px; margin-bottom: 14px; font-size: 15px; }}
            li {{ margin-bottom: 8px; }}

            .proposal-cover {{ page-break-after: always; }}
            .proposal-meta-grid {{ display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin: 22px 0; }}
            .meta-card {{ border: 1px solid {theme['border']}; border-radius: 16px; padding: 18px; background: {theme['section_bg']}; min-height: 100px; }}
            .meta-card strong {{ display: block; margin-bottom: 8px; font-size: 15px; }}

            .proposal-section {{ page-break-inside: avoid; border: 1px solid {theme['border']}; border-radius: 18px; padding: 20px; margin-bottom: 20px; background: {theme['section_bg']}; }}
            .section-heading {{ display: flex; gap: 14px; align-items: flex-start; margin-bottom: 18px; }}
            .section-index {{ width: 46px; height: 46px; border-radius: 999px; background: {theme['secondary']}; color: #fff; font-weight: 700; display: flex; align-items: center; justify-content: center; flex: 0 0 auto; font-size: 15px; }}
            .section-body {{ white-space: pre-wrap; font-size: 15px; line-height: 1.85; }}
            .section-note {{ margin-top: 18px; padding: 16px 18px; background: {theme['background']}; border-left: 4px solid {theme['accent']}; border-radius: 10px; font-size: 14px; }}
            .pdf-container {{ border: 1px solid {theme['border']}; border-radius: 16px; padding: 24px; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.05); }}
        </style>
    </head>
    <body>
        <div class="pdf-container">
            <div class="proposal-cover">
                <div class="header">
                    <h1>{escape(proposal_title)}</h1>
                    <div class="timestamp">Generated: {timestamp}</div>
                </div>
            <div class="section"><h2>Proposal Overview</h2><p><strong>Vendor:</strong> {escape(vendor_name)}</p><p><strong>Contract:</strong> {escape(contract_title)}</p></div>
            <div class="proposal-meta-grid">
                <div class="meta-card"><strong>Executive Summary</strong><p>{executive_summary or "This proposal is aligned to the uploaded source document and rendered with PDFShift."}</p></div>
                <div class="meta-card"><strong>Timeline</strong><p>{escape(timeline)}</p></div>
            </div>
            <div class="proposal-meta-grid">
                <div class="meta-card"><strong>Commercial Summary</strong><p>{escape(str(vendor_response.get('executiveSummary') or vendor_response.get('executive_summary') or proposal_title))}</p></div>
                <div class="meta-card"><strong>Price</strong><p>{escape(total_price)}</p></div>
            </div>
        </div>
        <div class="section"><h2>Table of Contents</h2><p>This PDF is rendered directly from the uploaded proposal sections and is intended to keep the source structure intact while expanding the document for review and submission.</p><ol>{''.join(f'<li>{escape(label)}</li>' for label in section_labels.values())}</ol></div>
        {sections_html}
        </div>
    </body>
    </html>
    """


def render_vendor_response_to_html(vendor_response: Dict[str, Any]) -> str:
    """Render a vendor response or proposal payload to HTML for PDFShift."""

    timestamp = datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")

    if isinstance(vendor_response.get("sections"), dict):
        return _render_proposal_html(vendor_response, timestamp)

    return _render_analysis_html(vendor_response, timestamp)
