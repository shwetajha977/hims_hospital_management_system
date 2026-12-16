"""Demo data only. Idempotent: runs when the users table is empty."""
from sqlalchemy import func, select

from .database import SessionLocal
from .models import Bed, Doctor, Patient, Rate, User
from .security import hash_password

DEMO_USERS = [
    ("Shweta Jha", "admin@hims-demo.com", "Admin@123", "admin"),
    ("Sharda Jha", "reception@hims-demo.com", "Reception@123", "reception"),
    ("Dr. Roshan Mishra", "doctor@hims-demo.com", "Doctor@123", "doctor"),
    ("Kajal Jha", "nurse@hims-demo.com", "Nurse@123", "nurse"),
    ("Shivam Jha", "billing@hims-demo.com", "Billing@123", "billing"),
]

DOCTORS = [  # name, department, speciality, days, start, end, fee
    ("Dr. Roshan Mishra", "General Medicine", "Internal Medicine", "Mon,Tue,Wed,Thu,Fri", "09:00", "17:00", 500),
    ("Dr. Sneha Kulkarni", "Cardiology", "Interventional Cardiology", "Mon,Wed,Fri", "10:00", "16:00", 900),
    ("Dr. Rahul Deshpande", "Orthopaedics", "Joint Replacement", "Tue,Thu,Sat", "09:30", "15:30", 800),
    ("Dr. Priya Nair", "Paediatrics", "Child Health", "Mon,Tue,Wed,Thu,Fri,Sat", "09:00", "14:00", 600),
]

WARDS = [  # ward, type, rate, bed count, prefix
    ("General Ward A", "General", 1500, 6, "GA"),
    ("Semi-Private B", "Semi-Private", 3000, 4, "SP"),
    ("Private Rooms", "Private", 5000, 3, "PR"),
    ("ICU", "ICU", 9000, 3, "ICU"),
]

RATES = [
    ("Consultation", "OPD consultation - General", 500), ("Consultation", "Specialist consultation", 900),
    ("Procedure", "Dressing / minor procedure", 800), ("Procedure", "ECG", 400),
    ("Lab", "Complete blood count (CBC)", 350), ("Lab", "Blood sugar (fasting)", 120), ("Lab", "X-ray chest", 600),
    ("Pharmacy", "Pharmacy - medicines (lump sum)", 1200), ("Other", "Nursing charges (per day)", 300),
]

PATIENTS = [  # demo people only
    ("Demo Patient One", None, 34, "Female", "9876500001", "12 Demo Lane, Pune", "Demo Contact One", "9876500011"),
    ("Demo Patient Two", None, 58, "Male", "9876500002", "45 Sample Road, Pune", "Demo Contact Two", "9876500012"),
]


def seed():
    db = SessionLocal()
    try:
        users = {}

        for name, email, pwd, role in DEMO_USERS:
            email = email.lower()

            existing_user = db.scalar(
                select(User).where(User.email == email)
            )

            if existing_user:
                users[role] = existing_user
                continue

            u = User(
                name=name,
                email=email,
                password_hash=hash_password(pwd),
                role=role
            )

            db.add(u)
            db.flush()
            users[role] = u

        # Seed doctors only if missing
        for i, (n, dep, spec, days, s, e, fee) in enumerate(DOCTORS):
            existing_doctor = db.scalar(
                select(Doctor).where(Doctor.name == n)
            )

            if not existing_doctor:
                db.add(
                    Doctor(
                        name=n,
                        department=dep,
                        speciality=spec,
                        available_days=days,
                        start_time=s,
                        end_time=e,
                        consultation_fee=fee,
                        user_id=users["doctor"].id if i == 0 else None
                    )
                )

        if not db.scalar(select(func.count(Bed.id))):
            for ward, typ, rate, count, pre in WARDS:
                for i in range(1, count + 1):
                    db.add(
                        Bed(
                            ward_name=ward,
                            bed_number=f"{pre}-{i:02d}",
                            bed_type=typ,
                            daily_rate=rate,
                            status="Available"
                        )
                    )

        if not db.scalar(select(func.count(Rate.id))):
            for c, n, p in RATES:
                db.add(Rate(category=c, name=n, price=p))

        if not db.scalar(select(func.count(Patient.id))):
            for n, dob, age, g, ph, addr, en, ep in PATIENTS:
                p = Patient(
                    name=n,
                    dob=dob,
                    age=age,
                    gender=g,
                    phone=ph,
                    address=addr,
                    emergency_name=en,
                    emergency_phone=ep,
                    uhid="TMP"
                )
                db.add(p)
                db.flush()
                p.uhid = f"UHID2026{p.id:05d}"

        db.commit()

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()