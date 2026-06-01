import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

// Simulated RFP questions order (matches config)
const RFP_QUESTION_KEYS = [
  "organization_name",
  "project_title",
  "category",
  "organization_background",
  "project_overview",
  "project_objectives",
  "scope_of_work",
  "detailed_project_description",
  "technical_requirements",
  "deliverables",
  "vendor_qualifications",
  "implementation_timeline",
  "budget_framework",
  "evaluation_criteria",
  "risk_management",
  "cybersecurity_compliance",
  "legal_and_contractual",
  "submission_instructions",
  "contact_information",
  "mandatory_rfp_sections",
];

const FINAL_INTAKE_KEY = "additional_details";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const message = String(body?.message || "").trim();
    const answers = (body?.answers && typeof body.answers === "object") ? body.answers : {};
    const currentQuestionKey = String(body?.currentQuestionKey || "").trim();

    if (!message) {
      return NextResponse.json(
        { error: "Message cannot be empty" },
        { status: 400 }
      );
    }

    const isAutoMessage = message.toLowerCase() === "auto";

    // Extract the answer - if it's "auto", we'll infer it later during generation
    const extractedAnswers: Record<string, string> = {};
    if (currentQuestionKey) {
      extractedAnswers[currentQuestionKey] = message;
    }

    // Merge with existing answers
    const mergedAnswers = { ...answers, ...extractedAnswers };

    // Find the next unanswered question
    let nextQuestionKey: string | null = null;
    const INTAKE_ORDER = [...RFP_QUESTION_KEYS, FINAL_INTAKE_KEY];
    
    for (const key of INTAKE_ORDER) {
      const value = mergedAnswers[key];
      if (!value || !value.trim()) {
        nextQuestionKey = key;
        break;
      }
    }

    // Determine readiness
    const answeredCount = INTAKE_ORDER.filter(
      (key) => (mergedAnswers[key] || "").trim()
    ).length;
    const readyForGeneration = nextQuestionKey === null;

    // Build response
    const response = {
      extractedAnswers,
      nextQuestionKey,
      nextQuestion: null,
      readyForGeneration,
      chatReply: isAutoMessage
        ? "Got it! I'll use AI to infer this from the RFP context and keep moving."
        : `Thanks for that information! I've recorded: "${message.substring(0, 50)}${message.length > 50 ? "..." : ""}"`,
      clarifyingQuestion: null,
      missingRequired: [],
    };

    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
