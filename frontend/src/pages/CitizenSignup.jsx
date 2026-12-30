import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import AuthLayout, { authInputClass } from "../components/AuthLayout";
import Spinner from "../components/Spinner";
import { getErrorMessage } from "../lib/api";
import { signup } from "../lib/auth";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function CitizenSignup() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirmPassword: "" });
  const [error, setError] = useState("");
  const [shake, setShake] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    setError("");
  };

  const fail = (message) => {
    setError(message);
    setShake((n) => n + 1);
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    if (submitting) return;

    if (!form.name.trim()) return fail("Please enter your full name.");
    if (!EMAIL_RE.test(form.email.trim())) return fail("Please enter a valid email address.");
    if (form.password.length < 6) return fail("Password must be at least 6 characters.");
    if (form.password !== form.confirmPassword) return fail("Passwords do not match.");

    setSubmitting(true);
    try {
      const user = await signup(form);
      toast.success(`Welcome to SurakshaNet, ${user.name.split(" ")[0]}!`);
      navigate("/portal", { replace: true });
    } catch (err) {
      fail(getErrorMessage(err, "Could not create your account. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  const strength =
    form.password.length === 0 ? 0 : form.password.length < 6 ? 1 : /\d/.test(form.password) && form.password.length >= 8 ? 3 : 2;

  return (
    <AuthLayout title="👤 Citizen Sign Up" subtitle="Create your SurakshaNet account" onSubmit={handleSignup} shake={shake}>
      <input type="text" name="name" placeholder="Full Name" autoComplete="name" value={form.name} onChange={handleChange} className={authInputClass} required />
      <input type="email" name="email" placeholder="Email" autoComplete="email" value={form.email} onChange={handleChange} className={authInputClass} required />
      <input type="password" name="password" placeholder="Password (min 6 characters)" autoComplete="new-password" value={form.password} onChange={handleChange} className={authInputClass} required />

      <div className="flex gap-1 mt-2" aria-hidden="true">
        {[1, 2, 3].map((level) => (
          <motion.div
            key={level}
            className="h-1.5 flex-1 rounded-full bg-gray-200 overflow-hidden"
          >
            <motion.div
              className={`h-full ${strength === 1 ? "bg-red-500" : strength === 2 ? "bg-amber-500" : "bg-green-500"}`}
              initial={false}
              animate={{ width: strength >= level ? "100%" : "0%" }}
              transition={{ duration: 0.3 }}
            />
          </motion.div>
        ))}
      </div>

      <input type="password" name="confirmPassword" placeholder="Confirm Password" autoComplete="new-password" value={form.confirmPassword} onChange={handleChange} className={authInputClass} required />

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
        {submitting ? <Spinner label="Creating account..." /> : "Create Account"}
      </motion.button>

      <p className="text-center mt-6">
        Already have an account?
        <Link to="/citizen-login" className="text-blue-600 font-semibold ml-2 hover:underline">
          Login
        </Link>
      </p>
    </AuthLayout>
  );
}

export default CitizenSignup;
