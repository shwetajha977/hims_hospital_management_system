import os

SECRET_KEY = os.getenv("SECRET_KEY", "hims-hospital-management-system")
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./hims.db")
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)
ACCESS_TOKEN_MINUTES = int(os.getenv("ACCESS_TOKEN_MINUTES", "480"))
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173, https://himshospitalmanagementsystemapp.vercel.app").split(",") if o.strip()]
DEFAULT_TAX_PERCENT = float(os.getenv("DEFAULT_TAX_PERCENT", "5"))
SEED_DEMO = os.getenv("SEED_DEMO", "true").lower() == "true"
