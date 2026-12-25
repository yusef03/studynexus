"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Dialog } from "@/components/ui/dialog";
import { Hinweis } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { useAdminSession } from "@/hooks/useAdminSession";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Called with the typed reason when confirmed */
  onConfirm: (reason: string) => void;
  entityName: string;
  loading?: boolean;
}

/** Erst beim Öffnen eingehängt, damit die Eingabe jedes Mal leer beginnt. */
export function ArchiveDialog({ open, ...props }: Props) {
  return open ? <Inhalt {...props} /> : null;
}

function Inhalt({ onClose, onConfirm, entityName, loading = false }: Omit<Props, "open">) {
  const t = useTranslations("admin.archiveDialog");
  const { isActive } = useAdminSession();
  const [reason, setReason] = useState("");

  return (
    <Dialog
      title={t("title")}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading} className="w-full sm:w-auto">
            {t("cancel")}
          </Button>
          <Button
            onClick={() => onConfirm(reason)}
            disabled={!isActive || !reason.trim() || loading}
            className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700 text-white"
            >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                {t("loading")}
              </>
            ) : (
              t("confirm")
            )}
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">
        {t("description", { name: entityName })}
      </p>

      {!isActive && <Hinweis art="fehler">{t("noSession")}</Hinweis>}

      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="archive-reason">
          {t("reasonLabel")}
        </label>
        <textarea
          id="archive-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t("reasonPlaceholder")}
          rows={3}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none"
        />
      </div>
    </Dialog>
  );
}
