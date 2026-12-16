import { useEffect, useState } from "react";

export const API_BASE = (import.meta.env.VITE_API_URL || "https://hims-hospital-management-system.onrender.com").replace(/\/$/, "") + "/api";
export const TOKEN_KEY = "hims_token";

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function api(path, { method = "GET", body, params } = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  let url = API_BASE + path;
  if (params) {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null && v !== false));
    if ([...q].length) url += "?" + q;
  }
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection and try again.", 0);
  }
  if (res.status === 401 && !path.startsWith("/auth/login")) {
    localStorage.removeItem(TOKEN_KEY);
    window.location.href = "/login";
    throw new ApiError("Your session expired. Please sign in again.", 401);
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new ApiError(typeof data?.detail === "string" ? data.detail : "Something went wrong. Please try again.", res.status);
  return data;
}

export function useFetch(fn, deps = []) {
  const [state, set] = useState({ data: null, loading: true, error: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    set((s) => ({ ...s, loading: true, error: null }));
    fn().then((d) => live && set({ data: d, loading: false, error: null }))
        .catch((e) => live && set({ data: null, loading: false, error: e.message }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}

/** Hospital-local "now" from the server, as YYYY-MM-DDTHH:mm (for datetime-local inputs). */
export async function hospitalNow() {
  const r = await api("/time");
  return r.now.slice(0, 16);
}
export async function hospitalToday() {
  return (await api("/time")).today;
}
