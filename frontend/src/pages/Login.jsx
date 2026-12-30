import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import Spinner from "../components/Spinner";
import { getErrorMessage } from "../lib/api";
import { login } from "../lib/auth";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [shake, setShake] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (submitting) return;

    // Validate BEFORE granting access.
    if (!EMAIL_RE.test(email.trim())) {
      setError("Enter a valid official email address.");
      setShake((n) => n + 1);
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      setShake((n) => n + 1);
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(email, password, "police");
      toast.success(`Welcome, ${user.name || "Officer"}`);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, "Login failed. Please try again."));
      setShake((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    "w-full p-4 rounded-xl bg-slate-800/70 border border-cyan-400/40 text-white placeholder-gray-400 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-500 outline-none transition";

  return (
    <div className="min-h-screen relative overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-black flex items-center justify-center p-6">
      <div className="absolute inset-0 pointer-events-none">
        <motion.div
          className="absolute w-96 h-96 bg-blue-500/20 rounded-full blur-3xl top-10 left-10"
          animate={{ x: [0, 40, 0], y: [0, 30, 0], opacity: [0.6, 1, 0.6] }}
          transition={{ repeat: Infinity, duration: 10, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute w-80 h-80 bg-cyan-500/20 rounded-full blur-3xl bottom-10 right-10"
          animate={{ x: [0, -40, 0], y: [0, -20, 0], opacity: [0.6, 1, 0.6] }}
          transition={{ repeat: Infinity, duration: 12, ease: "easeInOut" }}
        />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[size:40px_40px]" />
      </div>

      <motion.div
        key={shake}
        initial={shake ? { x: 0 } : { opacity: 0, y: 30, scale: 0.97 }}
        animate={shake ? { x: [0, -12, 12, -8, 8, 0] } : { opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: shake ? 0.4 : 0.6, ease: "easeOut" }}
        className="relative z-10 bg-white/10 backdrop-blur-2xl border border-cyan-400/30 rounded-3xl shadow-2xl p-8 sm:p-12 w-full max-w-lg"
      >
        <div className="text-center mb-8">
          <h1 className="text-4xl sm:text-5xl font-extrabold text-cyan-300 tracking-wide drop-shadow-lg">
            🛡 SurakshaNet AI
          </h1>
          <p className="text-cyan-100 mt-3 text-sm tracking-widest uppercase">
            National Cyber Crime Intelligence Platform
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-5" noValidate>
          <input
            type="email"
            placeholder="Police Email"
            autoComplete="username"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError("");
            }}
            className={inputClass}
          />
          <input
            type="password"
            placeholder="Password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError("");
            }}
            className={inputClass}
          />

          {error && (
            <motion.p
              initial={{ opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-red-300 text-sm text-center"
              role="alert"
            >
              ⚠ {error}
            </motion.p>
          )}

          <motion.button
            type="submit"
            disabled={submitting}
            whileHover={submitting ? undefined : { scale: 1.03 }}
            whileTap={submitting ? undefined : { scale: 0.97 }}
            className="w-full py-4 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold shadow-lg hover:shadow-cyan-500/30 disabled:opacity-70"
          >
            {submitting ? <Spinner label="Verifying..." /> : "Secure Login"}
          </motion.button>
        </form>

        <p className="text-center text-gray-300 mt-6 text-sm">🔒 Authorized Personnel Only</p>
        <p className="text-center text-cyan-300/70 text-xs mt-2">Powered by AI Fraud Detection Engine v2.0</p>
        <p className="text-center mt-6">
          <Link to="/role-selection" className="text-cyan-300 hover:text-white text-sm transition-colors">
            ← Back to role selection
          </Link>
        </p>
      </motion.div>
    </div>
  );
}

export default Login;
