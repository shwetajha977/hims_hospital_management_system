from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import current_user, doctor_id_for, require_roles
from ..models import User
from ..schemas import LoginIn, UserCreate
from ..security import create_token, hash_password, verify_password
from ..utils import audit

router = APIRouter(tags=["Auth & Users"])


def user_out(db, u):
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role, "active": u.active,
            "doctor_id": doctor_id_for(db, u)}


@router.post("/auth/login")
def login(data: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if not user or not user.active or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Invalid email or password")
    return {"access_token": create_token(user), "token_type": "bearer", "user": user_out(db, user)}


@router.get("/auth/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return user_out(db, user)


@router.get("/users")
def list_users(db: Session = Depends(get_db), user: User = Depends(require_roles())):
    return [user_out(db, u) for u in db.scalars(select(User).order_by(User.id))]


@router.post("/users", status_code=201)
def create_user(data: UserCreate, db: Session = Depends(get_db), admin: User = Depends(require_roles())):
    u = User(name=data.name.strip(), email=data.email.lower(), password_hash=hash_password(data.password),
             role=data.role)
    db.add(u)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "A user with this email already exists")
    audit(db, admin, "USER_CREATED", f"{u.email} ({u.role})")
    db.commit()
    return user_out(db, u)


@router.patch("/users/{uid}/active")
def toggle_user(uid: int, db: Session = Depends(get_db), admin: User = Depends(require_roles())):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "User not found")
    if u.id == admin.id:
        raise HTTPException(400, "You cannot deactivate your own account")
    u.active = not u.active
    audit(db, admin, "USER_TOGGLED", f"{u.email} active={u.active}")
    db.commit()
    return user_out(db, u)
