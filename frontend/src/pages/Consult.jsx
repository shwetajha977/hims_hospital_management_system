import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, useFetch } from "../api";
import { useAuth } from "../auth";
import { Badge, ErrorBox, Field, PageHead, Spinner, useUI } from "../components/ui";
import { fmtDate } from "../lib";

const emptyRx = { drug: "", dose: "", frequency: "", duration: "" };

export default function Consult() {
  const { id } = useParams();
  const { user } = useAuth();
  const { toast, confirm } = useUI();
  const { data: a, loading, error, reload } = useFetch(() => api(`/appointments/${id}`), [id]);
  const [f, setF] = useState({ symptoms: "", diagnosis: "", notes: "", advice: "" });
  const [rx, setRx] = useState([]);
  const [errs, setErrs] = useState({});
  const [serverErr, setServerErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (a?.consultation) {
      const c = a.consultation;
      setF({ symptoms: c.symptoms || "", diagnosis: c.diagnosis || "", notes: c.notes || "", advice: c.advice || "" });
      setRx(c.prescription || []);
    }
  }, [a]);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!a) return <Spinner />;
  const canWrite = ["doctor", "admin"].includes(user.role) && a.status !== "Cancelled";
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setRxField = (i, k, v) => setRx(rx.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  const save = async (ev) => {
    ev.preventDefault();
    setServerErr("");
    if (f.diagnosis.trim().length < 2) { setErrs({ diagnosis: "Enter a diagnosis." }); return; }
    setErrs({});
    const ok = await confirm({ title: "Save and complete visit?", message: "This saves the consultation and marks the appointment as Completed.", confirmText: "Save and complete" });
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/appointments/${id}/consultation`, { method: "POST", body: { ...f, prescription: rx.filter((r) => r.drug.trim()) } });
      toast("Consultation saved · visit completed");
      reload();
    } catch (err) { setServerErr(err.message); }
    finally { setBusy(false); }
  };

  return (
    <>
      <PageHead title="Consultation" sub={`${a.patient.name} · ${a.patient.uhid} · ${a.patient.age ?? "—"} yrs · ${a.patient.gender}`}>
        <Link className="btn" to="/appointments">Back to appointments</Link>
        <Link className="btn" to={`/patients/${a.patient.id}`}>Patient profile</Link>
        {canWrite && <Link className="btn primary" to={`/admissions?admit=${a.patient.id}`}>Admit this patient</Link>}
      </PageHead>
      <div className="card">
        <div className="kv">
          <div><span>Doctor</span><b>{a.doctor.name}</b></div><div><span>Department</span><b>{a.department}</b></div>
          <div><span>Date and time</span><b>{fmtDate(a.date)} · {a.slot}</b></div><div><span>Status</span><Badge value={a.status} /></div>
          <div><span>Reason for visit</span><b>{a.reason || "—"}</b></div>
        </div>
      </div>
      <form className="card" onSubmit={save} noValidate>
        {serverErr && <div className="alert err" role="alert">{serverErr}</div>}
        {!canWrite && <div className="alert warn">You can view this consultation but not change it.</div>}
        <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0 }}>
          <Field label="Symptoms"><textarea value={f.symptoms} onChange={set("symptoms")} /></Field>
          <Field label="Diagnosis" error={errs.diagnosis}><textarea value={f.diagnosis} onChange={set("diagnosis")} /></Field>
          <Field label="Visit notes"><textarea value={f.notes} onChange={set("notes")} /></Field>
          <Field label="Advice to patient"><textarea value={f.advice} onChange={set("advice")} /></Field>
          <h3>Prescription</h3>
          {rx.length === 0 && <p className="muted">No medicines added.</p>}
          {rx.map((r, i) => (
            <div className="rx" key={i}>
              <input aria-label="Medicine" placeholder="Medicine" value={r.drug} onChange={(e) => setRxField(i, "drug", e.target.value)} />
              <input aria-label="Dose" placeholder="Dose" value={r.dose} onChange={(e) => setRxField(i, "dose", e.target.value)} />
              <input aria-label="Frequency" placeholder="Frequency" value={r.frequency} onChange={(e) => setRxField(i, "frequency", e.target.value)} />
              <input aria-label="Duration" placeholder="Duration" value={r.duration} onChange={(e) => setRxField(i, "duration", e.target.value)} />
              <button type="button" className="btn sm" onClick={() => setRx(rx.filter((_, j) => j !== i))}>Remove</button>
            </div>
          ))}
          <button type="button" className="btn sm" onClick={() => setRx([...rx, { ...emptyRx }])}>Add medicine</button>
        </fieldset>
        {canWrite && <div className="modal-foot"><button className="btn primary" disabled={busy}>{busy ? "Saving…" : a.consultation ? "Update and keep completed" : "Save and complete visit"}</button></div>}
        <p className="muted" style={{ fontSize: ".85rem" }}>Demo data only. Not for clinical decisions.</p>
      </form>
    </>
  );
}
