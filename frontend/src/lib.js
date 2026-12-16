export const money = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");
export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
export const bedLabel = (b) => (b ? `${b.ward_name} / ${b.bed_number}` : "Not allocated");

export const ROLE_LABEL = { admin: "Admin", reception: "Reception", doctor: "Doctor", nurse: "Nurse", billing: "Billing" };

export const NAV = [
  { to: "/", label: "Dashboard", roles: "*", end: true },
  { to: "/patients", label: "Patients", roles: ["admin", "reception", "doctor", "nurse", "billing"] },
  { to: "/appointments", label: "Appointments", roles: ["admin", "reception", "doctor", "nurse"] },
  { to: "/doctors", label: "Doctors", roles: ["admin", "reception", "doctor", "nurse"] },
  { to: "/admissions", label: "Admissions", roles: ["admin", "reception", "doctor", "nurse", "billing"] },
  { to: "/beds", label: "Beds & wards", roles: ["admin", "reception", "doctor", "nurse"] },
  { to: "/billing", label: "Billing", roles: ["admin", "reception", "billing"] },
];
export const canSee = (roles, role) => roles === "*" || roles.includes(role);
