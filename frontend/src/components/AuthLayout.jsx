import { motion } from "framer-motion";

// Shared animated wrapper for the citizen login / sign-up screens.
function AuthLayout({ title, subtitle, onSubmit, shake = 0, children }) {
  return (
    <div className="min-h-[calc(100vh-4rem)] bg-gradient-to-br from-slate-900 to-blue-900 flex justify-center items-center p-6 overflow-hidden">
      <motion.form
        key={shake}
        onSubmit={onSubmit}
        noValidate
        initial={shake ? { x: 0 } : { opacity: 0, y: 30, scale: 0.97 }}
        animate={shake ? { x: [0, -12, 12, -8, 8, 0] } : { opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: shake ? 0.4 : 0.5, ease: "easeOut" }}
        className="bg-white rounded-3xl shadow-2xl p-8 sm:p-10 w-full max-w-md"
      >
        <h1 className="text-3xl font-bold text-center">{title}</h1>
        <p className="text-center text-gray-500 mt-2 mb-6">{subtitle}</p>
        {children}
      </motion.form>
    </div>
  );
}

export const authInputClass =
  "w-full mt-4 border border-gray-300 rounded-xl p-3 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100 transition";

export default AuthLayout;
