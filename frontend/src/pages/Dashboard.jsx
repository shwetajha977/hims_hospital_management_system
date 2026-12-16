import { Link } from "react-router-dom";
import { api, useFetch } from "../api";
import { useAuth } from "../auth";
import { Badge, Empty, ErrorBox, PageHead, Spinner } from "../components/ui";
import { money } from "../lib";

export default function Dashboard() {
  const { user } = useAuth();
  const { data: d, loading, error, reload } = useFetch(() => api("/dashboard"), []);
  const showDues = ["admin", "billing", "reception"].includes(user.role);
  return (
    <>
      <PageHead title={`Welcome, ${user.name.split(" ")[0]}`} sub="Today at a glance" />
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!d && loading && <Spinner />}
      {d && (
        <>
          <div className="stats">
            <div className="stat"><div className="n">{d.total_patients}</div><div className="l">Total patients</div></div>
            <div className="stat"><div className="n">{d.todays_appointments}</div><div className="l">Appointments today</div></div>
            <div className="stat"><div className="n">{d.beds.available}<span className="muted" style={{ fontSize: "1rem" }}> / {d.beds.total}</span></div>
              <div className="l">Beds available</div>
              <small>{d.beds.occupied} occupied · {d.beds.cleaning} cleaning · {d.beds.maintenance} maintenance</small></div>
            <div className="stat"><div className="n">{d.active_admissions}</div><div className="l">Active admissions</div></div>
            {showDues && <div className={`stat ${d.pending_dues > 0 ? "warn" : ""}`}><div className="n">{money(d.pending_dues)}</div>
              <div className="l">Pending dues</div><small>{d.bills_with_dues} bill(s) with a balance</small></div>}
          </div>
          <div className="card">
            <h2>Today's appointments</h2>
            {d.todays_list.length === 0 ? <Empty title="No appointments today" hint="Booked visits for today will appear here." /> : (
              <div className="tablewrap" style={{ border: 0 }}>
                <table>
                  <thead><tr><th>Time</th><th>Patient</th><th>Doctor</th><th>Status</th></tr></thead>
                  <tbody>{d.todays_list.map((a) => (
                    <tr key={a.id}><td>{a.slot}</td><td><Link to={`/patients/${a.patient.id}`}>{a.patient.name}</Link></td>
                      <td>{a.doctor.name}</td><td><Badge value={a.status} /></td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}
