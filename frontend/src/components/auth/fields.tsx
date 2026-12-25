"use client";

import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";

/** Kürzeste Länge, die das Backend annimmt (backend/app/schemas/user.py). */
export const MIN_PASSWORT = 10;

export function EmailField({ endungen, defaultValue }: { endungen: string[]; defaultValue?: string }) {
  const t = useTranslations("auth.fields");
  return (
    <div className="space-y-2">
      <Label htmlFor="email">{t("email")}</Label>
      <Input
        id="email"
        name="email"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        autoComplete="username"
        placeholder={endungen[0] ? `${t("emailExample")}@${endungen[0]}` : undefined}
        defaultValue={defaultValue}
        required
      />
    </div>
  );
}

/** Neues Passwort mit Wiederholung */
export function NewPasswordFields() {
  const t = useTranslations("auth.fields");
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="password">{t("newPassword")}</Label>
        <PasswordInput id="password" name="password" required minLength={MIN_PASSWORT} autoComplete="new-password" aria-describedby="password-hint" />
        <p id="password-hint" className="text-xs text-muted-foreground">{t("passwordHint", { min: MIN_PASSWORT })}</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm_password">{t("confirmPassword")}</Label>
        <PasswordInput id="confirm_password" name="confirm_password" required autoComplete="new-password" />
      </div>
    </>
  );
}

export function CodeField({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const t = useTranslations("auth.fields");
  return (
    <div className="space-y-2">
      <Label htmlFor="code">{t("code")}</Label>
      <Input
        id="code"
        name="code"
        inputMode="numeric"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        autoComplete="one-time-code"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        className="h-14 text-center font-mono text-2xl tracking-[0.4em]"
      />
    </div>
  );
}
