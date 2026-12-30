import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import ReactFlow, { Background, Controls, MiniMap } from "reactflow";
import "reactflow/dist/style.css";

import CaseModal from "../components/dashboard/CaseModal";
import Spinner from "../components/Spinner";
import { useOfficers } from "../hooks/useOfficers";
import { usePolling } from "../hooks/usePolling";
import { api } from "../lib/api";
import { useSession } from "../lib/auth";
import { caseId, riskBadgeClass } from "../lib/risk";
import { ENTITY_TYPES, buildEntityIndex } from "../lib/reportStats";

// The server sends linked cases first, then the newest unlinked ones.
const MAX_CASES = 60;
const RISK_COLORS = { High: "#dc2626", Medium: "#f59e0b", Low: "#16a34a" };
const ENTITY_META = Object.fromEntries(ENTITY_TYPES.map((e) => [e.key, e]));

const nodeStyle = (background, extra = {}) => ({
  background,
  color: "white",
  border: "none",
  borderRadius: 12,
  padding: 8,
  fontSize: 12,
  fontWeight: 600,
  width: 170,
  boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
  ...extra,
});

/**
 * Turns reports into a graph: case nodes connected to the entities (phone, UPI,
 * website, email) found in them. Connected groups are laid out in a grid, with
 * cases on a ring and shared entities in the middle of the ring.
 */
function buildGraph(reports, onlyLinked) {
  const caseNumbers = new Map(reports.map((r, i) => [r._id, caseId(r, i)]));
  const recent = reports;
  const entityIndex = buildEntityIndex(recent);

  // Union-find over cases that share an entity.
  const parent = new Map(recent.map((r) => [r._id, r._id]));
  const find = (id) => (parent.get(id) === id ? id : find(parent.get(id)));
  entityIndex.forEach((entry) => {
    const [first, ...rest] = [...entry.reports];
    rest.forEach((id) => parent.set(find(id), find(first)));
  });

  const groups = new Map();
  recent.forEach((r) => {
    const hasEntity = [...entityIndex.values()].some((e) => e.reports.has(r._id));
    if (!hasEntity) return;
    const root = find(r._id);
    if (!groups.has(root)) groups.set(root, { cases: [], entities: [] });
    groups.get(root).cases.push(r);
  });
  entityIndex.forEach((entry, id) => {
    const root = find([...entry.reports][0]);
    groups.get(root)?.entities.push({ id, ...entry });
  });

  let components = [...groups.values()].sort((a, b) => b.cases.length - a.cases.length);
  if (onlyLinked) components = components.filter((c) => c.cases.length > 1);

  const nodes = [];
  const edges = [];
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  const MAX_ROW_WIDTH = 1800;

  components.forEach((component) => {
    const n = component.cases.length;
    const shared = component.entities.filter((e) => e.reports.size > 1);
    const single = component.entities.filter((e) => e.reports.size === 1);

    // Shared entities sit in a small inner ring; it must be wide enough that
    // 170px-wide nodes don't overlap, and the case ring must clear it.
    const innerRadius = shared.length > 1 ? Math.max(90, (shared.length * 190) / (2 * Math.PI)) : 0;
    const ringRadius = n === 1 ? 0 : Math.max(innerRadius + 150, (n * 200) / (2 * Math.PI));
    const outerRadius = single.length ? (n === 1 ? 190 : ringRadius + 170) : ringRadius;
    const size = outerRadius * 2 + 220;

    if (x > 0 && x + size > MAX_ROW_WIDTH) {
      x = 0;
      y += rowHeight + 60;
      rowHeight = 0;
    }
    const cx = x + size / 2;
    const cy = y + size / 2;

    const angleOf = new Map();
    component.cases.forEach((report, i) => {
      const angle = (2 * Math.PI * i) / n - Math.PI / 2;
      angleOf.set(report._id, angle);
      nodes.push({
        id: `case:${report._id}`,
        position: { x: cx + ringRadius * Math.cos(angle) - 85, y: cy + ringRadius * Math.sin(angle) - 25 },
        data: { label: `📁 ${caseNumbers.get(report._id)}\n${report.type}`, report },
        style: nodeStyle(RISK_COLORS[report.risk] || "#475569", { whiteSpace: "pre-line" }),
      });
    });

    shared.forEach((entity, i) => {
      const angle = (2 * Math.PI * i) / Math.max(shared.length, 1);
      const r = innerRadius;
      nodes.push({
        id: entity.id,
        position: { x: cx + r * Math.cos(angle) - 85, y: cy + r * Math.sin(angle) - 18 },
        data: { label: `${ENTITY_META[entity.key].icon} ${entity.value}`, entity },
        style: nodeStyle("#7c3aed", { outline: "3px solid #fde047" }),
      });
    });

    // Unshared entities fan out beyond the case they belong to.
    const perCase = new Map();
    single.forEach((entity) => {
      const reportId = [...entity.reports][0];
      const k = perCase.get(reportId) || 0;
      perCase.set(reportId, k + 1);
      const base = angleOf.get(reportId) ?? 0;
      const angle = base + (k - 1) * 0.45;
      const r = n === 1 ? 190 : outerRadius;
      nodes.push({
        id: entity.id,
        position: { x: cx + r * Math.cos(n === 1 ? (2 * Math.PI * k) / 6 : angle) - 85, y: cy + r * Math.sin(n === 1 ? (2 * Math.PI * k) / 6 : angle) - 18 },
        data: { label: `${ENTITY_META[entity.key].icon} ${entity.value}`, entity },
        style: nodeStyle("#1e293b"),
      });
    });

    component.entities.forEach((entity) => {
      const isShared = entity.reports.size > 1;
      entity.reports.forEach((reportId) => {
        edges.push({
          id: `${reportId}->${entity.id}`,
          source: `case:${reportId}`,
          target: entity.id,
          animated: isShared,
          style: { stroke: isShared ? "#dc2626" : "#94a3b8", strokeWidth: isShared ? 2.5 : 1.5 },
        });
      });
    });

    x += size + 60;
    rowHeight = Math.max(rowHeight, size);
  });

  const linkedGroups = [...groups.values()].filter((c) => c.cases.length > 1).length;
  const sharedEntities = [...entityIndex.values()].filter((e) => e.reports.size > 1).length;

  return { nodes, edges, linkedGroups, sharedEntities, caseNumbers };
}

