import { useEffect, useRef, type ReactNode, type RefObject } from "react";

/** A non-modal menu anchored to the control that opened it. */
export function PopupMenu({ label, anchor, close, children, className = "", alignToTrigger = false }: {
  label: string;
  anchor: RefObject<HTMLElement | null>;
  close: () => void;
  children: ReactNode;
  className?: string;
  alignToTrigger?: boolean;
}) {
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; }, [close]);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const trigger = anchor.current?.querySelector<HTMLElement>("button[aria-expanded=true]");
    if (trigger?.matches(":focus-visible")) {
      menuRef.current?.querySelector<HTMLElement>("button:not(:disabled), select:not(:disabled), input:not(:disabled)")?.focus({ preventScroll: true });
    }
    function positionMenu() {
      const menu = menuRef.current;
      if (!alignToTrigger || !menu || !trigger || !anchor.current) return;
      const left = Math.max(12, Math.min(trigger.getBoundingClientRect().left, window.innerWidth - menu.offsetWidth - 12));
      menu.style.left = `${left - anchor.current.getBoundingClientRect().left}px`;
      menu.style.right = "auto";
      menu.style.transform = "none";
    }
    positionMenu();
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !anchor.current?.contains(event.target)) closeRef.current();
    };
    const dismissWithEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !anchor.current?.contains(document.activeElement)) return;
      event.preventDefault();
      closeRef.current();
      anchor.current?.querySelector<HTMLElement>("button[aria-expanded=true]")?.focus();
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", dismissWithEscape);
    window.addEventListener("resize", positionMenu);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", dismissWithEscape);
      window.removeEventListener("resize", positionMenu);
    };
  }, [anchor, alignToTrigger, label]);

  return <div ref={menuRef} role="dialog" aria-label={label} className={`popup-menu ${className}`}>{children}</div>;
}
