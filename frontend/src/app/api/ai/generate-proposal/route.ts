import { NextRequest, NextResponse } from "next/server";
import {
  PROPOSAL_SECTION_KEYS,
  buildPriceFromText,
  buildProposalSections,
  buildTimelineFromText,
  sanitizeText,
  sectionTemplate,
  splitParagraphs,
  type ProposalSectionKey,
  type ProposalSectionsLike,
} from "@/lib/appApi";
import { parseUploadedProposalWithAi } from "@/lib/proposalUploadParser";
import { openRouterChat, AGENT_MODEL } from "@/lib/openrouter";

export const runtime = "nodejs";

function emptySections(): ProposalSectionsLike {
  return Object.fromEntries(PROPOSAL_SECTION_KEYS.map((key) => [key, ""])) as ProposalSectionsLike;
}

async function aiExpandSection(
  sectionKey: ProposalSectionKey,
  userContent: string,
  rfpContext: string,
  vendorName: string,
  contractTitle: string
): Promise<string> {
  if (!userContent.trim()) {
    return sectionTemplate(sectionKey, rfpContext, vendorName, contractTitle);
  }

  try {
    const sectionLabel = sectionKey.replace(/_/g, " ");
    const contextSnippet = splitParagraphs(rfpContext)[0] || rfpContext.slice(0, 200) || "the RFP requirements";

    const messages: any[] = [
      {
        role: "system",
        content: `You are an expert proposal writer. Your task is to expand and enhance proposal section content while preserving the user's original message and intent. Add supporting details, relevant context, and compelling language that reinforce their core point.`,
      },
      {
        role: "system",
        content: `RFP Context: ${contextSnippet}. You are writing for ${vendorName} in response to ${contractTitle}.`,
      },
      {
        role: "user",
        content: `Expand this proposal section "${sectionLabel}" for "${contractTitle}". The user provided this foundation:\n\n"${userContent}"\n\nEnhance it by:\n1. Keeping the user's core message as the foundation\n2. Adding 2-3 sentences of supporting details that reinforce their point\n3. Including relevant context from the RFP\n4. Using professional, compelling language\n\nRespond with only the expanded section text, no metadata or commentary.`,
      },
    ];

    const expanded = await openRouterChat({
      model: AGENT_MODEL.DOCUMENT_ANALYSIS,
      messages,
      temperature: 0.6,
      max_tokens: 1024,
    });

    return expanded.trim() || userContent;
  } catch (err) {
    console.error(`[expand-section] AI expansion failed for ${sectionKey}:`, err);
    // Fallback to user content if AI fails
    return userContent;
  }
}

function detailedExpansion(sectionKey: ProposalSectionKey, current: string, rfpContext: string, vendorName: string, contractTitle: string) {
  const label = sectionKey.replace(/_/g, " ");
  const lead = splitParagraphs(current)[0] || sectionTemplate(sectionKey, rfpContext, vendorName, contractTitle);
  const contextLead = splitParagraphs(rfpContext)[0] || rfpContext.slice(0, 220) || "the uploaded requirements";

  return `${lead}

Expanded narrative:
The uploaded proposal already positions this section around ${contextLead}. Keep the wording faithful to the source document while fleshing out the operational detail that a reviewer expects in a submission-ready proposal for ${contractTitle || "the project"}.

Implementation detail:
- Restate the concrete commitments already present in the uploaded proposal.
- Add a fuller explanation of how ${label} supports the overall delivery plan.
- Call out assumptions, dependencies, and review points that are implied by the source.
- Close with a clear handoff to the next section so the document reads as a complete proposal.

Review note:
Use precise language, avoid inventing facts, and preserve the evidence, timeline, commercial terms, and deliverable structure from the uploaded document.`;
}

