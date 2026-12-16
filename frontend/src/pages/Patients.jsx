import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, useFetch } from "../api";
import { useAuth } from "../auth";
import { Empty, ErrorBox, Field, Modal, PageHead, Spinner, useUI } from "../components/ui";
import { fmtDate } from "../lib";

const blank = { name: "", dob: "", age: "", gender: "", phone: "", address: "", emergency_name: "", emergency_phone: "" };

export function PatientForm({ patient, onSaved, onClose }) {
  const { toast } = useUI();
  const [f, setF] = useState(patient ? { ...blank, ...patient, dob: patient.dob || "", age: patient.age ?? "" } : blank);
  const [errs, setErrs] = useState({});
  const [serverErr, setServerErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const validate = () => {
    const e = {};
    if (f.name.trim().length < 2) e.name = "Enter the patient's full name.";
    if (!f.gender) e.gender = "Select a gender.";
    if (!f.dob && f.age === "") e.dob = "Enter a date of birth or an age.";
    if (f.age !== "" && (Number(f.age) < 0 || Number(f.age) > 130)) e.age = "Age must be between 0 and 130.";
    const ph = (s) => /^\+?\d{10,15}$/.test(s.replace(/[\s\-()]/g, ""));
    if (!ph(f.phone)) e.phone = "Enter a valid phone number (10–15 digits).";
    if (f.address.trim().length < 3) e.address = "Enter the address.";
    if (f.emergency_name.trim().length < 2) e.emergency_name = "Enter an emergency contact name.";
    if (!ph(f.emergency_phone)) e.emergency_phone = "Enter a valid emergency phone number.";
    return e;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    setServerErr("");
    const e = validate();
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const body = { ...f, dob: f.dob || null, age: f.age === "" ? null : Number(f.age) };
      const saved = patient
        ? await api(`/patients/${patient.id}`, { method: "PUT", body })
        : await api("/patients", { method: "POST", body });
      toast(patient ? "Patient details saved" : `Patient registered · ${saved.uhid}`);
      onSaved(saved);
    } catch (err) { setServerErr(err.message); }
    finally { setBusy(false); }
  };

  return (
    <Modal title={patient ? "Edit patient" : "Register patient"} onClose={onClose} wide>
      <form onSubmit={submit} noValidate>
        {serverErr && <div className="alert err" role="alert">{serverErr}</div>}
        <div className="row">
          <Field label="Full name" error={errs.name}><input value={f.name} onChange={set("name")} /></Field>
          <Field label="Gender" error={errs.gender}>
            <select value={f.gender} onChange={set("gender")}><option value="">Select…</option><option>Male</option><option>Female</option><option>Other</option></select>
          </Field>
          <Field label="Date of birth" error={errs.dob} hint="Or enter age instead"><input type="date" value={f.dob} onChange={set("dob")} /></Field>
          <Field label="Age (years)" error={errs.age}><input type="number" min="0" max="130" value={f.age} onChange={set("age")} /></Field>
          <Field label="Phone" error={errs.phone}><input inputMode="tel" value={f.phone} onChange={set("phone")} /></Field>
          <Field label="Address" error={errs.address}><input value={f.address} onChange={set("address")} /></Field>
          <Field label="Emergency contact name" error={errs.emergency_name}><input value={f.emergency_name} onChange={set("emergency_name")} /></Field>
          <Field label="Emergency contact phone" error={errs.emergency_phone}><input inputMode="tel" value={f.emergency_phone} onChange={set("emergency_phone")} /></Field>
        </div>
        <p className="muted" style={{ fontSize: ".85rem" }}>Use demo data only — never enter real patient information.</p>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? "Saving…" : patient ? "Save changes" : "Register patient"}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Patients() {
  const { user } = useAuth();
  const canWrite = ["admin", "reception"].includes(user.role);
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [modal, setModal] = useState(false);
  useEffect(() => { const t = setTimeout(() => setDq(q), 300); return () => clearTimeout(t); }, [q]);
  const { data, loading, error, reload } = useFetch(() => api("/patients", { params: { q: dq } }), [dq]);

  return (
    <>
      <PageHead title="Patients" sub="Register, find and update patient records">
        {canWrite && <button className="btn primary" onClick={() => setModal(true)}>Register patient</button>}
      </PageHead>
      <div className="toolbar">
        <input className="grow" type="search" placeholder="Search by name, UHID or phone" aria-label="Search patients" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data && loading && <Spinner />}
      {data && (data.length === 0 ? (
        <Empty title={dq ? "No patients match your search" : "No patients yet"} hint={canWrite ? "Register the first patient to begin." : undefined} />
      ) : (
        <div className="tablewrap">
          <table>
            <thead><tr><th>UHID</th><th>Name</th><th>Age / gender</th><th>Phone</th><th>Registered</th><th></th></tr></thead>
            <tbody>{data.map((p) => (
              <tr key={p.id}>
                <td>{p.uhid}</td><td><Link to={`/patients/${p.id}`}>{p.name}</Link></td>
                <td>{p.age_display ?? "—"} · {p.gender}</td><td>{p.phone}</td><td>{fmtDate(p.created_at)}</td>
                <td><Link className="btn sm" to={`/patients/${p.id}`}>Open profile</Link></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
      {modal && <PatientForm onClose={() => setModal(false)} onSaved={() => { setModal(false); reload(); }} />}
    </>
  );
}