function NetworkGraph() {
  const fetchNetwork = useCallback(
    () => api.get("/reports/network", { params: { limit: MAX_CASES } }).then((res) => res.data),
    [],
  );
  const { data, loading, error } = usePolling(fetchNetwork, { interval: 30000 });
  const reports = useMemo(() => data?.reports || [], [data]);
  const [onlyLinked, setOnlyLinked] = useState(false);
  const [selected, setSelected] = useState(null);
  const [openCaseId, setOpenCaseId] = useState(null);
  const officers = useOfficers();
  const session = useSession();
  const closeCase = useCallback(() => setOpenCaseId(null), []);

  const graph = useMemo(() => buildGraph(reports, onlyLinked), [reports, onlyLinked]);

  return (
    <div className="min-h-screen bg-gray-100 p-4 sm:p-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="text-3xl sm:text-4xl font-bold">🕸 Fraud Network Investigation</h1>
          <p className="text-gray-500 mt-1">
            Cases are linked when they share a phone number, UPI ID, website or email.
          </p>
        </motion.div>
        <Link to="/dashboard" className="text-blue-600 hover:underline font-semibold">
          ← Back to Dashboard
        </Link>
      </div>

      {error && <div className="mb-4 bg-red-100 border border-red-300 text-red-800 rounded-xl p-4">⚠ {error}</div>}

      <div className="flex flex-wrap items-center gap-3 mb-4">
        {[
          { label: "Linked networks", value: graph.linkedGroups, color: "text-red-600" },
          { label: "Shared entities", value: graph.sharedEntities, color: "text-purple-600" },
          { label: "Cases shown", value: graph.nodes.filter((n) => n.id.startsWith("case:")).length, color: "text-blue-600" },
        ].map((s) => (
          <div key={s.label} className="bg-white rounded-xl shadow px-4 py-2">
            <span className="text-gray-500 text-sm">{s.label}: </span>
            <b className={s.color}>{s.value}</b>
          </div>
        ))}
        <label className="ml-auto flex items-center gap-2 bg-white rounded-xl shadow px-4 py-2 cursor-pointer select-none">
          <input type="checkbox" checked={onlyLinked} onChange={(e) => setOnlyLinked(e.target.checked)} className="w-4 h-4 accent-blue-600" />
          Show only linked networks
        </label>
      </div>

      <div className="grid lg:grid-cols-4 gap-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="lg:col-span-3 bg-white rounded-2xl shadow-xl h-[65vh] lg:h-[700px] relative overflow-hidden"
        >
          {loading ? (
            <div className="h-full flex items-center justify-center text-blue-600">
              <Spinner className="w-10 h-10" />
            </div>
          ) : graph.nodes.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-gray-500 p-8">
              <div className="text-6xl mb-4">🕸</div>
              <p className="font-semibold">
                {onlyLinked ? "No linked fraud networks found yet." : "No reports with phone numbers, UPI IDs, websites or emails yet."}
              </p>
              <p className="text-sm mt-2">The graph builds itself as citizens report scams.</p>
            </div>
          ) : (
            <ReactFlow
              key={onlyLinked ? "linked" : "all"}
              nodes={graph.nodes}
              edges={graph.edges}
              fitView
              fitViewOptions={{ padding: 0.15 }}
              minZoom={0.1}
              nodesConnectable={false}
              onNodeClick={(_, node) => setSelected(node.data)}
              onPaneClick={() => setSelected(null)}
              proOptions={{ hideAttribution: true }}
            >
              <MiniMap nodeColor={(n) => n.style?.background || "#64748b"} pannable zoomable />
              <Controls showInteractive={false} />
              <Background gap={20} />
            </ReactFlow>
          )}
        </motion.div>

        <motion.aside
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.1 }}
          className="bg-white rounded-2xl shadow-xl p-6 h-fit"
        >
          <AnimatePresence mode="wait">
            {selected?.report ? (
              <motion.div key={selected.report._id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <h2 className="text-xl font-bold">📁 {graph.caseNumbers.get(selected.report._id)}</h2>
                <p className="mt-2 font-semibold">{selected.report.type}</p>
                <span className={`inline-block mt-2 px-3 py-1 rounded-full text-white text-sm ${riskBadgeClass(selected.report.risk)}`}>
                  {selected.report.risk} · {selected.report.score ?? 0}%
                </span>
                <p className="mt-3 text-sm text-gray-600">📍 {selected.report.city || "Unknown"}</p>
                <p className="text-sm text-gray-600">Status: {selected.report.status || "Active"}</p>
                <button
                  onClick={() => setOpenCaseId(selected.report._id)}
                  className="mt-4 w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  Open full case
                </button>
                {selected.report.findings?.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-3">
                    {selected.report.findings.map((f) => (
                      <span key={f} className="bg-red-100 text-red-700 px-2 py-0.5 rounded-full text-xs">
                        {f}
                      </span>
                    ))}
                  </div>
                )}
              </motion.div>
            ) : selected?.entity ? (
              <motion.div key={selected.entity.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <h2 className="text-xl font-bold">
                  {ENTITY_META[selected.entity.key].icon} {ENTITY_META[selected.entity.key].label.replace(/s$/, "")}
                </h2>
                <p className="mt-2 font-mono break-all bg-gray-100 rounded p-2">{selected.entity.value}</p>
                <p className="mt-3 font-semibold">
                  Seen in {selected.entity.reports.size} case{selected.entity.reports.size > 1 ? "s" : ""}
                  {selected.entity.reports.size > 1 && <span className="text-red-600"> — likely fraud network</span>}
                </p>
                <ul className="mt-2 text-sm space-y-1">
                  {[...selected.entity.reports].map((id) => (
                    <li key={id} className="font-mono">
                      {graph.caseNumbers.get(id)}
                    </li>
                  ))}
                </ul>
              </motion.div>
            ) : (
              <motion.div key="legend" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <h2 className="text-xl font-bold mb-4">Legend</h2>
                <ul className="space-y-3 text-sm">
                  <li className="flex items-center gap-2"><span className="w-4 h-4 rounded bg-red-600" /> High risk case</li>
                  <li className="flex items-center gap-2"><span className="w-4 h-4 rounded bg-amber-500" /> Medium risk case</li>
                  <li className="flex items-center gap-2"><span className="w-4 h-4 rounded bg-green-600" /> Low risk case</li>
                  <li className="flex items-center gap-2"><span className="w-4 h-4 rounded bg-purple-600 outline outline-2 outline-yellow-300" /> Shared entity (links cases)</li>
                  <li className="flex items-center gap-2"><span className="w-4 h-4 rounded bg-slate-800" /> Entity in one case</li>
                  <li className="flex items-center gap-2"><span className="w-6 h-0.5 bg-red-600" /> Fraud link</li>
                </ul>
                <p className="text-gray-500 text-sm mt-6">Click any node for details. Scroll to zoom, drag to pan.</p>
                <p className="text-gray-400 text-xs mt-2">
                  Showing up to {MAX_CASES} cases, linked ones first
                  {data?.linked_total > MAX_CASES && ` (${data.linked_total} linked cases in total)`}.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.aside>
      </div>

      <AnimatePresence>
        {openCaseId && (
          <CaseModal
            key={openCaseId}
            reportId={openCaseId}
            officers={officers}
            currentUserId={session?.user?.id}
            onClose={closeCase}
            onOpenCase={setOpenCaseId}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

export default NetworkGraph;
