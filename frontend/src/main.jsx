import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "react-hot-toast";
import "./index.css";
import App from "./App.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
    <Toaster
      // Bottom-right: toasts sliding in from the top passed over the fixed
      // navbar and could swallow clicks on its buttons (e.g. Logout).
      position="bottom-right"
      toastOptions={{
        duration: 4000,
        style: { borderRadius: "12px", fontWeight: 500 },
      }}
    />
  </StrictMode>,
);
