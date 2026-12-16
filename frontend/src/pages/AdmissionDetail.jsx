import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, hospitalNow, useFetch } from "../api";
import { useAuth } from "../auth";
import BillPanel from "../components/BillPanel";
import { Badge, ErrorBox, Field, Modal, PageHead, Spinner, useUI } from "../components/ui";
import { bedLabel, fmtDateTime, money } from "../lib";
import { BedSelect } from "./Admissions";

function AllocateModal({ admission, onClose, onDone }) {
  const { toast } = useUI();
  const [bedId, setBedId] = useState(null);
  const [err, setErr] = useState("");
  const go = async (e) => {
    e.preventDefault();
    if (!bedId) return setErr("Choose a bed.");
    try { await api(`/admissions/${admission.id}/allocate-bed`, { method: "POST", body: { bed_id: bedId } }); toast("Bed allocated"); onDone(); }
    catch (x) { setErr(x.message); }
  };
  return (
    <Modal title={admission.bed ? "Transfer to another bed" : "Allocate a bed"} onClose={onClose}>
      <form onSubmit={go} noValidate>
        {err && <div className="alert err" role="alert">{err}</div>}
        {admission.bed && <p className="muted">The current bed ({bedLabel(admission.bed)}) is set to Cleaning after the transfer.</p>}
        <BedSelect value={bedId} onChange={setBedId} label="New bed" />
        <div className="modal-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary">Allocate bed</button></div>
      </form>
    </Modal>
  );
}

