import { useState } from "react";
import { api } from "../../api/client";

interface ShutdownRitualProps {
  date: string;
  done: boolean;
  onComplete: (streak: number) => void;
}

export function ShutdownRitual({ date, done, onComplete }: ShutdownRitualProps) {
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);

  const runShutdown = async () => {
    setLoading(true);
    try {
      if (!warnings) {
        const preview = await api.shutdown(date, false);
        if (preview.warnings.length > 0) {
          setWarnings(preview.warnings);
          return;
        }
        onComplete(preview.streak);
        return;
      }
      const res = await api.shutdown(date, true);
      setWarnings(null);
      onComplete(res.streak);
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
            <div className="mb-2 p-2 bg-amber-50 border border-amber-200 rounded text-sm">
              <p className="font-medium mb-1">Warnings:</p>
              <ul className="list-disc pl-4">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          <button
            type="button"
            disabled={loading}
            className="w-full py-2 bg-stone-800 text-white rounded-lg text-sm hover:bg-stone-700 disabled:opacity-50"
            onClick={runShutdown}
          >
            {warnings ? "Confirm shutdown anyway" : "Shutdown complete"}
          </button>
        </>
      )}
    </section>
  );
}
