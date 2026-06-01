#!/usr/bin/env python
import requests
import json
import time

job_id = "7c8c0e77495841e79a8c1da993490881"
print(f"Polling job {job_id}...")

for attempt in range(20):
    resp = requests.get(f"http://127.0.0.1:8000/api/vendor/pdf/generate/jobs/{job_id}")
    data = resp.json()
    job = data.get("job", {})
    
    status = job.get("status")
    progress = job.get("progress")
    pdf_size = len(job.get("pdf_base64", "")) if job.get("pdf_base64") else 0
    error = job.get("error")
    
    print(f"[Attempt {attempt+1}] Status: {status} | Progress: {progress}")
    
    if pdf_size > 0:
        print(f"  ✓ PDF Generated: {pdf_size} bytes")
    
    if error:
        print(f"  Error: {error}")
    
    if status == "completed":
        print("✓ PDF job COMPLETED successfully!")
        break
    elif status == "failed":
        print(f"✗ PDF job FAILED: {error}")
        break
    
    time.sleep(2)
else:
    print("⏱ PDF job did not complete in time")
