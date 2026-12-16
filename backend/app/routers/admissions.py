import math

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..clock import now
from ..config import DEFAULT_TAX_PERCENT
from ..database import get_db
from ..deps import current_user, require_roles
from ..models import Admission, Bed, Bill, BillItem, Discharge, Doctor, Patient
from ..schemas import AdmissionIn, AllocateIn, DischargeIn
from ..utils import BILL_ROLES, audit, bill_totals, patient_brief

router = APIRouter(prefix="/admissions", tags=["IPD Admissions & Discharge"])
CLINICAL = ("reception", "doctor", "nurse")


def admission_out(db, a, user=None):
    bill = db.scalar(select(Bill).where(Bill.admission_id == a.id))
    d = a.discharge
    return {
        "id": a.id, "status": a.status, "admission_at": a.admission_at, "reason": a.reason,
        "department": a.department, "patient": patient_brief(a.patient),
        "doctor": {"id": a.doctor.id, "name": a.doctor.name},
        "bed": {"id": a.bed.id, "ward_name": a.bed.ward_name, "bed_number": a.bed.bed_number,
                "bed_type": a.bed.bed_type, "daily_rate": a.bed.daily_rate} if a.bed else None,
        "bill_id": bill.id if bill else None,
        "bill_summary": bill_totals(bill) if bill else None,
        "discharge": {"discharge_at": d.discharge_at, "diagnosis": d.diagnosis, "summary": d.summary,
                      "advice": d.advice, "follow_up": d.follow_up, "final_status": d.final_status,
                      "override_reason": d.override_reason, "override_balance": d.override_balance} if d else None,
    }


def _take_bed(db, bed_id):
    bed = db.scalar(select(Bed).where(Bed.id == bed_id).with_for_update())
    if not bed:
        raise HTTPException(404, "Bed not found")
    if bed.status != "Available":
        raise HTTPException(409, f"Bed {bed.ward_name}/{bed.bed_number} is {bed.status} and cannot be allocated")
    bed.status = "Occupied"
    return bed


@router.get("")
def list_admissions(status: str | None = None, q: str = "", db: Session = Depends(get_db),
                    user=Depends(current_user)):
    stmt = select(Admission).join(Patient).order_by(Admission.id.desc())
    if status:
        stmt = stmt.where(Admission.status == status)
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Patient.name.ilike(like), Patient.uhid.ilike(like)))
    return [admission_out(db, a) for a in db.scalars(stmt.limit(300))]


@router.post("", status_code=201)
def admit(data: AdmissionIn, db: Session = Depends(get_db), user=Depends(require_roles(*CLINICAL))):
    patient, doc = db.get(Patient, data.patient_id), db.get(Doctor, data.doctor_id)
    if not patient:
        raise HTTPException(404, "Patient not found")
    if not doc or not doc.active:
        raise HTTPException(404, "Doctor not found")
    if db.scalar(select(Admission.id).where(Admission.patient_id == patient.id, Admission.status == "Admitted")):
        raise HTTPException(409, "This patient is already admitted")
    bed = _take_bed(db, data.bed_id) if data.bed_id else None
    a = Admission(patient_id=patient.id, doctor_id=doc.id, department=doc.department, reason=data.reason,
                  admission_at=data.admission_at or now(), bed_id=bed.id if bed else None)
    db.add(a)
    try:
        db.flush()
        db.add(Bill(patient_id=patient.id, admission_id=a.id, tax_percent=DEFAULT_TAX_PERCENT))
        audit(db, user, "ADMITTED", f"{patient.uhid} admission {a.id}" + (f" bed {bed.ward_name}/{bed.bed_number}" if bed else ""))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Bed or patient is already part of an active admission")
    return admission_out(db, a)


@router.get("/{aid}")
def get_admission(aid: int, db: Session = Depends(get_db), user=Depends(current_user)):
    a = db.get(Admission, aid)
    if not a:
        raise HTTPException(404, "Admission not found")
    return admission_out(db, a)


