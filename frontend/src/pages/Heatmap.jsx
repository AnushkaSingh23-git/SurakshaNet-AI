import { useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { MapContainer, TileLayer, CircleMarker, Popup, Tooltip } from "react-leaflet";
import "leaflet/dist/leaflet.css";

import Spinner from "../components/Spinner";
import { usePolling } from "../hooks/usePolling";
import { api } from "../lib/api";
import { CITY_COORDINATES } from "../lib/cities";

const INDIA_CENTER = [22.9734, 78.6569];

const colorFor = (highShare) => (highShare >= 0.5 ? "#dc2626" : highShare >= 0.2 ? "#f97316" : "#eab308");

function Heatmap() {
  // City totals are aggregated on the server, so the map stays fast with any number of reports.
  const fetchStats = useCallback(() => api.get("/reports/stats").then((res) => res.data), []);
  const { data: stats, loading, error, lastUpdated } = usePolling(fetchStats, { interval: 30000 });

  const { hotspots, unmapped, max } = useMemo(() => {
    const all = stats?.cities || [];
    return {
      hotspots: all.filter((c) => CITY_COORDINATES[c.city]),
      unmapped: all.filter((c) => !CITY_COORDINATES[c.city]),
      max: Math.max(1, ...all.map((c) => c.total)),
    };
  }, [stats]);

  return (
    <div className="min-h-screen bg-gray-100 p-4 sm:p-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="text-3xl sm:text-4xl font-bold">🗺 National Cyber Crime Heatmap</h1>
          <p className="text-gray-500 mt-1">
            Live fraud hotspots from citizen reports
            {lastUpdated && ` · updated ${lastUpdated.toLocaleTimeString()}`}
          </p>
        </motion.div>
        <Link to="/dashboard" className="text-blue-600 hover:underline font-semibold">
          ← Back to Dashboard
        </Link>
      </div>

      {error && <div className="mb-4 bg-red-100 border border-red-300 text-red-800 rounded-xl p-4">⚠ {error}</div>}

      <div className="grid lg:grid-cols-4 gap-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4 }}
          // `isolate` keeps Leaflet's high z-index panes below the fixed navbar.
          className="lg:col-span-3 bg-white rounded-2xl shadow-lg p-3 relative isolate"
        >
          <MapContainer
            center={INDIA_CENTER}
            zoom={5}
            scrollWheelZoom
            className="h-[60vh] lg:h-[700px] w-full rounded-xl"
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            {hotspots.map((spot) => {
              const color = colorFor(spot.high / spot.total);
              return (
                <CircleMarker
                  key={spot.city}
                  center={CITY_COORDINATES[spot.city]}
                  radius={8 + Math.sqrt(spot.total / max) * 24}
                  pathOptions={{ color, fillColor: color, fillOpacity: 0.55, weight: 2 }}
                >
                  <Tooltip direction="top">{`${spot.city}: ${spot.total}`}</Tooltip>
                  <Popup>
                    <p className="font-bold text-base">{spot.city}</p>
                    <p>Reports: {spot.total}</p>
                    <p className="text-red-600">High risk: {spot.high}</p>
                    <p className="text-amber-600">Medium risk: {spot.medium}</p>
                    <p className="text-green-700">Low risk: {spot.low}</p>
                  </Popup>
                </CircleMarker>
              );
            })}
          </MapContainer>

          {loading && (
            <div className="absolute inset-3 z-[500] rounded-xl bg-white/70 flex items-center justify-center text-blue-600">
              <Spinner className="w-10 h-10" />
            </div>
          )}
          {!loading && !hotspots.length && (
            <div className="absolute inset-x-0 top-8 z-[500] flex justify-center pointer-events-none">
              <p className="bg-white shadow-lg rounded-full px-5 py-2 text-gray-600">
                No reports with a known city yet.
              </p>
            </div>
          )}
        </motion.div>

        <motion.aside
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
          className="bg-white rounded-2xl shadow-lg p-6 h-fit"
        >
          <h2 className="text-xl font-bold mb-4">Legend</h2>
          <ul className="space-y-2 text-sm">
            <li className="flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-red-600" /> ≥ 50% high-risk reports
            </li>
            <li className="flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-orange-500" /> 20–49% high-risk
            </li>
            <li className="flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-yellow-500" /> below 20% high-risk
            </li>
            <li className="text-gray-500">Circle size = number of reports</li>
          </ul>

          <h2 className="text-xl font-bold mt-8 mb-4">Hotspots</h2>
          {hotspots.length + unmapped.length === 0 ? (
            <p className="text-gray-500 text-sm">No data yet.</p>
          ) : (
            <ol className="space-y-2">
              {[...hotspots, ...unmapped].slice(0, 10).map((spot, i) => (
                <motion.li
                  key={spot.city}
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.2 + i * 0.05 }}
                  className="flex justify-between bg-gray-50 rounded-lg px-3 py-2"
                >
                  <span>
                    {i + 1}. {spot.city}
                    {!CITY_COORDINATES[spot.city] && <span className="text-xs text-gray-400"> (not on map)</span>}
                  </span>
                  <b>{spot.total}</b>
                </motion.li>
              ))}
            </ol>
          )}
        </motion.aside>
      </div>
    </div>
  );
}

export default Heatmap;
