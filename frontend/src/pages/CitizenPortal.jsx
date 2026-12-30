import { useState } from "react";
import { motion } from "framer-motion";
import InputPanel from "../components/InputPanel";
import ResultPanel from "../components/ResultPanel";
import logo2 from "../assets/logo2.png";
import { useSession } from "../lib/auth";

function CitizenPortal() {
  const [analysisResult, setAnalysisResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState("text");
  const session = useSession();
  const firstName = session?.user?.name?.split(" ")[0];

  const handleStart = (analysisMode) => {
    setMode(analysisMode);
    setAnalysisResult(null);
    setLoading(true);
  };

  const handleResult = (result) => {
    setAnalysisResult(result);
    setLoading(false);
    // On phones the result appears below the form, so bring it into view.
    if (window.innerWidth < 1024) {
      setTimeout(() => {
        document.getElementById("analysis-result")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-gradient-to-r from-slate-900 via-blue-900 to-cyan-700 text-white shadow-2xl overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 py-12">
          <div className="flex flex-col lg:flex-row items-center justify-between gap-8">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="flex items-center gap-5"
            >
              <motion.img
                src={logo2}
                alt="SurakshaNet AI"
                className="h-20 sm:h-24 w-auto"
                animate={{ y: [0, -6, 0] }}
                transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
              />
              <div>
                <h1 className="text-3xl sm:text-5xl font-extrabold">
                  {firstName ? `Welcome, ${firstName}` : "SurakshaNet AI"}
                </h1>
                <p className="text-cyan-300 text-lg sm:text-xl mt-2">AI Powered Citizen Fraud Analyzer</p>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="bg-white/10 backdrop-blur-md rounded-2xl px-8 py-5 shadow-xl"
            >
              <h3 className="text-2xl font-bold">🛡 Stay Safe</h3>
              <p className="text-blue-100 mt-2">
                Cyber Helpline: <b className="text-white">1930</b>
              </p>
            </motion.div>
          </div>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.35, duration: 0.6 }}
            className="mt-10 max-w-4xl text-lg text-blue-100 leading-8"
          >
            Analyze suspicious SMS, WhatsApp messages, emails, websites and screenshots using AI. Get
            an instant risk assessment, extracted evidence, fraud explanation and actionable
            recommendations to stay protected from cyber criminals.
          </motion.p>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10">
        <div className="grid lg:grid-cols-2 gap-8 items-start">
          <InputPanel
            loading={loading}
            onStart={handleStart}
            onResult={handleResult}
            onError={() => setLoading(false)}
          />

          <div id="analysis-result" className="scroll-mt-20">
            <ResultPanel analysisResult={analysisResult} loading={loading} mode={mode} />
          </div>
        </div>
      </div>
    </div>
  );
}

export default CitizenPortal;
