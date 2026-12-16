from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import current_user, require_roles
from ..models import Admission, Bed
from ..schemas import BedIn, BedStatusIn
from ..utils import audit, bed_out

router = APIRouter(prefix="/beds", tags=["Wards & Beds"], dependencies=[Depends(current_user)])


@router.get("")
def list_beds(status: str | None = None, ward: str | None = None, db: Session = Depends(get_db)):
    stmt = select(Bed).order_by(Bed.ward_name, Bed.bed_number)
    if status:
        stmt = stmt.where(Bed.status == status)
    if ward:
        stmt = stmt.where(Bed.ward_name == ward)
    occupants = {a.bed_id: a for a in db.scalars(select(Admission).where(Admission.status == "Admitted",
                                                                          Admission.bed_id.is_not(None)))}
    out = []
    for b in db.scalars(stmt):
        o = bed_out(b)
        adm = occupants.get(b.id)
        o["occupant"] = {"admission_id": adm.id, "patient": adm.patient.name, "uhid": adm.patient.uhid} if adm else None
        out.append(o)
    return out


@router.post("", status_code=201)
def create_bed(data: BedIn, db: Session = Depends(get_db), user=Depends(require_roles())):
    b = Bed(**data.model_dump(), status="Available")
    db.add(b)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That bed number already exists in this ward")
    return bed_out(b)


@router.patch("/{bid}/status")
def set_bed_status(bid: int, data: BedStatusIn, db: Session = Depends(get_db),
                   user=Depends(require_roles("nurse"))):
    b = db.get(Bed, bid)
    if not b:
        raise HTTPException(404, "Bed not found")
    if b.status == "Occupied":
        raise HTTPException(409, "An occupied bed is released by discharging or transferring the patient")
    b.status = data.status
    audit(db, user, "BED_STATUS", f"{b.ward_name}/{b.bed_number} -> {data.status}")
    db.commit()
    return bed_out(b)
