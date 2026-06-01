import { NextRequest, NextResponse } from "next/server";
import jsPDF from "jspdf";
import { createLocalJob, updateLocalJob, type ProposalSectionsLike, PROPOSAL_SECTION_KEYS, sanitizeText, buildPriceFromText, buildTimelineFromText } from "@/lib/appApi";
import { RFP_SECTIONS } from "@/lib/rfp/config";
import { generateRfpPdf, type PdfTemplate } from "@/lib/rfp/pdf";
import type { TemplateName } from "@/services/pdfGenerator";

export const runtime = "nodejs";

type PdfJobResult = {
  pdf_base64: string;
};

type PdfInput = {
  title: string;
  vendorName: string;
  contractTitle: string;
  totalPrice?: string;
  timeline?: string;
  sections: ProposalSectionsLike;
  sectionLabels?: Record<string, string>;
  template?: TemplateName | PdfTemplate;
};

function escapeHtml(input: string): string {
  return String(input || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const TEMPLATE_THEME_MAP: Record<TemplateName, {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  sectionBg: string;
  border: string;
  text: string;
  muted: string;
  coverGradient: string;
}> = {
  executive: {
    primary: "#2563eb",
    secondary: "#4f46e5",
    accent: "#7c3aed",
    background: "#f8fbff",
    sectionBg: "#ffffff",
    border: "#cbd5e1",
    text: "#0f172a",
    muted: "#475569",
    coverGradient: "linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)",
  },
  modern: {
    primary: "#06b6d4",
    secondary: "#8b5cf6",
    accent: "#ec4899",
    background: "#f0fdfe",
    sectionBg: "#ffffff",
    border: "#a7f3d0",
    text: "#0f172a",
    muted: "#475569",
    coverGradient: "linear-gradient(135deg, #06b6d4 0%, #8b5cf6 100%)",
  },
  classic: {
    primary: "#7c2d12",
    secondary: "#92400e",
    accent: "#f59e0b",
    background: "#fcfaf8",
    sectionBg: "#ffffff",
    border: "#d6d3d1",
    text: "#1c1917",
    muted: "#6b5a4d",
    coverGradient: "linear-gradient(135deg, #7c2d12 0%, #92400e 100%)",
  },
  minimal: {
    primary: "#27272a",
    secondary: "#4b5563",
    accent: "#6366f1",
    background: "#fafafa",
    sectionBg: "#ffffff",
    border: "#e4e4e7",
    text: "#18181b",
    muted: "#71717a",
    coverGradient: "linear-gradient(135deg, #27272a 0%, #4b5563 100%)",
  },
};

const PDF_TEMPLATE_TO_PREVIEW: Record<PdfTemplate, TemplateName> = {
  software: "executive",
  manufacturing: "modern",
  consulting: "classic",
  government: "minimal",
};

function normalizeTemplateName(template?: TemplateName | PdfTemplate) {
  if (!template) return "executive";
  if (TEMPLATE_THEME_MAP[template as TemplateName]) return template as TemplateName;
  return PDF_TEMPLATE_TO_PREVIEW[template as PdfTemplate] || "executive";
}

function getTemplateTheme(template?: TemplateName | PdfTemplate) {
  return TEMPLATE_THEME_MAP[normalizeTemplateName(template)];
}

function inlineMarkup(text: string): string {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`(.+?)`/g, "<code>$1</code>");
}

function sectionContentToHtml(text: string): string {
  const lines = sanitizeText(text).split("\n");
  let html = "";
  let inList = false;
  let listType: "ul" | "ol" = "ul";

  const flushList = () => {
    if (inList) {
      html += `</${listType}>`;
      inList = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      flushList();
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushList();
      const level = Math.min(3, headingMatch[1].length + 1);
      html += `<h${level}>${inlineMarkup(headingMatch[2])}</h${level}>`;
      continue;
    }

    const olMatch = line.match(/^(\d+)\.[\)\s]+(.+)$/);
    if (olMatch) {
      if (!inList || listType !== "ol") {
        flushList();
        listType = "ol";
        html += "<ol>";
        inList = true;
      }
      html += `<li>${inlineMarkup(olMatch[2])}</li>`;
      continue;
    }

    const ulMatch = line.match(/^[-*+]\s+(.+)$/);
    if (ulMatch) {
      if (!inList || listType !== "ul") {
        flushList();
        listType = "ul";
        html += "<ul>";
        inList = true;
      }
      html += `<li>${inlineMarkup(ulMatch[1])}</li>`;
      continue;
    }

    flushList();
    html += `<p>${inlineMarkup(line)}</p>`;
  }

  flushList();
  return html;
}

