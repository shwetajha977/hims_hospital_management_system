"""End-to-end test of the 8-step workflow from the assignment, plus the key safety rules."""
import os
import tempfile

os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/test.db"
os.environ["SEED_DEMO"] = "true"

from datetime import timedelta  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.clock import today  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def login(client, role):
    creds = {"admin": ("admin@hims-demo.com", "Admin@123"), "reception": ("reception@hims-demo.com", "Reception@123"),
             "doctor": ("doctor@hims-demo.com", "Doctor@123"), "nurse": ("nurse@hims-demo.com", "Nurse@123"),
             "billing": ("billing@hims-demo.com", "Billing@123")}[role]
    r = client.post("/api/auth/login", json={"email": creds[0], "password": creds[1]})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


PATIENT = {"name": "Test Patient", "age": 40, "gender": "Male", "phone": "9000000001", "address": "1 Test Street",
           "emergency_name": "Test Contact", "emergency_phone": "9000000002"}


def next_weekday():
    d = today() + timedelta(days=1)
    while d.weekday() > 4:
        d += timedelta(days=1)
    return d


def test_auth_rules(client):
    assert client.post("/api/auth/login", json={"email": "admin@hims-demo.com", "password": "bad"}).status_code == 401
    assert client.get("/api/patients").status_code == 401
    # backend role enforcement (not just hidden buttons)
    assert client.post("/api/patients", json=PATIENT, headers=login(client, "billing")).status_code == 403
    assert client.post("/api/beds", json={"ward_name": "X", "bed_number": "1"}, headers=login(client, "nurse")).status_code == 403


