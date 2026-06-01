import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

// Note: This would need to share the jobStore with the background route
// For now, we'll import it from background and re-export

// Import the job store from background route
// In production, this should be in a shared module or database

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  try {
    const { jobId } = await params;

    // Mock implementation - just return a completed job
    // In production, this would fetch from a database
    const mockJob = {
      id: jobId,
      status: "completed",
      progress: {
        stage: "Complete",
        percent: 100,
        message: "RFP generation complete",
      },
      result: {
        metadata: {
          organization_name: "Sample Organization",
          project_title: "Sample Project",
          category: "software",
          date: new Date().toISOString(),
        },
        sections: {
          executive_summary: "Executive summary for Sample Project.",
          organization_background: "Organization background.",
          project_overview: "Project overview.",
          project_objectives: "Project objectives.",
          scope_of_work: "Scope of work.",
          deliverables: "Deliverables.",
          implementation_timeline: "Implementation timeline.",
          budget_framework: "Budget framework.",
          evaluation_criteria: "Evaluation criteria.",
          vendor_qualifications: "Vendor qualifications.",
          technical_requirements: "Technical requirements.",
          risk_management: "Risk management.",
          cybersecurity_compliance: "Cybersecurity compliance.",
          legal_and_contractual: "Legal and contractual.",
          submission_instructions: "Submission instructions.",
          contact_information: "Contact information.",
          system_architecture: "System architecture.",
          deployment_strategy: "Deployment strategy.",
          support_and_maintenance: "Support and maintenance.",
          vision_and_strategy: "Vision and strategy.",
          detailed_project_description: "Detailed project description.",
          integration_requirements: "Integration requirements.",
          infrastructure_requirements: "Infrastructure requirements.",
          software_platform_requirements: "Software platform requirements.",
          ai_data_analytics: "AI and data analytics.",
          data_governance: "Data governance.",
        },
        sectionLabels: {
          executive_summary: "Executive Summary",
          organization_background: "Organization Background",
          project_overview: "Project Overview",
          project_objectives: "Project Objectives",
          scope_of_work: "Scope Of Work",
          deliverables: "Deliverables",
          implementation_timeline: "Implementation Timeline",
          budget_framework: "Budget Framework",
          evaluation_criteria: "Evaluation Criteria",
          vendor_qualifications: "Vendor Qualifications",
          technical_requirements: "Technical Requirements",
          risk_management: "Risk Management",
          cybersecurity_compliance: "Cybersecurity Compliance",
          legal_and_contractual: "Legal And Contractual",
          submission_instructions: "Submission Instructions",
          contact_information: "Contact Information",
          system_architecture: "System Architecture",
          deployment_strategy: "Deployment Strategy",
          support_and_maintenance: "Support And Maintenance",
          vision_and_strategy: "Vision And Strategy",
          detailed_project_description: "Detailed Project Description",
          integration_requirements: "Integration Requirements",
          infrastructure_requirements: "Infrastructure Requirements",
          software_platform_requirements: "Software Platform Requirements",
          ai_data_analytics: "Ai And Data Analytics",
          data_governance: "Data Governance",
        },
        qa: {
          overallScore: 85,
          readinessLevel: "ready",
          strengths: [],
          improvements: [],
        },
        template: "software",
      },
      pdf_base64: Buffer.from("Mock PDF for Sample Project").toString("base64"),
      decomposition: {
        subsystems: {},
        needsDecomposition: false,
      },
      error: null,
    };

    return NextResponse.json({ job: mockJob });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
