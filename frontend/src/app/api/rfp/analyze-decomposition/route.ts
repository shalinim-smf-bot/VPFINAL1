import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

interface DecompositionRequest {
  organization_name: string;
  project_title: string;
  category: string;
  sections: Record<string, string>;
  detailed_project_description: string;
  additional_details: string;
}

interface DecompositionData {
  subsystems: Record<string, string>;
  inferredRequirements: string[];
  needsDecomposition: boolean;
  subsystemPdfs?: Array<{ name: string; pdfBase64: string }>;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as DecompositionRequest;

    // Analyze if decomposition is needed based on complexity
    const allContent = [
      body.detailed_project_description,
      body.additional_details,
      ...Object.values(body.sections || {}),
    ]
      .join(" ")
      .toLowerCase();

    const complexityIndicators = [
      "system",
      "architecture",
      "component",
      "module",
      "subsystem",
      "integration",
      "microservice",
      "service",
    ];

    const complexityScore = complexityIndicators.filter(
      (indicator) => allContent.includes(indicator)
    ).length;

    const needsDecomposition =
      complexityScore >= 2 || allContent.length > 2000;

    // Basic subsystem detection
    const subsystems: Record<string, string> = {};
    const inferredRequirements: string[] = [];

    if (needsDecomposition) {
      // Extract potential subsystems from content
      if (
        allContent.includes("api") ||
        allContent.includes("backend") ||
        allContent.includes("service")
      ) {
        subsystems["Backend API"] = "Core API and service layer";
      }
      if (
        allContent.includes("frontend") ||
        allContent.includes("ui") ||
        allContent.includes("interface")
      ) {
        subsystems["Frontend UI"] = "User interface and presentation layer";
      }
      if (
        allContent.includes("database") ||
        allContent.includes("data") ||
        allContent.includes("storage")
      ) {
        subsystems["Data Layer"] = "Database and data management";
      }
      if (
        allContent.includes("security") ||
        allContent.includes("auth") ||
        allContent.includes("compliance")
      ) {
        subsystems["Security"] = "Authentication and security";
      }
      if (
        allContent.includes("ai") ||
        allContent.includes("machine learning") ||
        allContent.includes("analytics")
      ) {
        subsystems["AI & Analytics"] = "AI and data analytics";
      }

      // Extract inferred requirements
      if (allContent.includes("scalable") || allContent.includes("scale")) {
        inferredRequirements.push(
          "Scalability is a key non-functional requirement"
        );
      }
      if (allContent.includes("24/7") || allContent.includes("high availability")) {
        inferredRequirements.push(
          "High availability and uptime requirements"
        );
      }
      if (
        allContent.includes("secure") ||
        allContent.includes("encryption") ||
        allContent.includes("compliance")
      ) {
        inferredRequirements.push(
          "Security and compliance are critical concerns"
        );
      }
    }

    const response: DecompositionData = {
      subsystems,
      inferredRequirements,
      needsDecomposition,
    };

    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
