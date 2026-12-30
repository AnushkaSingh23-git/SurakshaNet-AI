import { useSyncExternalStore } from "react";
import { api } from "./api";
import { clearSession, getSession, setSession, subscribeSession } from "./session";

export function useSession() {
  return useSyncExternalStore(subscribeSession, getSession, () => null);
}

export function useAuthRole() {
  return useSession()?.user?.role ?? null;
}

export async function login(email, password, role) {
  const { data } = await api.post("/auth/login", { email: email.trim(), password, role });
  setSession(data);
  return data.user;
}

export async function signup({ name, email, password }) {
  const { data } = await api.post("/auth/signup", { name: name.trim(), email: email.trim(), password });
  setSession(data);
  return data.user;
}

export function logout() {
  clearSession();
}
