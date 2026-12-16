import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth";
import Layout from "./components/Layout";
import { Spinner } from "./components/ui";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Patients from "./pages/Patients";
import PatientProfile from "./pages/PatientProfile";
import Appointments from "./pages/Appointments";
import Consult from "./pages/Consult";
import Doctors from "./pages/Doctors";
import Beds from "./pages/Beds";
import Admissions from "./pages/Admissions";
import AdmissionDetail from "./pages/AdmissionDetail";
import Billing, { BillPage } from "./pages/Billing";

function Guard({ roles, children }) {
  const { user } = useAuth();
  if (roles && !roles.includes(user.role) && user.role !== "admin") {
    return <div className="card"><h2>Access denied</h2><p className="muted">Your role ({user.role}) cannot open this page.</p></div>;
  }
  return children;
}

export default function App() {
  const { user, ready } = useAuth();
  if (!ready) return <Spinner label="Starting…" />;
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route element={user ? <Layout /> : <Navigate to="/login" replace />}>
        <Route index element={<Dashboard />} />
        <Route path="patients" element={<Patients />} />
        <Route path="patients/:id" element={<PatientProfile />} />
        <Route path="appointments" element={<Appointments />} />
        <Route path="appointments/:id/consult" element={<Guard roles={["doctor", "nurse", "reception"]}><Consult /></Guard>} />
        <Route path="doctors" element={<Doctors />} />
        <Route path="beds" element={<Beds />} />
        <Route path="admissions" element={<Admissions />} />
        <Route path="admissions/:id" element={<AdmissionDetail />} />
        <Route path="billing" element={<Guard roles={["billing", "reception"]}><Billing /></Guard>} />
        <Route path="billing/:id" element={<Guard roles={["billing", "reception"]}><BillPage /></Guard>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
