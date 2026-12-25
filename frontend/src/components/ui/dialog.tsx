"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

interface DialogProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}

/** Fenster über der Seite. Auf dem Handy unten angedockt, schließt mit Escape. */
export function Dialog({ title, onClose, children, footer, wide }: DialogProps) {
  const t = useTranslations("common");
  const id = useId();
  const fenster = useRef<HTMLDivElement>(null);
  const schliessen = useRef(onClose);
  useEffect(() => {
    schliessen.current = onClose;
  });

  useEffect(() => {
    const vorher = document.activeElement as HTMLElement | null;
    fenster.current?.focus();
    document.body.style.overflow = "hidden";
    const taste = (e: KeyboardEvent) => e.key === "Escape" && schliessen.current();
    window.addEventListener("keydown", taste);
    return () => {
      window.removeEventListener("keydown", taste);
      document.body.style.overflow = "";
      vorher?.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div
        ref={fenster}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className={cn(
          "relative flex max-h-[92dvh] w-full flex-col rounded-t-xl border bg-background shadow-xl outline-none sm:rounded-xl",
          wide ? "sm:max-w-2xl" : "sm:max-w-lg",
        )}
      >
        <div className="flex items-center justify-between border-b px-5 py-4">
          <h2 id={id} className="text-base font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={t("close")}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}
