import { useState } from "react";
import { api, errorMessage } from "../../api/client";
import { useToast } from "../toast/toastContext";

interface ShutdownRitualProps {
  date: string;
  done: boolean;
  /** Called once the server has recorded the shutdown. */
  onComplete: (streak: number) => void;
}

export function ShutdownRitual({ date, done, onComplete }: ShutdownRitualProps) {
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
    <section className="border-t border-stone-200 pt-4 mt-4">
      <h3 className="font-serif font-semibold mb-2">Shutdown Ritual</h3>
      {done ? (
        <p className="text-sm text-green-700">Shutdown complete</p>
      ) : (
        <>
          {warnings && (
            <div className="mb-2 p-2 bg-amber-50 border border-amber-200 rounded text-sm" role="alert">
              <p className="font-medium mb-1">Before you shut down:</p>
              <ul className="list-disc pl-4">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex gap-2">
            {warnings && (
              <button
                type="button"
                className="px-3 py-2 border rounded-lg text-sm"
                onClick={() => setWarnings(null)}
              >
                Not yet
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              className="flex-1 py-2 bg-stone-800 text-white rounded-lg text-sm hover:bg-stone-700 disabled:opacity-50"
              onClick={runShutdown}
            >
              {warnings ? "Shut down anyway" : "Shut down the day"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
