# DataLens - Dataset Quality Analyzer

A comprehensive web application for analyzing dataset quality, built with FastAPI and React.

## Features

- Upload CSV files for quality analysis
- Comprehensive quality scoring (0-100 scale)
- Per-column statistics and insights
- Correlation matrix visualization
- Leakage risk detection
- Class imbalance analysis
- Outlier detection
- Data type breakdown
- Skewness analysis
- Memory usage analysis
- AI-powered diagnosis and recommendations

## Local Development

### Backend
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

## Deployment

This project is configured for a split deployment:

- **Frontend** on Vercel
- **Backend** on Render

### Render backend
- Backend service is defined in `render.yaml`
- Render builds from `backend/requirements.txt`
- Backend starts with `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`

### Vercel frontend
- Frontend is built from `frontend/package.json`
- Vercel uses `vercel.json` for the static frontend build
- Set `VITE_API_URL` in Vercel environment variables to your Render backend URL

### Deployment Steps
1. Push the repository to GitHub
2. Connect the repo to Render and deploy the backend using `render.yaml`
3. Connect the repo to Vercel and deploy the frontend using `vercel.json`
4. In Vercel project settings, set `VITE_API_URL` to the deployed Render backend URL

### Local Development
- Frontend: `cd frontend && npm install && npm run dev`
- Backend: `cd backend && pip install -r requirements.txt && uvicorn main:app --reload`

### Environment
- `VITE_API_URL` should point to the Render backend URL in production
- Locally, the frontend falls back to `http://localhost:8000`

## API Endpoints

- `POST /upload`: Upload and analyze a CSV file
- `GET /health`: Health check endpoint