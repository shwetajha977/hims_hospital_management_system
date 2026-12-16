# HIMS — Hospital Information Management System (MVP)

A responsive full-stack web app that follows one patient through the whole hospital journey:
**register → book appointment → consultation → admit → allocate bed → bill → discharge → bed released.**

Built for the CodeShape 48-hour technical assignment. All data is **demo data only**.

| | |
|---|---|
| Live app | `<FRONTEND_URL>` |
| API / Swagger docs | `<BACKEND_URL>/docs` |
| Repository | `<GITHUB_URL>` |
| Walkthrough | `<VIDEO_OR_SCREENSHOTS_URL>` |

## Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 18 + Vite, React Router, plain CSS | Fast build, no heavy UI kit, fully responsive |
| Backend | **FastAPI** (Python 3.12) + SQLAlchemy 2 + Pydantic v2 | Typed validation on every request, free OpenAPI/Swagger docs |
| Database | PostgreSQL in production (Neon/Supabase), SQLite locally | Real relations and constraints; zero-setup local dev |
| Auth | JWT bearer tokens, bcrypt password hashes | Stateless, simple to deploy |

## Features (mapped to the assignment)

- **A. Auth & roles** — Admin, Reception, Doctor, Nurse, Billing. Every API route checks the role on the **server**; the UI also hides what a role cannot do.
- **B. Patients** — create / view / search / update; auto-generated unique UHID (`UHID202600001` style); profile shows appointments, admissions, bills and discharges.
- **C. Appointments (OPD)** — doctor + department + date + 30-min slot; statuses Booked → Confirmed → Checked-in → Completed / Cancelled; double-booking blocked (app check **and** a DB unique index).
- **D. Doctors & consultation** — doctor profiles with working days/hours; a doctor sees only their own appointments; visit notes, symptoms, diagnosis, advice, prescription lines. Saving a consultation completes the visit.
- **E. IPD & beds** — wards/beds with Available / Occupied / Cleaning / Maintenance; admission allocates a bed atomically; an occupied bed can never be assigned twice (row lock + DB partial unique index); bed transfer supported.
- **F. Billing** — itemised lines, configurable sample rate card, discount, tax %, payments (Cash/Card/UPI/Insurance/Bank), status Unpaid / Partially Paid / Paid, outstanding balance. Overpayment is rejected.
- **G. Discharge** — shows final bill; **blocked while any balance is due**; an **Admin** may override with a mandatory reason, which is written to the audit log. Success marks the admission Discharged and sets the bed Available. The bill then closes.
- **H. Dashboard & reports** — patients, today's appointments, beds, active admissions, pending dues; searchable/filterable lists for patients, appointments, admissions, bills and beds.

## Run locally

```bash
# 1. Backend
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env                                    # optional; defaults work locally
uvicorn app.main:app --reload                           # http://localhost:8000/docs
# Tables are created and demo data is seeded automatically on first start.

# 2. Frontend (new terminal)
cd frontend
cp .env.example .env                                    # VITE_API_URL=http://localhost:8000
npm install
npm run dev                                             # http://localhost:5173
```

Run the automated end-to-end test of the 8-step workflow: `cd backend && pytest -q`

### Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `SECRET_KEY` | backend | JWT signing key — **set a long random value in production** |
| `DATABASE_URL` | backend | `sqlite:///./hims.db` locally, a `postgresql://…` URL in production |
| `CORS_ORIGINS` | backend | Comma list of allowed frontend origins |
| `HOSPITAL_TZ` | backend | Time zone for "now" (default `Asia/Kolkata`) |
| `DEFAULT_TAX_PERCENT` | backend | Tax applied to new bills (default 5) |
| `SEED_DEMO` | backend | `true` seeds demo users/doctors/beds on an empty DB |
| `VITE_API_URL` | frontend | Public URL of the backend (no `/api`, no trailing slash) |

## Demo credentials (demo accounts only)

| Role | Email | Password |
|---|---|---|
| Admin | admin@hims-demo.com | Admin@123 |
| Reception | reception@hims-demo.com | Reception@123 |
| Doctor | doctor@hims-demo.com | Doctor@123 |
| Nurse | nurse@hims-demo.com | Nurse@123 |
| Billing | billing@hims-demo.com | Billing@123 |

Role permissions: Reception registers patients, books appointments, admits, bills. Doctor runs consultations and discharges. Nurse admits and manages bed status. Billing handles bills and payments. Admin can do everything, including overrides, doctors, beds, users and the audit log.

## Reviewer walkthrough (≈5 minutes)

