import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { Login } from "./components/Login";
import { PasswordRecovery } from "./components/PasswordRecovery";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ToastProvider } from "./components/toast/ToastProvider";
import { registerServiceWorker } from "./pwa/registerServiceWorker";
import "./styles/index.css";

const resetToken = new URLSearchParams(window.location.hash.slice(1)).get("reset-password");
if (resetToken) {
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

const root = createRoot(document.getElementById("root")!);
const render = (content: React.ReactNode) => root.render(
  <StrictMode>
    <ErrorBoundary>
      <ToastProvider>
        {content}
      </ToastProvider>
    </ErrorBoundary>
  </StrictMode>
);

if (resetToken) {
  render(<PasswordRecovery token={resetToken} onBack={(completed) => {
    if (completed) {
      render(<Login passwordResetCompleted onSuccess={() => window.location.reload()} />);
    } else {
      window.location.reload();
    }
  }} />);
} else {
  render(<App />);
}
registerServiceWorker();
