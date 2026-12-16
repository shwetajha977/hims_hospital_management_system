import datetime as dt

from sqlalchemy import (Boolean, Date, DateTime, Float, ForeignKey, Index, Integer,
                        String, Text, UniqueConstraint, text)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .clock import now
from .database import Base


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(100))
    role: Mapped[str] = mapped_column(String(20))  # admin|reception|doctor|nurse|billing
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)


class Patient(Base):
    __tablename__ = "patients"
    id: Mapped[int] = mapped_column(primary_key=True)
    uhid: Mapped[str] = mapped_column(String(30), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120), index=True)
    dob: Mapped[dt.date | None] = mapped_column(Date, nullable=True)
    age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    gender: Mapped[str] = mapped_column(String(10))
    phone: Mapped[str] = mapped_column(String(20), index=True)
    address: Mapped[str] = mapped_column(String(300))
    emergency_name: Mapped[str] = mapped_column(String(120))
    emergency_phone: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)


class Doctor(Base):
    __tablename__ = "doctors"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    department: Mapped[str] = mapped_column(String(80), index=True)
    speciality: Mapped[str] = mapped_column(String(120))
    available_days: Mapped[str] = mapped_column(String(40), default="Mon,Tue,Wed,Thu,Fri")
    start_time: Mapped[str] = mapped_column(String(5), default="09:00")
    end_time: Mapped[str] = mapped_column(String(5), default="17:00")
    consultation_fee: Mapped[float] = mapped_column(Float, default=500)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)


class Appointment(Base):
    __tablename__ = "appointments"
    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id"), index=True)
    doctor_id: Mapped[int] = mapped_column(ForeignKey("doctors.id"), index=True)
    department: Mapped[str] = mapped_column(String(80))
    date: Mapped[dt.date] = mapped_column(Date, index=True)
    slot: Mapped[str] = mapped_column(String(5))
    status: Mapped[str] = mapped_column(String(20), default="Booked", index=True)
    reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    patient = relationship("Patient")
    doctor = relationship("Doctor")
    consultation = relationship("Consultation", uselist=False, back_populates="appointment")
    # DB-level guard against double booking a doctor/slot (cancelled bookings free the slot)
    __table_args__ = (Index("uq_active_slot", "doctor_id", "date", "slot", unique=True,
                            sqlite_where=text("status <> 'Cancelled'"),
                            postgresql_where=text("status <> 'Cancelled'")),)


class Consultation(Base):
    __tablename__ = "consultations"
    id: Mapped[int] = mapped_column(primary_key=True)
    appointment_id: Mapped[int] = mapped_column(ForeignKey("appointments.id"), unique=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id"), index=True)
    doctor_id: Mapped[int] = mapped_column(ForeignKey("doctors.id"))
    symptoms: Mapped[str | None] = mapped_column(Text, nullable=True)
    diagnosis: Mapped[str] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    advice: Mapped[str | None] = mapped_column(Text, nullable=True)
    prescription: Mapped[str] = mapped_column(Text, default="[]")  # JSON list
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    updated_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now, onupdate=now)
    appointment = relationship("Appointment", back_populates="consultation")


class Bed(Base):
    __tablename__ = "beds"
    id: Mapped[int] = mapped_column(primary_key=True)
    ward_name: Mapped[str] = mapped_column(String(80), index=True)
    bed_number: Mapped[str] = mapped_column(String(20))
    bed_type: Mapped[str] = mapped_column(String(30), default="General")
    status: Mapped[str] = mapped_column(String(20), default="Available", index=True)
    daily_rate: Mapped[float] = mapped_column(Float, default=1500)
    __table_args__ = (UniqueConstraint("ward_name", "bed_number", name="uq_ward_bed"),)


class Admission(Base):
    __tablename__ = "admissions"
    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id"), index=True)
    doctor_id: Mapped[int] = mapped_column(ForeignKey("doctors.id"))
    bed_id: Mapped[int | None] = mapped_column(ForeignKey("beds.id"), nullable=True)
    department: Mapped[str] = mapped_column(String(80))
    reason: Mapped[str] = mapped_column(String(300))
    admission_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    status: Mapped[str] = mapped_column(String(20), default="Admitted", index=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    patient = relationship("Patient")
    doctor = relationship("Doctor")
    bed = relationship("Bed")
    discharge = relationship("Discharge", uselist=False, back_populates="admission")
    # A bed holds one active admission; a patient has one active admission.
    __table_args__ = (
        Index("uq_active_bed", "bed_id", unique=True,
              sqlite_where=text("status = 'Admitted'"), postgresql_where=text("status = 'Admitted'")),
        Index("uq_active_patient", "patient_id", unique=True,
              sqlite_where=text("status = 'Admitted'"), postgresql_where=text("status = 'Admitted'")),
    )


class Bill(Base):
    __tablename__ = "bills"
    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id"), index=True)
    admission_id: Mapped[int | None] = mapped_column(ForeignKey("admissions.id"), nullable=True, unique=True)
    discount: Mapped[float] = mapped_column(Float, default=0)
    tax_percent: Mapped[float] = mapped_column(Float, default=0)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    patient = relationship("Patient")
    admission = relationship("Admission")
    items = relationship("BillItem", cascade="all, delete-orphan", order_by="BillItem.id")
    payments = relationship("Payment", cascade="all, delete-orphan", order_by="Payment.id")


class BillItem(Base):
    __tablename__ = "bill_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    bill_id: Mapped[int] = mapped_column(ForeignKey("bills.id"), index=True)
    category: Mapped[str] = mapped_column(String(30))
    description: Mapped[str] = mapped_column(String(200))
    quantity: Mapped[float] = mapped_column(Float, default=1)
    unit_price: Mapped[float] = mapped_column(Float, default=0)
    auto_key: Mapped[str | None] = mapped_column(String(20), nullable=True)  # "room" for the generated bed line


class Payment(Base):
    __tablename__ = "payments"
    id: Mapped[int] = mapped_column(primary_key=True)
    bill_id: Mapped[int] = mapped_column(ForeignKey("bills.id"), index=True)
    amount: Mapped[float] = mapped_column(Float)
    mode: Mapped[str] = mapped_column(String(20))
    reference: Mapped[str | None] = mapped_column(String(80), nullable=True)
    paid_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
    received_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)


class Discharge(Base):
    __tablename__ = "discharges"
    id: Mapped[int] = mapped_column(primary_key=True)
    admission_id: Mapped[int] = mapped_column(ForeignKey("admissions.id"), unique=True)
    discharge_at: Mapped[dt.datetime] = mapped_column(DateTime)
    diagnosis: Mapped[str] = mapped_column(Text)
    summary: Mapped[str] = mapped_column(Text)
    advice: Mapped[str | None] = mapped_column(Text, nullable=True)
    follow_up: Mapped[str | None] = mapped_column(String(300), nullable=True)
    final_status: Mapped[str] = mapped_column(String(30), default="Cleared")  # Cleared | Admin override
    override_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    override_balance: Mapped[float | None] = mapped_column(Float, nullable=True)
    discharged_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    admission = relationship("Admission", back_populates="discharge")


class Rate(Base):
    """Configurable sample rate card used to quick-fill bill lines."""
    __tablename__ = "rates"
    id: Mapped[int] = mapped_column(primary_key=True)
    category: Mapped[str] = mapped_column(String(30))
    name: Mapped[str] = mapped_column(String(120))
    price: Mapped[float] = mapped_column(Float)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    user_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    action: Mapped[str] = mapped_column(String(60), index=True)
    detail: Mapped[str] = mapped_column(String(500))
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=now)
