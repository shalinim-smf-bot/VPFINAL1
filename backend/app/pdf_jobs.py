from __future__ import annotations

import asyncio
import base64
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4
from pathlib import Path
import os

from .job_store import JobStore, StoredJob
from .settings import settings
from .pdfshift_client import convert_html_to_pdf
from .vendor_html_renderer import render_vendor_response_to_html


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass
class PdfJobState:
    job_id: str
    status: str = "queued"
    progress: dict[str, Any] | None = None
    result: dict[str, Any] | None = None
    pdf_base64: str | None = None
    error: str | None = None
    created_at: str = field(default_factory=_now)
    updated_at: str = field(default_factory=_now)


_jobs: dict[str, PdfJobState] = {}
_job_store = JobStore(settings.job_store_path)


def _persist_job(job: PdfJobState) -> None:
    try:
        _job_store.upsert_job(
            StoredJob(
                job_id=job.job_id,
                kind="vendor_pdf",
                status=job.status,
                progress=job.progress,
                result=job.result,
                pdf_base64=job.pdf_base64,
                decomposition=None,
                error=job.error,
                request=None,
                created_at=job.created_at,
                updated_at=job.updated_at,
            )
        )
    except Exception as e:
        print(f"[JobStore] Failed to persist job {job.job_id}: {e}")


def create_vendor_pdf_job(vendor_response: dict[str, Any], contract_id: str | None = None) -> PdfJobState:
    """Create a new PDF generation job for vendor response."""
    job = PdfJobState(job_id=uuid4().hex)
    _jobs[job.job_id] = job
    _job_store.upsert_job(
        StoredJob(
            job_id=job.job_id,
            kind="vendor_pdf",
            status=job.status,
            progress=job.progress,
            result=job.result,
            pdf_base64=job.pdf_base64,
            decomposition=None,
            error=job.error,
            request={"vendor_response": vendor_response, "contract_id": contract_id},
            created_at=job.created_at,
            updated_at=job.updated_at,
        )
    )
    # Note: Background task scheduling moved to main.py using FastAPI BackgroundTasks
    return job


def run_vendor_pdf_job_sync(job_id: str, vendor_response: dict[str, Any]) -> None:
    """
    Synchronous wrapper for running PDF job.
    Called by FastAPI's BackgroundTasks.
    """
    import asyncio
    try:
        asyncio.run(_run_vendor_pdf_job(job_id, vendor_response))
    except RuntimeError:
        # Event loop already running, just run the sync version directly
        _run_vendor_pdf_job_sync(job_id, vendor_response)


def get_vendor_pdf_job(job_id: str) -> PdfJobState | None:
    """Get PDF generation job by ID."""
    job = _jobs.get(job_id)
    if not job:
        # Try loading from job store
        stored = _job_store.get_job(job_id)
        if stored and stored.kind == "vendor_pdf":
            job = PdfJobState(
                job_id=stored.job_id,
                status=stored.status,
                progress=stored.progress,
                result=stored.result,
                pdf_base64=stored.pdf_base64,
                error=stored.error,
                created_at=stored.created_at,
                updated_at=stored.updated_at,
            )
            _jobs[job_id] = job
    return job


def serialize_job(job: PdfJobState) -> dict[str, Any]:
    """Serialize job state for API response."""
    return {
        "job_id": job.job_id,
        "status": job.status,
        "progress": job.progress,
        "result": job.result,
        "pdf_base64": job.pdf_base64,
        "error": job.error,
        "created_at": job.created_at,
        "updated_at": job.updated_at,
    }


