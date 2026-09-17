import { Dialog } from "./ui/Dialog";

export interface ShortcutHelp {
  keys: string[];
  label: string;
}

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
  shortcuts: ShortcutHelp[];
}

export function ShortcutsDialog({ open, onClose, shortcuts }: ShortcutsDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" size="sm">
      <dl className="divide-y divide-zinc-100">
        {shortcuts.map((s) => (
          <div key={s.label} className="flex items-center justify-between gap-4 py-2">
            <dt className="text-sm text-zinc-700">{s.label}</dt>
            <dd className="flex shrink-0 gap-1">
              {s.keys.map((k) => (
                <kbd key={k} className="kbd">
                  {k}
                </kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-zinc-500">
        Inside the block editor, <kbd className="kbd">Enter</kbd> saves and <kbd className="kbd">Esc</kbd> closes.
      </p>
    </Dialog>
  );
}
