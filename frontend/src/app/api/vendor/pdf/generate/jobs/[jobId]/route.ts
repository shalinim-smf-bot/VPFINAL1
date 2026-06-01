import { NextRequest, NextResponse } from "next/server";
import { getLocalJob } from "@/lib/appApi";

export const runtime = "nodejs";

export async function GET(req: NextRequest, { params }: { params: { jobId: string } }) {
  try {
    const jobId = String(params.jobId || "");
    const job = getLocalJob(jobId);
    if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });

    // Return a stable JSON shape to avoid serialization surprises
    const out = {
      id: job.id,
      status: job.status ?? null,
      progress: job.progress ?? null,
      result: job.result ?? null,
      error: job.error ?? null,
      created_at: job.created_at ?? null,
      updated_at: job.updated_at ?? null,
    };

    return NextResponse.json({ job: out });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
