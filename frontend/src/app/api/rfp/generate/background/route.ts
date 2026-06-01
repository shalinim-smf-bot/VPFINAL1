import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";

export const runtime = "nodejs";

// Simple in-memory job store for demo purposes
// In production, this should use a database
const jobStore: Map<
  string,
  {
    id: string;
    status: "running" | "completed" | "failed";
    progress: { stage: string; percent: number; message: string } | null;
    result: any | null;
    pdf_base64: string | null;
    decomposition: any | null;
    error: string | null;
    createdAt: number;
  }
> = new Map();

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const jobId = randomUUID();
    const job = {
      id: jobId,
      status: "running" as const,
      progress: { stage: "Initializing RFP generation", percent: 5, message: "Starting..." },
      result: null,
      pdf_base64: null,
      decomposition: null,
      error: null,
      createdAt: Date.now(),
    };

    jobStore.set(jobId, job);

    // Simulate async generation
    setImmediate(async () => {
      try {
        // Simulate progress updates
        const stages = [
          { stage: "Processing input", percent: 10 },
          { stage: "Analyzing requirements", percent: 30 },
          { stage: "Generating sections", percent: 60 },
          { stage: "Creating PDF", percent: 85 },
          { stage: "Finalizing", percent: 95 },
        ];

        for (const stage of stages) {
          const storedJob = jobStore.get(jobId);
          if (storedJob) {
            storedJob.progress = {
              stage: stage.stage,
              percent: stage.percent,
              message: `${stage.stage}...`,
            };
            jobStore.set(jobId, storedJob);
          }
          await new Promise((resolve) => setTimeout(resolve, 500));
        }

        // Create mock RFP result
        const projectTitle = body.project_title || "Project";
        const organizationName = body.organization_name || "Organization";

        const sections: Record<string, string> = {
          executive_summary: `Executive summary for ${projectTitle}. This RFP outlines the requirements and expectations for ${projectTitle}.`,
          organization_background: `Organization: ${organizationName}. Background and capabilities.`,
          project_overview: `Project: ${projectTitle}. Overview and context.`,
          project_objectives: "Key objectives and success criteria for this project.",
          scope_of_work: "In-scope and out-of-scope work items for this project.",
          deliverables: "All deliverables that vendors must provide.",
          implementation_timeline: "Proposed timeline and milestones.",
          budget_framework: "Budget range and payment terms.",
          evaluation_criteria: "How vendor proposals will be evaluated.",
          vendor_qualifications: "Required vendor qualifications and experience.",
          technical_requirements: "Technical requirements and specifications.",
          risk_management: "Risk management and mitigation strategies.",
          cybersecurity_compliance: "Cybersecurity and compliance requirements.",
          legal_and_contractual: "Legal and contractual requirements.",
          submission_instructions: "How vendors should submit proposals.",
          contact_information: "Contact information for questions.",
          system_architecture: "System architecture and design.",
          deployment_strategy: "Deployment and rollout strategy.",
          support_and_maintenance: "Support and maintenance requirements.",
          vision_and_strategy: "Vision and strategic alignment.",
          detailed_project_description: "Detailed project description.",
          integration_requirements: "Integration requirements.",
          infrastructure_requirements: "Infrastructure requirements.",
          software_platform_requirements: "Software and platform requirements.",
          ai_data_analytics: "AI and data analytics requirements.",
          data_governance: "Data governance policies.",
        };

        const sectionLabels: Record<string, string> = Object.fromEntries(
          Object.keys(sections).map((key) => [
            key,
            key.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase()),
          ])
        );

        const result = {
          metadata: {
            organization_name: organizationName,
            project_title: projectTitle,
            category: body.category || "software",
            date: new Date().toISOString(),
          },
          sections,
          sectionLabels,
          qa: { overallScore: 75, readinessLevel: "ready", strengths: [], improvements: [] },
          template: body.selected_template || "software",
          decomposition: body.precomputedDecomposition || null,
        };

        // Mock PDF generation
        const mockPdfBase64 = Buffer.from(
          `Mock PDF for ${projectTitle}`
        ).toString("base64");

        const storedJob = jobStore.get(jobId);
        if (storedJob) {
          storedJob.status = "completed";
          storedJob.progress = {
            stage: "Complete",
            percent: 100,
            message: "RFP generation complete",
          };
          storedJob.result = result;
          storedJob.pdf_base64 = mockPdfBase64;
          storedJob.decomposition = body.precomputedDecomposition || { subsystems: {}, needsDecomposition: false };
          jobStore.set(jobId, storedJob);
        }
      } catch (error) {
        const storedJob = jobStore.get(jobId);
        if (storedJob) {
          storedJob.status = "failed";
          storedJob.error = error instanceof Error ? error.message : String(error);
          jobStore.set(jobId, storedJob);
        }
      }
    });

    return NextResponse.json({ job_id: jobId });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
