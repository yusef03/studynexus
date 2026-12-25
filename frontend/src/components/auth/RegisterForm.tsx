"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Hinweis } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUniversities } from "@/hooks/queries/hochschulen";
import { useAbsenden } from "@/hooks/useAbsenden";
import { api } from "@/lib/api";
import { alleEndungen, istHochschulEmail, vollstaendigeEmail } from "@/lib/email";
import { EmailField, NewPasswordFields } from "./fields";
import { VerifyForm } from "./VerifyForm";

export function RegisterForm({ locale }: { locale: string }) {
  const t = useTranslations("auth");
  const endungen = alleEndungen(useUniversities().data);
  const liste = endungen.map((e) => `@${e}`).join(", ");
  const [registriert, setRegistriert] = useState<{ email: string; password: string } | null>(null);
  const { absenden, laeuft, fehler, setFehler } = useAbsenden(t("errors.registerFailed"));

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = vollstaendigeEmail(String(form.get("email")), endungen);
    const password = String(form.get("password"));
    if (endungen.length > 0 && !istHochschulEmail(email, endungen)) return setFehler(t("errors.domain", { domains: liste }));
    if (password !== form.get("confirm_password")) return setFehler(t("errors.passwordMismatch"));
    absenden(async () => {
      await api("auth/register", {
        method: "POST",
        json: { email, password, full_name: form.get("full_name"), preferred_language: locale },
      });
      setRegistriert({ email, password });
    });
  }

  if (registriert) return <VerifyForm locale={locale} {...registriert} />;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="full_name">{t("fields.fullName")}</Label>
        <Input id="full_name" name="full_name" autoComplete="name" maxLength={120} required />
      </div>
      <div className="space-y-1.5">
        <EmailField endungen={endungen} />
        {liste && <p className="text-xs text-muted-foreground">{t("register.domainHint", { domains: liste })}</p>}
      </div>
      <NewPasswordFields />
      {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
      <Button type="submit" className="w-full" disabled={laeuft}>
        {laeuft ? t("register.loading") : t("register.submit")}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        {t("register.hasAccount")}{" "}
        <Link href={`/${locale}/login`} className="underline underline-offset-4 hover:text-foreground">
          {t("register.loginLink")}
        </Link>
      </p>
    </form>
  );
}
