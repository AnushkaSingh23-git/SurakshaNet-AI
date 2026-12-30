import { Navigate, useLocation } from "react-router-dom";
import { useAuthRole } from "../lib/auth";

function RequireRole({ role, children }) {
  const currentRole = useAuthRole();
  // Inside <Routes location={...}> this is the location the page was rendered for.
  const location = useLocation();

  if (currentRole !== role) {
    // A page that is animating out after logout must not redirect: the app has
    // already navigated somewhere else (e.g. Home), and redirecting here would
    // override that navigation. It must not render protected content either.
    const isExitingPage = location.pathname !== window.location.pathname;
    if (isExitingPage) return null;

    return (
      <Navigate
        to={role === "police" ? "/login" : "/citizen-login"}
        replace
        state={{ from: location.pathname }}
      />
    );
  }

  return children;
}

export default RequireRole;
