"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

export function LogoutButton({ locale }: { locale: string }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const client = useQueryClient();
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    await api("auth/logout", { method: "POST" }).catch(() => {});
    client.clear();
    router.push(`/${locale}/login`);
    router.refresh();
  }

  return (
    <Button variant="ghost" size="sm" onClick={handleLogout} disabled={loading}>
      <LogOut className="h-4 w-4 sm:mr-2" />
      <span className="sr-only sm:not-sr-only">{t("logout")}</span>
    </Button>
  );
}
