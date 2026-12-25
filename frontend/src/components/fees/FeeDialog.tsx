"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Hinweis } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { useResetBeitrag, useSaveBeitrag } from "@/hooks/queries/study";
import { semesterLabel } from "@/lib/semesterUtils";
import type { Beitrag, Posten } from "@/types/beitrag";

const LEER: Posten = { name: "", betrag: "" };

export function FeeDialog({ beitrag, onClose }: { beitrag: Beitrag; onClose: () => void }) {
  const t = useTranslations("dashboard.fees");
  const locale = useLocale();
  const [posten, setPosten] = useState<Posten[]>(beitrag.posten.length > 0 ? beitrag.posten : [{ name: t("defaultItem"), betrag: "" }]);
  const [bezahlt, setBezahlt] = useState(beitrag.bezahlt);
  const speichern = useSaveBeitrag();
  const zuruecksetzen = useResetBeitrag();
  const busy = speichern.isPending || zuruecksetzen.isPending;
  const fehler = speichern.error ?? zuruecksetzen.error;

  const aendere = (index: number, neu: Partial<Posten>) => setPosten(posten.map((p, i) => (i === index ? { ...p, ...neu } : p)));
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    speichern.mutate({ semester: beitrag.semester, posten, bezahlt }, { onSuccess: onClose });
  };

  return (
    <Dialog
      title={t("editTitle", { sem: semesterLabel(beitrag.semester, locale) })}
      onClose={onClose}
      footer={
        <>
          {beitrag.herkunft === "EIGEN" && (
            <Button variant="ghost" className="mr-auto" disabled={busy} onClick={() => zuruecksetzen.mutate(beitrag.semester, { onSuccess: onClose })}>{t("reset")}</Button>
          )}
          <Button variant="outline" onClick={onClose} disabled={busy}>{t("cancel")}</Button>
          <Button type="submit" form="fee-form" disabled={busy}>{t("save")}</Button>
        </>
      }
    >
      <form id="fee-form" onSubmit={handleSubmit} className="space-y-3">
        {posten.map((p, i) => (
          <div key={i} className="flex gap-2">
            <Input aria-label={t("itemName")} required maxLength={80} value={p.name} onChange={(e) => aendere(i, { name: e.target.value })} />
            <Input
              aria-label={t("itemAmount")} type="number" inputMode="decimal" min={0} max={100000} step="0.01" required
              className="w-28 shrink-0 text-right" value={p.betrag} onChange={(e) => aendere(i, { betrag: e.target.value })}
            />
            <Button type="button" variant="ghost" size="icon" aria-label={t("removeItem")} disabled={posten.length === 1} onClick={() => setPosten(posten.filter((_, j) => j !== i))}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" disabled={posten.length >= 20} onClick={() => setPosten([...posten, LEER])}>
          <Plus className="mr-2 h-4 w-4" />{t("addItem")}
        </Button>
        <label className="flex cursor-pointer items-center gap-2 pt-1 text-sm font-medium">
          <input type="checkbox" checked={bezahlt} onChange={(e) => setBezahlt(e.target.checked)} />{t("paid")}
        </label>
        {fehler && <Hinweis art="fehler">{fehler.message || t("saveError")}</Hinweis>}
      </form>
    </Dialog>
  );
}