1. **Reception** → Patients → *Register patient* → note the generated UHID.
2. Appointments → *Book appointment* (pick a doctor, date, slot) → try booking the same slot again: blocked.
3. **Doctor** (Dr. Arjun Mehta) → Appointments → *Open consultation* → add diagnosis + a medicine → *Save and complete*.
4. **Reception** → Admissions → *Admit patient* → choose a bed.
5. Beds & wards → that bed is **Occupied** and is greyed out in the bed picker for others.
6. **Billing** → open the admission → *Add room charge* + add a Lab charge → check subtotal, discount, tax, total, balance.
7. **Doctor** → open the admission → try *Discharge patient*: **blocked** (dues). Optional: **Admin** can override with a reason (see Audit via `GET /api/audit`).
8. **Billing** → record payment(s) until *Paid* → **Doctor** discharges → status *Discharged*, bed *Available*.

## API documentation

Interactive Swagger UI at **`/docs`** (OpenAPI JSON at `/openapi.json`). Click *Authorize* and paste the token from `POST /api/auth/login`.

| Area | Key endpoints |
|---|---|
| Auth | `POST /api/auth/login`, `GET /api/auth/me`, `GET/POST /api/users` (admin) |
| Patients | `GET/POST /api/patients`, `GET/PUT /api/patients/{id}`, `GET /api/patients/{id}/profile` |
| Doctors | `GET/POST /api/doctors`, `PUT /api/doctors/{id}`, `GET /api/doctors/{id}/slots?date=` |
| Appointments | `GET/POST /api/appointments`, `PATCH /api/appointments/{id}/status`, `POST /api/appointments/{id}/consultation` |
| Beds | `GET/POST /api/beds`, `PATCH /api/beds/{id}/status` |
| Admissions | `GET/POST /api/admissions`, `POST /api/admissions/{id}/allocate-bed`, `/room-charge`, `/discharge` |
| Billing | `GET/POST /api/billing/bills`, `POST /api/billing/bills/{id}/items`, `PATCH …/{id}`, `POST …/{id}/payments`, `GET /api/billing/rates` |
| Dashboard | `GET /api/dashboard`, `GET /api/audit` (admin), `GET /health` |

Errors are JSON `{"detail": "..."}` with proper status codes (401 not signed in, 403 role not allowed, 404, 409 conflict such as double booking / occupied bed / dues, 422 validation).

## Data model

Full DDL: [`docs/schema.sql`](docs/schema.sql) (regenerate with `python -m scripts.export_schema` from `backend/`).

```mermaid
erDiagram
  USER ||--o| DOCTOR : "may be"
  PATIENT ||--o{ APPOINTMENT : books
  DOCTOR ||--o{ APPOINTMENT : attends
  APPOINTMENT ||--o| CONSULTATION : has
  PATIENT ||--o{ ADMISSION : has
  DOCTOR ||--o{ ADMISSION : attends
  BED ||--o{ ADMISSION : "holds (1 active)"
  ADMISSION ||--o| BILL : has
  PATIENT ||--o{ BILL : owes
  BILL ||--o{ BILL_ITEM : lines
  BILL ||--o{ PAYMENT : receives
  ADMISSION ||--o| DISCHARGE : ends
```

Integrity rules enforced in the database, not only in code: unique UHID, unique `(doctor, date, slot)` for non-cancelled appointments, one active admission per bed, one active admission per patient, unique `(ward, bed number)`.

## Deployment

1. **Database** — create a free PostgreSQL on [Neon](https://neon.tech) (or Supabase); copy the connection string.
2. **Backend (Render)** — New Web Service from the GitHub repo → root directory `backend` → build `pip install -r requirements.txt` → start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Set `DATABASE_URL`, `SECRET_KEY` (long random), `CORS_ORIGINS` (your frontend URL), `SEED_DEMO=true`. (`render.yaml` is included as a blueprint.) A Dockerfile is also provided.
3. **Frontend (Vercel)** — Import the repo → root directory `frontend` → framework *Vite* → env `VITE_API_URL=https://<your-api>.onrender.com`. `vercel.json` makes page refreshes work.
4. Set `CORS_ORIGINS` on the backend to the final Vercel URL and redeploy. Open `<BACKEND_URL>/health` once to wake a free-tier instance before demoing.

## Assumptions & known limitations

- MVP scope: Lab role, pharmacy stock, insurance claims and a real payment gateway are not implemented. Lab/pharmacy appear only as bill categories.
- One bill per admission (auto-created at admission); OPD bills are created manually from Billing.
- Money is stored as floating point rounded to 2 decimals — fine for a demo; a production system should use fixed-point decimals.
- JWT is stored in `localStorage` for simplicity; production would prefer httpOnly cookies and add login rate limiting and refresh tokens.
- Schema is created with `create_all`; a production system would use Alembic migrations.
- Times are stored as hospital-local wall-clock time (`HOSPITAL_TZ`).
- Discharged bills are read-only. After discharge the bed is set straight to *Available* as the brief specifies (a real ward might route it through *Cleaning*).
