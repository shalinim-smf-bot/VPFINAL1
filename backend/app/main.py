from fastapi import FastAPI, Request, HTTPException, BackgroundTasks
from fastapi.staticfiles import StaticFiles
from pathlib import Path
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .proxy import proxy_to_frontend
from .pdf_jobs import create_vendor_pdf_job, get_vendor_pdf_job, serialize_job as serialize_pdf_job, run_vendor_pdf_job_sync
import base64
import os
from .ai_service import parse_rfp_with_ai, proposal_chat_ai
from .rfp_parse_jobs import create_rfp_parse_job, get_rfp_parse_job, serialize_rfp_parse_job
from .proposal_parse_jobs import create_proposal_parse_job, get_proposal_parse_job, serialize_proposal_parse_job
from .settings import settings
from .ai_service import rephrase_and_parse_proposal
from fastapi.responses import Response


app = FastAPI(title="ProcureNet Backend - Vendor PDF Generator", version="0.1.0")

# Serve generated PDFs and other outputs from backend/output at /output
output_dir = Path(__file__).resolve().parent.parent / "output"
output_dir.mkdir(parents=True, exist_ok=True)
app.mount("/output", StaticFiles(directory=str(output_dir)), name="output")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_allow_origins,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|192\.168\.56\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "vendor-pdf-generator"}


# ═══════════════════════════════════════════════════════════
# AI Service Endpoints
# ═══════════════════════════════════════════════════════════

class ParseRFPRequest(BaseModel):
    rfp_text: str | None = None
    contract_title: str | None = None
    contract_description: str | None = None
    contract_budget: str | None = None
    contract_deadline: str | None = None
    contract_industry: str | None = None


@app.post("/api/ai/parse-rfp")
async def parse_rfp_endpoint(body: ParseRFPRequest):
    """Parse RFP document using AI to extract key information."""
    try:
        rfp_text = body.rfp_text or ""
        if not rfp_text:
            return {
                "rfp_analysis": {
                    "key_requirements": [],
                    "evaluation_criteria": [],
                    "budget_range": "",
                    "timeline_expectations": "",
                    "submission_requirements": [],
                    "questions_for_vendor": [],
                }
            }
        
        analysis = await parse_rfp_with_ai(
            rfp_text,
            title=body.contract_title or "",
            description=body.contract_description or ""
        )
        
        return {"rfp_analysis": analysis}
    except Exception as e:
        print(f"[AI] RFP parsing error: {e}")
        return {
            "rfp_analysis": {
                "key_requirements": [],
                "evaluation_criteria": [],
                "budget_range": "",
                "timeline_expectations": "",
                "submission_requirements": [],
                "questions_for_vendor": [],
            }
        }


@app.post("/api/ai/parse-rfp/background")
async def start_parse_rfp_background_job(body: ParseRFPRequest):
    """
    Queue RFP parsing in the background for faster API responsiveness.
    """
    try:
        payload = body.model_dump()
        job = create_rfp_parse_job(payload)
        print(f"[AI] Created RFP parse job {job.id}")
        return {"job_id": job.id, "status": "queued"}
    except Exception as e:
        print(f"[AI] Error creating RFP parse job: {e}")
        raise HTTPException(status_code=500, detail=str(e))



@app.post("/api/ai/parse-proposal/background")
async def start_parse_proposal_background_job(request: Request):
    """Queue parsing of an uploaded proposal. Accepts JSON: { text?: string, file_url?: string }"""
    try:
        body = await request.json()
        job = create_proposal_parse_job(body)
        print(f"[AI] Created proposal parse job {job.id}")
        return {"job_id": job.id, "status": "queued"}
    except Exception as e:
        print(f"[AI] Error creating proposal parse job: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/ai/parse-proposal/jobs/{job_id}")
