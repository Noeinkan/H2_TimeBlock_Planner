import { useState } from "react";
import { api, errorMessage } from "../api/client";
import { clearOfflineData } from "../pwa/clearOfflineData";
import { LogoMark } from "./ui/LogoMark";

const MIN_PASSWORD_LENGTH = 12;

interface PasswordRecoveryProps {
  token?: string;
  onBack: (completed: boolean) => void;
}

export function PasswordRecovery({ token, onBack }: PasswordRecoveryProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (token && password !== confirm) {
      setError("The passwords don't match.");
      return;
    }
    setLoading(true);
    try {
      if (token) {
        await api.finishPasswordRecovery(token, password);
        await clearOfflineData();
        onBack(true);
      } else {
        await api.requestPasswordRecovery(username);
        setSent(true);
      }
    } catch (err) {
      setError(errorMessage(err, "Password recovery failed."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <form onSubmit={submit} className="g-frame w-full max-w-sm animate-pop-in p-7 sm:p-8">
        <LogoMark className="mb-5 h-10 w-10" />
        <h1 className="text-xl font-semibold tracking-tight text-zinc-900">
          {token ? "Choose a new password" : "Reset your password"}
        </h1>
        {error && <p className="mt-4 text-sm text-red-700" role="alert">{error}</p>}
        {sent ? (
          <p className="mt-4 text-sm text-zinc-700" role="status">
            If the account is eligible, a reset link has been sent to its recovery email.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {token ? (
              <>
                <div>
                  <label className="field-label" htmlFor="reset-password">New password</label>
                  <input id="reset-password" className="input h-10" type="password" autoFocus
                    autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required value={password}
                    onChange={(event) => setPassword(event.target.value)} />
                  <p className="mt-1 text-xs text-zinc-500">Use at least {MIN_PASSWORD_LENGTH} characters.</p>
                </div>
                <div>
                  <label className="field-label" htmlFor="reset-confirm">Confirm new password</label>
                  <input id="reset-confirm" className="input h-10" type="password"
                    autoComplete="new-password" required value={confirm}
                    onChange={(event) => setConfirm(event.target.value)} />
                </div>
              </>
            ) : (
              <div>
                <label className="field-label" htmlFor="recovery-username">Username</label>
                <input id="recovery-username" className="input h-10" autoComplete="username"
                  autoCapitalize="none" autoFocus required value={username}
                  onChange={(event) => setUsername(event.target.value)} />
              </div>
            )}
            <button type="submit" disabled={loading} className="btn btn-primary h-10 w-full">
              {token ? "Save new password" : "Send reset link"}
            </button>
          </div>
        )}
        <button type="button" disabled={loading} onClick={() => onBack(false)}
          className="btn mt-4 h-10 w-full">
          Back to sign in
        </button>
      </form>
    </div>
  );
}
