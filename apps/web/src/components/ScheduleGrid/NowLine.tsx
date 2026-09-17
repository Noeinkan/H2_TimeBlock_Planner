interface NowLineProps {
  /** Pixel offset of the current minute inside the grid. */
  top: number;
  /** Pixel offset of the first hour line, where the past shading starts. */
  gridTop: number;
  label: string;
}

/** Red "you are here" line, with the part of the day already gone shaded. */
export function NowLine({ top, gridTop, label }: NowLineProps) {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute left-14 right-0 bg-zinc-900/[0.025] print:hidden"
        style={{ top: gridTop, height: Math.max(0, top - gridTop) }}
      />
      <div
        className="pointer-events-none absolute left-0 right-0 z-20 flex items-center print:hidden"
        style={{ top: top - 6 }}
        data-testid="now-line"
      >
        {/* Opaque so it covers the hour label when the time is close to one. */}
        <span className="w-12 bg-white py-0.5 pr-1.5 text-right text-[10px] font-semibold leading-none text-red-500 tabular">
          {label}
        </span>
        <span aria-hidden className="h-2 w-2 shrink-0 -translate-x-[3px] rounded-full bg-red-500" />
        <span aria-hidden className="h-0.5 flex-1 -translate-x-1 bg-red-500" />
      </div>
    </>
  );
}
