import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { saveAs } from "file-saver";
import toast from "react-hot-toast";
import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  Filler,
} from "chart.js";
import { Doughnut, Bar, Line } from "react-chartjs-2";

import AnimatedNumber from "../components/AnimatedNumber";
import CaseModal from "../components/dashboard/CaseModal";
import Spinner from "../components/Spinner";
import { useOfficers } from "../hooks/useOfficers";
import { usePolling } from "../hooks/usePolling";
import { api, getErrorMessage } from "../lib/api";
import { useSession } from "../lib/auth";
import { caseId, riskBadgeClass, statusClass } from "../lib/risk";
import { ENTITY_TYPES, dayLabel, getCreatedAt, reportsToCsv, threatLevelFor, timeAgo } from "../lib/reportStats";

ChartJS.register(ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement, PointElement, LineElement, Filler);

const PAGE_SIZE = 15;
const ENTITY_META = Object.fromEntries(ENTITY_TYPES.map((e) => [e.key, e]));

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: (i = 0) => ({ opacity: 1, y: 0, transition: { delay: i * 0.06, duration: 0.45, ease: "easeOut" } }),
};

function Card({ children, className = "", index = 0 }) {
  return (
    <motion.div
      variants={fadeUp}
      custom={index}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.15 }}
      className={`rounded-2xl shadow-xl ${className}`}
    >
      {children}
    </motion.div>
  );
}

function Stat({ value, suffix = "" }) {
  return <AnimatedNumber value={value || 0} suffix={suffix} />;
}

function EmptyChart({ text = "No reports yet" }) {
  return <div className="h-64 flex items-center justify-center text-gray-400">{text}</div>;
}

const riskIcon = (risk) => (risk === "High" ? "🔴" : risk === "Medium" ? "🟠" : "🟢");

