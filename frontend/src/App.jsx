import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { AnimatePresence, MotionConfig } from "framer-motion";

import ErrorBoundary from "./components/ErrorBoundary";
import Navbar from "./components/Navbar";
import PageTransition from "./components/PageTransition";
import RequireRole from "./components/RequireRole";
import Spinner from "./components/Spinner";
import Home from "./pages/Home";

// Heavy pages (charts, maps, graphs, PDF) are loaded only when visited.
const CitizenPortal = lazy(() => import("./pages/CitizenPortal"));
const MyReports = lazy(() => import("./pages/MyReports"));
const PoliceDashboard = lazy(() => import("./pages/PoliceDashboard"));
const Heatmap = lazy(() => import("./pages/Heatmap"));
const NetworkGraph = lazy(() => import("./pages/NetworkGraph"));
const Login = lazy(() => import("./pages/Login"));
const RoleSelection = lazy(() => import("./pages/RoleSelection"));
const CitizenSignup = lazy(() => import("./pages/CitizenSignup"));
const CitizenLogin = lazy(() => import("./pages/CitizenLogin"));
const NotFound = lazy(() => import("./pages/NotFound"));

const FULL_SCREEN_ROUTES = ["/login"];

function PageLoader() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center text-blue-600">
      <Spinner className="w-10 h-10" />
    </div>
  );
}

function page(element) {
  return (
    <PageTransition>
      <Suspense fallback={<PageLoader />}>{element}</Suspense>
    </PageTransition>
  );
}

function AppContent() {
  const location = useLocation();
  const showNavbar = !FULL_SCREEN_ROUTES.includes(location.pathname);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [location.pathname]);

  return (
    <>
      {showNavbar && <Navbar />}

      <main className={showNavbar ? "pt-16" : ""}>
        <ErrorBoundary resetKey={location.pathname}>
        <AnimatePresence mode="wait" initial={false}>
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={page(<Home />)} />

            <Route
              path="/portal"
              element={page(
                <RequireRole role="citizen">
                  <CitizenPortal />
                </RequireRole>,
              )}
            />

            <Route
              path="/my-reports"
              element={page(
                <RequireRole role="citizen">
                  <MyReports />
                </RequireRole>,
              )}
            />

            <Route
              path="/dashboard"
              element={page(
                <RequireRole role="police">
                  <PoliceDashboard />
                </RequireRole>,
              )}
            />

            <Route
              path="/heatmap"
              element={page(
                <RequireRole role="police">
                  <Heatmap />
                </RequireRole>,
              )}
            />

            <Route
              path="/network"
              element={page(
                <RequireRole role="police">
                  <NetworkGraph />
                </RequireRole>,
              )}
            />

            <Route path="/login" element={page(<Login />)} />
            <Route path="/role-selection" element={page(<RoleSelection />)} />
            <Route path="/citizen-signup" element={page(<CitizenSignup />)} />
            <Route path="/citizen-login" element={page(<CitizenLogin />)} />
            <Route path="*" element={page(<NotFound />)} />
          </Routes>
        </AnimatePresence>
        </ErrorBoundary>
      </main>
    </>
  );
}

function App() {
  return (
    // Respect the OS "reduce motion" setting for every framer-motion animation.
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AppContent />
      </BrowserRouter>
    </MotionConfig>
  );
}

export default App;