function buildGenericProposalHtml(input: PdfInput): string {
  const theme = getTemplateTheme(input.template);
  const sectionKeys = input.sectionLabels ? Object.keys(input.sectionLabels) : Object.keys(input.sections);
  const populatedSections = sectionKeys.filter((key) => String(input.sections[key] || "").trim().length > 0);
  const css = `
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; }
    body { font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 11pt; color: ${theme.text}; line-height: 1.65; background: ${theme.background}; }
    .cover { height: 100vh; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; padding: 64px; background: ${theme.coverGradient}; color: white; }
    .cover h1 { font-size: 34pt; margin-bottom: 16px; line-height: 1.05; }
    .cover .meta { font-size: 12pt; opacity: 0.9; margin-top: 8px; }
    .cover .badge { margin-top: 30px; padding: 10px 28px; border: 1px solid rgba(255,255,255,0.35); border-radius: 999px; text-transform: uppercase; letter-spacing: 1px; font-size: 9pt; }
    .toc { page-break-after: always; padding: 60px 50px; background: ${theme.sectionBg}; border-top: 8px solid ${theme.primary}; }
    .toc h2 { font-size: 20pt; color: ${theme.primary}; margin-bottom: 20px; }
    .toc-item { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid ${theme.border}; font-size: 12pt; }
    .section { page-break-before: always; padding: 48px 50px 48px 50px; background: ${theme.sectionBg}; border: 1px solid ${theme.border}; border-radius: 18px; margin: 16px 20px; }
    .section h2 { font-size: 18pt; margin-bottom: 12px; color: ${theme.secondary}; border-bottom: 2px solid ${theme.primary}; padding-bottom: 8px; }
    .section p { margin: 12px 0; }
    .section ul, .section ol { margin: 12px 0 12px 24px; }
    .section li { margin: 6px 0; }
    .section h3 { margin: 18px 0 8px; font-size: 13pt; color: ${theme.primary}; }
    strong { font-weight: 700; }
    em { font-style: italic; }
    code { background: #f3f4f6; padding: 2px 6px; border-radius: 4px; }
    .footer { position: fixed; bottom: 32px; left: 50px; right: 50px; font-size: 8pt; color: ${theme.muted}; text-align: center; }
  `;
  const tocItems = populatedSections
    .map((key, index) => {
      const label = input.sectionLabels?.[key] || String(key).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      return `<div class="toc-item"><span>${index + 1}. ${escapeHtml(label)}</span><span>${index + 1}</span></div>`;
    })
    .join("");

  const sectionsHtml = populatedSections
    .map((key, index) => {
      const label = input.sectionLabels?.[key] || String(key).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      return `
        <div class="section">
          <h2>${index + 1}. ${escapeHtml(label)}</h2>
          ${sectionContentToHtml(input.sections[key] || "")}
        </div>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(input.title || "Proposal")} — Proposal</title>
  <style>${css}</style>
</head>
<body>
  <div class="cover">
    <div class="badge">Generated Proposal</div>
    <h1>${escapeHtml(input.title || "Vendor Proposal")}</h1>
    <div class="meta">Prepared for: ${escapeHtml(input.contractTitle || "Client")}</div>
    <div class="meta">Prepared by: ${escapeHtml(input.vendorName || "Vendor")}</div>
    <div class="meta">Price: ${escapeHtml(input.totalPrice || "TBD")} • Timeline: ${escapeHtml(input.timeline || "TBD")}</div>
  </div>
  <div class="toc">
    <h2>Table of Contents</h2>
    ${tocItems}
  </div>
  ${sectionsHtml}
  <div class="footer">${escapeHtml(input.vendorName || "Vendor")} — ${escapeHtml(input.title || "Proposal")}</div>
</body>
</html>`;
}

function generateCustomProposalPdfFallback(input: PdfInput): Uint8Array {
  const theme = getTemplateTheme(input.template);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 48;
  let y = margin;

  const sectionKeys = input.sectionLabels ? Object.keys(input.sectionLabels) : Object.keys(input.sections);
  const populatedKeys = sectionKeys.filter((key) => String(input.sections[key] || "").trim().length > 0);

  const headerHeight = 96;
  doc.setFillColor(...hexToRgb(theme.primary));
  doc.rect(0, 0, pageWidth, headerHeight, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  const titleLines = doc.splitTextToSize(input.title || "Vendor Proposal", pageWidth - margin * 2) as string[];
  titleLines.forEach((line) => {
    doc.text(line, margin, 52);
    y += 24;
  });
  y = headerHeight + 16;

  const writeText = (text: string, font: "helvetica" | "helvetica" = "helvetica", style: "normal" | "bold" | "italic" = "normal", size = 12, lineHeight = 14) => {
    doc.setFont(font, style);
    doc.setFontSize(size);
    doc.setTextColor(...hexToRgb(theme.text));
    const lines = doc.splitTextToSize(text, pageWidth - margin * 2) as string[];
    lines.forEach((line) => {
      if (y + lineHeight > doc.internal.pageSize.getHeight() - margin) {
        doc.addPage();
        y = margin;
      }
      doc.text(line, margin, y);
      y += lineHeight;
    });
  };

  writeText(input.title || "Vendor Proposal", "helvetica", "bold", 22, 26);
  y += 8;
  writeText(`Prepared for: ${input.contractTitle || "Client"}`, "helvetica", "normal", 11, 16);
  writeText(`Prepared by: ${input.vendorName || "Vendor"}`, "helvetica", "normal", 11, 16);
  writeText(`Price: ${input.totalPrice || "TBD"} • Timeline: ${input.timeline || "TBD"}`, "helvetica", "normal", 11, 16);
  y += 12;

  populatedKeys.forEach((key, index) => {
    const label = input.sectionLabels?.[key] || String(key).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    if (y + 36 > doc.internal.pageSize.getHeight() - margin) {
      doc.addPage();
      y = margin;
    }
    writeText(`${index + 1}. ${label}`, "helvetica", "bold", 14, 18);
    writeText(String(input.sections[key] || ""), "helvetica", "normal", 10, 14);
    y += 8;
  });

  return new Uint8Array(doc.output("arraybuffer"));
}

function wrapText(doc: jsPDF, text: string, x: number, y: number, maxWidth: number, lineHeight = 7): number {
  const lines = doc.splitTextToSize(sanitizeText(text), maxWidth) as string[];
  doc.text(lines, x, y);
  return y + lines.length * lineHeight;
}

async function buildPdfBase64(input: PdfInput) {
  // Normalize section values to plain sanitized strings (handles objects returned by LLMs)
  const normalizedSections: Record<string, string> = {};
  for (const k of Object.keys(input.sections || {})) {
    const v = (input.sections as Record<string, unknown>)[k];
    if (typeof v === "string") {
      normalizedSections[k] = sanitizeText(v);
    } else if (v && typeof v === "object") {
      const flat = Object.entries(v as Record<string, unknown>)
        .map(([f, val]) => `${f}: ${String(val ?? "").trim()}`)
        .join("\n")
        .trim();
      normalizedSections[k] = sanitizeText(flat || JSON.stringify(v));
    } else if (v != null) {
      normalizedSections[k] = sanitizeText(String(v));
    } else {
      normalizedSections[k] = "";
    }
  }

  // Ensure vendor information and map common fields into proposal sections
  // 1) Vendor information
  if (!String(normalizedSections.vendor_information || "").trim()) {
    const vendorParts: string[] = [];
    if (input.vendorName) vendorParts.push(String(input.vendorName));
    if (input.contractTitle) vendorParts.push(`For: ${String(input.contractTitle)}`);
    if (input.sections && String(input.sections.vendor_information || "").trim()) vendorParts.push(String(input.sections.vendor_information));
    if (vendorParts.length) normalizedSections.vendor_information = vendorParts.join("\n\n");
  }

  // 2) Price detection -> cost_proposal
  let extractedPrice = String(input.totalPrice || "").trim();
  if (!extractedPrice) {
    for (const v of Object.values(normalizedSections)) {
      const p = buildPriceFromText(String(v || ""));
      if (p) {
        extractedPrice = p;
        break;
      }
    }
  }
  if (extractedPrice) {
    const existing = String(normalizedSections.cost_proposal || "").trim();
    if (!existing.includes(extractedPrice)) {
      normalizedSections.cost_proposal = extractedPrice + (existing ? `\n\n${existing}` : "");
    }
  }

  // 3) Timeline detection -> project_timeline
  let extractedTimeline = String(input.timeline || "").trim();
  if (!extractedTimeline) {
    for (const v of Object.values(normalizedSections)) {
      const t = buildTimelineFromText(String(v || ""));
      if (t) {
        extractedTimeline = t;
        break;
      }
    }
  }
  if (extractedTimeline) {
    const key = "project_timeline";
    const existing = String(normalizedSections[key] || "").trim();
    if (!existing.includes(extractedTimeline)) {
      normalizedSections[key] = extractedTimeline + (existing ? `\n\n${existing}` : "");
    }
  }

  const hasCustomProposalSections = Object.keys(normalizedSections).some(
    (key) => !RFP_SECTIONS.includes(key as any)
  );

  if (hasCustomProposalSections) {
    // Use the normalized sections when building HTML so content isn't lost
    const html = buildGenericProposalHtml({ ...input, sections: normalizedSections });
    const apiKey = process.env.PDFSHIFT_API_KEY;
    if (apiKey) {
      try {
        const response = await fetch("https://api.pdfshift.io/v3/convert/pdf", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-API-Key": apiKey,
            "X-Processor-Version": "142",
          },
          body: JSON.stringify({
            source: html,
            format: "A4",
            sandbox: process.env.PDFSHIFT_SANDBOX?.trim().toLowerCase() === "true",
            remove_blank: true,
            wait_for_network: false,
            disable_javascript: true,
          }),
        });

        if (!response.ok) {
          const errorText = await response.text().catch(() => "PDFShift conversion failed");
          throw new Error(errorText || `PDFShift conversion failed with status ${response.status}`);
        }

        const arrayBuffer = await response.arrayBuffer();
        return Buffer.from(arrayBuffer).toString("base64");
      } catch (error) {
        console.warn("Custom proposal PDFShift render failed, falling back to jsPDF:", error);
        return Buffer.from(generateCustomProposalPdfFallback(input)).toString("base64");
      }
    }
    return Buffer.from(generateCustomProposalPdfFallback(input)).toString("base64");
  }

  try {
    const PREVIEW_TEMPLATE_TO_RFP: Record<TemplateName, PdfTemplate> = {
      executive: "software",
      modern: "manufacturing",
      classic: "consulting",
      minimal: "government",
    };
    let template = (input.template as PdfTemplate) || "software";
    if (!["software", "manufacturing", "consulting", "government"].includes(String(template))) {
      template = PREVIEW_TEMPLATE_TO_RFP[template as TemplateName] || "software";
    }

    const pdfBytes = await generateRfpPdf(
      {
        organization_name: input.vendorName || "Vendor",
        project_title: input.title || "Vendor Proposal",
        category: template,
        date: new Date().toISOString(),
      },
      normalizedSections as Record<string, string>,
      template
    );

    return Buffer.from(pdfBytes).toString("base64");
  } catch (error) {
    console.warn("PDFShift fallback to jsPDF due to error:", error);
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 48;
    let y = margin;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    y = wrapText(doc, input.title || "Vendor Proposal", margin, y, pageWidth - margin * 2, 24) + 10;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    y = wrapText(doc, `Vendor: ${input.vendorName || "Vendor"}`, margin, y, pageWidth - margin * 2, 14) + 2;
    y = wrapText(doc, `Contract: ${input.contractTitle || "Proposal"}`, margin, y, pageWidth - margin * 2, 14) + 2;
    if (input.totalPrice) y = wrapText(doc, `Price: ${input.totalPrice}`, margin, y, pageWidth - margin * 2, 14) + 2;
    if (input.timeline) y = wrapText(doc, `Timeline: ${input.timeline}`, margin, y, pageWidth - margin * 2, 14) + 12;

    // If the sections are custom, iterate the normalized keys; otherwise fall back to PROPOSAL_SECTION_KEYS
    const iterateKeys = Object.keys(normalizedSections).length ? Object.keys(normalizedSections) : PROPOSAL_SECTION_KEYS;
    for (const key of iterateKeys) {
      const label = (input.sectionLabels && input.sectionLabels[key])
        ? input.sectionLabels[key]
        : String(key).replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
      const content = sanitizeText(normalizedSections[key] || "");

      if (y > 720) {
        doc.addPage();
        y = margin;
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      y = wrapText(doc, label, margin, y, pageWidth - margin * 2, 16) + 4;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      y = wrapText(doc, content || "No content provided.", margin, y, pageWidth - margin * 2, 12) + 10;
    }

    return Buffer.from(doc.output("arraybuffer")).toString("base64");
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const vendorResponse = body?.vendorResponse;

    if (!vendorResponse || typeof vendorResponse !== "object") {
      return NextResponse.json({ error: "vendorResponse is required and must be an object" }, { status: 400 });
    }

    const job = createLocalJob<PdfJobResult>({ status: "running", progress: { message: "Generating PDF", percent: 50 } });
    const pdf_base64 = await buildPdfBase64({ ...vendorResponse, template: vendorResponse.template });

    updateLocalJob<PdfJobResult>(job.id, {
      status: "completed",
      progress: { message: "PDF ready", percent: 100 },
      result: { pdf_base64 },
    });

    return NextResponse.json({ job_id: job.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
