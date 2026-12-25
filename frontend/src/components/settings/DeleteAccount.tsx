"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Hinweis } from "@/components/ui/feedback";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useAbsenden } from "@/hooks/useAbsenden";
import { api } from "@/lib/api";
import { Bereich } from "./Bereich";

export function DeleteAccount({ locale }: { locale: string }) {
  const t = useTranslations("settings.delete");
  const router = useRouter();
  const client = useQueryClient();
  const [offen, setOffen] = useState(false);
  const { absenden, laeuft, fehler } = useAbsenden(t("failed"));

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = new FormData(e.currentTarget).get("password");
    absenden(async () => {
      await api("me/loeschen", { method: "POST", json: { password } });
      client.clear();
      router.push(`/${locale}`);
      router.refresh();
    });
  };

  return (
    <Bereich title={t("title")} description={t("description")}>
      <Button variant="destructive" onClick={() => setOffen(true)}>{t("open")}</Button>
      {offen && (
        <Dialog
          title={t("title")}
          onClose={() => setOffen(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setOffen(false)}>{t("cancel")}</Button>
              <Button variant="destructive" type="submit" form="delete-form" disabled={laeuft}>{t("confirm")}</Button>
            </>
          }
        >
          <form id="delete-form" onSubmit={handleSubmit} className="space-y-4">
            <Hinweis art="warnung">{t("warning")}</Hinweis>
            <div className="space-y-2">
              <Label htmlFor="delete-password">{t("password")}</Label>
              <PasswordInput id="delete-password" name="password" required autoComplete="current-password" />
            </div>
            {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
          </form>
        </Dialog>
      )}
    </Bereich>
  );
}
