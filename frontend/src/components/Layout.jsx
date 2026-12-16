import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth";
import { canSee, NAV, ROLE_LABEL } from "../lib";

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  useLocation(); // close drawer on navigation
  return (
    <div className="shell">
      <div className="topbar">
        <button onClick={() => setOpen(true)} aria-label="Open menu">☰</button>
        <strong>HIMS</strong>
      </div>
      <aside className={`side ${open ? "open" : ""}`} onClick={() => setOpen(false)}>
        <div className="brand">
          <span className="cross" aria-hidden="true">✚</span>
          <span>HIMS<small>Hospital information system</small></span>
        </div>
        <nav aria-label="Main">
          {NAV.filter((n) => canSee(n.roles, user.role)).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}>{n.label}</NavLink>
          ))}
        </nav>
        <div className="who">
          <b>{user.name}</b>
          {ROLE_LABEL[user.role]}
          <div style={{ marginTop: 8 }}><button className="btn sm" onClick={logout}>Sign out</button></div>
        </div>
      </aside>
      <main className="main"><Outlet /></main>
    </div>
  );
}