async def get_parse_proposal_background_job(job_id: str):
    try:
        job = get_proposal_parse_job(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        return {"job": serialize_proposal_parse_job(job)}
    except Exception as e:
        if isinstance(e, HTTPException):
            raise
        print(f"[AI] Error fetching proposal parse job {job_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/ai/parse-rfp/jobs/{job_id}")
async def get_parse_rfp_background_job(job_id: str):
    """
    Get RFP parse job status and result.
    """
    try:
        job = get_rfp_parse_job(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        return {"job": serialize_rfp_parse_job(job)}
    except Exception as e:
        if isinstance(e, HTTPException):
            raise
        print(f"[AI] Error fetching RFP parse job {job_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


class ProposalChatRequest(BaseModel):
    messages: list[dict]
    rfp_context: str
    section_index: int
    vendor_name: str | None = None


@app.post("/api/ai/proposal-chat")
async def proposal_chat_endpoint(body: ProposalChatRequest):
    """AI-powered chat for guiding proposal building."""
    try:
        response = await proposal_chat_ai(
            messages=body.messages,
            rfp_context=body.rfp_context,
            section_index=body.section_index,
            vendor_name=body.vendor_name or "Vendor"
        )
        return response
    except Exception as e:
        print(f"[AI] Chat error: {e}")
        return {
            "reply": "An error occurred. Please try again.",
            "proposal_ready": False,
            "section_index": body.section_index,
        }


class RephraseAndParseRequest(BaseModel):
    text: str
    cta_text: str | None = None


@app.post("/api/ai/rephrase-and-parse-proposal")
async def rephrase_and_parse_endpoint(body: RephraseAndParseRequest):
    """Rephrase upload CTA and parse proposal text."""
    try:
        result = await rephrase_and_parse_proposal(body.text or "", cta_text=body.cta_text)
        return result
    except Exception as e:
        print(f"[AI] Rephrase and parse error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ═══════════════════════════════════════════════════════════
# PDF Service Endpoints
# ═══════════════════════════════════════════════════════════

class VendorPdfRequest(BaseModel):
    vendorResponse: dict
    options: dict | None = None


@app.post("/api/vendor/pdf/generate/background")
async def start_vendor_pdf_background_job(body: VendorPdfRequest, background_tasks: BackgroundTasks):
    """
    Queue a vendor PDF generation job.
    
    Accepts vendor response JSON and returns job_id for polling.
    """
    try:
        if not body.vendorResponse:
            return {"error": "vendorResponse is required"}, 400

        if body.options and isinstance(body.options, dict):
            template = body.options.get("template")
            if isinstance(template, str) and template.strip():
                body.vendorResponse["template"] = template.strip()

        job = create_vendor_pdf_job(body.vendorResponse)
        print(f"[PDF] Created job {job.job_id}")
        # Schedule background task using FastAPI's BackgroundTasks
        background_tasks.add_task(run_vendor_pdf_job_sync, job.job_id, body.vendorResponse)
        return {"job_id": job.job_id, "status": "queued"}
    except Exception as e:
        print(f"[PDF] Error creating job: {e}")
        return {"error": str(e)}, 500


@app.get("/api/vendor/pdf/generate/jobs/{job_id}")
async def get_vendor_pdf_background_job(job_id: str, request: Request):
    """
    Get PDF generation job status and result.

    Returns job state including pdf_base64 when completed.
    """
    try:
        job = get_vendor_pdf_job(job_id)
        if not job:
            return {"error": "Job not found"}, 404

        # Ensure output file exists. If job has pdf_base64 but no file, write it so /output can serve it.
        output_dir = Path(__file__).resolve().parent.parent / "output"
        output_path = output_dir / f"job_{job_id}.pdf"
        if job.pdf_base64 and not output_path.exists():
            try:
                output_dir.mkdir(parents=True, exist_ok=True)
                with open(output_path, "wb") as f:
                    f.write(base64.b64decode(job.pdf_base64))
            except Exception as e:
                print(f"[PDF] Failed to write output file for job {job_id}: {e}")

        # Add or update download URL to result so it matches the current backend host.
        download_url = str(request.url_for("download_vendor_pdf", job_id=job_id))
        if job.result is None:
            job.result = {}
        job.result["download_url"] = download_url
        job.result.setdefault("output_path", str(output_path))

        return {"job": serialize_pdf_job(job)}
    except Exception as e:
        print(f"[PDF] Error fetching job {job_id}: {e}")
        return {"error": str(e)}, 500


# NOTE: API proxy is mounted after internal API routes so internal endpoints
# like `/api/vendor/pdf/download/{job_id}` are handled locally first.


@app.get("/api/vendor/pdf/download/{job_id}")
async def download_vendor_pdf(job_id: str):
    """Return generated PDF bytes for `job_id` for preview/download."""
    try:
        job = get_vendor_pdf_job(job_id)
        if not job:
            return Response(status_code=404, content="Job not found")

        # Prefer stored base64
        if job.pdf_base64:
            pdf_bytes = base64.b64decode(job.pdf_base64)
        else:
            # Fallback to reading file from backend/output
            output_path = Path(__file__).resolve().parent.parent / "output" / f"job_{job_id}.pdf"
            if not output_path.exists():
                return Response(status_code=404, content="PDF not found")
            with open(output_path, "rb") as f:
                pdf_bytes = f.read()

        headers = {"Content-Disposition": f"inline; filename=job_{job_id}.pdf"}
        return Response(content=pdf_bytes, media_type="application/pdf", headers=headers)
    except Exception as e:
        print(f"[PDF] Download error for {job_id}: {e}")
        return Response(status_code=500, content=str(e))
    


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
async def api_proxy(path: str, request: Request):
    return await proxy_to_frontend(request, settings.frontend_base_url, f"/api/{path}")
