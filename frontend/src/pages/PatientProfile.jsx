import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, useFetch } from "../api";
import { useAuth } from "../auth";
import { Badge, Empty, ErrorBox, PageHead, Spinner } from "../components/ui";
import { fmtDate, fmtDateTime, money } from "../lib";
import { PatientForm } from "./Patients";

export default function PatientProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const [edit, setEdit] = useState(false);
  const { data, loading, error, reload } = useFetch(() => api(`/patients/${id}/profile`), [id]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const { patient: p, appointments, admissions, bills, discharges } = data;
  const canWrite = ["admin", "reception"].includes(user.role);
  const showBills = ["admin", "billing", "reception"].includes(user.role);

  return (
    <>
      <PageHead title={p.name} sub={`${p.uhid} · ${p.age_display ?? "—"} yrs · ${p.gender}`}>
        {canWrite && <button className="btn" onClick={() => setEdit(true)}>Edit details</button>}
        {canWrite && <Link className="btn primary" to={`/appointments?book=${p.id}`}>Book appointment</Link>}
      </PageHead>
      <div className="card">
        <div className="kv">
          <div><span>Phone</span><b>{p.phone}</b></div>
          <div><span>Date of birth</span><b>{fmtDate(p.dob)}</b></div>
          <div><span>Address</span><b>{p.address}</b></div>
          <div><span>Emergency contact</span><b>{p.emergency_name} · {p.emergency_phone}</b></div>
          <div><span>Registered</span><b>{fmtDate(p.created_at)}</b></div>
        </div>
      </div>

      <div className="card">
        <h2>Appointments</h2>
        {appointments.length === 0 ? <Empty title="No appointments" /> : (
          <div className="tablewrap" style={{ border: 0 }}><table>
            <thead><tr><th>Date</th><th>Time</th><th>Doctor</th><th>Department</th><th>Status</th><th></th></tr></thead>
            <tbody>{appointments.map((a) => (
              <tr key={a.id}><td>{fmtDate(a.date)}</td><td>{a.slot}</td><td>{a.doctor.name}</td><td>{a.department}</td><td><Badge value={a.status} /></td>
                <td>{a.has_consultation && ["doctor", "nurse", "admin"].includes(user.role) && <Link className="btn sm" to={`/appointments/${a.id}/consult`}>View consultation</Link>}</td></tr>
            ))}</tbody></table></div>
        )}
      </div>

      <div className="card">
        <h2>Admissions</h2>
        {admissions.length === 0 ? <Empty title="Never admitted" /> : (
          <div className="tablewrap" style={{ border: 0 }}><table>
            <thead><tr><th>Admitted</th><th>Reason</th><th>Doctor</th><th>Bed</th><th>Status</th><th></th></tr></thead>
            <tbody>{admissions.map((a) => (
              <tr key={a.id}><td>{fmtDateTime(a.admission_at)}</td><td className="wrap">{a.reason}</td><td>{a.doctor}</td><td>{a.bed || "—"}</td>
                <td><Badge value={a.status} /></td><td><Link className="btn sm" to={`/admissions/${a.id}`}>Open</Link></td></tr>
            ))}</tbody></table></div>
        )}
      </div>

      {showBills && (
        <div className="card">
          <h2>Billing</h2>
          {bills.length === 0 ? <Empty title="No bills" /> : (
            <div className="tablewrap" style={{ border: 0 }}><table>
              <thead><tr><th>Bill</th><th>Created</th><th className="num">Total</th><th className="num">Paid</th><th className="num">Balance</th><th>Status</th><th></th></tr></thead>
              <tbody>{bills.map((b) => (
                <tr key={b.id}><td>#{b.id}{b.admission_id ? " (IPD)" : " (OPD)"}</td><td>{fmtDate(b.created_at)}</td>
                  <td className="num">{money(b.total)}</td><td className="num">{money(b.paid)}</td><td className="num">{money(b.balance)}</td>
                  <td><Badge value={b.payment_status} /></td>
                  <td><Link className="btn sm" to={`/billing/${b.id}`}>Open</Link></td></tr>
              ))}</tbody></table></div>
          )}
        </div>
      )}

      <div className="card">
        <h2>Discharge history</h2>
        {discharges.length === 0 ? <Empty title="No discharges" /> : (
          <div className="tablewrap" style={{ border: 0 }}><table>
            <thead><tr><th>Discharged</th><th>Diagnosis</th><th>Billing</th><th></th></tr></thead>
            <tbody>{discharges.map((d) => (
              <tr key={d.admission_id}><td>{fmtDateTime(d.discharge_at)}</td><td className="wrap">{d.diagnosis}</td><td><Badge value={d.final_status} /></td>
                <td><Link className="btn sm" to={`/admissions/${d.admission_id}`}>View summary</Link></td></tr>
            ))}</tbody></table></div>
        )}
      </div>
      {edit && <PatientForm patient={p} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />}
    </>
  );
}
