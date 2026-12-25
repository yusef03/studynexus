"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Hinweis } from "@/components/ui/feedback";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useUniversities } from "@/hooks/queries/hochschulen";
import { useAbsenden } from "@/hooks/useAbsenden";
import { api, ApiError } from "@/lib/api";
import { alleEndungen, vollstaendigeEmail } from "@/lib/email";
import { sicheresZiel } from "@/lib/session";
import { EmailField } from "./fields";
import { VerifyForm } from "./VerifyForm";

export function LoginForm({ locale, redirectTo }: { locale: string; redirectTo?: string }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const client = useQueryClient();
  const endungen = alleEndungen(useUniversities().data);
  const [unbestaetigt, setUnbestaetigt] = useState<{ email: string; password: string } | null>(null);
  const { absenden, laeuft, fehler } = useAbsenden(t("errors.loginFailed"));

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const daten = { email: vollstaendigeEmail(String(form.get("email")), endungen), password: String(form.get("password")) };
    absenden(async () => {
      try {
        await api("auth/login", { method: "POST", json: daten });
      } catch (fehler) {
        if (fehler instanceof ApiError && fehler.message === "NICHT_BESTAETIGT") return setUnbestaetigt(daten);
        throw fehler;
      }
      client.clear(); // nichts vom vorigen Konto behalten
      router.push(sicheresZiel(redirectTo, `/${locale}/dashboard`));
      router.refresh();
    });
  }

  if (unbestaetigt) return <VerifyForm locale={locale} {...unbestaetigt} codeAnfordern />;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <EmailField endungen={endungen} />
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">{t("fields.password")}</Label>
          <Link href={`/${locale}/passwort-vergessen`} className="text-xs text-muted-foreground hover:text-foreground hover:underline">
            {t("login.forgot")}
          </Link>
        </div>
        <PasswordInput id="password" name="password" required autoComplete="current-password" />
      </div>
      {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
      <Button type="submit" className="w-full" disabled={laeuft}>
        {laeuft ? t("login.loading") : t("login.submit")}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        {t("login.noAccount")}{" "}
        <Link href={`/${locale}/register`} className="underline underline-offset-4 hover:text-foreground">
          {t("login.registerLink")}
        </Link>
      </p>
    </form>
  );
}
