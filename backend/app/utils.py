import json

from sqlalchemy.orm import Session

from .clock import now
from .models import AuditLog

DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
SLOT_MINUTES = 30
BILL_ROLES = ("admin", "billing", "reception")


def audit(db: Session, user, action: str, detail: str):
    db.add(AuditLog(user_id=user.id if user else None, user_name=user.name if user else None,
                    action=action, detail=detail[:500], created_at=now()))


def slots_for(doctor, d) -> list[str]:
    """30-minute slots inside the doctor's availability window on that weekday."""
    if DAYS[d.weekday()] not in [x.strip() for x in doctor.available_days.split(",")]:
        return []
    sh, sm = map(int, doctor.start_time.split(":"))
    eh, em = map(int, doctor.end_time.split(":"))
    cur, end, out = sh * 60 + sm, eh * 60 + em, []
    while cur + SLOT_MINUTES <= end:
        out.append(f"{cur // 60:02d}:{cur % 60:02d}")
        cur += SLOT_MINUTES
    return out


def age_of(p) -> int | None:
    if p.dob:
        t = now().date()
        return t.year - p.dob.year - ((t.month, t.day) < (p.dob.month, p.dob.day))
    return p.age


def bill_totals(bill) -> dict:
    subtotal = round(sum(i.quantity * i.unit_price for i in bill.items), 2)
    discount = round(min(bill.discount or 0, subtotal), 2)
    taxable = subtotal - discount
    tax = round(taxable * (bill.tax_percent or 0) / 100, 2)
    total = round(taxable + tax, 2)
    paid = round(sum(p.amount for p in bill.payments), 2)
    balance = round(max(total - paid, 0), 2)
    if paid > 0 and balance <= 0.005:
        status = "Paid"
    elif paid <= 0:
        status = "Unpaid"
    else:
        status = "Partially Paid"
    return {"subtotal": subtotal, "discount": discount, "tax": tax, "total": total,
            "paid": paid, "balance": balance, "payment_status": status}


def patient_brief(p):
    return {"id": p.id, "uhid": p.uhid, "name": p.name, "age": age_of(p), "gender": p.gender, "phone": p.phone}


def patient_out(p):
    return {"id": p.id, "uhid": p.uhid, "name": p.name, "dob": p.dob, "age": p.age, "age_display": age_of(p),
            "gender": p.gender, "phone": p.phone, "address": p.address,
            "emergency_name": p.emergency_name, "emergency_phone": p.emergency_phone, "created_at": p.created_at}


def doctor_out(d):
    return {"id": d.id, "name": d.name, "department": d.department, "speciality": d.speciality,
            "available_days": d.available_days, "start_time": d.start_time, "end_time": d.end_time,
            "consultation_fee": d.consultation_fee, "active": d.active}


def bed_out(b):
    return {"id": b.id, "ward_name": b.ward_name, "bed_number": b.bed_number, "bed_type": b.bed_type,
            "status": b.status, "daily_rate": b.daily_rate}


def appt_out(a):
    return {"id": a.id, "patient": patient_brief(a.patient),
            "doctor": {"id": a.doctor.id, "name": a.doctor.name, "department": a.doctor.department},
            "department": a.department, "date": a.date, "slot": a.slot, "status": a.status,
            "reason": a.reason, "has_consultation": a.consultation is not None}


def consult_out(c):
    return {"id": c.id, "symptoms": c.symptoms, "diagnosis": c.diagnosis, "notes": c.notes, "advice": c.advice,
            "prescription": json.loads(c.prescription or "[]"), "updated_at": c.updated_at}


def bill_out(b):
    return {"id": b.id, "patient": patient_brief(b.patient), "admission_id": b.admission_id,
            "discount": b.discount, "tax_percent": b.tax_percent, "created_at": b.created_at,
            "closed": bool(b.admission and b.admission.status != "Admitted"),
            "items": [{"id": i.id, "category": i.category, "description": i.description, "quantity": i.quantity,
                       "unit_price": i.unit_price, "amount": round(i.quantity * i.unit_price, 2),
                       "auto": i.auto_key is not None} for i in b.items],
            "payments": [{"id": p.id, "amount": p.amount, "mode": p.mode, "reference": p.reference,
                          "paid_at": p.paid_at} for p in b.payments],
            **bill_totals(b)}
