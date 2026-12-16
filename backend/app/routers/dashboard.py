from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from ..clock import now, today
from ..database import get_db
from ..deps import current_user, require_roles
from ..models import Admission, Appointment, AuditLog, Bed, Bill, Patient
from ..utils import appt_out, bill_totals

router = APIRouter(tags=["Dashboard & Reports"])


@router.get("/time")
def server_time():
    return {"now": now().isoformat(timespec="minutes"), "today": today().isoformat()}


@router.get("/dashboard")
def dashboard(db: Session = Depends(get_db), user=Depends(current_user)):
    beds = dict(db.execute(select(Bed.status, func.count()).group_by(Bed.status)).all())
    todays = db.scalars(select(Appointment).where(Appointment.date == today(), Appointment.status != "Cancelled")
                        .order_by(Appointment.slot)).all()
    dues, due_bills = 0.0, 0
    if user.role in ("admin", "billing", "reception"):
        for b in db.scalars(select(Bill).options(selectinload(Bill.items), selectinload(Bill.payments))):
            bal = bill_totals(b)["balance"]
            if bal > 0:
                dues += bal
                due_bills += 1
    return {
        "total_patients": db.scalar(select(func.count(Patient.id))),
        "todays_appointments": len(todays),
        "beds": {"total": sum(beds.values()), "available": beds.get("Available", 0), "occupied": beds.get("Occupied", 0),
                 "cleaning": beds.get("Cleaning", 0), "maintenance": beds.get("Maintenance", 0)},
        "active_admissions": db.scalar(select(func.count(Admission.id)).where(Admission.status == "Admitted")),
        "pending_dues": round(dues, 2), "bills_with_dues": due_bills,
        "todays_list": [appt_out(a) for a in todays[:8]],
    }


@router.get("/audit")
def audit_log(db: Session = Depends(get_db), _=Depends(require_roles())):
    return [{"id": a.id, "user": a.user_name, "action": a.action, "detail": a.detail, "created_at": a.created_at}
            for a in db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(200))]
