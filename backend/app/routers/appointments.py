import json
from datetime import date as date_type

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..clock import now, today
from ..database import get_db
from ..deps import current_user, doctor_id_for, require_roles
from ..models import Appointment, Consultation, Doctor, Patient
from ..schemas import AppointmentIn, ConsultationIn, StatusIn
from ..utils import appt_out, audit, consult_out, slots_for

router = APIRouter(prefix="/appointments", tags=["Appointments & Consultation"])

TRANSITIONS = {
    "Booked": {"Confirmed", "Checked-in", "Cancelled"},
    "Confirmed": {"Checked-in", "Cancelled"},
    "Checked-in": {"Cancelled"},  # becomes Completed only by saving the consultation
    "Completed": set(),
    "Cancelled": set(),
}


@router.get("")
def list_appointments(date: date_type | None = None, status: str | None = None, doctor_id: int | None = None,
                      patient_id: int | None = None, q: str = "", db: Session = Depends(get_db),
                      user=Depends(current_user)):
    mine = doctor_id_for(db, user) if user.role == "doctor" else None
    if mine:  # a doctor only sees their own appointments
        doctor_id = mine
    stmt = select(Appointment).join(Patient).order_by(Appointment.date.desc(), Appointment.slot)
    if date:
        stmt = stmt.where(Appointment.date == date)
    if status:
        stmt = stmt.where(Appointment.status == status)
    if doctor_id:
        stmt = stmt.where(Appointment.doctor_id == doctor_id)
    if patient_id:
        stmt = stmt.where(Appointment.patient_id == patient_id)
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Patient.name.ilike(like), Patient.uhid.ilike(like)))
    return [appt_out(a) for a in db.scalars(stmt.limit(300))]


@router.post("", status_code=201)
def book(data: AppointmentIn, db: Session = Depends(get_db), _=Depends(require_roles("reception"))):
    if not db.get(Patient, data.patient_id):
        raise HTTPException(404, "Patient not found")
    doc = db.get(Doctor, data.doctor_id)
    if not doc or not doc.active:
        raise HTTPException(404, "Doctor not found")
    if data.date < today():
        raise HTTPException(400, "Appointment date cannot be in the past")
    if data.slot not in slots_for(doc, data.date):
        raise HTTPException(400, "The doctor is not available at that date/time")
    if data.date == today() and data.slot <= now().strftime("%H:%M"):
        raise HTTPException(400, "That time slot has already passed")
    taken = db.scalar(select(Appointment.id).where(
        Appointment.doctor_id == doc.id, Appointment.date == data.date,
        Appointment.slot == data.slot, Appointment.status != "Cancelled"))
    if taken:
        raise HTTPException(409, "This doctor already has an appointment in that slot")
    a = Appointment(patient_id=data.patient_id, doctor_id=doc.id, department=doc.department,
                    date=data.date, slot=data.slot, reason=data.reason)
    db.add(a)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This doctor already has an appointment in that slot")
    return appt_out(a)


def _get(db, aid):
    a = db.get(Appointment, aid)
    if not a:
        raise HTTPException(404, "Appointment not found")
    return a


@router.get("/{aid}")
def get_appointment(aid: int, db: Session = Depends(get_db), _=Depends(current_user)):
    a = _get(db, aid)
    out = appt_out(a)
    out["consultation"] = consult_out(a.consultation) if a.consultation else None
    return out


@router.patch("/{aid}/status")
def set_status(aid: int, data: StatusIn, db: Session = Depends(get_db),
               user=Depends(require_roles("reception", "doctor", "nurse"))):
    a = _get(db, aid)
    if data.status == "Completed":
        raise HTTPException(400, "A visit is completed by saving the consultation")
    if data.status not in TRANSITIONS[a.status]:
        raise HTTPException(409, f"Cannot change status from {a.status} to {data.status}")
    a.status = data.status
    if data.status == "Cancelled":
        audit(db, user, "APPOINTMENT_CANCELLED", f"appointment {a.id}")
    db.commit()
    return appt_out(a)


@router.post("/{aid}/consultation")
def save_consultation(aid: int, data: ConsultationIn, db: Session = Depends(get_db),
                      user=Depends(require_roles("doctor"))):
    a = _get(db, aid)
    mine = doctor_id_for(db, user) if user.role == "doctor" else None
    if mine and a.doctor_id != mine:
        raise HTTPException(403, "This appointment belongs to another doctor")
    if a.status == "Cancelled":
        raise HTTPException(409, "A cancelled appointment cannot have a consultation")
    rx = json.dumps([i.model_dump() for i in data.prescription])
    c = a.consultation
    if c:
        c.symptoms, c.diagnosis, c.notes, c.advice, c.prescription = data.symptoms, data.diagnosis, data.notes, data.advice, rx
    else:
        c = Consultation(appointment_id=a.id, patient_id=a.patient_id, doctor_id=a.doctor_id, symptoms=data.symptoms,
                         diagnosis=data.diagnosis, notes=data.notes, advice=data.advice, prescription=rx)
        db.add(c)
    a.status = "Completed"
    db.commit()
    return get_appointment(aid, db)
