# DataLens — Dataset Quality Analyzer

DataLens is a full-stack application for auditing CSV datasets before exploratory analysis or machine learning. It turns a dataset into a structured quality report with interactive visualizations and practical recommendations.

## What it does

- Upload a CSV file and compute a quality score from 0–100.
- Identify missing values, duplicate rows, and inconsistent column types.
- Explore per-column statistics, cardinality, data types, memory usage, and a sample of the data.
- Visualize numeric correlations, skewness, and IQR-based outliers.
- Flag potential target leakage and class imbalance for further investigation.
- Generate rule-based diagnoses and recommendations for data cleaning.
- Export the analysis as JSON and revisit recent analysis summaries in the browser.

The quality score combines missing-value handling (40%), duplicates (30%), and type consistency (30%). Leakage and outlier warnings are diagnostic heuristics, not definitive proof of an issue. Recommendations are generated from statistical checks and rules, rather than an external AI service.

## Architecture

```text
CSV file → React/Vite dashboard → FastAPI /upload endpoint
                                   ↓
                          Pandas + NumPy analysis
                                   ↓
                          JSON quality report
                                   ↓
                       Charts, findings and export
```

| Layer | Technologies |
| --- | --- |
| Frontend | React, Vite, Recharts, Framer Motion, Axios |
| Backend | Python, FastAPI, Pandas, NumPy |
| Deployment configuration | Vercel (frontend), Render (backend) |

The backend reads the uploaded CSV into memory and returns the report. Analysis summaries and settings are kept in browser local storage. Use sample, synthetic, or appropriately authorized datasets.

## Run locally

Install Python and Node.js/npm, then clone the repository. From the repository root, start the backend:

```bash
python -m venv .venv
source .venv/bin/activate          # macOS/Linux
# .venv\Scripts\activate            # Windows
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --reload --port 8000
```

In a second terminal:

```bash
cd frontend
npm ci
```

Create `frontend/.env.local` with:

```dotenv
VITE_API_URL=http://localhost:3000
```

Then run:

```bash
npm run dev
```

Open http://localhost:3000. The local Vite proxy sends `/upload` requests to port 8000. Using this same-origin URL avoids the backend's deployed-frontend CORS restriction. For a production build, use `npm run build`.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/health` | API health check |
| POST | `/upload` | Analyze a CSV supplied as multipart field `file`; optional query parameter `target_col` |

After starting the backend, open http://localhost:8000/docs for the interactive API documentation.

```bash
curl http://localhost:8000/health
curl -X POST -F "file=@sample.csv" http://localhost:8000/upload
```

Replace `sample.csv` with your own file path.

## Repository structure

```text
backend/         FastAPI endpoint and statistical analysis
frontend/        React dashboard and Vite configuration
render.yaml      Backend deployment configuration
vercel.json      Frontend deployment configuration
```

## Deployment

- Render: install `backend/requirements.txt`, then start `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`.
- Vercel: build the frontend using `frontend/package.json` and `vercel.json`; set `VITE_API_URL` to the deployed backend's base URL.
- Configure the allowed frontend origin in the backend CORS middleware to match the intended frontend deployment.
