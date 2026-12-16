import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, useFetch } from "../api";
import BillPanel from "../components/BillPanel";
import { Badge, Empty, ErrorBox, Modal, PageHead, PatientPicker, Spinner, useUI } from "../components/ui";
import { fmtDate, money } from "../lib";

function NewBill({ onClose }) {
  const nav = useNavigate();
  const { toast } = useUI();
  const [pid, setPid] = useState(null);
  const [err, setErr] = useState("");
  const go = async (e) => {
    e.preventDefault();
    if (!pid) return setErr("Select a patient.");
    try { const b = await api("/billing/bills", { method: "POST", body: { patient_id: pid } }); toast("Bill created"); nav(`/billing/${b.id}`); }
    catch (x) { setErr(x.message); }
  };
  return (
    <Modal title="New OPD bill" onClose={onClose}>
      <form onSubmit={go} noValidate>
        {err && <div className="alert err" role="alert">{err}</div>}
        <PatientPicker value={pid} onChange={setPid} />
        <div className="modal-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary">Create bill</button></div>
      </form>
    </Modal>
  );
}

export default function Billing() {
  const [status, setStatus] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [modal, setModal] = useState(false);
  useEffect(() => { const t = setTimeout(() => setDq(q), 300); return () => clearTimeout(t); }, [q]);
  const { data, loading, error, reload } = useFetch(() => api("/billing/bills", { params: { status, due_only: dueOnly, q: dq } }), [status, dueOnly, dq]);

  return (
    <>
      <PageHead title="Billing" sub="Itemised bills, payments and outstanding dues">
        <button className="btn primary" onClick={() => setModal(true)}>New OPD bill</button>
      </PageHead>
      <div className="toolbar">
        <input className="grow" type="search" placeholder="Search patient name or UHID" aria-label="Search bills" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Payment status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All payment statuses</option><option>Unpaid</option><option>Partially Paid</option><option>Paid</option>
        </select>
        <label style={{ display: "flex", alignItems: "center", gap: 6 }}><input type="checkbox" checked={dueOnly} onChange={(e) => setDueOnly(e.target.checked)} /> Only bills with dues</label>
      </div>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data && loading && <Spinner />}
      {data && (data.length === 0 ? <Empty title="No bills found" hint="Bills appear here when a patient is admitted or an OPD bill is created." /> : (
        <div className="tablewrap"><table>
          <thead><tr><th>Bill</th><th>Patient</th><th>Type</th><th>Created</th><th className="num">Total</th><th className="num">Balance</th><th>Status</th><th></th></tr></thead>
          <tbody>{data.map((b) => (
            <tr key={b.id}><td>#{b.id}</td><td><Link to={`/patients/${b.patient.id}`}>{b.patient.name}</Link><br /><small className="muted">{b.patient.uhid}</small></td>
              <td>{b.admission_id ? "IPD" : "OPD"}</td><td>{fmtDate(b.created_at)}</td>
              <td className="num">{money(b.total)}</td><td className="num">{money(b.balance)}</td><td><Badge value={b.payment_status} /></td>
              <td><Link className="btn sm" to={`/billing/${b.id}`}>Open</Link></td></tr>
          ))}</tbody></table></div>
      ))}
      {modal && <NewBill onClose={() => setModal(false)} />}
    </>
  );
}

export function BillPage() {
  const { id } = useParams();
  const { data, error, reload } = useFetch(() => api(`/billing/bills/${id}`), [id]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  return (
    <>
      <PageHead title="Bill" sub={`${data.patient.name} · ${data.patient.uhid}`}>
        <Link className="btn" to="/billing">All bills</Link>
        {data.admission_id && <Link className="btn" to={`/admissions/${data.admission_id}`}>Open admission</Link>}
      </PageHead>
      <BillPanel billId={id} locked={false} />
    </>
  );
}
