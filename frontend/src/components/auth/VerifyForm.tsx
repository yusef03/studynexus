"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Hinweis } from "@/components/ui/feedback";
import { useAbsenden } from "@/hooks/useAbsenden";
import { api } from "@/lib/api";
import { CodeField } from "./fields";

interface Props {
  locale: string;
  email: string;
  /** Das Backend bestätigt nur zusammen mit dem Passwort, sonst könnte man fremde Adressen belegen. */
  password: string;
  /** Beim Anmelden wurde noch keine E-Mail verschickt */
  codeAnfordern?: boolean;
}

export function VerifyForm({ locale, email, password, codeAnfordern = false }: Props) {
  const t = useTranslations("auth.verify");
  const router = useRouter();
  const client = useQueryClient();
  const [code, setCode] = useState("");
  const [gesendet, setGesendet] = useState(!codeAnfordern);
  const [erneut, setErneut] = useState(false);
  const { absenden, laeuft, fehler } = useAbsenden(t("failed"));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    absenden(async () => {
      await api("auth/verify", { method: "POST", json: { email, password, code } });
      client.clear();
      router.push(`/${locale}/dashboard/setup`);
      router.refresh();
    });
  };

  const sendeCode = () =>
    absenden(async () => {
      await api("auth/code", { method: "POST", json: { email, password } });
      setErneut(gesendet);
      setGesendet(true);
    });

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-center text-sm text-muted-foreground">
        {t.rich(gesendet ? "sent" : "needed", { email, b: (text) => <strong className="break-all text-foreground">{text}</strong> })}
      </p>
      {gesendet && <CodeField value={code} onChange={setCode} />}
      {fehler && <Hinweis art="fehler">{fehler}</Hinweis>}
      {erneut && !fehler && <Hinweis art="erfolg">{t("resent")}</Hinweis>}
      {gesendet && (
        <Button type="submit" className="w-full" disabled={laeuft || code.length !== 6}>
          {laeuft ? t("loading") : t("submit")}
        </Button>
      )}
      <Button type="button" variant={gesendet ? "ghost" : "default"} className="w-full" onClick={sendeCode} disabled={laeuft}>
        {gesendet ? t("resend") : t("send")}
      </Button>
    </form>
  );
}