def test_full_workflow(client):
    rec, doc, bill, nurse, admin = (login(client, r) for r in ("reception", "doctor", "billing", "nurse", "admin"))

    # 1. register patient -> unique UHID
    p1 = client.post("/api/patients", json=PATIENT, headers=rec).json()
    p2 = client.post("/api/patients", json={**PATIENT, "name": "Second Patient"}, headers=rec).json()
    assert p1["uhid"].startswith("UHID") and p1["uhid"] != p2["uhid"]
    assert client.post("/api/patients", json={**PATIENT, "phone": "12"}, headers=rec).status_code == 422

    # 2. book appointment; duplicate slot blocked
    doctors = client.get("/api/doctors", headers=rec).json()
    dr = next(d for d in doctors if d["name"] == "Dr. Arjun Mehta")
    body = {"patient_id": p1["id"], "doctor_id": dr["id"], "date": next_weekday().isoformat(), "slot": "10:00", "reason": "Fever"}
    a = client.post("/api/appointments", json=body, headers=rec)
    assert a.status_code == 201, a.text
    assert client.post("/api/appointments", json={**body, "patient_id": p2["id"]}, headers=rec).status_code == 409
    assert client.post("/api/appointments", json={**body, "slot": "03:00"}, headers=rec).status_code == 400
    aid = a.json()["id"]
    assert client.patch(f"/api/appointments/{aid}/status", json={"status": "Checked-in"}, headers=rec).status_code == 200

    # 3. consultation -> completed
    c = client.post(f"/api/appointments/{aid}/consultation", headers=doc,
                    json={"diagnosis": "Viral fever", "symptoms": "fever", "prescription": [{"drug": "Paracetamol", "dose": "500mg"}]})
    assert c.status_code == 200 and c.json()["status"] == "Completed"
    assert client.post(f"/api/appointments/{aid}/consultation", json={"diagnosis": "x1"}, headers=rec).status_code == 403

    # 4/5. admit with bed; bed occupied and cannot be reused
    beds = client.get("/api/beds?status=Available", headers=rec).json()
    bed = beds[0]
    adm = client.post("/api/admissions", headers=rec, json={"patient_id": p1["id"], "doctor_id": dr["id"], "reason": "Observation", "bed_id": bed["id"]})
    assert adm.status_code == 201, adm.text
    adm = adm.json()
    assert next(b for b in client.get("/api/beds", headers=rec).json() if b["id"] == bed["id"])["status"] == "Occupied"
    dup = client.post("/api/admissions", headers=rec, json={"patient_id": p2["id"], "doctor_id": dr["id"], "reason": "Observation", "bed_id": bed["id"]})
    assert dup.status_code == 409
    assert client.post("/api/admissions", headers=rec, json={"patient_id": p1["id"], "doctor_id": dr["id"], "reason": "again"}).status_code == 409
    assert client.patch(f"/api/beds/{bed['id']}/status", json={"status": "Maintenance"}, headers=nurse).status_code == 409

    # 6. bill lines + exact totals
    assert client.post(f"/api/admissions/{adm['id']}/room-charge", headers=bill).status_code == 200
    bid = adm["bill_id"]
    r = client.post(f"/api/billing/bills/{bid}/items", headers=bill,
                    json={"category": "Lab", "description": "CBC", "quantity": 2, "unit_price": 350})
    assert r.status_code == 201
    r = client.patch(f"/api/billing/bills/{bid}", json={"discount": 100, "tax_percent": 5}, headers=bill).json()
    room = bed["daily_rate"]
    subtotal = room + 700
    assert r["subtotal"] == subtotal and r["tax"] == round((subtotal - 100) * 0.05, 2)
    assert r["total"] == round((subtotal - 100) * 1.05, 2) and r["balance"] == r["total"] and r["payment_status"] == "Unpaid"

    # 7. discharge blocked with dues; partial payment keeps it blocked; override needs admin + reason
    dis = {"diagnosis": "Recovered", "summary": "Stable at discharge", "advice": "Rest", "follow_up": "After 7 days"}
    blocked = client.post(f"/api/admissions/{adm['id']}/discharge", json=dis, headers=doc)
    assert blocked.status_code == 409
    part = client.post(f"/api/billing/bills/{bid}/payments", json={"amount": 500, "mode": "Cash"}, headers=bill).json()
    assert part["payment_status"] == "Partially Paid"
    assert client.post(f"/api/billing/bills/{bid}/payments", json={"amount": 10**7, "mode": "Cash"}, headers=bill).status_code == 400
    assert client.post(f"/api/admissions/{adm['id']}/discharge", json={**dis, "override": True, "override_reason": "x"}, headers=doc).status_code == 403
    full = client.post(f"/api/billing/bills/{bid}/payments", json={"amount": part["balance"], "mode": "UPI", "reference": "TXN1"}, headers=bill).json()
    assert full["payment_status"] == "Paid" and full["balance"] == 0

    # 8. discharge -> admission discharged, bed Available
    ok = client.post(f"/api/admissions/{adm['id']}/discharge", json=dis, headers=doc)
    assert ok.status_code == 200 and ok.json()["status"] == "Discharged"
    assert next(b for b in client.get("/api/beds", headers=rec).json() if b["id"] == bed["id"])["status"] == "Available"
    assert client.post(f"/api/billing/bills/{bid}/items", headers=bill,
                       json={"category": "Other", "description": "late item", "unit_price": 1}).status_code == 409

    # profile shows history
    prof = client.get(f"/api/patients/{p1['id']}/profile", headers=rec).json()
    assert prof["appointments"] and prof["admissions"][0]["status"] == "Discharged" and prof["bills"] and prof["discharges"]

    dash = client.get("/api/dashboard", headers=admin).json()
    assert dash["total_patients"] >= 4 and dash["active_admissions"] == 0


def test_admin_override_is_audited(client):
    rec, bill, admin = login(client, "reception"), login(client, "billing"), login(client, "admin")
    p = client.post("/api/patients", json={**PATIENT, "name": "Override Patient"}, headers=rec).json()
    dr = client.get("/api/doctors", headers=rec).json()[0]
    bed = client.get("/api/beds?status=Available", headers=rec).json()[0]
    adm = client.post("/api/admissions", headers=rec, json={"patient_id": p["id"], "doctor_id": dr["id"], "reason": "Surgery", "bed_id": bed["id"]}).json()
    client.post(f"/api/admissions/{adm['id']}/room-charge", headers=bill)
    dis = {"diagnosis": "Done", "summary": "Discharged against dues", "override": True}
    assert client.post(f"/api/admissions/{adm['id']}/discharge", json=dis, headers=admin).status_code == 400  # reason missing
    r = client.post(f"/api/admissions/{adm['id']}/discharge", json={**dis, "override_reason": "Approved by management"}, headers=admin)
    assert r.status_code == 200 and r.json()["discharge"]["final_status"] == "Admin override"
    log = client.get("/api/audit", headers=admin).json()
    assert any(x["action"] == "DISCHARGE_OVERRIDE" for x in log)
    assert client.get("/api/audit", headers=rec).status_code == 403
