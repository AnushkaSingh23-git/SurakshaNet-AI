import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";

const ROLES = [
  {
    id: "citizen",
    icon: "👤",
    title: "Citizen",
    text: "Analyze suspicious messages, upload screenshots, generate AI reports and report cyber fraud.",
    button: "Continue as Citizen",
    buttonClass: "bg-blue-600 group-hover:bg-blue-700",
    glow: "hover:shadow-blue-500/40",
  },
  {
    id: "police",
    icon: "👮",
    title: "Police Officer",
    text: "Access the investigation dashboard, heatmaps, fraud networks and analytics.",
    button: "Continue as Police",
    buttonClass: "bg-red-600 group-hover:bg-red-700",
    glow: "hover:shadow-red-500/40",
  },
];

function RoleSelection() {
  const navigate = useNavigate();

  const choose = (role) => {
    // The citizen login page links to sign-up for new users.
    navigate(role === "police" ? "/login" : "/citizen-login");
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 flex items-center justify-center px-6 py-12">
      <div className="max-w-5xl w-full">
        <motion.h1
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-4xl sm:text-5xl font-bold text-white text-center"
        >
          🛡 SurakshaNet AI
        </motion.h1>
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.15 }}
          className="text-center text-gray-300 mt-4 text-lg"
        >
          AI Powered Cyber Fraud Detection & Investigation Platform
        </motion.p>

        <h2 className="text-center text-white text-2xl font-semibold mt-16">Choose Your Role</h2>

        <div className="grid md:grid-cols-2 gap-8 mt-10">
          {ROLES.map((role, index) => (
            <motion.button
              key={role.id}
              type="button"
              onClick={() => choose(role.id)}
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 + index * 0.15, duration: 0.5, ease: "easeOut" }}
              whileHover={{ y: -8, scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className={`group text-left rounded-3xl bg-white p-8 shadow-xl hover:shadow-2xl ${role.glow} transition-shadow focus:outline-none focus-visible:ring-4 focus-visible:ring-cyan-400`}
            >
              <motion.div
                className="text-6xl inline-block"
                whileHover={{ rotate: [0, -10, 10, 0] }}
                transition={{ duration: 0.5 }}
              >
                {role.icon}
              </motion.div>
              <h3 className="text-3xl font-bold mt-6">{role.title}</h3>
              <p className="text-gray-600 mt-4">{role.text}</p>
              <span
                className={`mt-8 block w-full text-center text-white py-3 rounded-xl font-semibold transition-colors ${role.buttonClass}`}
              >
                {role.button} →
              </span>
            </motion.button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default RoleSelection;
