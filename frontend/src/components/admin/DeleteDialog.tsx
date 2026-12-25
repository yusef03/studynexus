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
  onConfirm: () => void;
  entityName: string;
  loading?: boolean;
}

/** Erst beim Öffnen eingehängt, damit die Eingabe jedes Mal leer beginnt. */
export function DeleteDialog({ open, ...props }: Props) {
  return open ? <Inhalt {...props} /> : null;
}

function Inhalt({ onClose, onConfirm, entityName, loading = false }: Omit<Props, "open">) {
  const t = useTranslations("admin.deleteDialog");
  const { isActive } = useAdminSession();
  const [confirmInput, setConfirmInput] = useState("");

  const confirmWord = t("confirmWord");

  const canConfirm = isActive && confirmInput === confirmWord;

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
            onClick={onConfirm}
            disabled={!canConfirm || loading}
            className="w-full sm:w-auto bg-red-600 hover:bg-red-700 text-white disabled:bg-red-300"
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
        <label className="text-sm font-medium" htmlFor="delete-confirm">
          {t("confirmHint")} <span className="font-mono font-bold">{confirmWord}</span>
        </label>
        <input
          id="delete-confirm"
          type="text"
          value={confirmInput}
          onChange={(e) => setConfirmInput(e.target.value)}
          placeholder={confirmWord}
          autoComplete="off"
          className="w-full rounded-md border bg-background px-3 py-2.5 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-red-500"
        />
      </div>
    </Dialog>
  );
}
