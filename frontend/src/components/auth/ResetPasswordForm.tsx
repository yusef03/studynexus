"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Hinweis } from "@/components/ui/feedback";
import { useUniversities } from "@/hooks/queries/hochschulen";
import { useAbsenden } from "@/hooks/useAbsenden";
import { api } from "@/lib/api";
import { alleEndungen, vollstaendigeEmail } from "@/lib/email";
import { CodeField, EmailField, NewPasswordFields } from "./fields";

/** Erst die E-Mail-Adresse, dann Code und neues Passwort. */
export function ResetPasswordForm({ locale }: { locale: string }) {
  const t = useTranslations("auth");
  const endungen = alleEndungen(useUniversities().data);
  const [email, setEmail] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [fertig, setFertig] = useState(false);
  const { absenden, laeuft, fehler, setFehler } = useAbsenden(t("errors.resetFailed"));

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (email === null) {
      const adresse = vollstaendigeEmail(String(form.get("email")), endungen);
      absenden(async () => {
        await api("auth/passwort-vergessen", { method: "POST", json: { email: adresse } });
        setEmail(adresse);
      });
      return;
    }
    if (form.get("password") !== form.get("confirm_password")) return setFehler(t("errors.passwordMismatch"));
    absenden(async () => {
      await api("auth/passwort-neu", { method: "POST", json: { email, code, new_password: form.get("password") } });
      setFertig(true);
    });
  }

  const zurAnmeldung = (
    <Link href={`/${locale}/login`} className="block text-center text-sm underline underline-offset-4">
      {t("reset.toLogin")}
    </Link>
  );
  if (fertig) return <><Hinweis art="erfolg">{t("reset.done")}</Hinweis>{zurAnmeldung}</>;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {email === null ? (
        <EmailField endungen={endungen} />
      ) : (
        <>
          <Hinweis>{t("reset.sent", { email })}</Hinweis>
          <CodeField value={code} onChange={setCode} />
          <NewPasswordFields />
        </>
      )}
      {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
      <Button type="submit" className="w-full" disabled={laeuft || (email !== null && code.length !== 6)}>
        {email === null ? t("reset.request") : t("reset.submit")}
      </Button>
      {zurAnmeldung}
    </form>
  );
}
