import { useEffect, useState } from "react";
import { CircleAlert } from "lucide-react";
import { api, ApiError } from "../api/client";
import { PasswordRecovery } from "./PasswordRecovery";
import { LogoMark } from "./ui/LogoMark";

interface LoginProps {
  onSuccess: () => void;
  passwordResetCompleted?: boolean;
}

export function Login({ onSuccess, passwordResetCompleted }: LoginProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [recoveryEnabled, setRecoveryEnabled] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.passwordRecoveryStatus()
      .then(({ enabled }) => { if (!cancelled) setRecoveryEnabled(enabled); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  if (showRecovery) {
    return <PasswordRecovery onBack={() => setShowRecovery(false)} />;
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await api.login(username, password);
      onSuccess();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.status === 429 ? `Rate limited. ${err.message}` : err.message);
      } else {
        setError("Login failed");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <form onSubmit={submit} className="g-frame w-full max-w-sm animate-pop-in p-7 sm:p-8">
        <LogoMark className="mb-5 h-10 w-10" />
        <h1 className="text-xl font-semibold tracking-tight text-zinc-900">Welcome back</h1>
        <p className="mb-6 mt-1 text-sm text-zinc-500">Sign in to plan your day.</p>
        {passwordResetCompleted && (
          <p className="mb-4 text-sm text-zinc-700" role="status">Password updated. Sign in again.</p>
        )}
        {error && (
          <p className="mb-4 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}
        <div className="space-y-4">
          <div>
            <label className="field-label" htmlFor="login-username">
              Username
            </label>
            <input
              id="login-username"
              className="input h-10"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoFocus
              required
            />
          </div>
          <div>
            <label className="field-label" htmlFor="login-password">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              className="input h-10"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
        </div>
        <button type="submit" disabled={loading} className="btn btn-primary mt-6 h-10 w-full">
          {loading ? "Signing in…" : "Sign in"}
        </button>
        {recoveryEnabled && (
          <button type="button" onClick={() => setShowRecovery(true)} className="btn mt-3 h-10 w-full">
            Forgot password?
          </button>
        )}
      </form>
    </div>
  );
}
