import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

interface QAReviewRequest {
  answers: Record<string, string>;
  selectedTemplate: string;
  selectedSubsystems: string[];
  projectTitle: string;
  organizationName: string;
  category: string;
  additionalDetails: string;
}

interface QAResult {
  overallScore: number;
  readinessLevel: "ready" | "needs_minor_edits" | "needs_revisions";
  strengths: string[];
  improvements: string[];
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as QAReviewRequest;

    // Basic validation
    const answers = body.answers || {};
    const hasProjectTitle = !!(body.projectTitle || "").trim();
    const hasOrgName = !!(body.organizationName || "").trim();
    const templateValid = !!body.selectedTemplate;

    // Count answered questions
    const answeredCount = Object.keys(answers).filter(
      (key) => (answers[key] || "").trim() && answers[key] !== "auto"
    ).length;

    // Calculate a simple score based on answers provided
    const totalQuestions = Object.keys(answers).length || 1;
    const baseScore = Math.round((answeredCount / Math.max(totalQuestions, 5)) * 100);

    // Determine readiness level
    let readinessLevel: "ready" | "needs_minor_edits" | "needs_revisions";
    if (baseScore >= 70 && hasProjectTitle && hasOrgName && templateValid) {
      readinessLevel = "ready";
    } else if (baseScore >= 40) {
      readinessLevel = "needs_minor_edits";
    } else {
      readinessLevel = "needs_revisions";
    }

    // Generate placeholder strengths and improvements
    const strengths: string[] = [];
    if (hasProjectTitle) strengths.push("Project title is clear and specific");
    if (hasOrgName) strengths.push("Organization name is defined");
    if (body.category) strengths.push(`Category selected: ${body.category}`);
    if (baseScore > 60)
      strengths.push("Most key information has been provided");
    if (strengths.length === 0)
      strengths.push("RFP structure template is ready");

    const improvements: string[] = [];
    if (!hasProjectTitle)
      improvements.push("Provide a more specific and descriptive project title");
    if (!hasOrgName)
      improvements.push("Clarify the organization name");
    if (baseScore < 60)
      improvements.push("Add more detail to the project overview");
    if (!body.additionalDetails)
      improvements.push(
        "Consider adding any additional context or special requirements"
      );
    if (improvements.length === 0) {
      improvements.push(
        "Consider reviewing vendor qualifications requirements"
      );
    }

    const qa: QAResult = {
      overallScore: Math.max(30, Math.min(100, baseScore + (templateValid ? 10 : 0))),
      readinessLevel,
      strengths: strengths.slice(0, 4),
      improvements: improvements.slice(0, 5),
    };

    return NextResponse.json({
      qa,
      missingRequired: [],
      missingQuestionKey: null,
      missingQuestionLabel: null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
