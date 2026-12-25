"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";

export function PasswordInput(props: React.ComponentProps<typeof Input>) {
  const t = useTranslations("auth.fields");
  const [sichtbar, setSichtbar] = useState(false);
  const Icon = sichtbar ? EyeOff : Eye;
  return (
    <div className="relative">
      <Input {...props} type={sichtbar ? "text" : "password"} className="pr-10" />
      <button
        type="button"
        aria-label={sichtbar ? t("hidePassword") : t("showPassword")}
        onClick={() => setSichtbar((v) => !v)}
        className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
      >
        <Icon className="h-4 w-4" />
      </button>
    </div>
  );
}
