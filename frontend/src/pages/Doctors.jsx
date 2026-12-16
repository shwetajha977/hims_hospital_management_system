import { useState } from "react";
import { api, useFetch } from "../api";
import { useAuth } from "../auth";
import { Badge, Empty, ErrorBox, Field, Modal, PageHead, Spinner, useUI } from "../components/ui";
import { money } from "../lib";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function DoctorForm({ doctor, onClose, onSaved }) {
  const { toast } = useUI();
  const [f, setF] = useState(doctor || { name: "", department: "", speciality: "", available_days: "Mon,Tue,Wed,Thu,Fri", start_time: "09:00", end_time: "17:00", consultation_fee: 500, active: true });
  const [errs, setErrs] = useState({});
  const [serverErr, setServerErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const days = f.available_days.split(",").filter(Boolean);
  const toggle = (d) => setF({ ...f, available_days: DAYS.filter((x) => (x === d ? !days.includes(d) : days.includes(x))).join(",") });

  const submit = async (ev) => {
    ev.preventDefault();
    const e = {};
    if (f.name.trim().length < 2) e.name = "Enter the doctor's name.";
    if (f.department.trim().length < 2) e.department = "Enter a department.";
    if (f.speciality.trim().length < 2) e.speciality = "Enter a speciality.";
    if (!days.length) e.days = "Select at least one working day.";
    if (f.start_time >= f.end_time) e.time = "End time must be after start time.";
    setErrs(e);
    if (Object.keys(e).length) return;
    try {
      const body = { ...f, consultation_fee: Number(f.consultation_fee) };
      await api(doctor ? `/doctors/${doctor.id}` : "/doctors", { method: doctor ? "PUT" : "POST", body });
      toast("Doctor saved");
      onSaved();
    } catch (err) { setServerErr(err.message); }
  };
  return (
    <Modal title={doctor ? "Edit doctor" : "Add doctor"} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {serverErr && <div className="alert err" role="alert">{serverErr}</div>}
        <Field label="Name" error={errs.name}><input value={f.name} onChange={set("name")} /></Field>
        <div className="row">
          <Field label="Department" error={errs.department}><input value={f.department} onChange={set("department")} /></Field>
          <Field label="Speciality" error={errs.speciality}><input value={f.speciality} onChange={set("speciality")} /></Field>
        </div>
        <Field label="Working days" error={errs.days}>
          <div className="tabs">{DAYS.map((d) => <button type="button" key={d} className={days.includes(d) ? "on" : ""} aria-pressed={days.includes(d)} onClick={() => toggle(d)}>{d}</button>)}</div>
        </Field>
        <div className="row">
          <Field label="From" error={errs.time}><input type="time" value={f.start_time} onChange={set("start_time")} /></Field>
          <Field label="To"><input type="time" value={f.end_time} onChange={set("end_time")} /></Field>
          <Field label="Consultation fee (₹)"><input type="number" min="0" value={f.consultation_fee} onChange={set("consultation_fee")} /></Field>
        </div>
        <label className="field"><span><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active (can receive bookings)</span></label>
        <div className="modal-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary">Save doctor</button></div>
      </form>
    </Modal>
  );
}

export default function Doctors() {
  const { user } = useAuth();
  const [modal, setModal] = useState(null);
  const { data, loading, error, reload } = useFetch(() => api("/doctors", { params: { include_inactive: user.role === "admin" } }), []);
  const admin = user.role === "admin";
  return (
    <>
      <PageHead title="Doctors" sub="Departments, specialities and availability">
        {admin && <button className="btn primary" onClick={() => setModal({})}>Add doctor</button>}
      </PageHead>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data && loading && <Spinner />}
      {data && (data.length === 0 ? <Empty title="No doctors yet" /> : (
        <div className="tablewrap"><table>
          <thead><tr><th>Name</th><th>Department</th><th>Speciality</th><th>Availability</th><th className="num">Fee</th><th>Status</th>{admin && <th></th>}</tr></thead>
          <tbody>{data.map((d) => (
            <tr key={d.id}><td><b>{d.name}</b></td><td>{d.department}</td><td>{d.speciality}</td>
              <td>{d.available_days.replaceAll(",", ", ")} · {d.start_time}–{d.end_time}</td><td className="num">{money(d.consultation_fee)}</td>
              <td><Badge value={d.active ? "Available" : "Maintenance"} /></td>
              {admin && <td><button className="btn sm" onClick={() => setModal(d)}>Edit</button></td>}</tr>
          ))}</tbody></table></div>
      ))}
      {modal && <DoctorForm doctor={modal.id ? modal : null} onClose={() => setModal(null)} onSaved={() => { setModal(null); reload(); }} />}
    </>
  );
}