async def _run_vendor_pdf_job(job_id: str, vendor_response: dict[str, Any]) -> None:
    """Background task to generate PDF."""
    job = _jobs.get(job_id)
    if not job:
        print(f"[PDF Job {job_id}] Job not found in memory, attempting to load from store")
        return
    
    print(f"[PDF Job {job_id}] Starting async PDF generation task")
    try:
        # Verify API key is available
        from . import pdfshift_client
        api_key = pdfshift_client._pdfshift_api_key()
        if not api_key:
            raise ValueError("PDFSHIFT_API_KEY environment variable is not set. Set it before running the server.")
        
        # Update status to rendering
        job.status = "rendering"
        job.progress = {"step": "rendering HTML from vendor response"}
        job.updated_at = _now()
        _persist_job(job)
        
        print(f"[PDF Job {job_id}] Rendering HTML...")
        html = render_vendor_response_to_html(vendor_response)
        
        # Update status to generating PDF
        job.status = "generating_pdf"
        job.progress = {"step": "calling PDFShift API"}
        job.updated_at = _now()
        _persist_job(job)
        
        print(f"[PDF Job {job_id}] Converting HTML to PDF via PDFShift...")
        pdf_bytes = convert_html_to_pdf(html)
        
        # Save PDF to backend/output so it can be previewed/downloaded
        output_dir = Path(__file__).resolve().parent.parent / "output"
        output_dir.mkdir(parents=True, exist_ok=True)
        output_path = output_dir / f"job_{job.job_id}.pdf"
        try:
            with open(output_path, "wb") as f:
                f.write(pdf_bytes)
        except Exception as e:
            print(f"[PDF Job {job_id}] Failed to write output file: {e}")

        # Convert PDF bytes to base64
        pdf_base64 = base64.b64encode(pdf_bytes).decode("utf-8")
        
        # Update job with result
        job.status = "completed"
        job.pdf_base64 = pdf_base64
        download_url = f"/api/vendor/pdf/download/{job.job_id}"
        job.result = {
            "pdf_size_bytes": len(pdf_bytes),
            "timestamp": _now(),
            "status": "completed",
            "download_url": download_url,
            "output_path": str(output_path),
        }
        job.progress = {"step": "completed"}
        job.updated_at = _now()
        _persist_job(job)

        print(f"[PDF Job {job_id}] Success: {len(pdf_bytes)} bytes")

    except Exception as e:
        import traceback
        error_msg = str(e)
        traceback_msg = traceback.format_exc()
        print(f"[PDF Job {job_id}] Error: {error_msg}")
        print(f"[PDF Job {job_id}] Traceback: {traceback_msg}")
        job.status = "failed"
        job.error = error_msg
        job.progress = {"step": "failed", "error": error_msg}
        job.updated_at = _now()
        _persist_job(job)


def _run_vendor_pdf_job_sync(job_id: str, vendor_response: dict[str, Any]) -> None:
    """Synchronous PDF generation task."""
    job = _jobs.get(job_id)
    if not job:
        print(f"[PDF Job {job_id}] Job not found in memory, attempting to load from store")
        return
    
    print(f"[PDF Job {job_id}] Starting PDF generation task (sync)")
    try:
        # Verify API key is available
        from . import pdfshift_client
        api_key = pdfshift_client._pdfshift_api_key()
        if not api_key:
            raise ValueError("PDFSHIFT_API_KEY environment variable is not set. Set it before running the server.")
        
        # Update status to rendering
        job.status = "rendering"
        job.progress = {"step": "rendering HTML from vendor response"}
        job.updated_at = _now()
        _persist_job(job)
        
        print(f"[PDF Job {job_id}] Rendering HTML...")
        html = render_vendor_response_to_html(vendor_response)
        
        # Update status to generating PDF
        job.status = "generating_pdf"
        job.progress = {"step": "calling PDFShift API"}
        job.updated_at = _now()
        _persist_job(job)
        
        print(f"[PDF Job {job_id}] Converting HTML to PDF via PDFShift...")
        pdf_bytes = convert_html_to_pdf(html)
        
        # Save PDF to backend/output so it can be previewed/downloaded
        output_dir = Path(__file__).resolve().parent.parent / "output"
        output_dir.mkdir(parents=True, exist_ok=True)
        output_path = output_dir / f"job_{job.job_id}.pdf"
        try:
            with open(output_path, "wb") as f:
                f.write(pdf_bytes)
        except Exception as e:
            print(f"[PDF Job {job_id}] Failed to write output file: {e}")

        # Convert PDF bytes to base64
        pdf_base64 = base64.b64encode(pdf_bytes).decode("utf-8")
        
        # Update job with result
        job.status = "completed"
        job.pdf_base64 = pdf_base64
        download_url = f"/api/vendor/pdf/download/{job.job_id}"
        job.result = {
            "pdf_size_bytes": len(pdf_bytes),
            "timestamp": _now(),
            "status": "completed",
            "download_url": download_url,
            "output_path": str(output_path),
        }
        job.progress = {"step": "completed"}
        job.updated_at = _now()
        _persist_job(job)
        
        print(f"[PDF Job {job_id}] Success: {len(pdf_bytes)} bytes")
    except Exception as e:
        import traceback
        error_msg = str(e)
        traceback_msg = traceback.format_exc()
        print(f"[PDF Job {job_id}] Error: {error_msg}")
        print(f"[PDF Job {job_id}] Traceback: {traceback_msg}")
        job.status = "failed"
        job.error = error_msg
        job.progress = {"step": "failed", "error": error_msg}
        job.updated_at = _now()
        _persist_job(job)
