import { useState } from "react";
import { useAuth } from "../auth";

const DEMO = [
  ["Admin", "admin@hims-demo.com", "Admin@123"],
  ["Reception", "reception@hims-demo.com", "Reception@123"],
  ["Doctor", "doctor@hims-demo.com", "Doctor@123"],
  ["Nurse", "nurse@hims-demo.com", "Nurse@123"],
  ["Billing", "billing@hims-demo.com", "Billing@123"],
];

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) { setError("Enter your email and password."); return; }
    setBusy(true);
    try { await login(email.trim(), password); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="login">
      <section className="hero">
        <h1>One record for the whole patient journey</h1>
        <p>From the front desk to the discharge desk, every step is saved against the same patient.</p>
        <ol>
          <li>Register and book</li>
          <li>Consult and admit</li>
          <li>Allocate a bed</li>
          <li>Bill, settle and discharge</li>
        </ol>
      </section>
      <section className="panel">
        <form onSubmit={submit} noValidate>
          <h2 style={{ fontSize: "1.4rem", marginBottom: 14 }}>Sign in</h2>
          {error && <div className="alert err" role="alert">{error}</div>}
          <label className="field"><span className="lbl">Email</span>
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="field"><span className="lbl">Password</span>
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button className="btn primary" style={{ width: "100%", justifyContent: "center" }} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          <div className="demo">
            <span className="muted">Reviewer demo accounts (click to fill):</span>
            {DEMO.map(([role, em, pw]) => (
              <button type="button" key={role} onClick={() => { setEmail(em); setPassword(pw); }}>{role}: {em}</button>
            ))}
          </div>
        </form>
      </section>
    </div>
  );
}
