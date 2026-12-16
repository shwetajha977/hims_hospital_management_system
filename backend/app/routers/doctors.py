from datetime import date as date_type

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..clock import now, today
from ..database import get_db
from ..deps import current_user, require_roles
from ..models import Appointment, Doctor
from ..schemas import DoctorIn
from ..utils import doctor_out, slots_for

router = APIRouter(prefix="/doctors", tags=["Doctors"], dependencies=[Depends(current_user)])


@router.get("")
def list_doctors(include_inactive: bool = False, db: Session = Depends(get_db)):
    stmt = select(Doctor).order_by(Doctor.department, Doctor.name)
    if not include_inactive:
        stmt = stmt.where(Doctor.active.is_(True))
    return [doctor_out(d) for d in db.scalars(stmt)]


@router.post("", status_code=201)
def create_doctor(data: DoctorIn, db: Session = Depends(get_db), _=Depends(require_roles())):
    d = Doctor(**data.model_dump())
    db.add(d)
    db.commit()
    return doctor_out(d)


@router.put("/{did}")
def update_doctor(did: int, data: DoctorIn, db: Session = Depends(get_db), _=Depends(require_roles())):
    d = db.get(Doctor, did)
    if not d:
        raise HTTPException(404, "Doctor not found")
    for k, v in data.model_dump().items():
        setattr(d, k, v)
    db.commit()
    return doctor_out(d)


@router.get("/{did}/slots")
def slots(did: int, date: date_type, db: Session = Depends(get_db)):
    d = db.get(Doctor, did)
    if not d:
        raise HTTPException(404, "Doctor not found")
    booked = set(db.scalars(select(Appointment.slot).where(
        Appointment.doctor_id == did, Appointment.date == date, Appointment.status != "Cancelled")))
    now_hm = now().strftime("%H:%M")
    out = []
    for s in slots_for(d, date):
        past = date < today() or (date == today() and s <= now_hm)
        out.append({"slot": s, "available": s not in booked and not past})
    return out