function PoliceDashboard() {
  const session = useSession();
  const currentUserId = session?.user?.id;
  const officers = useOfficers();

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [assignedFilter, setAssignedFilter] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [alert, setAlert] = useState(null);
  const [incidentFeed, setIncidentFeed] = useState([]);
  const [exporting, setExporting] = useState(false);
  const [aiEngine, setAiEngine] = useState(null);
  const alertTimer = useRef(null);
  const knownLatest = useRef(null);

  useEffect(() => () => clearTimeout(alertTimer.current), []);

  // Debounce typing so the server is queried once the officer pauses.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    api
      .get("/health")
      .then(({ data }) => setAiEngine(data.ai && data.ai !== "disabled" ? "claude" : "rules"))
      .catch(() => setAiEngine("offline"));
  }, []);

  // Detects reports that arrived since the previous refresh and raises alerts.
  const handleStats = useCallback((stats) => {
    const latest = stats.latest || [];
    if (knownLatest.current) {
      const fresh = latest.filter((r) => !knownLatest.current.has(r._id));
      if (fresh.length) {
        setIncidentFeed((prev) =>
          [
            ...fresh.map((r) => ({
              id: r._id,
              time: new Date().toLocaleTimeString(),
              risk: r.risk,
              message: `${r.risk === "High" ? "🚨" : r.risk === "Medium" ? "⚠️" : "ℹ️"} New ${r.risk} risk ${r.type} — ${r.city || "Unknown"}`,
            })),
            ...prev,
          ].slice(0, 8),
        );
        const highRisk = fresh.filter((r) => r.risk === "High");
        if (highRisk.length) {
          setAlert({ count: highRisk.length, report: highRisk[0], key: Date.now() });
          clearTimeout(alertTimer.current);
          alertTimer.current = setTimeout(() => setAlert(null), 6000);
        } else {
          toast(`📥 ${fresh.length} new report${fresh.length > 1 ? "s" : ""} received`);
        }
      }
    }
    knownLatest.current = new Set(latest.map((r) => r._id));
  }, []);

  const fetchStats = useCallback(() => api.get("/reports/stats").then((res) => res.data), []);
  const {
    data: stats,
    loading: statsLoading,
    refreshing,
    error,
    lastUpdated,
    refresh: refreshStats,
  } = usePolling(fetchStats, { interval: 15000, onData: handleStats });

  const listParams = useMemo(
    () => ({
      page,
      limit: PAGE_SIZE,
      sort,
      ...(search && { q: search }),
      ...(riskFilter && { risk: riskFilter }),
      ...(statusFilter && { status: statusFilter }),
      ...(assignedFilter && { assigned: assignedFilter }),
    }),
    [page, sort, search, riskFilter, statusFilter, assignedFilter],
  );
  const fetchList = useCallback(() => api.get("/reports", { params: listParams }).then((res) => res.data), [listParams]);
  const { data: list, loading: listLoading, error: listError, refresh: refreshList } = usePolling(fetchList, {
    interval: 30000,
  });

  // Reload the table whenever the number of reports changes.
  const total = stats?.total;
  const previousTotal = useRef(total);
  useEffect(() => {
    if (previousTotal.current !== undefined && total !== previousTotal.current) refreshList({ silent: true });
    previousTotal.current = total;
  }, [total, refreshList]);

  const refreshAll = () => {
    refreshStats();
    refreshList();
  };

  const handleCaseChanged = useCallback(() => {
    refreshStats({ silent: true });
    refreshList({ silent: true });
  }, [refreshStats, refreshList]);

  const closeCase = useCallback(() => setSelectedId(null), []);

  const setFilter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const exportCSV = async () => {
    if (!list?.total) {
      toast.error("There are no matching reports to export.");
      return;
    }
    setExporting(true);
    try {
      // Export every matching report, not just the visible page (up to 2,000 rows).
      const rows = [];
      for (let p = 1; p <= 20; p += 1) {
        const { data } = await api.get("/reports", { params: { ...listParams, page: p, limit: 100 } });
        rows.push(...data.items);
        if (p >= data.pages) break;
      }
      const csv = reportsToCsv(rows, (r) => caseId(r));
      // BOM so Excel opens the UTF-8 file (₹, emojis, Hindi text) correctly.
      saveAs(
        new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" }),
        `SurakshaNet_Reports_${new Date().toISOString().slice(0, 10)}.csv`,
      );
      toast.success(`Exported ${rows.length} report(s)`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not export reports."));
    } finally {
      setExporting(false);
    }
  };

  const latest = stats?.latest || [];
  const threatLevel = threatLevelFor(stats);
  const cities = stats?.cities || [];
  const topCities = cities.slice(0, 5);

  const tickerItems = latest.slice(0, 6).map((r) => `${riskIcon(r.risk)} ${r.risk} risk ${r.type} reported in ${r.city || "Unknown"}`);
  if (!tickerItems.length) tickerItems.push("🟢 AI monitoring all incoming reports 24×7");

  const doughnutData = {
    labels: ["High", "Medium", "Low"],
    datasets: [
      { data: [stats?.high || 0, stats?.medium || 0, stats?.low || 0], backgroundColor: ["#ef4444", "#f59e0b", "#22c55e"], borderWidth: 0 },
    ],
  };

  const barData = {
    labels: cities.slice(0, 10).map((c) => c.city),
    datasets: [
      { label: "High risk", data: cities.slice(0, 10).map((c) => c.high), backgroundColor: "#ef4444", borderRadius: 4 },
      { label: "Other", data: cities.slice(0, 10).map((c) => c.total - c.high), backgroundColor: "#2563eb", borderRadius: 4 },
    ],
  };

  const trend = stats?.trend || [];
  const trendData = {
    labels: trend.map((d) => dayLabel(d.date)),
    datasets: [
      {
        label: "All reports",
        data: trend.map((d) => d.total),
        borderColor: "#2563eb",
        backgroundColor: "rgba(37,99,235,0.15)",
        tension: 0.4,
        fill: true,
        pointRadius: 4,
      },
      {
        label: "High risk",
        data: trend.map((d) => d.high),
        borderColor: "#ef4444",
        backgroundColor: "rgba(239,68,68,0.1)",
        tension: 0.4,
        fill: true,
        pointRadius: 3,
      },
    ],
  };

  const integerAxis = { y: { beginAtZero: true, ticks: { precision: 0 } } };
  const chartOptions = { responsive: true, maintainAspectRatio: false, animation: { duration: 800 } };

  const engineLabel =
    error || aiEngine === "offline"
      ? { text: "● OFFLINE", className: "text-red-200" }
      : aiEngine === "claude"
        ? { text: "● CLAUDE AI", className: "text-green-200" }
        : aiEngine === "rules"
          ? { text: "● KEYWORDS", className: "text-yellow-100" }
          : { text: "…", className: "text-white" };

  const items = list?.items || [];
  const firstRow = list?.total ? (list.page - 1) * list.limit + 1 : 0;
  const lastRow = list ? firstRow + items.length - (items.length ? 1 : 0) : 0;
  const filtersActive = Boolean(search || riskFilter || statusFilter || assignedFilter);

  const feed = incidentFeed.length
    ? incidentFeed
    : latest.slice(0, 6).map((r) => ({
        id: r._id,
        risk: r.risk,
        time: timeAgo(getCreatedAt(r)),
        message: `${r.type} — ${r.city || "Unknown"}`,
      }));

  return (
    <div className="min-h-screen bg-blue-950 p-4 sm:p-8">
      {/* New high-risk report alert */}
      <AnimatePresence>
        {alert && (
          <motion.div
            key={alert.key}
            initial={{ opacity: 0, x: 120 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 120 }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
            className="fixed top-20 right-4 sm:right-6 z-[1500] w-[calc(100%-2rem)] sm:w-96"
          >
            <button
              onClick={() => {
                setSelectedId(alert.report._id);
                setAlert(null);
              }}
              className="w-full text-left bg-red-600 text-white rounded-xl shadow-2xl p-5 border-l-8 border-yellow-300"
            >
              <motion.h2
                className="text-xl font-bold"
                animate={{ opacity: [1, 0.6, 1] }}
                transition={{ repeat: Infinity, duration: 1.2 }}
              >
                🚨 NEW HIGH RISK REPORT
              </motion.h2>
              <p className="mt-2">
                {alert.report.type} — {alert.report.city || "Unknown"}
                {alert.count > 1 && ` (+${alert.count - 1} more)`}
              </p>
              <p className="mt-2 text-sm text-red-100">Click to open the case</p>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live ticker */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8 rounded-2xl bg-gradient-to-r from-red-700 via-red-600 to-red-700 text-white shadow-xl overflow-hidden"
      >
        <div className="flex items-center gap-4 px-4 sm:px-6 py-4">
          <span className="relative flex w-3 h-3 shrink-0">
            <span className="absolute inline-flex h-full w-full rounded-full bg-white opacity-75 animate-ping" />
            <span className="relative inline-flex w-3 h-3 rounded-full bg-white" />
          </span>
          <h2 className="text-lg sm:text-xl font-bold whitespace-nowrap">LIVE ALERTS</h2>
          <div className="overflow-hidden flex-1 [mask-image:linear-gradient(to_right,transparent,black_5%,black_95%,transparent)]">
            <div className="marquee-track font-semibold">
              {[0, 1].map((copy) => (
                <div key={copy} className="flex shrink-0" aria-hidden={copy === 1}>
                  {tickerItems.map((item, i) => (
                    <span key={i} className="px-8 whitespace-nowrap">
                      {item}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </motion.div>

      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4 mb-8">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold text-white">👮 SurakshaNet Command Center</h1>
          <p className="text-blue-200 mt-1 text-sm">
            {lastUpdated ? `Last updated ${lastUpdated.toLocaleTimeString()} · auto-refreshes every 15 s` : "Loading live data..."}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={refreshAll}
            disabled={refreshing}
            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-70 text-white px-5 py-2 rounded-lg font-semibold"
          >
            {refreshing ? <Spinner className="w-4 h-4" label="Refreshing" /> : "🔄 Refresh"}
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={exportCSV}
            disabled={exporting}
            className="bg-green-600 hover:bg-green-700 disabled:opacity-70 text-white px-5 py-2 rounded-lg font-semibold"
          >
            {exporting ? <Spinner className="w-4 h-4" label="Exporting" /> : "📥 Export CSV"}
          </motion.button>
          <Link to="/heatmap" className="bg-white/10 hover:bg-white/20 text-white px-5 py-2 rounded-lg font-semibold transition-colors">
            🗺 Heatmap
          </Link>
          <Link to="/network" className="bg-white/10 hover:bg-white/20 text-white px-5 py-2 rounded-lg font-semibold transition-colors">
            🕸 Network
          </Link>
        </div>
      </div>

      {error && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          className="mb-6 bg-red-100 border border-red-300 text-red-800 rounded-xl p-4 flex flex-wrap justify-between items-center gap-3"
        >
          <span>⚠ {error}</span>
          <button onClick={refreshAll} className="font-semibold underline">
            Try again
          </button>
        </motion.div>
      )}

      {/* Threat status */}
      <Card className={`mb-8 overflow-hidden bg-gradient-to-r ${threatLevel.color}`}>
        <div className="p-6 flex flex-col lg:flex-row justify-between lg:items-center gap-6">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-white">🛡 National Cyber Threat Status</h2>
            <p className="text-white/90 mt-2">
              {threatLevel.text === "CRITICAL"
                ? "Multiple high-risk fraud cases detected. Immediate investigation required."
                : threatLevel.text === "ELEVATED"
                  ? "Suspicious cyber activity is increasing across monitored regions."
                  : "Cyber threat level is stable. Continue routine monitoring."}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: "Threat Level", value: `${threatLevel.icon} ${threatLevel.text}` },
              { label: "Open Cases", value: <Stat value={stats?.open} /> },
              { label: "Reports Today", value: <Stat value={stats?.today} /> },
              { label: "Detection Engine", value: <span className={engineLabel.className}>{engineLabel.text}</span> },
            ].map((item) => (
              <div key={item.label} className="bg-white/15 rounded-xl p-4 text-center backdrop-blur-md min-w-[120px]">
                <p className="text-xs sm:text-sm text-white/80">{item.label}</p>
                <p className="text-lg sm:text-xl font-bold text-white mt-2">{item.value}</p>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* Risk counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-8">
        {[
          { label: "Total Reports", value: stats?.total, className: "bg-white text-slate-900", sub: "text-gray-500" },
          { label: "High Risk", value: stats?.high, className: "bg-red-600 text-white", sub: "text-red-100" },
          { label: "Medium Risk", value: stats?.medium, className: "bg-amber-500 text-white", sub: "text-amber-100" },
          { label: "Low Risk", value: stats?.low, className: "bg-green-600 text-white", sub: "text-green-100" },
        ].map((item, index) => (
          <Card key={item.label} index={index} className={`p-6 ${item.className}`}>
            <motion.div whileHover={{ scale: 1.03 }} transition={{ type: "spring", stiffness: 300 }}>
              <h3 className={item.sub}>{item.label}</h3>
              <p className="text-4xl font-bold mt-3 tabular-nums">
                {statsLoading ? <span className="inline-block w-16 h-9 rounded skeleton align-middle" /> : <Stat value={item.value} />}
              </p>
            </motion.div>
          </Card>
        ))}
      </div>

      {/* Intelligence summary */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-8">
        <Card index={0} className="bg-gradient-to-r from-indigo-600 to-blue-700 text-white p-6">
          <h3 className="text-lg font-semibold">🤖 Avg Confidence</h3>
          <p className="text-5xl font-bold mt-4">
            <Stat value={stats?.avg_confidence} suffix="%" />
          </p>
        </Card>
        <Card index={1} className="bg-white p-6">
          <h3 className="text-gray-500">🚨 Most Common Scam</h3>
          <p className="text-2xl font-bold mt-4 text-red-600">{stats?.top_scam || "N/A"}</p>
        </Card>
        <Card index={2} className="bg-white p-6">
          <h3 className="text-gray-500">🕸 Linked Cases</h3>
          <p className="text-4xl font-bold mt-4">
            <Stat value={stats?.linked_cases} />
          </p>
          <p className="text-sm text-gray-500 mt-1">sharing {stats?.shared_entities || 0} phone/UPI/website/email</p>
        </Card>
        <Card index={3} className="bg-white p-6">
          <h3 className="text-gray-500">📍 Most Affected City</h3>
          <p className="text-3xl font-bold mt-4 text-red-500">{stats?.top_city || "N/A"}</p>
        </Card>
      </div>

      {/* Entity counters */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 mb-8">
        {ENTITY_TYPES.map((entity, index) => (
          <Card key={entity.key} index={index} className="bg-white p-5">
            <motion.div whileHover={{ y: -4 }} transition={{ type: "spring", stiffness: 300 }}>
              <p className="text-gray-500">
                {entity.icon} {entity.label}
              </p>
              <h2 className="text-3xl font-bold mt-2" style={{ color: entity.color }}>
                <Stat value={stats?.entity_counts?.[entity.key]} />
              </h2>
              <p className="text-xs text-gray-400 mt-1">unique, from all reports</p>
            </motion.div>
          </Card>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">
        <Card className="bg-white p-6">
          <h2 className="text-2xl font-bold mb-5">📊 Risk Distribution</h2>
          <div className="h-64">
            {stats?.total ? <Doughnut data={doughnutData} options={{ ...chartOptions, cutout: "60%" }} /> : <EmptyChart />}
          </div>
        </Card>

        <Card index={1} className="bg-white p-6">
          <h2 className="text-2xl font-bold mb-5">📍 Reports by City</h2>
          <div className="h-64">
            {stats?.total ? (
              <Bar
                data={barData}
                options={{
                  ...chartOptions,
                  plugins: { legend: { position: "bottom" } },
                  scales: { x: { stacked: true }, y: { ...integerAxis.y, stacked: true } },
                }}
              />
            ) : (
              <EmptyChart />
            )}
          </div>
        </Card>

        <Card index={2} className="bg-white p-6">
          <h2 className="text-2xl font-bold mb-5">🔴 Live Incident Feed</h2>
          <div className="space-y-3 h-64 overflow-y-auto pr-1">
            <AnimatePresence initial={false}>
              {feed.map((item) => (
                <motion.button
                  key={item.id}
                  layout
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full text-left border-l-4 pl-4 py-2 bg-gray-50 hover:bg-gray-100 rounded transition-colors ${
                    item.risk === "High" ? "border-red-600" : item.risk === "Medium" ? "border-amber-500" : "border-green-600"
                  }`}
                >
                  <p className="font-semibold text-sm">{item.message}</p>
                  <p className="text-xs text-gray-500">{item.time}</p>
                </motion.button>
              ))}
            </AnimatePresence>
            {!statsLoading && !feed.length && <p className="text-gray-500">No incidents yet.</p>}
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-3 gap-6 sm:gap-8 mt-8">
        <Card className="bg-white p-6 lg:col-span-2">
          <h2 className="text-2xl font-bold mb-5">📈 Reports — Last 7 Days</h2>
          <div className="h-72">
            <Line data={trendData} options={{ ...chartOptions, plugins: { legend: { position: "bottom" } }, scales: integerAxis }} />
          </div>
        </Card>

        <Card index={1} className="bg-white p-6">
          <h2 className="text-2xl font-bold mb-6">🏙 Top Affected Cities</h2>
          <div className="space-y-4">
            {topCities.length === 0 ? (
              <p className="text-gray-500">No reports available.</p>
            ) : (
              topCities.map(({ city, total: count }, index) => (
                <div key={city}>
                  <div className="flex justify-between mb-1">
                    <span className="font-semibold">
                      #{index + 1} {city}
                    </span>
                    <span className="font-bold">{count}</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-3 overflow-hidden">
                    <motion.div
                      className="bg-gradient-to-r from-orange-500 to-red-600 h-3 rounded-full"
                      initial={{ width: 0 }}
                      animate={{ width: `${(count / topCities[0].total) * 100}%` }}
                      transition={{ duration: 0.8, delay: index * 0.1, ease: "easeOut" }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-8 bg-slate-900 text-white rounded-xl p-4 text-sm">
            <p className="font-semibold mb-1">⚠ Recommendation</p>
            <p className="text-blue-100">
              {stats?.total
                ? `Increase surveillance in ${stats.top_city || "affected areas"} and prioritise ${stats.top_scam || "high-risk"} cases.${
                    stats.unassigned_open ? ` ${stats.unassigned_open} open case(s) still need an officer.` : ""
                  }`
                : "Waiting for citizen reports."}
            </p>
          </div>
        </Card>
      </div>

      {/* Repeat offender identifiers */}
      {stats?.top_entities?.length > 0 && (
        <Card className="bg-white mt-8 p-6">
          <h2 className="text-2xl font-bold">🎯 Repeat Offender Identifiers</h2>
          <p className="text-gray-500 text-sm mt-1 mb-5">
            Phone numbers, UPI IDs, websites and emails seen in more than one report. Click one to find its cases.
          </p>
          <div className="flex flex-wrap gap-3">
            {stats.top_entities.map((entity) => (
              <motion.button
                key={`${entity.field}:${entity.value}`}
                whileHover={{ y: -3 }}
                onClick={() => {
                  setSearchInput(entity.value);
                  document.getElementById("cases-table")?.scrollIntoView({ behavior: "smooth" });
                }}
                className="flex items-center gap-2 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-xl px-4 py-2"
              >
                <span>{ENTITY_META[entity.field]?.icon}</span>
                <span className="font-mono text-sm break-all">{entity.value}</span>
                <span className="bg-red-600 text-white text-xs font-bold rounded-full px-2 py-0.5">{entity.count}</span>
              </motion.button>
            ))}
          </div>
        </Card>
      )}

      {/* Reports table */}
      <Card className="bg-white mt-8 p-4 sm:p-6">
        <div id="cases-table" className="flex flex-wrap justify-between items-center gap-3 mb-5 scroll-mt-24">
          <h2 className="text-2xl font-bold">📂 Reported Cases</h2>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setFilter(setAssignedFilter)(assignedFilter === "me" ? "" : "me")}
              className={`px-3 py-1.5 rounded-full text-sm font-semibold border transition-colors ${
                assignedFilter === "me" ? "bg-purple-600 text-white border-purple-600" : "bg-white hover:bg-purple-50 border-purple-200 text-purple-700"
              }`}
            >
              👮 My open cases · {stats?.assigned_to_me ?? 0}
            </button>
            <button
              onClick={() => setFilter(setAssignedFilter)(assignedFilter === "unassigned" ? "" : "unassigned")}
              className={`px-3 py-1.5 rounded-full text-sm font-semibold border transition-colors ${
                assignedFilter === "unassigned" ? "bg-red-600 text-white border-red-600" : "bg-white hover:bg-red-50 border-red-200 text-red-700"
              }`}
            >
              ⚠ Unassigned open · {stats?.unassigned_open ?? 0}
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-3 mb-6">
          <input
            type="search"
            aria-label="Search reports"
            placeholder="🔍 Search case ID, type, city, phone, UPI, website, message text..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            maxLength={100}
            className="border rounded-lg p-3 flex-1 outline-none focus:ring-4 focus:ring-blue-100 focus:border-blue-500 transition"
          />
          <select aria-label="Risk" value={riskFilter} onChange={(e) => setFilter(setRiskFilter)(e.target.value)} className="border rounded-lg p-3">
            <option value="">All Risks</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <select aria-label="Status" value={statusFilter} onChange={(e) => setFilter(setStatusFilter)(e.target.value)} className="border rounded-lg p-3">
            <option value="">All Statuses</option>
            <option value="open">Open (Active + Investigating)</option>
            <option>Active</option>
            <option>Under Investigation</option>
            <option>Resolved</option>
            <option>Closed</option>
          </select>
          <select aria-label="Sort" value={sort} onChange={(e) => setFilter(setSort)(e.target.value)} className="border rounded-lg p-3">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="score">Highest risk score</option>
          </select>
        </div>

        {listError && <p className="mb-4 text-red-600">⚠ {listError}</p>}

        {listLoading ? (
          <div className="space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-12 rounded-lg skeleton" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead>
                <tr className="border-b text-left text-gray-600">
                  <th className="py-3 pr-4">Case ID</th>
                  <th className="pr-4">Type</th>
                  <th className="pr-4">Risk</th>
                  <th className="pr-4">City</th>
                  <th className="pr-4">Status</th>
                  <th className="pr-4">Officer</th>
                  <th>Reported</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="text-center py-10 text-gray-500">
                      {filtersActive ? "No matching reports found." : "No reports have been submitted yet."}
                    </td>
                  </tr>
                ) : (
                  items.map((item) => (
                    <tr
                      key={item._id}
                      onClick={() => setSelectedId(item._id)}
                      onKeyDown={(e) => e.key === "Enter" && setSelectedId(item._id)}
                      tabIndex={0}
                      className="border-b hover:bg-blue-50 focus:bg-blue-50 outline-none transition-colors cursor-pointer"
                    >
                      <td className="py-4 pr-4 font-mono font-semibold">{caseId(item)}</td>
                      <td className="pr-4">{item.type}</td>
                      <td className="pr-4">
                        <span className={`px-3 py-1 rounded-full text-white text-sm ${riskBadgeClass(item.risk)}`}>{item.risk}</span>
                      </td>
                      <td className="pr-4">{item.city || "Unknown"}</td>
                      <td className="pr-4">
                        <span className={`px-2 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap ${statusClass(item.status)}`}>
                          {item.status || "Active"}
                        </span>
                      </td>
                      <td className="pr-4 text-sm">{item.assigned_to?.name || <span className="text-gray-400">—</span>}</td>
                      <td className="text-gray-500 text-sm whitespace-nowrap">{timeAgo(getCreatedAt(item))}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {list && list.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 mt-5 text-sm">
            <span className="text-gray-500">
              Showing {firstRow}–{lastRow} of {list.total}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={list.page <= 1}
                className="px-3 py-1.5 rounded-lg border font-semibold disabled:opacity-40 hover:bg-gray-50"
              >
                ← Prev
              </button>
              <span className="px-2">
                Page {list.page} of {list.pages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(list.pages, p + 1))}
                disabled={list.page >= list.pages}
                className="px-3 py-1.5 rounded-lg border font-semibold disabled:opacity-40 hover:bg-gray-50"
              >
                Next →
              </button>
            </div>
          </div>
        )}
      </Card>

      <AnimatePresence>
        {selectedId && (
          <CaseModal
            key={selectedId}
            reportId={selectedId}
            officers={officers}
            currentUserId={currentUserId}
            onClose={closeCase}
            onOpenCase={setSelectedId}
            onChanged={handleCaseChanged}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

export default PoliceDashboard;
