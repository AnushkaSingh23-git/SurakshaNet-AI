import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";

import Spinner from "../components/Spinner";
import { api, getErrorMessage } from "../lib/api";
import { getCreatedAt, timeAgo } from "../lib/reportStats";
import { caseId, riskBadgeClass, statusClass } from "../lib/risk";

const STEPS = ["Active", "Under Investigation", "Resolved"];

function Progress({ status }) {
  const closed = status === "Closed";
  const current = closed ? STEPS.length - 1 : Math.max(0, STEPS.indexOf(status));
  return (
    <div className="flex items-center gap-2 mt-4" aria-label={`Case status: ${status}`}>
      {STEPS.map((step, i) => (
        <div key={step} className="flex-1">
          <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
            <motion.div
              className={i <= current ? (closed ? "h-full bg-slate-500" : "h-full bg-gradient-to-r from-blue-600 to-cyan-500") : "h-full"}
              initial={{ width: 0 }}
              animate={{ width: i <= current ? "100%" : "0%" }}
              transition={{ duration: 0.5, delay: i * 0.15 }}
            />
          </div>
          <p className={`text-xs mt-1 ${i <= current ? "text-slate-800 font-semibold" : "text-slate-400"}`}>
            {closed && i === STEPS.length - 1 ? "Closed" : step}
          </p>
        </div>
      ))}
    </div>
  );
}

function ReportCard({ report, index }) {
  const [open, setOpen] = useState(false);
  const created = getCreatedAt(report);

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 8) * 0.05 }}
      className="bg-white rounded-2xl shadow-lg border border-slate-200 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-sm text-slate-500">{caseId(report)}</p>
          <h2 className="text-xl font-bold text-slate-800 mt-1">{report.type || "Reported scam"}</h2>
          <p className="text-sm text-slate-500 mt-1">
            📍 {report.city} · Reported {timeAgo(created)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className={`px-3 py-1 rounded-full text-white text-sm font-semibold ${riskBadgeClass(report.risk)}`}>
            {report.risk} Risk
          </span>
          <span className={`px-3 py-1 rounded-full border text-sm font-semibold ${statusClass(report.status)}`}>
            {report.status}
          </span>
        </div>
      </div>

      <Progress status={report.status} />

      {report.assigned_officer && (
        <p className="mt-4 text-sm text-slate-700">
          👮 Investigating officer: <b>{report.assigned_officer}</b>
        </p>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="mt-4 text-sm font-semibold text-blue-700 hover:text-blue-900"
      >
        {open ? "Hide case history ▲" : "Show case history ▼"}
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            {report.summary && <p className="mt-4 text-slate-700">{report.summary}</p>}
            <ol className="relative border-l-2 border-slate-200 ml-2 mt-4 space-y-4">
              {[...report.events].reverse().map((event, i) => (
                <li key={`${event.at}-${i}`} className="ml-5">
                  <span className="absolute -left-[7px] mt-1.5 w-3 h-3 rounded-full bg-blue-600 ring-4 ring-white" />
                  <p className="font-medium text-slate-800">{event.detail}</p>
                  <p className="text-xs text-slate-500">{event.at ? new Date(event.at).toLocaleString() : ""}</p>
                </li>
              ))}
            </ol>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

function MyReports() {
  const [reports, setReports] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const { data } = await api.get("/my-reports");
      setReports(Array.isArray(data) ? data : []);
      setError(null);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load your reports."));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    // Status changes made by officers appear without a manual refresh.
    const timer = setInterval(() => !document.hidden && load(), 30000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-gradient-to-r from-slate-900 via-blue-900 to-cyan-700 text-white">
        <div className="max-w-4xl mx-auto px-6 py-10 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl sm:text-4xl font-extrabold">📁 My Reports</h1>
            <p className="text-cyan-200 mt-2">Follow what the police are doing about the scams you reported.</p>
          </div>
          <button
            onClick={load}
            disabled={refreshing}
            className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 font-semibold disabled:opacity-60"
          >
            {refreshing ? <Spinner label="Refreshing" /> : "🔄 Refresh"}
          </button>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-6 py-8">
        {error && (
          <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 text-red-700 p-4">
            {error}
          </div>
        )}

        {reports === null && !error && (
          <div className="space-y-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-40 rounded-2xl" />
            ))}
          </div>
        )}

        {reports?.length === 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-2xl shadow p-10 text-center"
          >
            <p className="text-5xl">🗂</p>
            <h2 className="text-xl font-bold mt-4">No reports yet</h2>
            <p className="text-slate-500 mt-2">When you report a scam from the portal, you can track it here.</p>
            <Link
              to="/portal"
              className="inline-block mt-6 px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700"
            >
              Check a message
            </Link>
          </motion.div>
        )}

        {reports?.length > 0 && (
          <ul className="space-y-5">
            {reports.map((report, i) => (
              <ReportCard key={report._id} report={report} index={i} />
            ))}
          </ul>
        )}

        <p className="text-sm text-slate-500 mt-8 text-center">
          Lost money? Call the National Cyber Crime Helpline <b>1930</b> or file a complaint at{" "}
          <a href="https://cybercrime.gov.in" target="_blank" rel="noreferrer" className="text-blue-700 underline">
            cybercrime.gov.in
          </a>
          .
        </p>
      </div>
    </div>
  );
}

export default MyReports;
