import { useState } from "react";
import { api, useFetch } from "../api";
import { useAuth } from "../auth";
import { Badge, ErrorBox, Field, Spinner, useUI } from "./ui";
import { fmtDateTime, money } from "../lib";

const CATS = ["Consultation", "Room/Bed", "Procedure", "Lab", "Pharmacy", "Other"];
const MODES = ["Cash", "Card", "UPI", "Insurance", "Bank Transfer"];

export default function BillPanel({ billId, refreshKey = 0, locked = false, onChange, headerExtra }) {
  const { user } = useAuth();
  const { toast, confirm } = useUI();
    const { data: b, error, reload } = useFetch(() => api(`/billing/bills/${billId}`), [billId, refreshKey]);
  const { data: rates } = useFetch(() => api("/billing/rates"), []);

  const [item, setItem] = useState({ category: "Lab", description: "", quantity: 1, unit_price: "" });
  const [itemErr, setItemErr] = useState("");
  const [adj, setAdj] = useState(null);
  const [pay, setPay] = useState({ amount: "", mode: "Cash", reference: "" });
  const [payErr, setPayErr] = useState("");

  const done = (msg) => { toast(msg); reload(); onChange?.(); };

  const isLocked = locked || Boolean(b?.closed);
  const canEdit = ["admin", "billing", "reception"].includes(user.role) && !isLocked;

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!b) return <Spinner />;

  const pickRate = (id) => {
    const r = (rates || []).find((x) => x.id === Number(id));
    if (r) setItem({ category: r.category, description: r.name, quantity: 1, unit_price: r.price });
  };

  const addItem = async (e) => {
    e.preventDefault();
    setItemErr("");
    if (item.description.trim().length < 2) return setItemErr("Enter a description.");
    if (!(Number(item.quantity) > 0)) return setItemErr("Quantity must be greater than zero.");
    if (item.unit_price === "" || Number(item.unit_price) < 0) return setItemErr("Enter a valid unit price.");
    try {
      await api(`/billing/bills/${billId}/items`, { method: "POST", body: { ...item, quantity: Number(item.quantity), unit_price: Number(item.unit_price) } });
      setItem({ ...item, description: "", quantity: 1, unit_price: "" });
      done("Charge added");
    } catch (err) { setItemErr(err.message); }
  };

  const removeItem = async (i) => {
    if (!(await confirm({ title: "Remove charge?", message: `Remove "${i.description}" from this bill?`, confirmText: "Remove", danger: true }))) return;
    try { await api(`/billing/bills/${billId}/items/${i.id}`, { method: "DELETE" }); done("Charge removed"); }
    catch (err) { toast(err.message, "err"); }
  };

  const saveAdj = async (e) => {
    e.preventDefault();
    try {
      await api(`/billing/bills/${billId}`, { method: "PATCH", body: { discount: Number(adj.discount || 0), tax_percent: Number(adj.tax_percent || 0) } });
      setAdj(null); done("Discount and tax updated");
    } catch (err) { toast(err.message, "err"); }
  };

  const takePayment = async (e) => {
    e.preventDefault();
    setPayErr("");
    const amount = Number(pay.amount);
    if (!(amount > 0)) return setPayErr("Enter a payment amount greater than zero.");
    if (amount > b.balance + 0.005) return setPayErr(`Amount is more than the balance of ${money(b.balance)}.`);
    try {
      await api(`/billing/bills/${billId}/payments`, { method: "POST", body: { amount, mode: pay.mode, reference: pay.reference || null } });
      setPay({ amount: "", mode: pay.mode, reference: "" });
      done("Payment recorded");
    } catch (err) { setPayErr(err.message); }
  };

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Bill #{b.id} <Badge value={b.payment_status} /></h2>
        {headerExtra}
      </div>
      {isLocked && <div className="alert warn">This admission is discharged, so the bill is closed to new charges.</div>}

      {b.items.length === 0 ? <p className="muted">No charges yet.</p> : (
        <div className="tablewrap" style={{ border: 0 }}><table>
          <thead><tr><th>Category</th><th>Description</th><th className="num">Qty</th><th className="num">Rate</th><th className="num">Amount</th>{canEdit && <th></th>}</tr></thead>
          <tbody>{b.items.map((i) => (
            <tr key={i.id}><td>{i.category}</td><td className="wrap">{i.description}</td><td className="num">{i.quantity}</td>
              <td className="num">{money(i.unit_price)}</td><td className="num">{money(i.amount)}</td>
              {canEdit && <td><button className="btn sm" onClick={() => removeItem(i)}>Remove</button></td>}</tr>
          ))}</tbody></table></div>
      )}

      <div className="totals" aria-label="Bill totals">
        <div><span>Subtotal</span><span>{money(b.subtotal)}</span></div>
        <div><span>Discount</span><span>− {money(b.discount)}</span></div>
        <div><span>Tax ({b.tax_percent}%)</span><span>{money(b.tax)}</span></div>
        <div className="grand"><span>Grand total</span><span>{money(b.total)}</span></div>
        <div><span>Paid</span><span>{money(b.paid)}</span></div>
        <div className={b.balance > 0 ? "due" : ""}><span>Outstanding balance</span><span>{money(b.balance)}</span></div>
      </div>

      {canEdit && (
        <>
          <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "18px 0" }} />
          <h3>Add a charge</h3>
          <form onSubmit={addItem} noValidate>
            {itemErr && <div className="alert err" role="alert">{itemErr}</div>}
            <div className="row">
              <Field label="Quick fill from rate card">
                <select value="" onChange={(e) => pickRate(e.target.value)}>
                  <option value="">Choose a sample rate…</option>
                  {(rates || []).map((r) => <option key={r.id} value={r.id}>{r.name} — {money(r.price)}</option>)}
                </select>
              </Field>
              <Field label="Category"><select value={item.category} onChange={(e) => setItem({ ...item, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></Field>
              <Field label="Description"><input value={item.description} onChange={(e) => setItem({ ...item, description: e.target.value })} /></Field>
              <Field label="Quantity"><input type="number" min="0" step="any" value={item.quantity} onChange={(e) => setItem({ ...item, quantity: e.target.value })} /></Field>
              <Field label="Unit price (₹)"><input type="number" min="0" step="any" value={item.unit_price} onChange={(e) => setItem({ ...item, unit_price: e.target.value })} /></Field>
            </div>
            <button className="btn primary">Add charge</button>
          </form>

          <h3 style={{ marginTop: 20 }}>Discount and tax</h3>
          {adj ? (
            <form onSubmit={saveAdj} className="toolbar">
              <Field label="Discount (₹)"><input type="number" min="0" step="any" value={adj.discount} onChange={(e) => setAdj({ ...adj, discount: e.target.value })} /></Field>
              <Field label="Tax (%)"><input type="number" min="0" max="100" step="any" value={adj.tax_percent} onChange={(e) => setAdj({ ...adj, tax_percent: e.target.value })} /></Field>
              <div style={{ alignSelf: "flex-end", marginBottom: 12 }} className="rowact"><button className="btn primary">Save</button><button type="button" className="btn" onClick={() => setAdj(null)}>Cancel</button></div>
            </form>
          ) : <button className="btn sm" onClick={() => setAdj({ discount: b.discount, tax_percent: b.tax_percent })}>Change discount or tax</button>}

          <h3 style={{ marginTop: 20 }}>Record a payment</h3>
          {b.balance <= 0 ? <p className="muted">Nothing left to pay on this bill.</p> : (
            <form onSubmit={takePayment} noValidate>
              {payErr && <div className="alert err" role="alert">{payErr}</div>}
              <div className="row">
                <Field label="Amount (₹)"><input type="number" min="0" step="any" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} placeholder={String(b.balance)} /></Field>
                <Field label="Payment mode"><select value={pay.mode} onChange={(e) => setPay({ ...pay, mode: e.target.value })}>{MODES.map((m) => <option key={m}>{m}</option>)}</select></Field>
                <Field label="Reference (optional)"><input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
              </div>
              <div className="rowact">
                <button className="btn primary">Record payment</button>
                <button type="button" className="btn" onClick={() => setPay({ ...pay, amount: String(b.balance) })}>Fill full balance</button>
              </div>
            </form>
          )}
        </>
      )}

      <h3 style={{ marginTop: 20 }}>Payments</h3>
      {b.payments.length === 0 ? <p className="muted">No payments recorded.</p> : (
        <div className="tablewrap" style={{ border: 0 }}><table>
          <thead><tr><th>Date</th><th>Mode</th><th>Reference</th><th className="num">Amount</th></tr></thead>
          <tbody>{b.payments.map((p) => <tr key={p.id}><td>{fmtDateTime(p.paid_at)}</td><td>{p.mode}</td><td>{p.reference || "—"}</td><td className="num">{money(p.amount)}</td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}
