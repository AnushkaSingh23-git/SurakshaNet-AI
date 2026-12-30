import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CircularProgressbar, buildStyles } from "react-circular-progressbar";
import "react-circular-progressbar/dist/styles.css";
import GaugeComponent from "react-gauge-component";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";

import LoadingTimeline from "./LoadingTimeline";
import Spinner from "./Spinner";
import { api, getErrorMessage } from "../lib/api";
import { CITIES } from "../lib/cities";
import { riskEmoji, riskGradientClass } from "../lib/risk";

const container = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08 } },
};

const section = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: "easeOut" } },
};

const joinOr = (list, fallback = "Not Found") => (list?.length ? list.join(", ") : fallback);

// Builds the "why" explanation from the actual result instead of fixed text.
function buildReasons(result) {
  const reasons = [];
  const findings = result.findings || [];

  if (findings.length) {
    reasons.push(
      `Matched ${findings.length} suspicious indicator${findings.length > 1 ? "s" : ""}: ${findings
        .slice(0, 5)
        .join(", ")}${findings.length > 5 ? "…" : ""}.`,
    );
  }
  if (result.upi?.length) reasons.push("Contains UPI payment IDs — scammers use these to collect money.");
  if (result.phone?.length) reasons.push("Contains phone numbers that may belong to the fraudster.");
  if (result.website?.length && result.type !== "Safe Website")
    reasons.push("Contains links that may lead to phishing pages.");
  if (result.type && !/No Major|Safe|Invalid/.test(result.type))
    reasons.push(`Pattern resembles known ${result.type} cases.`);
  reasons.push(`Overall risk score is ${result.score}% (High ≥ 70%, Medium ≥ 35%).`);

  if (!findings.length && result.risk === "Low") {
    return ["No known scam keywords or phishing patterns were found.", ...reasons.slice(-1)];
  }
  return reasons;
}

