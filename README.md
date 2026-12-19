# Pace AI

**AI-Powered Personalized Financial Behaviour Learning & Savings Goal Prediction Platform**

Pace AI learns how each individual manages money, understands spending behaviour using explainable online and batch machine learning, predicts savings goal achievement probabilities, and delivers adaptive recommendations.

## Repository Structure

```text
Financial Control/
├── frontend/      # React + TypeScript + Vite + Tailwind CSS + Recharts + Lucide
├── backend/       # NestJS + TypeScript + Mongoose (MongoDB) + JWT + Swagger
└── ai-service/    # Python + FastAPI + Scikit-learn + River + NumPy + Pandas
```

## Prerequisites

- **Node.js** >= 20 (tested with v24.22.0) & **npm** >= 10
- **Python** >= 3.11 (tested with 3.15.2)
- **MongoDB** >= 7.0 (installed: MongoDB Server 8.2)

## Environment Setup

Copy the `.env.example` file in each service to `.env` before running:

- `backend/.env.example` -> `backend/.env`
- `ai-service/.env.example` -> `ai-service/.env`
- `frontend/.env.example` -> `frontend/.env`

Never commit `.env` files or secrets to version control.

## Running Services

### 1. Backend (NestJS API — Port 4000)

```powershell
cd backend
npm install
copy .env.example .env
npm run start:dev
```

- Health check: `http://localhost:4000/api/v1/health`
- Swagger API Docs: `http://localhost:4000/api/docs`

### 2. AI Service (Python FastAPI — Port 8000)

```powershell
cd ai-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

- Health check: `http://localhost:8000/health`
- OpenAPI Docs: `http://localhost:8000/docs`

### 3. Frontend (React + Vite — Port 5173)

```powershell
cd frontend
npm install
copy .env.example .env
npm run dev
```

- App URL: `http://localhost:5173`

## Development Roadmap

- **Phase 1:** Project structure, frontend, backend, and Python AI service setup (Completed)
- **Phase 2:** Authentication and user financial profiles (Completed)
- **Phase 3:** Income and expense transaction management (Completed)
- **Phase 4:** Savings goals, budgets, and financial dashboard (Completed)
- **Phase 5:** Financial behaviour feature engineering and learning (Planned)
- **Phase 6:** Savings goal forecasting and probability simulation (Planned)
- **Phase 7:** Adaptive recommendations and purchase impact simulator (Planned)
- **Phase 8:** Integration, testing, security review, and documentation (Planned)
