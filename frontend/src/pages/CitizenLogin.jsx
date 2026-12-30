import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import AuthLayout, { authInputClass } from "../components/AuthLayout";
import Spinner from "../components/Spinner";
import { getErrorMessage } from "../lib/api";
import { login } from "../lib/auth";

function CitizenLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [shake, setShake] = useState(0);

  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (submitting) return;

    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      setShake((n) => n + 1);
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(email, password, "citizen");
      toast.success(`Welcome back${user.name ? `, ${user.name.split(" ")[0]}` : ""}!`);
      navigate("/portal", { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, "Login failed. Please try again."));
      setShake((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title="👤 Citizen Login" subtitle="Login to access the Citizen Portal" onSubmit={handleLogin} shake={shake}>
      <input
        type="email"
        placeholder="Email"
        autoComplete="email"
        className={authInputClass}
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setError("");
        }}
        required
      />
      <input
        type="password"
        placeholder="Password"
        autoComplete="current-password"
        className={authInputClass}
        value={password}
        onChange={(e) => {
          setPassword(e.target.value);
          setError("");
        }}
        required
      />

      {error && (
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-red-600 text-sm mt-4" role="alert">
          ⚠ {error}
        </motion.p>
      )}

      <motion.button
        type="submit"
        disabled={submitting}
        whileHover={submitting ? undefined : { scale: 1.02 }}
        whileTap={submitting ? undefined : { scale: 0.98 }}
        className="w-full mt-8 bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl font-semibold transition-colors disabled:opacity-70"
      >
        {submitting ? <Spinner label="Logging in..." /> : "Login"}
      </motion.button>

      <p className="text-center mt-6">
        Don&apos;t have an account?
        <Link to="/citizen-signup" className="text-blue-600 font-semibold ml-2 hover:underline">
          Sign Up
        </Link>
      </p>
    </AuthLayout>
  );
}

export default CitizenLogin;
