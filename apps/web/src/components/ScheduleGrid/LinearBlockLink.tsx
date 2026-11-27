import { ExternalLink } from "lucide-react";
import type { Block } from "../../types";

export function LinearBlockLink({ block, className, compact = false }: {
  block: Block;
  className?: string;
  compact?: boolean;
}) {
  const issueId = block.linear_issue_id || block.linear_identifier;
  if (!issueId) return null;
  const label = block.linear_identifier ? `Open ${block.linear_identifier} in Linear` : "Open issue in Linear";

  return (
    <a
      className={`inline-flex items-center gap-1 rounded text-indigo-700 hover:text-indigo-900 hover:underline ${className ?? ""}`}
      href={`/api/linear/issues/${encodeURIComponent(issueId)}/open`}
      aria-label={label}
      title={label}
      target="_blank"
      rel="noreferrer"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {!compact && <span>{label}</span>}
    </a>
  );
}
