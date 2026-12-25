"use client";

import { useState } from "react";
import { FileUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useUniversities } from "@/hooks/queries/hochschulen";
import { DocumentImport } from "./DocumentImport";

export function ImportButton() {
  const t = useTranslations("dashboard.import");
  const [offen, setOffen] = useState(false);
  const { data: unis = [] } = useUniversities();
  if (!unis.some((u) => u.importformat)) return null;
  return (
    <>
      <Button variant="outline" onClick={() => setOffen(true)}><FileUp className="mr-2 h-4 w-4" />{t("button")}</Button>
      {offen && <Dialog title={t("title")} onClose={() => setOffen(false)}><DocumentImport /></Dialog>}
    </>
  );
}
