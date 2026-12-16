import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..clock import now
from ..database import get_db
from ..deps import current_user, require_roles
from ..models import Admission, Appointment, Bill, Discharge, Patient
from ..schemas import PatientIn
from ..utils import appt_out, bill_totals, patient_out

router = APIRouter(prefix="/patients", tags=["Patients"], dependencies=[Depends(current_user)])


@router.get("")
def list_patients(q: str = "", limit: int = Query(100, ge=1, le=500), db: Session = Depends(get_db)):
    stmt = select(Patient).order_by(Patient.id.desc()).limit(limit)
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Patient.name.ilike(like), Patient.uhid.ilike(like), Patient.phone.ilike(like)))
    return [patient_out(p) for p in db.scalars(stmt)]


@router.post("", status_code=201)
def create_patient(data: PatientIn, db: Session = Depends(get_db),
                   _=Depends(require_roles("reception"))):
    p = Patient(**data.model_dump(), uhid="TMP-" + uuid.uuid4().hex[:12])
    db.add(p)
    db.flush()
    p.uhid = f"UHID{now().year}{p.id:05d}"  # unique, derived from the primary key
    db.commit()
    return patient_out(p)


@router.get("/{pid}")
def get_patient(pid: int, db: Session = Depends(get_db)):
    p = db.get(Patient, pid)
    if not p:
        raise HTTPException(404, "Patient not found")
    return patient_out(p)


@router.put("/{pid}")
def update_patient(pid: int, data: PatientIn, db: Session = Depends(get_db),
                   _=Depends(require_roles("reception"))):
    p = db.get(Patient, pid)
    if not p:
        raise HTTPException(404, "Patient not found")
    for k, v in data.model_dump().items():
        setattr(p, k, v)
    db.commit()
    return patient_out(p)


@router.get("/{pid}/profile")
def profile(pid: int, db: Session = Depends(get_db), user=Depends(current_user)):
    p = db.get(Patient, pid)
    if not p:
        raise HTTPException(404, "Patient not found")
    appts = db.scalars(select(Appointment).where(Appointment.patient_id == pid)
                       .order_by(Appointment.date.desc(), Appointment.slot.desc()))
    adms = db.scalars(select(Admission).where(Admission.patient_id == pid).order_by(Admission.id.desc())).all()
    show_bills = user.role in ("admin", "billing", "reception")
    bills = []
    if show_bills:
        for b in db.scalars(select(Bill).where(Bill.patient_id == pid).order_by(Bill.id.desc())):
            bills.append({"id": b.id, "admission_id": b.admission_id, "created_at": b.created_at, **bill_totals(b)})
    return {
        "patient": patient_out(p),
        "appointments": [appt_out(a) for a in appts],
        "admissions": [{"id": a.id, "status": a.status, "admission_at": a.admission_at, "reason": a.reason,
                        "doctor": a.doctor.name,
                        "bed": f"{a.bed.ward_name} / {a.bed.bed_number}" if a.bed else None} for a in adms],
        "bills": bills,
        "discharges": [{"admission_id": a.id, "discharge_at": a.discharge.discharge_at,
                        "diagnosis": a.discharge.diagnosis, "final_status": a.discharge.final_status}
                       for a in adms if a.discharge],
    }
