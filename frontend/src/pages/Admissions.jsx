import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, hospitalNow, useFetch } from "../api";
import { useAuth } from "../auth";
import { Badge, Empty, ErrorBox, Field, Modal, PageHead, PatientPicker, Spinner, useUI } from "../components/ui";
import { bedLabel, fmtDateTime, money } from "../lib";

export function BedSelect({ value, onChange, error, label = "Bed" }) {
  const { data: beds } = useFetch(() => api("/beds", { params: { status: "Available" } }), []);
  const wards = (beds || []).reduce((m, b) => ((m[b.ward_name] = m[b.ward_name] || []).push(b), m), {});
  return (
    <Field label={label} error={error} hint={beds && beds.length === 0 ? "No beds are available right now." : undefined}>
      <select value={value || ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="">{label === "Bed" ? "Select an available bed…" : "Choose a bed…"}</option>
        {Object.entries(wards).map(([w, list]) => (
          <optgroup key={w} label={`${w} · ${money(list[0].daily_rate)}/day`}>
            {list.map((b) => <option key={b.id} value={b.id}>{b.bed_number} ({b.bed_type})</option>)}
          </optgroup>
        ))}
      </select>
    </Field>
  );
}

function AdmitModal({ initialPatient, onClose }) {
  const nav = useNavigate();
  const { toast } = useUI();
  const [patientId, setPatientId] = useState(initialPatient || null);
  const [doctorId, setDoctorId] = useState("");
  const [reason, setReason] = useState("");
  const [at, setAt] = useState("");
  const [bedId, setBedId] = useState(null);
  const [errs, setErrs] = useState({});
  const [serverErr, setServerErr] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: doctors } = useFetch(() => api("/doctors"), []);
  useEffect(() => { hospitalNow().then(setAt); }, []);
  const doc = (doctors || []).find((d) => d.id === Number(doctorId));

  const submit = async (ev) => {
    ev.preventDefault();
    setServerErr("");
    const e = {};
    if (!patientId) e.patient = "Select a patient.";
    if (!doctorId) e.doctor = "Select the attending doctor.";
    if (reason.trim().length < 3) e.reason = "Enter the reason for admission.";
    if (!at) e.at = "Enter the admission date and time.";
    if (!bedId) e.bed = "Select an available bed.";
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const a = await api("/admissions", { method: "POST", body: { patient_id: patientId, doctor_id: Number(doctorId), reason, admission_at: at, bed_id: bedId } });
      toast("Patient admitted and bed allocated");
      nav(`/admissions/${a.id}`);
    } catch (err) { setServerErr(err.message); }
    finally { setBusy(false); }
  };

  return (
    <Modal title="Admit patient" onClose={onClose} wide>
      <form onSubmit={submit} noValidate>
        {serverErr && <div className="alert err" role="alert">{serverErr}</div>}
        <PatientPicker value={patientId} onChange={setPatientId} error={errs.patient} />
        <div className="row">
          <Field label="Attending doctor" error={errs.doctor}>
            <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <option value="">Select doctor…</option>
              {(doctors || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Department"><input value={doc ? doc.department : ""} readOnly placeholder="Follows the doctor" /></Field>
          <Field label="Admission date and time" error={errs.at}><input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></Field>
        </div>
        <Field label="Reason for admission" error={errs.reason}><textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field>
        <BedSelect value={bedId} onChange={setBedId} error={errs.bed} />
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? "Admitting…" : "Admit patient"}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Admissions() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState("Admitted");
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [admit, setAdmit] = useState(params.get("admit") ? Number(params.get("admit")) : false);
  useEffect(() => { const t = setTimeout(() => setDq(q), 300); return () => clearTimeout(t); }, [q]);
  const { data, loading, error, reload } = useFetch(() => api("/admissions", { params: { status, q: dq } }), [status, dq]);
  const canAdmit = ["admin", "reception", "doctor", "nurse"].includes(user.role);
  const showBal = ["admin", "reception", "billing"].includes(user.role);

  return (
    <>
      <PageHead title="Admissions" sub="Inpatients, bed allocation and discharge">
        {canAdmit && <button className="btn primary" onClick={() => setAdmit(true)}>Admit patient</button>}
      </PageHead>
      <div className="tabs" role="tablist">
        {[["Admitted", "Current inpatients"], ["Discharged", "Discharged"], ["", "All"]].map(([v, l]) => (
          <button key={l} role="tab" aria-selected={status === v} className={status === v ? "on" : ""} onClick={() => setStatus(v)}>{l}</button>
        ))}
      </div>
      <div className="toolbar">
        <input className="grow" type="search" placeholder="Search patient name or UHID" aria-label="Search admissions" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data && loading && <Spinner />}
      {data && (data.length === 0 ? <Empty title="No admissions found" hint={canAdmit ? "Use Admit patient to start an IPD admission." : undefined} /> : (
        <div className="tablewrap"><table>
          <thead><tr><th>Patient</th><th>Admitted</th><th>Doctor</th><th>Bed</th><th>Status</th>{showBal && <th className="num">Balance</th>}<th></th></tr></thead>
          <tbody>{data.map((a) => (
            <tr key={a.id}>
              <td><Link to={`/patients/${a.patient.id}`}>{a.patient.name}</Link><br /><small className="muted">{a.patient.uhid}</small></td>
              <td>{fmtDateTime(a.admission_at)}</td><td>{a.doctor.name}</td><td>{bedLabel(a.bed)}</td><td><Badge value={a.status} /></td>
              {showBal && <td className="num">{a.bill_summary ? money(a.bill_summary.balance) : "—"}</td>}
              <td><Link className="btn sm" to={`/admissions/${a.id}`}>Open</Link></td>
            </tr>
          ))}</tbody></table></div>
      ))}
      {admit !== false && <AdmitModal initialPatient={typeof admit === "number" ? admit : null}
        onClose={() => { setAdmit(false); setParams({}); }} />}
    </>
  );
}
