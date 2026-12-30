export const riskBadgeClass = (risk) =>
  risk === "High" ? "bg-red-600" : risk === "Medium" ? "bg-amber-500" : "bg-green-600";

export const riskGradientClass = (risk) =>
  risk === "High"
    ? "from-red-600 to-rose-500"
    : risk === "Medium"
      ? "from-amber-500 to-orange-400"
      : "from-green-600 to-emerald-500";

export const riskEmoji = (risk) => (risk === "High" ? "🔴" : risk === "Medium" ? "🟡" : "🟢");

// Stable, human-friendly case id: the server's case_id, else derived from the MongoDB id.
export const caseId = (report, index = 0) =>
  report?.case_id || (report?._id ? `SRK-${report._id.slice(-6).toUpperCase()}` : `SRK-${1001 + index}`);

export const STATUS_STYLES = {
  Active: "bg-red-100 text-red-700 border-red-200",
  "Under Investigation": "bg-amber-100 text-amber-800 border-amber-200",
  Resolved: "bg-green-100 text-green-700 border-green-200",
  Closed: "bg-slate-200 text-slate-700 border-slate-300",
};

export const statusClass = (status) => STATUS_STYLES[status] || STATUS_STYLES.Active;