function DischargeSection({ a, onDone }) {
  const { user } = useAuth();
  const { toast, confirm } = useUI();
  const [f, setF] = useState({ discharge_at: "", diagnosis: "", summary: "", advice: "", follow_up: "" });
  const [override, setOverride] = useState(false);
  const [reason, setReason] = useState("");
  const [errs, setErrs] = useState({});
  const [serverErr, setServerErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { hospitalNow().then((n) => setF((x) => ({ ...x, discharge_at: n }))); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const balance = a.bill_summary?.balance ?? 0;
  const due = balance > 0.009;
  const isAdmin = user.role === "admin";
  const canDischarge = ["admin", "doctor"].includes(user.role);

  const submit = async (ev) => {
    ev.preventDefault();
    setServerErr("");
    const e = {};
    if (f.diagnosis.trim().length < 2) e.diagnosis = "Enter the final diagnosis.";
    if (f.summary.trim().length < 5) e.summary = "Enter the discharge summary.";
    if (!f.discharge_at) e.discharge_at = "Enter the discharge date and time.";
    if (due && override && reason.trim().length < 5) e.reason = "Give a reason of at least 5 characters.";
    setErrs(e);
    if (Object.keys(e).length) return;
    const ok = await confirm({
      title: due ? "Discharge with an Admin override?" : "Finalise discharge?",
      message: due
        ? `${money(balance)} is still unpaid. This will be recorded in the audit log with your reason. The bed will be released.`
        : "The patient will be marked Discharged and the bed will be released. This cannot be undone.",
      confirmText: "Discharge patient", danger: due,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/admissions/${a.id}/discharge`, { method: "POST", body: { ...f, advice: f.advice || null, follow_up: f.follow_up || null, override: due && override, override_reason: due && override ? reason : null } });
      toast("Patient discharged · bed released");
      onDone();
    } catch (err) { setServerErr(err.message); }
    finally { setBusy(false); }
  };

  return (
    <form className="card" onSubmit={submit} noValidate>
      <h2>Discharge</h2>
      {serverErr && <div className="alert err" role="alert">{serverErr}</div>}
      <div className={`alert ${due ? "warn" : "ok"}`}>
        <span>Final bill: <b>{money(a.bill_summary?.total)}</b> · Paid <b>{money(a.bill_summary?.paid)}</b> · Outstanding <b>{money(balance)}</b></span>
        {due && a.bill_id && <Link className="btn sm" to={`/admissions/${a.id}#bill`}>Go to bill</Link>}
      </div>
      {due && !isAdmin && <div className="alert err">Discharge is blocked until the outstanding balance is settled. Only an Admin can override this.</div>}
      {canDischarge ? (
        <>
          <div className="row">
            <Field label="Discharge date and time" error={errs.discharge_at}><input type="datetime-local" value={f.discharge_at} onChange={set("discharge_at")} /></Field>
            <Field label="Follow-up"><input value={f.follow_up} onChange={set("follow_up")} placeholder="e.g. Review in 7 days" /></Field>
          </div>
          <Field label="Final diagnosis" error={errs.diagnosis}><textarea value={f.diagnosis} onChange={set("diagnosis")} /></Field>
          <Field label="Discharge summary" error={errs.summary}><textarea value={f.summary} onChange={set("summary")} /></Field>
          <Field label="Advice"><textarea value={f.advice} onChange={set("advice")} /></Field>
          {due && isAdmin && (
            <div className="alert warn" style={{ display: "block" }}>
              <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 600 }}>
                <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} /> Admin override: discharge with {money(balance)} unpaid
              </label>
              {override && <Field label="Reason (audited)" error={errs.reason}><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field>}
            </div>
          )}
          <button className="btn primary" disabled={busy || (due && !(isAdmin && override))}>{busy ? "Discharging…" : "Discharge patient"}</button>
        </>
      ) : <p className="muted">Only the attending doctor or an Admin can finalise a discharge.</p>}
    </form>
  );
}

export default function AdmissionDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { toast } = useUI();
  const [alloc, setAlloc] = useState(false);
  const [tick, setTick] = useState(0);
  const { data: a, error, reload } = useFetch(() => api(`/admissions/${id}`), [id]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!a) return <Spinner />;
  const active = a.status === "Admitted";
  const refresh = () => { reload(); setTick((t) => t + 1); };
  const canBed = ["admin", "reception", "doctor", "nurse"].includes(user.role);
  const canBill = ["admin", "billing", "reception"].includes(user.role);
  const canRoomCharge = ["admin", "billing", "reception", "nurse"].includes(user.role);

  const roomCharge = async () => {
    try { await api(`/admissions/${id}/room-charge`, { method: "POST" }); toast("Room charge added to the bill"); refresh(); }
    catch (e) { toast(e.message, "err"); }
  };
  const d = a.discharge;

  return (
    <>
      <PageHead title="Admission" sub={`${a.patient.name} · ${a.patient.uhid}`}>
        <Link className="btn" to="/admissions">All admissions</Link>
        <Link className="btn" to={`/patients/${a.patient.id}`}>Patient profile</Link>
      </PageHead>

      <div className="card">
        <div className="kv">
          <div><span>Status</span><Badge value={a.status} /></div>
          <div><span>Admitted</span><b>{fmtDateTime(a.admission_at)}</b></div>
          <div><span>Attending doctor</span><b>{a.doctor.name}</b></div>
          <div><span>Department</span><b>{a.department}</b></div>
          <div><span>Bed</span><b>{bedLabel(a.bed)}</b></div>
          <div><span>Reason</span><b>{a.reason}</b></div>
        </div>
        {active && canBed && (
          <div className="actions" style={{ marginTop: 14 }}>
            <button className="btn" onClick={() => setAlloc(true)}>{a.bed ? "Transfer bed" : "Allocate bed"}</button>
            {canRoomCharge && a.bed && <button className="btn" onClick={roomCharge}>Add room charge</button>}
          </div>
        )}
      </div>

      {canBill && a.bill_id && <div id="bill"><BillPanel billId={a.bill_id} refreshKey={tick} locked={!active} onChange={reload} /></div>}
      {!canBill && a.bill_summary && (
        <div className="card"><h2>Billing status</h2><p>Outstanding balance: <b>{money(a.bill_summary.balance)}</b> <Badge value={a.bill_summary.payment_status} /></p></div>
      )}

      {active && <DischargeSection a={a} onDone={refresh} />}
      {d && (
        <div className="card">
          <h2>Discharge summary <Badge value={d.final_status} /></h2>
          <div className="kv">
            <div><span>Discharged</span><b>{fmtDateTime(d.discharge_at)}</b></div>
            <div><span>Diagnosis</span><b>{d.diagnosis}</b></div>
            <div><span>Follow-up</span><b>{d.follow_up || "—"}</b></div>
          </div>
          <p><b>Summary.</b> {d.summary}</p>
          {d.advice && <p><b>Advice.</b> {d.advice}</p>}
          {d.override_reason && <div className="alert warn">Admin override with {money(d.override_balance)} unpaid. Reason: {d.override_reason}</div>}
        </div>
      )}
      {alloc && <AllocateModal admission={a} onClose={() => setAlloc(false)} onDone={() => { setAlloc(false); refresh(); }} />}
    </>
  );
}
