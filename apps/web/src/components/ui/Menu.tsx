import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  /** Key hint shown on the right, e.g. "?". */
  shortcut?: string;
  onSelect: () => void;
  danger?: boolean;
}

interface MenuProps {
  /** Accessible name of the trigger button. */
  label: string;
  trigger: ReactNode;
  /** `null` draws a divider. */
  items: (MenuItem | null)[];
}

/** Dropdown menu: arrow keys move, Escape or a click outside closes it. */
export function Menu({ label, trigger, items }: MenuProps) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    menu?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menu?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!menu) return;
      const entries = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
      const index = entries.indexOf(document.activeElement as HTMLElement);
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        entries[(index + 1) % entries.length]?.focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        entries[(index - 1 + entries.length) % entries.length]?.focus();
      } else if (e.key === "Tab") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        className="btn btn-ghost btn-icon"
        onClick={() => setOpen((v) => !v)}
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          className="absolute right-0 top-full z-40 mt-1.5 w-60 origin-top-right animate-pop-in rounded-xl border border-zinc-200 bg-white p-1 shadow-pop"
        >
          {items.map((item, i) =>
            item === null ? (
              <div key={`sep-${i}`} role="separator" className="my-1 h-px bg-zinc-100" />
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm outline-none focus:bg-zinc-100 ${
                  item.danger ? "text-red-600 hover:bg-red-50 focus:bg-red-50" : "text-zinc-700 hover:bg-zinc-100"
                }`}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {item.icon && <item.icon className="h-4 w-4 shrink-0 opacity-70" aria-hidden />}
                <span className="flex-1">{item.label}</span>
                {item.shortcut && <kbd className="kbd">{item.shortcut}</kbd>}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
