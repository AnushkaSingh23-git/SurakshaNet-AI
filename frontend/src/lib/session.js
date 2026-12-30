// Stores the login session ({ token, user }) issued by the backend.
const SESSION_KEY = "sn_session";

// Old demo-only keys. "citizen" held a plain-text password, so it is always removed.
["citizen", "citizenLoggedIn", "isLoggedIn"].forEach((key) => localStorage.removeItem(key));

const listeners = new Set();
let cachedRaw;
let cachedSession = null;

function readSession() {
  const raw = localStorage.getItem(SESSION_KEY);
  if (raw === cachedRaw) return cachedSession;
  cachedRaw = raw;
  try {
    const session = JSON.parse(raw);
    cachedSession = session?.token && session?.user ? session : null;
  } catch {
    cachedSession = null;
  }
  // Drop sessions whose token has already expired.
  if (cachedSession && isExpired(cachedSession.token)) {
    localStorage.removeItem(SESSION_KEY);
    cachedRaw = null;
    cachedSession = null;
  }
  return cachedSession;
}

function isExpired(token) {
  try {
    const body = token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/");
    const { exp } = JSON.parse(atob(body));
    return !exp || exp * 1000 < Date.now();
  } catch {
    return true;
  }
}

function emit() {
  listeners.forEach((listener) => listener());
}

export function subscribeSession(listener) {
  listeners.add(listener);
  // Keep tabs in sync when the user logs in/out in another tab.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function getSession() {
  return readSession();
}

export function getToken() {
  return readSession()?.token || null;
}

export function setSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  emit();
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
  emit();
}