def _run_vendor_pdf_job_sync(job_id: str, vendor_response: dict[str, Any]) -> None:
    """Synchronous PDF generation task."""
    job = _jobs.get(job_id)
    if not job:
        print(f"[PDF Job {job_id}] Job not found in memory, attempting to load from store")
        return
    
    print(f"[PDF Job {job_id}] Starting PDF generation task (sync)")
    try:
        # Verify API key is available
        from . import pdfshift_client
        api_key = pdfshift_client._pdfshift_api_key()
        if not api_key:
            raise ValueError("PDFSHIFT_API_KEY environment variable is not set. Set it before running the server.")
        
        # Update status to rendering
        job.status = "rendering"
        job.progress = {"step": "rendering HTML from vendor response"}
        job.updated_at = _now()
        _persist_job(job)
        
        print(f"[PDF Job {job_id}] Rendering HTML...")
        html = render_vendor_response_to_html(vendor_response)
        
        # Update status to generating PDF
        job.status = "generating_pdf"
        job.progress = {"step": "calling PDFShift API"}
        job.updated_at = _now()
        _persist_job(job)
        
        print(f"[PDF Job {job_id}] Converting HTML to PDF via PDFShift...")
        pdf_bytes = convert_html_to_pdf(html)
        
        # Save PDF to backend/output so it can be previewed/downloaded
        output_dir = Path(__file__).resolve().parent.parent / "output"
        output_dir.mkdir(parents=True, exist_ok=True)
        output_path = output_dir / f"job_{job.job_id}.pdf"
        try:
            with open(output_path, "wb") as f:
                f.write(pdf_bytes)
        except Exception as e:
            print(f"[PDF Job {job_id}] Failed to write output file: {e}")

        # Convert PDF bytes to base64
        pdf_base64 = base64.b64encode(pdf_bytes).decode("utf-8")
        
        # Update job with result
        job.status = "completed"
        job.pdf_base64 = pdf_base64
        download_url = f"/api/vendor/pdf/download/{job.job_id}"
        job.result = {
            "pdf_size_bytes": len(pdf_bytes),
            "timestamp": _now(),
            "status": "completed",
            "download_url": download_url,
            "output_path": str(output_path),
        }
        job.progress = {"step": "completed"}
        job.updated_at = _now()
        _persist_job(job)
        
        print(f"[PDF Job {job_id}] Success: {len(pdf_bytes)} bytes")
    except Exception as e:
        import traceback
        error_msg = str(e)
        traceback_msg = traceback.format_exc()
        print(f"[PDF Job {job_id}] Error: {error_msg}")
        print(f"[PDF Job {job_id}] Traceback: {traceback_msg}")
        job.status = "failed"
        job.error = error_msg
        job.progress = {"step": "failed", "error": error_msg}
        job.updated_at = _now()
        _persist_job(job)
