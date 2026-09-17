import { CircleAlert } from "lucide-react";

/** Placeholder shaped like the day view while the day loads. */
export function DaySkeleton() {
  return (
    <div className="grid h-full gap-4 lg:grid-cols-[minmax(0,1fr)_360px]" role="status" aria-label="Loading day">
      <div className="card flex min-h-[400px] flex-col overflow-hidden">
        <div className="border-b border-zinc-100 px-4 py-3">
          <div className="h-3.5 w-24 animate-pulse rounded bg-zinc-200" />
          <div className="mt-2 h-3 w-40 animate-pulse rounded bg-zinc-100" />
        </div>
        <div className="flex-1 space-y-3 p-4 pl-16">
          {[56, 120, 40, 88].map((h, i) => (
            <div key={i} className="animate-pulse rounded-md bg-zinc-100" style={{ height: h }} />
          ))}
        </div>
      </div>
      <div className="hidden flex-col gap-3 lg:flex">
        {[112, 150, 110].map((h, i) => (
          <div key={i} className="card animate-pulse" style={{ height: h }} />
        ))}
      </div>
    </div>
  );
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="card max-w-sm p-6 text-center" role="alert">
        <CircleAlert className="mx-auto mb-3 h-6 w-6 text-red-500" aria-hidden />
        <p className="text-sm font-medium text-zinc-900">Couldn't load this day</p>
        <p className="mt-1 text-sm text-zinc-500">{message}</p>
        <button type="button" className="btn btn-secondary mt-4" onClick={onRetry}>
          Try again
        </button>
      </div>
    </div>
  );
}

export function FullPageSpinner() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status" aria-label="Loading">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-zinc-200 border-t-indigo-500" />
    </div>
  );
}