function EmptyState() {
  return (
    <motion.div
      initial={{ opacity: 0, x: 30 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
      className="bg-white/90 backdrop-blur-xl rounded-3xl shadow-2xl border border-gray-200 p-8 flex flex-col items-center justify-center text-center min-h-[400px]"
    >
      <motion.div
        className="text-7xl"
        animate={{ y: [0, -10, 0] }}
        transition={{ repeat: Infinity, duration: 3, ease: "easeInOut" }}
      >
        🛡
      </motion.div>
      <h2 className="text-2xl font-bold mt-6 text-slate-800">Your AI report will appear here</h2>
      <p className="text-gray-500 mt-3 max-w-sm leading-7">
        Paste a message, enter a URL or upload a screenshot, then press{" "}
        <b>Analyze with AI</b> to get a risk score, extracted evidence and safety advice.
      </p>
    </motion.div>
  );
}

function ResultPanel({ analysisResult, loading, mode }) {
  if (loading) return <LoadingTimeline mode={mode} />;
  if (!analysisResult) return <EmptyState />;
  return <ResultDetails result={analysisResult} />;
}

function ResultDetails({ result }) {
  const [city, setCity] = useState("");
  const [reporting, setReporting] = useState(false);
  const [reportedCase, setReportedCase] = useState(null);
  const reported = Boolean(reportedCase);
  const isAi = result.engine === "ai";
  const [downloading, setDownloading] = useState(false);
  const [confidence, setConfidence] = useState(0);
  const completedAt = useMemo(() => new Date().toLocaleTimeString(), []);

  // Animate the confidence ring from 0 once the panel is visible.
  useEffect(() => {
    const timer = setTimeout(() => setConfidence(result.confidence || 0), 250);
    return () => clearTimeout(timer);
  }, [result.confidence]);

  const reasons = useMemo(() => buildReasons(result), [result]);

  const evidence = [
    { icon: "📞", label: "Phone Number", value: joinOr(result.phone) },
    { icon: "💳", label: "UPI ID", value: joinOr(result.upi) },
    { icon: "🏦", label: "Bank", value: joinOr(result.bank) },
    { icon: "🌐", label: "Website", value: joinOr(result.website) },
    { icon: "📧", label: "Email", value: joinOr(result.email), wide: true },
  ];

  const handleReport = async () => {
    if (reported || reporting) return;
    if (!city) {
      toast.error("Please select the city where this happened.");
      return;
    }
    if (!result.analysis_id) {
      toast.error("This analysis could not be saved, so it cannot be reported. Please analyse it again.");
      return;
    }

    setReporting(true);
    try {
      // Only the analysis id is sent: the server reports the result it produced itself.
      const { data } = await api.post("/report", { analysis_id: result.analysis_id, city });
      setReportedCase(data.case_id || "submitted");
      toast.success(`Report ${data.case_id || ""} submitted to the police.`);
    } catch (error) {
      console.error(error);
      toast.error(getErrorMessage(error, "Failed to submit report."));
    } finally {
      setReporting(false);
    }
  };

  const handleDownload = async () => {
    setDownloading(true);
    try {
      // jsPDF is large, so load it only when a report is actually downloaded.
      const { generatePdf } = await import("../utils/pdfGenerator");
      generatePdf(result, reportedCase && reportedCase !== "submitted" ? reportedCase : undefined);
      toast.success("Report downloaded successfully!");
    } catch (error) {
      console.error(error);
      toast.error("Unable to generate the PDF report.");
    } finally {
      setDownloading(false);
    }
  };

  const timeline = [
    { color: "bg-green-500", title: "Content Received", text: "Citizen submitted suspicious content." },
    {
      color: "bg-yellow-500",
      title: result.extracted_text ? "Text Extracted from Screenshot" : "Analysis Started",
      text: isAi
        ? "Claude AI reviewed the content for fraud patterns."
        : "The keyword detection engine processed the content.",
    },
    {
      color: "bg-orange-500",
      title: result.findings?.length ? "Threat Indicators Found" : "No Threat Indicators Found",
      text: `${result.findings?.length || 0} indicator(s) detected.`,
    },
    {
      color: result.risk === "High" ? "bg-red-600" : result.risk === "Medium" ? "bg-amber-500" : "bg-green-600",
      title: `${result.risk} Risk Classified`,
      text: `AI assigned a risk score of ${result.score}%.`,
    },
    { color: "bg-blue-600", title: "Report Ready", text: `Completed at ${completedAt}` },
  ];

  return (
    <motion.div
      variants={container}
      initial="hidden"
      animate="visible"
      className="bg-white/90 backdrop-blur-xl rounded-3xl shadow-2xl border border-gray-200 p-6 sm:p-8"
    >
      <motion.div variants={section} className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">🛡 Analysis Report</h2>
          <span
            title={isAi ? "Analysed by Claude AI" : "Analysed by the keyword engine (AI unavailable)"}
            className={`inline-flex items-center gap-1 mt-2 text-xs font-semibold px-3 py-1 rounded-full ${
              isAi ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-600"
            }`}
          >
            {isAi ? "✨ Claude AI analysis" : "⚙️ Keyword engine"}
          </span>
        </div>
        <motion.span
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 15, delay: 0.2 }}
          className={`inline-flex items-center gap-2 px-6 py-3 rounded-full text-lg font-bold text-white shadow-lg bg-gradient-to-r ${riskGradientClass(result.risk)}`}
        >
          {riskEmoji(result.risk)} {result.risk} Risk
        </motion.span>
      </motion.div>

      {result.summary && (
        <motion.p
          variants={section}
          className={`mb-8 rounded-2xl p-5 text-lg leading-8 border ${
            result.risk === "High"
              ? "bg-red-50 border-red-200 text-red-900"
              : result.risk === "Medium"
                ? "bg-amber-50 border-amber-200 text-amber-900"
                : "bg-green-50 border-green-200 text-green-900"
          }`}
        >
          {result.summary}
        </motion.p>
      )}

      <motion.div variants={section} className="grid sm:grid-cols-5 gap-6 mb-8">
        <div className="sm:col-span-3 bg-white rounded-2xl shadow-lg border border-gray-100 p-4 overflow-hidden">
          <h3 className="font-semibold text-lg mb-2">🎯 AI Risk Meter</h3>
          {/* Fixed-size box: the gauge sizes itself from its parent and overflowed without one. */}
          <div className="relative w-full h-44 overflow-hidden">
          <GaugeComponent
            style={{ width: "100%", height: "100%" }}
            value={result.score}
            type="radial"
            labels={{
              valueLabel: {
                formatTextValue: (value) => `${Math.round(value)}%`,
                style: { fontSize: "32px", fill: "#2563eb", fontWeight: "bold", textShadow: "none" },
              },
              tickLabels: { hideMinMax: true },
            }}
            arc={{
              subArcs: [
                { limit: 35, color: "#22c55e" },
                { limit: 70, color: "#facc15" },
                { color: "#ef4444" },
              ],
            }}
            pointer={{ elastic: true, animationDelay: 200 }}
          />
          </div>
          <div className="flex justify-between mt-2 text-sm text-gray-500">
            <span>🟢 Safe</span>
            <span>🟡 Medium</span>
            <span>🔴 Critical</span>
          </div>
        </div>

        <div className="sm:col-span-2 bg-white rounded-2xl shadow-lg border border-gray-100 p-4 flex flex-col items-center justify-center">
          <h3 className="font-semibold text-lg mb-4">AI Confidence</h3>
          <div className="w-32 h-32">
            <CircularProgressbar
              value={confidence}
              text={`${result.confidence}%`}
              styles={buildStyles({
                textSize: "18px",
                pathColor: "#2563eb",
                textColor: "#111827",
                trailColor: "#e5e7eb",
                pathTransitionDuration: 1.2,
              })}
            />
          </div>
          <p className="mt-4 text-center font-semibold text-slate-700">{result.type}</p>
        </div>
      </motion.div>

      {result.extracted_text && (
        <motion.div variants={section} className="mb-8">
          <h3 className="font-semibold text-lg mb-2">📄 Text Extracted from Screenshot</h3>
          <p className="bg-gray-50 border rounded-xl p-4 text-sm whitespace-pre-wrap max-h-48 overflow-y-auto">
            {result.extracted_text}
          </p>
        </motion.div>
      )}

      <motion.div variants={section} className="mb-8">
        <h3 className="font-semibold text-xl mb-4">🕵️ AI Threat Intelligence</h3>

        <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 text-white p-6 shadow-2xl">
          <div className="grid md:grid-cols-2 gap-4">
            {evidence.map((item) => (
              <div key={item.label} className={`bg-white/10 rounded-xl p-4 ${item.wide ? "md:col-span-2" : ""}`}>
                <p className="text-gray-300 text-sm">
                  {item.icon} {item.label}
                </p>
                <p className={`font-bold mt-2 break-all ${item.value === "Not Found" ? "text-gray-400" : ""}`}>
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-6">
            <p className="font-semibold mb-3">🚨 Detected Indicators</p>
            <div className="flex flex-wrap gap-2">
              {result.findings?.length ? (
                result.findings.map((word, index) => (
                  <motion.span
                    key={word}
                    initial={{ opacity: 0, scale: 0.5 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: 0.4 + index * 0.05 }}
                    className="bg-red-600 px-4 py-1.5 rounded-full text-sm font-semibold"
                  >
                    {word}
                  </motion.span>
                ))
              ) : (
                <span className="bg-green-600 px-4 py-1.5 rounded-full text-sm font-semibold">
                  No suspicious indicators
                </span>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      <motion.div variants={section} className="mb-8 bg-blue-50 border border-blue-200 rounded-xl p-5">
        <h3 className="text-xl font-bold mb-4">🧠 Why did AI mark this as {result.risk} Risk?</h3>
        <ul className="space-y-3">
          {reasons.map((reason) => (
            <li key={reason} className="flex items-start gap-3">
              <span className="text-xl leading-6">{result.risk === "Low" ? "✅" : "⚠️"}</span>
              <p>{reason}</p>
            </li>
          ))}
        </ul>
        {result.explanation?.length > 0 && (
          <details className="mt-4 text-sm text-gray-600">
            <summary className="cursor-pointer font-semibold text-blue-700">Show detailed AI explanation</summary>
            <ul className="list-disc pl-6 mt-2 space-y-1">
              {result.explanation.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </details>
        )}
      </motion.div>

      <motion.div variants={section} className="mb-8">
        <h3 className="font-semibold text-xl mb-3">✅ Recommended Actions</h3>
        <ul className="space-y-2">
          {result.recommendation?.map((item) => (
            <li key={item} className="flex items-start gap-3 bg-green-50 border border-green-200 rounded-lg px-4 py-2">
              <span>👉</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </motion.div>

      <motion.div variants={section} className="mb-8 bg-white rounded-xl border p-5">
        <h3 className="text-xl font-bold mb-5">🕒 AI Investigation Timeline</h3>
        <ol className="relative border-l-2 border-gray-200 ml-2 space-y-5">
          {timeline.map((step, index) => (
            <motion.li
              key={step.title}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.3 + index * 0.12 }}
              className="ml-6"
            >
              <span className={`absolute -left-[9px] mt-1.5 w-4 h-4 rounded-full ring-4 ring-white ${step.color}`} />
              <p className="font-semibold">{step.title}</p>
              <p className="text-sm text-gray-500">{step.text}</p>
            </motion.li>
          ))}
        </ol>
      </motion.div>

      <motion.div variants={section} className="space-y-3">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4">
          <label htmlFor="report-city" className="block font-semibold mb-2">
            📍 Where did this happen?
          </label>
          <select
            id="report-city"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            disabled={reported}
            className="w-full border rounded-xl p-3 bg-white disabled:bg-gray-100"
          >
            <option value="">Select your city</option>
            {CITIES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            <option value="Other">Other</option>
          </select>

          <motion.button
            onClick={handleReport}
            disabled={reporting || reported}
            whileHover={!reported ? { scale: 1.02 } : undefined}
            whileTap={!reported ? { scale: 0.98 } : undefined}
            className={`w-full mt-3 py-4 rounded-2xl font-bold text-lg text-white shadow-xl disabled:cursor-not-allowed ${
              reported ? "bg-green-600" : "bg-gradient-to-r from-red-600 to-orange-500 disabled:opacity-70"
            }`}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={reported ? "done" : reporting ? "sending" : "idle"}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="inline-block"
              >
                {reported ? `✅ Reported to Police${reportedCase !== "submitted" ? ` · ${reportedCase}` : ""}` : reporting ? <Spinner label="Submitting..." /> : "🚨 Report This Scam"}
              </motion.span>
            </AnimatePresence>
          </motion.button>
          {reported && (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-3 text-sm text-center text-gray-700">
              Track the investigation in{" "}
              <Link to="/my-reports" className="font-semibold text-blue-700 underline">
                My Reports
              </Link>
              . If you lost money, call <b>1930</b> immediately.
            </motion.p>
          )}
        </div>

        <motion.button
          onClick={handleDownload}
          disabled={downloading}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="w-full py-4 rounded-2xl font-bold text-lg text-white bg-gradient-to-r from-indigo-600 to-blue-500 shadow-xl disabled:opacity-70"
        >
          {downloading ? <Spinner label="Preparing PDF..." /> : "📑 Download Investigation Report"}
        </motion.button>
      </motion.div>
    </motion.div>
  );
}

export default ResultPanel;
