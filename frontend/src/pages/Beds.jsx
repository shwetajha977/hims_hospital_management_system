import { useState } from "react";
import { Link } from "react-router-dom";
import { api, useFetch } from "../api";
import { useAuth } from "../auth";
import { Empty, ErrorBox, Field, Modal, PageHead, Spinner, useUI } from "../components/ui";
import { money } from "../lib";

const STATUSES = ["Available", "Occupied", "Cleaning", "Maintenance"];

function AddBed({ onClose, onSaved }) {
  const { toast } = useUI();
  const [f, setF] = useState({ ward_name: "", bed_number: "", bed_type: "General", daily_rate: 1500 });
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (ev) => {
    ev.preventDefault();
    if (f.ward_name.trim().length < 2 || !f.bed_number.trim()) { setErr("Enter a ward name and a bed number."); return; }
    try { await api("/beds", { method: "POST", body: { ...f, daily_rate: Number(f.daily_rate) } }); toast("Bed added"); onSaved(); }
    catch (e) { setErr(e.message); }
  };
  return (
    <Modal title="Add bed" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {err && <div className="alert err" role="alert">{err}</div>}
        <div className="row">
          <Field label="Ward / room"><input value={f.ward_name} onChange={set("ward_name")} /></Field>
          <Field label="Bed number"><input value={f.bed_number} onChange={set("bed_number")} /></Field>
          <Field label="Type"><select value={f.bed_type} onChange={set("bed_type")}>{["General", "Semi-Private", "Private", "ICU"].map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Daily rate (₹)"><input type="number" min="0" value={f.daily_rate} onChange={set("daily_rate")} /></Field>
        </div>
        <div className="modal-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary">Add bed</button></div>
      </form>
    </Modal>
  );
}

export default function Beds() {
  const { user } = useAuth();
  const { toast } = useUI();
  const [status, setStatus] = useState("");
  const [adding, setAdding] = useState(false);
  const { data, loading, error, reload } = useFetch(() => api("/beds", { params: { status } }), [status]);
  const canStatus = ["admin", "nurse"].includes(user.role);

  const change = async (b, s) => {
    try { await api(`/beds/${b.id}/status`, { method: "PATCH", body: { status: s } }); toast(`${b.bed_number} set to ${s}`); reload(); }
    catch (e) { toast(e.message, "err"); }
  };
  const wards = data ? Object.entries(data.reduce((m, b) => ((m[b.ward_name] = m[b.ward_name] || []).push(b), m), {})) : [];

  return (
    <>
      <PageHead title="Beds & wards" sub="Live bed board">
        {user.role === "admin" && <button className="btn primary" onClick={() => setAdding(true)}>Add bed</button>}
      </PageHead>
      <div className="legend" aria-label="Legend">
        <span style={{ "--c": "#8fd8c9" }}>Available</span><span style={{ "--c": "#9db8e6" }}>Occupied</span>
        <span style={{ "--c": "#efc77a" }}>Cleaning</span><span style={{ "--c": "#c5cfce" }}>Maintenance</span>
      </div>
      <div className="toolbar">
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All beds</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data && loading && <Spinner />}
      {data && wards.length === 0 && <Empty title="No beds match" hint="Try a different status filter." />}
      {wards.map(([ward, beds]) => (
        <section className="ward" key={ward}>
          <h3>{ward}<small className="muted">{beds[0].bed_type} · {money(beds[0].daily_rate)} per day</small></h3>
          <div className="beds">{beds.map((b) => (
            <div key={b.id} className={`bed s-${b.status.toLowerCase()}`}>
              <b>{b.bed_number}</b>
              <small>{b.status}</small>
              {b.occupant && <small><Link to={`/admissions/${b.occupant.admission_id}`}>{b.occupant.patient}</Link></small>}
              {canStatus && b.status !== "Occupied" && (
                <select aria-label={`Set status of ${b.bed_number}`} value={b.status} onChange={(e) => change(b, e.target.value)}>
                  {["Available", "Cleaning", "Maintenance"].map((s) => <option key={s}>{s}</option>)}
                </select>
              )}
            </div>
          ))}</div>
        </section>
      ))}
      {adding && <AddBed onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />}
    </>
  );
}
