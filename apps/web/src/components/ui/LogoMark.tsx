/** App mark; same drawing as public/favicon.svg. */
export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden="true">
      <rect width="512" height="512" rx="112" fill="#4f46e5" />
      <rect x="112" y="120" width="288" height="72" rx="22" fill="#fff" />
      <rect x="112" y="220" width="196" height="72" rx="22" fill="#fff" fillOpacity=".72" />
      <rect x="112" y="320" width="244" height="72" rx="22" fill="#fff" fillOpacity=".45" />
    </svg>
  );
}
