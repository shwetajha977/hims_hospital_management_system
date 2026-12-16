from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from ..clock import now
from ..config import DEFAULT_TAX_PERCENT
from ..database import get_db
from ..deps import current_user, require_roles
from ..models import Admission, Bill, BillItem, Patient, Payment, Rate
from ..schemas import BillCreate, BillItemIn, BillPatch, PaymentIn, RateIn
from ..utils import BILL_ROLES, audit, bill_out, bill_totals

router = APIRouter(prefix="/billing", tags=["Billing & Payments"])
bills_ro = Depends(require_roles(*BILL_ROLES))
bills_rw = Depends(require_roles("billing", "reception"))


def _bill(db, bid):
    b = db.get(Bill, bid)
    if not b:
        raise HTTPException(404, "Bill not found")
    return b


def _editable(b):
    if b.admission and b.admission.status != "Admitted":
        raise HTTPException(409, "The admission is discharged; its bill is closed")


@router.get("/rates")
def rates(db: Session = Depends(get_db), _=Depends(current_user)):
    return [{"id": r.id, "category": r.category, "name": r.name, "price": r.price}
            for r in db.scalars(select(Rate).order_by(Rate.category, Rate.name))]


@router.post("/rates", status_code=201)
def add_rate(data: RateIn, db: Session = Depends(get_db), _=Depends(require_roles())):
    r = Rate(**data.model_dump())
    db.add(r)
    db.commit()
    return {"id": r.id, **data.model_dump()}


@router.get("/bills")
def list_bills(status: str | None = None, due_only: bool = False, q: str = "", db: Session = Depends(get_db),
               _=bills_ro):
    stmt = (select(Bill).join(Patient).options(selectinload(Bill.items), selectinload(Bill.payments))
            .order_by(Bill.id.desc()).limit(300))
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Patient.name.ilike(like), Patient.uhid.ilike(like)))
    out = []
    for b in db.scalars(stmt):
        t = bill_totals(b)
        if (status and t["payment_status"] != status) or (due_only and t["balance"] <= 0):
            continue
        out.append({"id": b.id, "patient": {"id": b.patient.id, "name": b.patient.name, "uhid": b.patient.uhid},
                    "admission_id": b.admission_id, "created_at": b.created_at, **t})
    return out


@router.post("/bills", status_code=201)
def create_bill(data: BillCreate, db: Session = Depends(get_db), _=bills_rw):
    if not db.get(Patient, data.patient_id):
        raise HTTPException(404, "Patient not found")
    if data.admission_id:
        adm = db.get(Admission, data.admission_id)
        if not adm or adm.patient_id != data.patient_id:
            raise HTTPException(400, "Admission does not belong to this patient")
        if db.scalar(select(Bill.id).where(Bill.admission_id == adm.id)):
            raise HTTPException(409, "This admission already has a bill")
    b = Bill(patient_id=data.patient_id, admission_id=data.admission_id, tax_percent=DEFAULT_TAX_PERCENT)
    db.add(b)
    db.commit()
    return bill_out(b)


@router.get("/bills/{bid}")
def get_bill(bid: int, db: Session = Depends(get_db), _=bills_ro):
    return bill_out(_bill(db, bid))


def _guard_not_overpaid(b):
    t = bill_totals(b)
    if t["paid"] - t["total"] > 0.005:
        raise HTTPException(409, "This change would make the total lower than the amount already paid")


@router.post("/bills/{bid}/items", status_code=201)
def add_item(bid: int, data: BillItemIn, db: Session = Depends(get_db), _=bills_rw):
    b = _bill(db, bid)
    _editable(b)
    b.items.append(BillItem(**data.model_dump()))
    db.commit()
    return bill_out(b)


@router.delete("/bills/{bid}/items/{iid}")
def remove_item(bid: int, iid: int, db: Session = Depends(get_db), user=bills_rw):
    b = _bill(db, bid)
    _editable(b)
    item = next((i for i in b.items if i.id == iid), None)
    if not item:
        raise HTTPException(404, "Bill item not found")
    b.items.remove(item)
    db.flush()
    db.refresh(b)
    try:
        _guard_not_overpaid(b)
    except HTTPException:
        db.rollback()
        raise
    db.commit()
    return bill_out(b)


@router.patch("/bills/{bid}")
def patch_bill(bid: int, data: BillPatch, db: Session = Depends(get_db), user=bills_rw):
    b = _bill(db, bid)
    _editable(b)
    if data.discount is not None:
        if data.discount > bill_totals(b)["subtotal"]:
            raise HTTPException(400, "Discount cannot exceed the subtotal")
        b.discount = data.discount
    if data.tax_percent is not None:
        b.tax_percent = data.tax_percent
    db.flush()
    db.refresh(b)
    try:
        _guard_not_overpaid(b)
    except HTTPException:
        db.rollback()
        raise
    audit(db, user, "BILL_ADJUSTED", f"bill {b.id}: discount={b.discount} tax%={b.tax_percent}")
    db.commit()
    return bill_out(b)


@router.post("/bills/{bid}/payments", status_code=201)
def pay(bid: int, data: PaymentIn, db: Session = Depends(get_db), user=bills_rw):
    b = _bill(db, bid)
    balance = bill_totals(b)["balance"]
    if balance <= 0:
        raise HTTPException(409, "This bill has no outstanding balance")
    if data.amount - balance > 0.005:
        raise HTTPException(400, f"Payment exceeds the outstanding balance of {balance:.2f}")
    b.payments.append(Payment(amount=round(data.amount, 2), mode=data.mode, reference=data.reference,
                              paid_at=now(), received_by=user.id))
    db.commit()
    return bill_out(b)
