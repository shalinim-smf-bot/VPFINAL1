import requests
import time

job_id = 'baf55dfbaa384f9b88365c8d6ff3e1f4'

for i in range(30):
    resp = requests.get(f'http://127.0.0.1:8000/api/vendor/pdf/generate/jobs/{job_id}')
    data = resp.json()
    job = data.get('job', {})
    status = job.get('status')
    progress = job.get('progress')
    err = job.get('error')
    print(f'Attempt {i+1}: status={status}, progress={progress}, error={err}')
    if status == 'completed':
        pdf_b64 = job.get('pdf_base64') or (job.get('result') or {}).get('pdf_base64')
        print('PDF ready, size:', len(pdf_b64) if pdf_b64 else 'none')
        break
    if status == 'failed':
        print('PDF job failed:', err)
        break
    time.sleep(2)
else:
    print('Timed out waiting for PDF completion')
