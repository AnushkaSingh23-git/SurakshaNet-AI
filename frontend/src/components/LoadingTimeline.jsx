import { useEffect, useState } from "react";
import { motion } from "framer-motion";

const STEPS = {
  text: ["🔍 Reading message", "🧠 Detecting scam patterns", "📊 Calculating risk score", "📄 Generating AI report"],
  url: ["🌐 Parsing website address", "🕵️ Checking phishing indicators", "📊 Calculating risk score", "📄 Generating AI report"],
  image: ["🖼 Uploading screenshot", "🔤 Reading the screenshot", "🧠 Detecting scam patterns", "📄 Generating AI report"],
};

function LoadingTimeline({ mode = "text" }) {
  const steps = STEPS[mode] || STEPS.text;
  const [active, setActive] = useState(0);

  // Advance through the steps; the last one keeps spinning until the result arrives.
  useEffect(() => {
    const timer = setInterval(() => {
      setActive((current) => Math.min(current + 1, steps.length - 1));
    }, mode === "image" ? 1600 : 700);
    return () => clearInterval(timer);
  }, [mode, steps.length]);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      className="bg-white/90 backdrop-blur-xl rounded-3xl shadow-2xl border border-gray-200 p-8"
      aria-live="polite"
    >
      <h2 className="text-2xl font-bold mb-2">🤖 AI Analysis in Progress</h2>
      <p className="text-gray-500 mb-8">
        {mode === "image"
          ? "Reading text from your screenshot can take up to a minute."
          : "This usually takes a few seconds."}
      </p>

      <div className="space-y-4">
        {steps.map((step, index) => {
          const done = index < active;
          const current = index === active;
          return (
            <motion.div
              key={step}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.1 }}
              className={`flex items-center justify-between p-4 border rounded-xl transition-colors duration-300 ${
                done
                  ? "border-green-300 bg-green-50"
                  : current
                    ? "border-blue-300 bg-blue-50"
                    : "border-gray-200 opacity-60"
              }`}
            >
              <span className="font-medium">{step}</span>

              {done ? (
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring", stiffness: 500, damping: 20 }}
                  className="w-6 h-6 rounded-full bg-green-500 text-white text-sm flex items-center justify-center"
                >
                  ✓
                </motion.span>
              ) : current ? (
                <span className="w-6 h-6 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
              ) : (
                <span className="w-6 h-6 rounded-full border-2 border-gray-300" />
              )}
            </motion.div>
          );
        })}
      </div>

      <div className="mt-8 h-2 rounded-full bg-gray-200 overflow-hidden">
        <motion.div
          className="h-full bg-gradient-to-r from-blue-600 to-cyan-400"
          initial={{ width: "5%" }}
          animate={{ width: `${((active + 1) / steps.length) * 90}%` }}
          transition={{ duration: 0.6, ease: "easeOut" }}
        />
      </div>
    </motion.div>
  );
}

export default LoadingTimeline;
