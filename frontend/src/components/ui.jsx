import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api } from "../api";

export function Badge({ value }) {
  const cls = String(value).toLowerCase().replace(/[^a-z]+/g, "-");
  return <span className={`badge b-${cls}`}>{value}</span>;
}

export function Spinner({ label = "Loading…" }) {
  return <div className="state" role="status"><span className="spin" aria-hidden="true" /> {label}</div>;
}

export function Empty({ title, hint, children }) {
  return (
    <div className="state empty">
      <strong>{title}</strong>
      {hint && <p>{hint}</p>}
      {children}
    </div>
  );
}

export function ErrorBox({ error, onRetry }) {
  return (
    <div className="alert err" role="alert">
      <span>{error}</span>
      {onRetry && <button className="btn sm" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function PageHead({ title, sub, children }) {
  return (
    <div className="pagehead">
      <div><h1>{title}</h1>{sub && <p className="muted">{sub}</p>}</div>
      <div className="actions">{children}</div>
    </div>
  );
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const h = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, error, hint, children, className = "" }) {
  return (
    <label className={`field ${className}`}>
      <span className="lbl">{label}</span>
      {children}
      {hint && !error && <small className="muted">{hint}</small>}
      {error && <small className="ferr" role="alert">{error}</small>}
    </label>
  );
}

/** Search-as-you-type patient selector. */
export function PatientPicker({ value, onChange, error }) {
  const [q, setQ] = useState("");
  const [list, setList] = useState([]);
  const [sel, setSel] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => api("/patients", { params: { q, limit: 15 } }).then(setList).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    if (value && !sel) api(`/patients/${value}`).then(setSel).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const options = sel && !list.some((p) => p.id === sel.id) ? [sel, ...list] : list;
  return (
    <Field label="Patient" error={error}>
      <input placeholder="Search by name, UHID or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      <select value={value || ""} onChange={(e) => { const p = options.find((x) => x.id === Number(e.target.value)); setSel(p || null); onChange(p ? p.id : null); }}>
        <option value="">Select patient…</option>
        {options.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.uhid}</option>)}
      </select>
    </Field>
  );
}

const UICtx = createContext(null);
export const useUI = () => useContext(UICtx);

export function UIProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirm] = useState(null);
  const id = useRef(0);

  const toast = useCallback((message, type = "ok") => {
    const n = ++id.current;
    setToasts((t) => [...t, { id: n, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== n)), 4500);
  }, []);

  const confirm = useCallback((opts) => new Promise((resolve) => setConfirm({ ...opts, resolve })), []);
  const close = (v) => { confirmState.resolve(v); setConfirm(null); };

  return (
    <UICtx.Provider value={{ toast, confirm }}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.type}`}>{t.message}</div>)}
      </div>
      {confirmState && (
        <Modal title={confirmState.title} onClose={() => close(false)}>
          <p>{confirmState.message}</p>
          <div className="modal-foot">
            <button className="btn" onClick={() => close(false)}>Go back</button>
            <button className={`btn ${confirmState.danger ? "danger" : "primary"}`} onClick={() => close(true)} autoFocus>
              {confirmState.confirmText || "Confirm"}
            </button>
          </div>
        </Modal>
      )}
    </UICtx.Provider>
  );
}
