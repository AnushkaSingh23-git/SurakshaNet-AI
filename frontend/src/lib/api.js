import axios from "axios";
import toast from "react-hot-toast";
import { clearSession, getToken } from "./session";

// Override with VITE_API_URL in frontend/.env (e.g. http://localhost:8000 for local dev).
export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "https://surakshanet-ai.onrender.com"
).replace(/\/$/, "");

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
});

// Send the login token with every request.
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// If the server says the session is no longer valid, log out (route guards then
// send the user to the right login page). Login requests handle their own 401s.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isAuthRequest = error.config?.url?.startsWith("/auth/");
    if (error.response?.status === 401 && !isAuthRequest && getToken()) {
      clearSession();
      toast.error("Your session has expired. Please log in again.", { id: "session-expired" });
    }
    return Promise.reject(error);
  },
);

// Turns any axios / network error into a message that can be shown to the user.
export function getErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  if (error?.code === "ECONNABORTED") {
    return "The server took too long to respond. It may be waking up — please try again in a moment.";
  }
  if (!error?.response) {
    return "Cannot reach the SurakshaNet server. Check your internet connection.";
  }
  const detail = error.response.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg.replace(/^Value error, /, "");
  return fallback;
}
