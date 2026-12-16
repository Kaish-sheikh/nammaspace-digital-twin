# NammaSpace Round 3 — AI Anti-Room-Merge & Metric Scale Pipeline Studio

## Quick Start

1. **Configure Environment:**
   Copy `pipeline/.env.example` to `pipeline/.env` (already configured locally, excluded from Git).

2. **Launch Pipeline Studio UI:**
   ```powershell
   pipeline\.venv\Scripts\python.exe -m uvicorn pipeline.studio.server:app --host 127.0.0.1 --port 8000
   ```
   Open [http://localhost:8000](http://localhost:8000).

3. **Launch NammaSpace WebGL Viewer:**
   ```powershell
   npm run dev
   ```
   Open [http://localhost:5173](http://localhost:5173) (or `http://localhost:5173/?venue=<slug>` for any newly calibrated Day 1 venue).

4. **Run Automated Tests:**
   ```powershell
   pipeline\.venv\Scripts\python.exe -m pytest pipeline/tests/test_pipeline.py
   node viewer/tests/test_round3_features.mjs
   ```
