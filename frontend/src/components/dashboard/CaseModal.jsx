import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import toast from "react-hot-toast";
import { api, getErrorMessage } from "../../lib/api";
import { caseId, riskBadgeClass, statusClass } from "../../lib/risk";
import { ENTITY_TYPES, getCreatedAt } from "../../lib/reportStats";
import Spinner from "../Spinner";

const STATUSES = ["Active", "Under Investigation", "Resolved", "Closed"];

const EVENT_STYLES = {
  created: { icon: "📩", color: "bg-blue-600" },
  status: { icon: "📂", color: "bg-amber-500" },
  assigned: { icon: "👮", color: "bg-purple-600" },
  note: { icon: "📝", color: "bg-slate-500" },
};

function Section({ title, children, action }) {
  return (
    <section className="mt-6">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h3 className="font-bold text-lg">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function LoadingBody() {
  return (
    <div className="px-6 sm:px-8 pb-8 space-y-4 mt-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-20 rounded-xl" />
        ))}
      </div>
      <div className="skeleton h-24 rounded-xl" />
      <div className="skeleton h-40 rounded-xl" />
    </div>
  );
}

function CaseModal({ reportId, officers, currentUserId, onClose, onOpenCase, onChanged }) {
  const [report, setReport] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(null);
  const [note, setNote] = useState("");
  const [imageFailed, setImageFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/reports/${reportId}`);
      setReport(data);
      setLoadError(null);
    } catch (error) {
      setLoadError(getErrorMessage(error, "Could not load this case."));
    }
  }, [reportId]);

  useEffect(() => {
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load]);

  // Close with Escape and stop the page behind from scrolling.
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  // Runs a change on the server and shows the updated case it returns.
  const save = async (what, request, success) => {
    setSaving(what);
    try {
      const { data } = await request();
      setReport((current) => ({ ...data.report, related: current?.related || [] }));
      onChanged?.(data.report);
      if (success) toast.success(success);
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error, "Could not update the case."));
      return false;
    } finally {
      setSaving(null);
    }
  };

  const changeStatus = (status) => {
    if (status === report.status) return;
    save("status", () => api.patch(`/report/${report._id}/status`, { status }), `Case marked as ${status}`);
  };

  const assign = (officerId) =>
    save(
      "assign",
      () => api.patch(`/report/${report._id}/assign`, { officer_id: officerId || null }),
      officerId ? "Officer assigned" : "Officer unassigned",
    );

  const addNote = async (e) => {
    e.preventDefault();
    const text = note.trim();
    if (!text) return;
    if (await save("note", () => api.post(`/report/${report._id}/notes`, { text }), "Note added")) setNote("");
  };

  const downloadPdf = async () => {
    const { generatePdf } = await import("../../utils/pdfGenerator");
    generatePdf(report, caseId(report));
  };

  const created = getCreatedAt(report);
  const assignedId = report?.assigned_to?.id || "";

  return (
    <motion.div
      className="fixed inset-0 z-[2000] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="case-title"
        initial={{ opacity: 0, y: 40, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 30, scale: 0.97 }}
        transition={{ type: "spring", stiffness: 320, damping: 30 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl w-[960px] max-w-full max-h-[90vh] overflow-y-auto shadow-2xl"
      >
        <header className="sticky top-0 z-10 bg-white/95 backdrop-blur flex justify-between items-center px-6 sm:px-8 py-4 border-b">
          <div>
            <h2 id="case-title" className="text-2xl sm:text-3xl font-bold">
              🚔 Case {report ? caseId(report) : "…"}
            </h2>
            <p className="text-gray-500 text-sm">
              {created ? created.toLocaleString() : ""}
              {report && (
                <span className={`ml-2 px-2 py-0.5 rounded-full text-xs font-semibold border ${statusClass(report.status)}`}>
                  {report.status}
                </span>
              )}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 rounded-full bg-red-100 hover:bg-red-600 hover:text-white text-red-600 text-xl font-bold transition-colors"
          >
            ✕
          </button>
        </header>

        {loadError && (
          <div className="p-8 text-center">
            <p className="text-red-600">{loadError}</p>
            <button onClick={load} className="mt-4 font-semibold text-blue-700 underline">
              Try again
            </button>
          </div>
        )}

        {!report && !loadError && <LoadingBody />}

        {report && (
          <div className="px-6 sm:px-8 pb-8">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
              <div className="bg-gray-50 rounded-xl p-4">
                <p className="text-gray-500 text-sm">Scam Type</p>
                <p className="font-bold mt-1">{report.type}</p>
              </div>
              <div className="bg-gray-50 rounded-xl p-4">
                <p className="text-gray-500 text-sm">Risk</p>
                <span className={`inline-block mt-1 px-3 py-1 rounded-full text-white text-sm font-semibold ${riskBadgeClass(report.risk)}`}>
                  {report.risk} · {report.score ?? 0}%
                </span>
              </div>
              <div className="bg-gray-50 rounded-xl p-4">
                <p className="text-gray-500 text-sm">City</p>
                <p className="font-bold mt-1">📍 {report.city || "Unknown"}</p>
              </div>
              <div className="bg-gray-50 rounded-xl p-4">
                <p className="text-gray-500 text-sm">Confidence</p>
                <p className="font-bold mt-1 text-blue-600">{report.confidence ?? "—"}%</p>
                <p className="text-xs text-gray-500 mt-1">{report.engine === "ai" ? "✨ Claude AI" : "⚙️ Keyword engine"}</p>
              </div>
            </div>

            {report.summary && <p className="mt-5 bg-slate-50 border rounded-xl p-4 text-slate-800">{report.summary}</p>}

            {report.reporter_email && (
              <p className="mt-4 text-sm text-gray-600">
                👤 Reported by <b>{report.reporter_name || "Citizen"}</b> ·{" "}
                <a href={`mailto:${report.reporter_email}`} className="text-blue-600 hover:underline">
                  {report.reporter_email}
                </a>
              </p>
            )}

            {/* Case management */}
            <div className="mt-6 grid md:grid-cols-2 gap-4">
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                <p className="font-semibold mb-3">Case status {saving === "status" && <Spinner className="w-4 h-4 ml-2" />}</p>
                <div className="flex flex-wrap gap-2">
                  {STATUSES.map((status) => (
                    <button
                      key={status}
                      disabled={Boolean(saving)}
                      onClick={() => changeStatus(status)}
                      aria-pressed={report.status === status}
                      className={`px-3 py-1.5 rounded-full text-sm font-semibold border transition-colors disabled:opacity-60 ${
                        report.status === status ? "bg-blue-600 text-white border-blue-600" : "bg-white hover:bg-blue-100 border-blue-200"
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-purple-50 border border-purple-200 rounded-xl p-4">
                <label htmlFor="assign-officer" className="font-semibold block mb-3">
                  👮 Assigned officer {saving === "assign" && <Spinner className="w-4 h-4 ml-2" />}
                </label>
                <div className="flex flex-wrap gap-2">
                  <select
                    id="assign-officer"
                    value={assignedId}
                    disabled={Boolean(saving)}
                    onChange={(e) => assign(e.target.value)}
                    className="flex-1 min-w-[180px] border rounded-lg p-2 bg-white"
                  >
                    <option value="">Unassigned</option>
                    {officers.map((officer) => (
                      <option key={officer.id} value={officer.id}>
                        {officer.name}
                      </option>
                    ))}
                  </select>
                  {assignedId !== currentUserId && (
                    <button
                      onClick={() => assign(currentUserId)}
                      disabled={Boolean(saving)}
                      className="px-3 py-2 rounded-lg bg-purple-600 text-white text-sm font-semibold hover:bg-purple-700 disabled:opacity-60"
                    >
                      Assign to me
                    </button>
                  )}
                </div>
              </div>
            </div>

            {report.content && (
              <Section title={report.kind === "url" ? "🔗 Reported Link" : "💬 Original Message"}>
                <p className="bg-gray-100 rounded-xl p-4 whitespace-pre-wrap break-words text-sm max-h-60 overflow-y-auto">
                  {report.content}
                </p>
              </Section>
            )}

            {(report.image || report.extracted_text) && (
              <Section title="📷 Digital Evidence">
                <div className="grid md:grid-cols-2 gap-4">
                  {report.image && (
                    <div className="border rounded-xl p-3 bg-gray-50">
                      {imageFailed ? (
                        <div className="h-60 flex items-center justify-center text-gray-400 text-center text-sm">
                          Screenshot is no longer available on the server.
                        </div>
                      ) : (
                        <a href={report.image} target="_blank" rel="noreferrer">
                          <img
                            src={report.image}
                            alt="Screenshot evidence"
                            onError={() => setImageFailed(true)}
                            className="w-full h-60 object-contain rounded-lg"
                          />
                        </a>
                      )}
                    </div>
                  )}
                  {report.extracted_text && (
                    <div className="bg-gray-100 rounded-xl p-4 max-h-72 overflow-y-auto">
                      <h4 className="font-bold mb-2">📄 Text in the screenshot</h4>
                      <p className="whitespace-pre-wrap text-sm">{report.extracted_text}</p>
                    </div>
                  )}
                </div>
              </Section>
            )}

            <Section title="🕵️ Extracted Entities">
              <div className="grid sm:grid-cols-2 gap-3">
                {ENTITY_TYPES.map(({ key, label, icon }) => (
                  <div key={key} className="bg-slate-900 text-white rounded-xl p-3">
                    <p className="text-gray-400 text-xs">
                      {icon} {label}
                    </p>
                    <p className="font-semibold mt-1 break-all text-sm">
                      {report[key]?.length ? report[key].join(", ") : <span className="text-gray-500">Not found</span>}
                    </p>
                  </div>
                ))}
              </div>
            </Section>

            {report.related?.length > 0 && (
              <Section title={`🕸 Linked Cases (${report.related.length})`}>
                <div className="space-y-2">
                  {report.related.map(({ report: other, shared }) => (
                    <button
                      key={other._id}
                      onClick={() => onOpenCase(other._id)}
                      className="w-full text-left flex flex-wrap justify-between items-center gap-2 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-xl p-3 transition-colors"
                    >
                      <span className="font-semibold">
                        {caseId(other)} · {other.type} · {other.city}
                      </span>
                      <span className="text-sm text-purple-700 break-all">Shares: {shared.join(", ")}</span>
                    </button>
                  ))}
                </div>
              </Section>
            )}

            <div className="grid md:grid-cols-2 gap-6">
              <Section title="🚨 Findings">
                {report.findings?.length ? (
                  <div className="flex flex-wrap gap-2">
                    {report.findings.map((item) => (
                      <span key={item} className="bg-red-100 text-red-700 px-3 py-1 rounded-full text-sm font-semibold">
                        {item}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-gray-500">No suspicious indicators recorded.</p>
                )}
                {report.explanation?.length > 0 && (
                  <ul className="list-disc pl-5 space-y-1 mt-4 text-sm text-gray-700">
                    {report.explanation.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section title="✅ Recommended Actions">
                <ul className="list-disc pl-5 space-y-1">
                  {(report.recommendation?.length
                    ? report.recommendation
                    : ["Verify the complaint with the citizen.", "Preserve all digital evidence."]
                  ).map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </Section>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <Section title={`📝 Case Notes (${report.notes?.length || 0})`}>
                <form onSubmit={addNote} className="flex flex-col gap-2">
                  <label htmlFor="case-note" className="sr-only">
                    Add a case note
                  </label>
                  <textarea
                    id="case-note"
                    value={note}
                    maxLength={2000}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Add an internal note (not visible to the citizen)…"
                    rows={3}
                    className="border rounded-lg p-3 outline-none focus:ring-4 focus:ring-blue-100 focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={!note.trim() || Boolean(saving)}
                    className="self-end px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold disabled:opacity-50"
                  >
                    {saving === "note" ? <Spinner label="Saving" /> : "Add note"}
                  </button>
                </form>
                <ul className="mt-4 space-y-3 max-h-64 overflow-y-auto">
                  <AnimatePresence initial={false}>
                    {[...(report.notes || [])].reverse().map((item) => (
                      <motion.li
                        key={item.id}
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-yellow-50 border border-yellow-200 rounded-lg p-3"
                      >
                        <p className="text-sm whitespace-pre-wrap">{item.text}</p>
                        <p className="text-xs text-gray-500 mt-1">
                          {item.author_name} · {new Date(item.created_at).toLocaleString()}
                        </p>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              </Section>

              <Section title="🕒 Activity">
                <ol className="relative border-l-2 border-gray-200 ml-2 space-y-4 max-h-96 overflow-y-auto">
                  {[...(report.events || [])].reverse().map((event, index) => {
                    const style = EVENT_STYLES[event.type] || EVENT_STYLES.note;
                    return (
                      <li key={`${event.at}-${index}`} className="ml-6">
                        <span className={`absolute -left-[9px] mt-1 w-4 h-4 rounded-full ring-4 ring-white ${style.color}`} />
                        <p className="font-semibold">
                          {style.icon} {event.detail}
                        </p>
                        <p className="text-sm text-gray-500">
                          {event.by_name} · {event.at ? new Date(event.at).toLocaleString() : ""}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              </Section>
            </div>

            <motion.button
              onClick={downloadPdf}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="mt-8 w-full py-3 rounded-xl font-bold text-white bg-gradient-to-r from-indigo-600 to-blue-500 shadow-lg"
            >
              📑 Download Case Report (PDF)
            </motion.button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

export default CaseModal;
