import { useState } from "react";
import { CircleCheck, Moon, TriangleAlert } from "lucide-react";
import { api, errorMessage } from "../../api/client";
import { formatTimeLondon } from "../../lib/tz";
import { useToast } from "../toast/toastContext";

interface ShutdownRitualProps {
  date: string;
  done: boolean;
  /** When the shutdown was recorded, if known. */
  doneAt?: string | null;
  /** Called once the server has recorded the shutdown. */
  onComplete: (streak: number) => void;
}

export function ShutdownRitual({ date, done, doneAt, onComplete }: ShutdownRitualProps) {
  const toast = useToast();
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);

  const runShutdown = async () => {
    setLoading(true);
    try {
      // First press asks for warnings without recording anything; the second
      // press ("anyway") records regardless.
      const res = await api.shutdown(date, warnings != null);
      if (!res.ok) {
        setWarnings(res.warnings);
        return;
      }
      setWarnings(null);
      onComplete(res.streak);
    } catch (e) {
      toast.show(errorMessage(e, "Could not record the shutdown"), { kind: "error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="card p-4">
      <h3 className="section-title mb-2 flex items-center gap-2">
        <Moon className="h-4 w-4 text-violet-500" aria-hidden />
        Shutdown Ritual
      </h3>
      {done ? (
        <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
          <CircleCheck className="h-4 w-4" aria-hidden />
          Day shut down{doneAt ? ` at ${formatTimeLondon(doneAt)}` : ""}
        </p>
      ) : (
        <>
          {warnings ? (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
              <p className="mb-1 flex items-center gap-1.5 font-medium">
                <TriangleAlert className="h-4 w-4" aria-hidden />
                Before you shut down:
              </p>
              <ul className="list-disc space-y-0.5 pl-5 text-amber-800">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          ) : (
            <>
              <p className="hidden text-sm text-zinc-500 print:block">☐ Not shut down yet</p>
              <p className="mb-3 text-xs leading-relaxed text-zinc-500 print:hidden">
                Close the loop: give past blocks an outcome, clear the inbox, then call it a day.
              </p>
            </>
          )}
          <div className="flex gap-2 print:hidden">
            {warnings && (
              <button type="button" className="btn btn-secondary" onClick={() => setWarnings(null)}>
                Not yet
              </button>
            )}
            <button type="button" disabled={loading} className="btn btn-primary flex-1" onClick={runShutdown}>
              {warnings ? "Shut down anyway" : "Shut down the day"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
