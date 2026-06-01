(async () => {
  try {
    const payload = {
      vendorResponse: {
        title: "Test Proposal",
        vendorName: "Acme Co",
        contractTitle: "Project X",
        totalPrice: "$123,000",
        timeline: "6 months",
        sections: {
          vendor_information: "Acme Co. Contact: Alice, alice@acme.example, +1 555 1234.",
          company_profile: "Acme provides enterprise integration services with 20 years experience.",
          cost_proposal: "Total cost: $123,000 including setup, license, and one year support.",
          project_understanding: "We understand the project requires integration between A and B with secure data transfer.",
        },
        sectionLabels: {
          vendor_information: "Vendor Information",
          company_profile: "Company Profile",
          cost_proposal: "Cost Proposal",
          project_understanding: "Project Understanding",
        },
      },
    };

    console.log('Posting job to /api/vendor/generate-pdf...');
    const post = await fetch('http://localhost:3000/api/vendor/generate-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await post.json();
    console.log('Enqueue response:', data);
    const jobId = data.job_id;
    if (!jobId) {
      console.error('No job_id returned; response:', data);
      process.exit(2);
    }

    const pollUrl = `http://localhost:3000/api/vendor/pdf/generate/jobs/${jobId}`;
    console.log('Polling', pollUrl);

    let attempts = 0;
    let pdfBase64 = null;
    while (attempts < 120) {
      await new Promise((r) => setTimeout(r, 1500));
      attempts++;
      try {
        const s = await fetch(pollUrl);
        const j = await s.json();
        const job = j.job || j;
        console.log(`Attempt ${attempts}: status=${job.status} progress=${job.progress?.message || ''}`);
        if (job.status === 'completed') {
          pdfBase64 = job.pdf_base64 || job.result?.pdf_base64 || job.result?.download_url;
          break;
        }
        if (job.status === 'failed') {
          console.error('Job failed:', job.error || job);
          process.exit(3);
        }
      } catch (e) {
        console.error('Poll error', e);
      }
    }

    if (!pdfBase64) {
      console.error('PDF not produced within timeout');
      process.exit(4);
    }

    if (typeof pdfBase64 === 'string' && pdfBase64.startsWith('http')) {
      console.log('PDF available at URL:', pdfBase64);
      process.exit(0);
    }

    const buf = Buffer.from(pdfBase64, 'base64');
    const outPath = 'output/test_generated_proposal.pdf';
    const fs = require('fs');
    fs.mkdirSync('output', { recursive: true });
    fs.writeFileSync(outPath, buf);
    console.log('Wrote PDF to', outPath, 'size', buf.length);
  } catch (err) {
    console.error('Script error', err);
    process.exit(1);
  }
})();
