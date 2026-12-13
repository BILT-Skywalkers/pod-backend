import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "./ui.tsx";

/** A short explanation that slides up from the bottom, with whatever actions fit it. */
export function InfoSheet({
  title,
  onClose,
  children,
  action,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  action?: ReactNode;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    sheet.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="scrim scrim--sheet"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="sheet info-sheet" ref={sheet} tabIndex={-1}>
        <span className="sheet__grip" aria-hidden="true" />
        <h2 className="t2">{title}</h2>
        {children}
        {action}
        <Button variant={action ? "outline" : "dark"} onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}