@router.post("/{aid}/allocate-bed")
def allocate_bed(aid: int, data: AllocateIn, db: Session = Depends(get_db),
                 user=Depends(require_roles(*CLINICAL))):
    a = db.get(Admission, aid)
    if not a:
        raise HTTPException(404, "Admission not found")
    if a.status != "Admitted":
        raise HTTPException(409, "Only active admissions can be allocated a bed")
    if a.bed_id == data.bed_id:
        raise HTTPException(400, "Patient is already in this bed")
    old = a.bed
    new = _take_bed(db, data.bed_id)
    if old:
        old.status = "Cleaning"
    a.bed_id = new.id
    audit(db, user, "BED_ALLOCATED", f"admission {a.id} -> {new.ward_name}/{new.bed_number}")
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That bed was just taken by another admission")
    return admission_out(db, a)


@router.post("/{aid}/room-charge")
def add_room_charge(aid: int, db: Session = Depends(get_db), user=Depends(require_roles("billing", "nurse", "reception"))):
    """Adds/refreshes the generated bed line: whole days stayed (min 1) x bed daily rate."""
    a = db.get(Admission, aid)
    if not a:
        raise HTTPException(404, "Admission not found")
    if a.status != "Admitted":
        raise HTTPException(409, "Admission is closed; its bill can no longer change")
    if not a.bed:
        raise HTTPException(400, "Allocate a bed before adding room charges")
    bill = db.scalar(select(Bill).where(Bill.admission_id == a.id))
    days = max(1, math.ceil((now() - a.admission_at).total_seconds() / 86400))
    desc = f"Bed {a.bed.ward_name}/{a.bed.bed_number} ({a.bed.bed_type}) x {days} day(s)"
    line = next((i for i in bill.items if i.auto_key == "room"), None)
    if line:
        line.quantity, line.unit_price, line.description = days, a.bed.daily_rate, desc
    else:
        bill.items.append(BillItem(category="Room/Bed", description=desc, quantity=days,
                                   unit_price=a.bed.daily_rate, auto_key="room"))
    db.commit()
    return admission_out(db, a)


@router.post("/{aid}/discharge")
def discharge(aid: int, data: DischargeIn, db: Session = Depends(get_db), user=Depends(require_roles("doctor"))):
    a = db.get(Admission, aid)
    if not a:
        raise HTTPException(404, "Admission not found")
    if a.status != "Admitted":
        raise HTTPException(409, "This admission is already discharged")
    bill = db.scalar(select(Bill).where(Bill.admission_id == a.id))
    balance = bill_totals(bill)["balance"] if bill else 0
    at = data.discharge_at or now()
    if at < a.admission_at:
        raise HTTPException(400, "Discharge time cannot be before the admission time")

    final_status, reason = "Cleared", None
    if balance > 0.009:
        if not data.override:
            raise HTTPException(409, f"Outstanding balance of {balance:.2f}. Settle the bill before discharge, "
                                     "or ask an Admin to discharge with a documented override.")
        if user.role != "admin":
            raise HTTPException(403, "Only an Admin can override outstanding dues")
        reason = (data.override_reason or "").strip()
        if len(reason) < 5:
            raise HTTPException(400, "A reason (at least 5 characters) is required for an Admin override")
        final_status = "Admin override"
        audit(db, user, "DISCHARGE_OVERRIDE", f"admission {a.id}, unpaid {balance:.2f}, reason: {reason}")

    db.add(Discharge(admission_id=a.id, discharge_at=at, diagnosis=data.diagnosis, summary=data.summary,
                     advice=data.advice, follow_up=data.follow_up, final_status=final_status,
                     override_reason=reason, override_balance=balance if reason else None, discharged_by=user.id))
    a.status = "Discharged"
    if a.bed:
        a.bed.status = "Available"
    audit(db, user, "DISCHARGED", f"admission {a.id} ({final_status})")
    db.commit()
    return admission_out(db, a)
