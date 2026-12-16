import re
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from .clock import today
from .utils import DAYS

Role = Literal["admin", "reception", "doctor", "nurse", "billing"]
PHONE_RE = re.compile(r"^\+?\d{10,15}$")
TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: Role


class PatientIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    dob: date | None = None
    age: int | None = Field(None, ge=0, le=130)
    gender: Literal["Male", "Female", "Other"]
    phone: str
    address: str = Field(min_length=3, max_length=300)
    emergency_name: str = Field(min_length=2, max_length=120)
    emergency_phone: str

    @field_validator("phone", "emergency_phone")
    @classmethod
    def phone_ok(cls, v: str) -> str:
        v = re.sub(r"[\s\-()]", "", v)
        if not PHONE_RE.match(v):
            raise ValueError("must be a valid phone number (10-15 digits)")
        return v

    @field_validator("name", "emergency_name", "address")
    @classmethod
    def strip(cls, v: str) -> str:
        return v.strip()

    @model_validator(mode="after")
    def dob_or_age(self):
        if self.dob is None and self.age is None:
            raise ValueError("provide date of birth or age")
        if self.dob and self.dob > today():
            raise ValueError("date of birth cannot be in the future")
        return self


class DoctorIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    department: str = Field(min_length=2, max_length=80)
    speciality: str = Field(min_length=2, max_length=120)
    available_days: str = "Mon,Tue,Wed,Thu,Fri"
    start_time: str = "09:00"
    end_time: str = "17:00"
    consultation_fee: float = Field(500, ge=0, le=100000)
    active: bool = True

    @field_validator("available_days")
    @classmethod
    def days_ok(cls, v: str) -> str:
        days = [d.strip() for d in v.split(",") if d.strip()]
        if not days or any(d not in DAYS for d in days):
            raise ValueError("available_days must be a comma list of Mon..Sun")
        return ",".join(days)

    @model_validator(mode="after")
    def times_ok(self):
        if not (TIME_RE.match(self.start_time) and TIME_RE.match(self.end_time)):
            raise ValueError("times must be HH:MM")
        if self.start_time >= self.end_time:
            raise ValueError("end_time must be after start_time")
        return self


class AppointmentIn(BaseModel):
    patient_id: int
    doctor_id: int
    date: date
    slot: str
    reason: str | None = Field(None, max_length=300)

    @field_validator("slot")
    @classmethod
    def slot_ok(cls, v):
        if not TIME_RE.match(v):
            raise ValueError("slot must be HH:MM")
        return v


class StatusIn(BaseModel):
    status: Literal["Booked", "Confirmed", "Checked-in", "Completed", "Cancelled"]


class RxItem(BaseModel):
    drug: str = Field(min_length=1, max_length=120)
    dose: str = Field("", max_length=60)
    frequency: str = Field("", max_length=60)
    duration: str = Field("", max_length=60)


class ConsultationIn(BaseModel):
    symptoms: str | None = Field(None, max_length=2000)
    diagnosis: str = Field(min_length=2, max_length=2000)
    notes: str | None = Field(None, max_length=4000)
    advice: str | None = Field(None, max_length=2000)
    prescription: list[RxItem] = []


class BedIn(BaseModel):
    ward_name: str = Field(min_length=2, max_length=80)
    bed_number: str = Field(min_length=1, max_length=20)
    bed_type: Literal["General", "Semi-Private", "Private", "ICU"] = "General"
    daily_rate: float = Field(1500, ge=0, le=1000000)


class BedStatusIn(BaseModel):
    status: Literal["Available", "Cleaning", "Maintenance"]


class AdmissionIn(BaseModel):
    patient_id: int
    doctor_id: int
    reason: str = Field(min_length=3, max_length=300)
    admission_at: datetime | None = None
    bed_id: int | None = None


class AllocateIn(BaseModel):
    bed_id: int


class DischargeIn(BaseModel):
    discharge_at: datetime | None = None
    diagnosis: str = Field(min_length=2, max_length=2000)
    summary: str = Field(min_length=5, max_length=4000)
    advice: str | None = Field(None, max_length=2000)
    follow_up: str | None = Field(None, max_length=300)
    override: bool = False
    override_reason: str | None = Field(None, max_length=300)


class BillCreate(BaseModel):
    patient_id: int
    admission_id: int | None = None


class BillItemIn(BaseModel):
    category: Literal["Consultation", "Room/Bed", "Procedure", "Lab", "Pharmacy", "Other"]
    description: str = Field(min_length=2, max_length=200)
    quantity: float = Field(1, gt=0, le=1000)
    unit_price: float = Field(ge=0, le=10_000_000)


class BillPatch(BaseModel):
    discount: float | None = Field(None, ge=0, le=100_000_000)
    tax_percent: float | None = Field(None, ge=0, le=100)


class PaymentIn(BaseModel):
    amount: float = Field(gt=0, le=100_000_000)
    mode: Literal["Cash", "Card", "UPI", "Insurance", "Bank Transfer"]
    reference: str | None = Field(None, max_length=80)


class RateIn(BaseModel):
    category: Literal["Consultation", "Room/Bed", "Procedure", "Lab", "Pharmacy", "Other"]
    name: str = Field(min_length=2, max_length=120)
    price: float = Field(ge=0, le=10_000_000)
