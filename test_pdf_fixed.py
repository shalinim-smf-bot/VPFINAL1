#!/usr/bin/env python
import requests
import json
import time

print("Creating PDF generation job...")
resp = requests.post(
    'http://127.0.0.1:8000/api/vendor/pdf/generate/background',
    json={
        'vendorResponse': {
            'executive_summary': 'Testing fixed PDF queue with FastAPI BackgroundTasks',
            'requirement_mapping': [
                {'requirement': 'Test', 'vendor_capability': 'Works', 'status': 'MATCH', 'value_score': 10, 'rationale': 'Verified'}
            ],
            'pricing_breakdown': [{'label': 'Service', 'amount': '1000', 'reason': 'Delivery'}],
            'value_justification': 'Fixed async execution',
            'timeline': 'ASAP',
            'risk_mitigation': []
        }
    }
)

print(f"Response Status: {resp.status_code}")
data = resp.json()
print(f"Response: {json.dumps(data, indent=2)}")

job_id = data.get('job_id')
if not job_id:
    print("ERROR: No job_id returned")
    exit(1)

print(f"\nJob ID: {job_id}")
print("Waiting 5 seconds for job to process...")
time.sleep(5)

print("\nChecking job status...")
resp2 = requests.get(f'http://127.0.0.1:8000/api/vendor/pdf/generate/jobs/{job_id}')
status_data = resp2.json()
job = status_data.get('job', {})

print(f"Job Status: {job.get('status')}")
print(f"Progress: {job.get('progress')}")
print(f"Error: {job.get('error')}")
pdf_size = len(job.get('pdf_base64', ''))
if pdf_size > 0:
    print(f"✓ PDF Generated: {pdf_size} bytes")
else:
    print("No PDF yet")
