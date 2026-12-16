import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, hospitalToday, useFetch } from "../api";
import { useAuth } from "../auth";
import { Badge, Empty, ErrorBox, Field, Modal, PageHead, PatientPicker, Spinner, useUI } from "../components/ui";
import { fmtDate } from "../lib";

function BookModal({ initialPatient, onClose, onSaved }) {
  const { toast } = useUI();
  const [patientId, setPatientId] = useState(initialPatient || null);
  const [doctorId, setDoctorId] = useState("");
  const [date, setDate] = useState("");
  const [minDate, setMinDate] = useState("");
  const [slot, setSlot] = useState("");
  const [reason, setReason] = useState("");
  const [slots, setSlots] = useState(null);
  const [errs, setErrs] = useState({});
  const [serverErr, setServerErr] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: doctors } = useFetch(() => api("/doctors"), []);

  useEffect(() => { hospitalToday().then((t) => { setDate(t); setMinDate(t); }); }, []);
  useEffect(() => {
    setSlot(""); setSlots(null);
    if (!doctorId || !date) return;
    api(`/doctors/${doctorId}/slots`, { params: { date } }).then(setSlots).catch((e) => setServerErr(e.message));
  }, [doctorId, date]);

  const submit = async (ev) => {
    ev.preventDefault();
    setServerErr("");
    const e = {};
    if (!patientId) e.patient = "Select a patient.";
    if (!doctorId) e.doctor = "Select a doctor.";
    if (!date) e.date = "Select a date.";
    if (!slot) e.slot = "Select a time slot.";
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await api("/appointments", { method: "POST", body: { patient_id: patientId, doctor_id: Number(doctorId), date, slot, reason: reason || null } });
      toast("Appointment booked");
      onSaved();
    } catch (err) { setServerErr(err.message); }
    finally { setBusy(false); }
  };

  return (
    <Modal title="Book appointment" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {serverErr && <div className="alert err" role="alert">{serverErr}</div>}
        <PatientPicker value={patientId} onChange={setPatientId} error={errs.patient} />
        <Field label="Doctor" error={errs.doctor}>
          <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            <option value="">Select doctor…</option>
            {(doctors || []).map((d) => <option key={d.id} value={d.id}>{d.name} — {d.department}</option>)}
          </select>
        </Field>
        <div className="row">
          <Field label="Date" error={errs.date}><input type="date" min={minDate} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Time slot" error={errs.slot} hint={slots && slots.length === 0 ? "Doctor is not available on this day." : undefined}>
            <select value={slot} onChange={(e) => setSlot(e.target.value)} disabled={!slots || slots.length === 0}>
              <option value="">{doctorId ? "Select slot…" : "Pick a doctor first"}</option>
              {(slots || []).map((s) => <option key={s.slot} value={s.slot} disabled={!s.available}>{s.slot}{s.available ? "" : " (unavailable)"}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Reason for visit"><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? "Booking…" : "Book appointment"}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Appointments() {
  const { user } = useAuth();
  const { toast, confirm } = useUI();
  const [params, setParams] = useSearchParams();
  const [date, setDate] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [book, setBook] = useState(params.get("book") ? Number(params.get("book")) : false);
  useEffect(() => { const t = setTimeout(() => setDq(q), 300); return () => clearTimeout(t); }, [q]);
  const { data, loading, error, reload } = useFetch(() => api("/appointments", { params: { date, status, q: dq } }), [date, status, dq]);

  const canBook = ["admin", "reception"].includes(user.role);
  const canStatus = ["admin", "reception", "doctor", "nurse"].includes(user.role);
  const canConsult = ["admin", "doctor"].includes(user.role);

  const change = async (a, next) => {
    if (next === "Cancelled" && !(await confirm({ title: "Cancel appointment?", message: `Cancel ${a.patient.name}'s ${a.slot} appointment on ${fmtDate(a.date)}? The slot becomes free again.`, confirmText: "Cancel appointment", danger: true }))) return;
    try { await api(`/appointments/${a.id}/status`, { method: "PATCH", body: { status: next } }); toast(`Marked ${next}`); reload(); }
    catch (e) { toast(e.message, "err"); }
  };

  return (
    <>
      <PageHead title="Appointments" sub={user.role === "doctor" ? "Your assigned appointments" : "OPD bookings and visit status"}>
        {canBook && <button className="btn primary" onClick={() => setBook(true)}>Book appointment</button>}
      </PageHead>
      <div className="toolbar">
        <input className="grow" type="search" placeholder="Search patient name or UHID" aria-label="Search appointments" value={q} onChange={(e) => setQ(e.target.value)} />
        <input type="date" aria-label="Filter by date" value={date} onChange={(e) => setDate(e.target.value)} />
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {["Booked", "Confirmed", "Checked-in", "Completed", "Cancelled"].map((s) => <option key={s}>{s}</option>)}
        </select>
        {(date || status || q) && <button className="btn" onClick={() => { setDate(""); setStatus(""); setQ(""); }}>Clear filters</button>}
      </div>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data && loading && <Spinner />}
      {data && (data.length === 0 ? <Empty title="No appointments found" hint="Change the filters or book a new appointment." /> : (
        <div className="tablewrap"><table>
          <thead><tr><th>Date</th><th>Time</th><th>Patient</th><th>Doctor</th><th>Reason</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{data.map((a) => (
            <tr key={a.id}>
              <td>{fmtDate(a.date)}</td><td>{a.slot}</td>
              <td><Link to={`/patients/${a.patient.id}`}>{a.patient.name}</Link><br /><small className="muted">{a.patient.uhid}</small></td>
              <td>{a.doctor.name}<br /><small className="muted">{a.department}</small></td>
              <td className="wrap">{a.reason || "—"}</td><td><Badge value={a.status} /></td>
              <td><div className="rowact">
                {canStatus && a.status === "Booked" && <button className="btn sm" onClick={() => change(a, "Confirmed")}>Confirm</button>}
                {canStatus && ["Booked", "Confirmed"].includes(a.status) && <button className="btn sm" onClick={() => change(a, "Checked-in")}>Check in</button>}
                {canConsult && a.status !== "Cancelled" && <Link className="btn sm primary" to={`/appointments/${a.id}/consult`}>{a.status === "Completed" ? "View consultation" : "Open consultation"}</Link>}
                {canStatus && ["Booked", "Confirmed", "Checked-in"].includes(a.status) && <button className="btn sm" onClick={() => change(a, "Cancelled")}>Cancel</button>}
              </div></td>
            </tr>
          ))}</tbody>
        </table></div>
      ))}
      {book !== false && <BookModal initialPatient={typeof book === "number" ? book : null}
        onClose={() => { setBook(false); if (params.get("book")) setParams({}); }}
        onSaved={() => { setBook(false); setParams({}); reload(); }} />}
    </>
  );
}