function extractUserSectionAnswers(chatHistory: unknown) {
  const answers: Partial<Record<ProposalSectionKey, string>> = {};
  if (!Array.isArray(chatHistory)) return answers;

  const userMessages = chatHistory
    .filter((item) => typeof item === "object" && item !== null && (item as any).role === "user")
    .map((item) => sanitizeText(String((item as any).content || "")))
    .filter(Boolean);

  for (let index = 0; index < userMessages.length && index < PROPOSAL_SECTION_KEYS.length; index += 1) {
    answers[PROPOSAL_SECTION_KEYS[index]] = userMessages[index];
  }

  return answers;
}

async function fullProposal(chatHistory: unknown, rfpContext: string, vendorName: string, contractTitle: string) {
  const context = sanitizeText(rfpContext);
  const lead = splitParagraphs(context)[0] || context.slice(0, 240) || "This proposal responds to the stated requirements and delivery expectations.";
  const sections = buildProposalSections(context || lead, vendorName || "Vendor", contractTitle || "Proposal");

  const userSectionAnswers = extractUserSectionAnswers(chatHistory);

  // Expand user-provided sections with AI, use templates for missing ones
  sections.vendor_information = userSectionAnswers.vendor_information
    ? await aiExpandSection("vendor_information", userSectionAnswers.vendor_information, context, vendorName, contractTitle)
    : sectionTemplate("vendor_information", lead, vendorName, contractTitle);

  sections.company_profile = userSectionAnswers.company_profile
    ? await aiExpandSection("company_profile", userSectionAnswers.company_profile, context, vendorName, contractTitle)
    : sectionTemplate("company_profile", lead, vendorName, contractTitle);

  sections.project_understanding = userSectionAnswers.project_understanding
    ? await aiExpandSection("project_understanding", userSectionAnswers.project_understanding, context, vendorName, contractTitle)
    : `Our understanding of ${contractTitle || "the project"} is based on the RFP requirements, timeline, and priorities raised in the conversation. ${lead}`;

  sections.proposed_solution = userSectionAnswers.proposed_solution
    ? await aiExpandSection("proposed_solution", userSectionAnswers.proposed_solution, context, vendorName, contractTitle)
    : `We recommend a practical, phased solution for ${contractTitle || "the project"} that stays focused on delivery, clarity, and measurable outcomes.`;

  sections.deliverables = userSectionAnswers.deliverables
    ? await aiExpandSection("deliverables", userSectionAnswers.deliverables, context, vendorName, contractTitle)
    : sectionTemplate("deliverables", lead, vendorName, contractTitle);

  sections.project_timeline = userSectionAnswers.project_timeline
    ? await aiExpandSection("project_timeline", userSectionAnswers.project_timeline, context, vendorName, contractTitle)
    : `Proposed timeline: ${buildTimelineFromText(context) || "to be finalized during implementation planning"}.`;

  sections.cost_proposal = userSectionAnswers.cost_proposal
    ? await aiExpandSection("cost_proposal", userSectionAnswers.cost_proposal, context, vendorName, contractTitle)
    : `Cost proposal: ${buildPriceFromText(context) || "to be finalized based on scope confirmation"}.`;

  sections.team_details = userSectionAnswers.team_details
    ? await aiExpandSection("team_details", userSectionAnswers.team_details, context, vendorName, contractTitle)
    : sectionTemplate("team_details", lead, vendorName, contractTitle);

  sections.past_experience = userSectionAnswers.past_experience
    ? await aiExpandSection("past_experience", userSectionAnswers.past_experience, context, vendorName, contractTitle)
    : sectionTemplate("past_experience", lead, vendorName, contractTitle);

  sections.risk_management = userSectionAnswers.risk_management
    ? await aiExpandSection("risk_management", userSectionAnswers.risk_management, context, vendorName, contractTitle)
    : sectionTemplate("risk_management", lead, vendorName, contractTitle);

  sections.support_maintenance = userSectionAnswers.support_maintenance
    ? await aiExpandSection("support_maintenance", userSectionAnswers.support_maintenance, context, vendorName, contractTitle)
    : sectionTemplate("support_maintenance", lead, vendorName, contractTitle);

  sections.graphs_visualizations = userSectionAnswers.graphs_visualizations
    ? await aiExpandSection("graphs_visualizations", userSectionAnswers.graphs_visualizations, context, vendorName, contractTitle)
    : sectionTemplate("graphs_visualizations", lead, vendorName, contractTitle);

  sections.terms_conditions = userSectionAnswers.terms_conditions
    ? await aiExpandSection("terms_conditions", userSectionAnswers.terms_conditions, context, vendorName, contractTitle)
    : sectionTemplate("terms_conditions", lead, vendorName, contractTitle);

  sections.document_uploads = userSectionAnswers.document_uploads
    ? await aiExpandSection("document_uploads", userSectionAnswers.document_uploads, context, vendorName, contractTitle)
    : sectionTemplate("document_uploads", lead, vendorName, contractTitle);

  sections.final_declaration = userSectionAnswers.final_declaration
    ? await aiExpandSection("final_declaration", userSectionAnswers.final_declaration, context, vendorName, contractTitle)
    : sectionTemplate("final_declaration", lead, vendorName, contractTitle);

  return {
    sections,
    proposal_title: contractTitle ? `${contractTitle} Proposal` : "Vendor Proposal",
    total_price: buildPriceFromText(context) || "",
    timeline_summary: buildTimelineFromText(context) || "",
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode = String(body?.mode || "full");
    const contractTitle = String(body?.contract_title || "Proposal");
    const vendorName = String(body?.vendor_name || "Vendor");
    const rfpContext = sanitizeText(String(body?.rfp_context || ""));
    const existingProposal = sanitizeText(String(body?.existing_proposal || ""));
    const sectionToEdit = String(body?.section_to_edit || "");
    const editInstructions = sanitizeText(String(body?.edit_instructions || ""));

    if (mode === "parse_upload") {
      const parsed = await parseUploadedProposalWithAi(existingProposal || rfpContext || "", vendorName, contractTitle);
      return NextResponse.json({
        parsed_proposal: {
          proposal_title: parsed.proposal_title,
          sections: parsed.sections,
          extracted_price: parsed.extracted_price,
          extracted_timeline: parsed.extracted_timeline,
        },
      });
    }

    if (mode === "edit_section") {
      const current = existingProposal.trim();
      const edited = current
        ? `${current}\n\nUpdated to reflect: ${editInstructions || "the requested edit."}`
        : `${sectionToEdit} for ${contractTitle}: ${editInstructions || "Refine this section with clear, concise details."}`;
      return NextResponse.json({ edited_section: edited.trim() });
    }

    if (mode === "expand_section") {
      const sectionKey = String(body?.section_key || sectionToEdit) as ProposalSectionKey;
      const sectionContent = sanitizeText(String(body?.section_content || existingProposal || ""));
      const expanded = detailedExpansion(sectionKey, sectionContent, rfpContext, vendorName, contractTitle);
      return NextResponse.json({ expanded_section: expanded.trim() });
    }

    if (mode === "batch_expand") {
      const sectionKeys = Array.isArray(body?.section_keys) ? body.section_keys : [];
      const allSections = (body?.all_sections && typeof body.all_sections === "object") ? body.all_sections as Record<string, string> : {};
      const expandedSections: Record<string, string> = {};

      for (const key of sectionKeys) {
        const sectionKey = String(key) as ProposalSectionKey;
        const current = sanitizeText(String(allSections[String(key)] || ""));
        expandedSections[String(key)] = detailedExpansion(sectionKey, current, rfpContext, vendorName, contractTitle);
      }

      return NextResponse.json({ expanded_sections: expandedSections });
    }

    if (mode === "executive_summary") {
      return NextResponse.json({
        executive_summary: `This proposal for ${contractTitle} presents a focused response aligned to the RFP requirements, delivery expectations, and commercial priorities. It highlights the vendor's capability, approach, timeline, and support model in a concise executive summary.`,
      });
    }

    const proposal = await fullProposal(body?.chat_history, rfpContext, vendorName, contractTitle);
    return NextResponse.json({ proposal });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
