export const ENTITY_TYPES = [
  { key: "phone", label: "Phone Numbers", icon: "📞", color: "#dc2626" },
  { key: "upi", label: "UPI IDs", icon: "💳", color: "#16a34a" },
  { key: "bank", label: "Banks Named", icon: "🏦", color: "#2563eb" },
  { key: "website", label: "Websites", icon: "🌐", color: "#7c3aed" },
  { key: "email", label: "Email IDs", icon: "📧", color: "#ea580c" },
];

const normalizeEntity = (key, value) => {
  const v = String(value).trim().toLowerCase();
  if (key === "phone") return v.replace(/\D/g, "").slice(-10);
  if (key === "website") return v.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
  return v;
};

export const getCreatedAt = (report) => {
  const date = report?.created_at ? new Date(report.created_at) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};

export function timeAgo(date) {
  if (!date) return "—";
  const seconds = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days > 1 ? "s" : ""} ago`;
}

/**
 * Builds an index of entity -> report ids, used to find cases that share
 * the same phone number, UPI ID, website, etc. (i.e. a likely fraud network).
 */
export function buildEntityIndex(reports) {
  const index = new Map();
  reports.forEach((report) => {
    ENTITY_TYPES.forEach(({ key }) => {
      (report[key] || []).forEach((value) => {
        // A bank name alone (e.g. "SBI") is too common to link cases together.
        if (key === "bank") return;
        const id = `${key}:${normalizeEntity(key, value)}`;
        if (!index.has(id)) index.set(id, { key, value, reports: new Set() });
        index.get(id).reports.add(report._id);
      });
    });
  });
  return index;
}

// Threat level shown on the dashboard, from the number of open high-risk signals.
export function threatLevelFor(stats) {
  const high = stats?.high || 0;
  if (high >= 5) return { text: "CRITICAL", color: "from-red-700 to-red-600", icon: "🔴" };
  if (high >= 2) return { text: "ELEVATED", color: "from-amber-600 to-orange-500", icon: "🟠" };
  return { text: "NORMAL", color: "from-green-700 to-emerald-600", icon: "🟢" };
}

// "2026-12-24" -> "Thu 24" (the date is a calendar day, so read it as local noon).
export const dayLabel = (isoDay) =>
  new Date(`${isoDay}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric" });

const csvCell = (value) => {
  const text = Array.isArray(value) ? value.join("; ") : value ?? "";
  return `"${String(text).replace(/"/g, '""')}"`;
};

export function reportsToCsv(reports, caseIdFn) {
  const headers = ["Case ID", "Date", "Type", "Risk", "Score", "City", "Status", "Assigned To", "Phones", "UPI IDs", "Websites", "Emails", "Banks", "Findings"];
  const rows = reports.map((r, i) => [
    caseIdFn(r, i),
    getCreatedAt(r)?.toLocaleString() || "",
    r.type,
    r.risk,
    r.score,
    r.city,
    r.status,
    r.assigned_to?.name || "",
    r.phone,
    r.upi,
    r.website,
    r.email,
    r.bank,
    r.findings,
  ]);
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}
