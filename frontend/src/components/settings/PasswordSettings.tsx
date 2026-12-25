"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { NewPasswordFields } from "@/components/auth/fields";
import { Button } from "@/components/ui/button";
import { Hinweis } from "@/components/ui/feedback";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useAbsenden } from "@/hooks/useAbsenden";
import { api } from "@/lib/api";
import { Bereich } from "./Bereich";

export function PasswordSettings({ email }: { email: string }) {
  const t = useTranslations("settings.password");
  const tErrors = useTranslations("auth.errors");
  const [fertig, setFertig] = useState(false);
  const { absenden, laeuft, fehler, setFehler } = useAbsenden(t("failed"));

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formular = e.currentTarget;
    const form = new FormData(formular);
    setFertig(false);
    if (form.get("password") !== form.get("confirm_password")) return setFehler(tErrors("passwordMismatch"));
    absenden(async () => {
      await api("me/password", { method: "PUT", json: { old_password: form.get("old_password"), new_password: form.get("password") } });
      formular.reset();
      setFertig(true);
    });
  }

  return (
    <Bereich title={t("title")} description={t("description")}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Damit Passwortmanager wissen, zu welchem Konto das neue Passwort gehört */}
        <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
        <div className="space-y-2">
          <Label htmlFor="old_password">{t("old")}</Label>
          <PasswordInput id="old_password" name="old_password" required autoComplete="current-password" />
        </div>
        <NewPasswordFields />
        {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
        {fertig && <Hinweis art="erfolg">{t("done")}</Hinweis>}
        <Button type="submit" disabled={laeuft}>{t("submit")}</Button>
      </form>
    </Bereich>
  );
}
