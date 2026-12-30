import { useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import toast from "react-hot-toast";
import logo from "../assets/logo2.png";
import { logout, useSession } from "../lib/auth";

const LINKS = {
  guest: [
    { to: "/", label: "Home" },
    { to: "/role-selection", label: "Get Started" },
  ],
  citizen: [
    { to: "/portal", label: "👤 Citizen Portal" },
    { to: "/my-reports", label: "📁 My Reports" },
  ],
  police: [
    { to: "/dashboard", label: "Dashboard" },
    { to: "/heatmap", label: "Heatmap" },
    { to: "/network", label: "Network Graph" },
  ],
};

function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const session = useSession();
  const role = session?.user?.role ?? null;
  const [menuOpen, setMenuOpen] = useState(false);
  const [lastPath, setLastPath] = useState(location.pathname);

  // Close the mobile menu whenever the route changes.
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname);
    setMenuOpen(false);
  }

  const links = LINKS[role || "guest"];
  const homePath = role === "police" ? "/dashboard" : role === "citizen" ? "/portal" : "/";

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    toast.success("Logged out successfully");
    navigate("/", { replace: true });
  };

  const linkClass = ({ isActive }) =>
    `relative py-1 transition-colors duration-200 ${
      isActive ? "text-cyan-300" : "text-white hover:text-cyan-300"
    }`;

  const renderLinks = (mobile = false) =>
    links.map((link) => (
      <NavLink
        key={link.to}
        to={link.to}
        end
        className={(state) => `${linkClass(state)} ${mobile ? "block px-2 py-3" : ""}`}
      >
        {({ isActive }) => (
          <>
            {link.label}
            {isActive && !mobile && (
              <motion.span
                layoutId="nav-underline"
                className="absolute left-0 right-0 -bottom-1 h-0.5 rounded-full bg-cyan-300"
                transition={{ type: "spring", stiffness: 500, damping: 35 }}
              />
            )}
          </>
        )}
      </NavLink>
    ));

  return (
    <nav className="fixed top-0 left-0 right-0 z-[1000] bg-slate-900/95 backdrop-blur-md shadow-lg text-white">
      <div className="max-w-7xl mx-auto flex justify-between items-center px-4 h-16">
        <Link to={homePath} className="flex items-center gap-3 group">
          <motion.img
            src={logo}
            alt=""
            className="h-11 w-auto drop-shadow-[0_0_8px_rgba(34,211,238,0.5)]"
            whileHover={{ rotate: -8, scale: 1.08 }}
            transition={{ type: "spring", stiffness: 300 }}
          />
          <div className="leading-tight">
            <span className="block text-xl font-bold">SurakshaNet AI</span>
            <span className="block text-xs text-cyan-300">Cyber Crime Intelligence</span>
          </div>
        </Link>

        {/* Desktop menu */}
        <div className="hidden md:flex items-center gap-8">
          {role === "police" && (
            <span className="bg-cyan-600 px-4 py-1.5 rounded-full text-sm font-semibold">
              👮 {session.user.name || "Police Officer"}
            </span>
          )}

          {renderLinks()}

          {role && (
            <motion.button
              onClick={handleLogout}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              className="bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg font-semibold transition-colors"
            >
              🚪 Logout
            </motion.button>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          onClick={() => setMenuOpen((open) => !open)}
          className="md:hidden w-10 h-10 flex flex-col items-center justify-center gap-1.5"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
        >
          <motion.span
            animate={menuOpen ? { rotate: 45, y: 8 } : { rotate: 0, y: 0 }}
            className="block w-6 h-0.5 bg-white rounded"
          />
          <motion.span
            animate={{ opacity: menuOpen ? 0 : 1 }}
            className="block w-6 h-0.5 bg-white rounded"
          />
          <motion.span
            animate={menuOpen ? { rotate: -45, y: -8 } : { rotate: 0, y: 0 }}
            className="block w-6 h-0.5 bg-white rounded"
          />
        </button>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="md:hidden overflow-hidden border-t border-white/10 bg-slate-900"
          >
            <div className="px-4 py-2">
              {renderLinks(true)}
              {role && (
                <button
                  onClick={handleLogout}
                  className="w-full my-3 bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg font-semibold"
                >
                  🚪 Logout
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}

export default Navbar;
