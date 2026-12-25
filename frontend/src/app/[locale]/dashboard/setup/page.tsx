import { redirect } from "next/navigation";
import { backendGet, sitzungstoken } from "@/lib/backend";
import type { UserProgramResponse } from "@/types/study";
import type { User } from "@/types/user";
import { SetupForm } from "./SetupForm";

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ wechseln?: string }>;
}

export default async function SetupPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const token = await sitzungstoken(locale);
  const [user, program] = await Promise.all([
    backendGet<User>("me", token),
    backendGet<UserProgramResponse>("me/program", token),
  ]);
  if (user.status === 401) redirect(`/${locale}/login`);
  if (program.daten && !(await searchParams).wechseln) redirect(`/${locale}/dashboard`);
  return <SetupForm locale={locale} email={user.daten?.email ?? ""} neu={!program.daten} />;
}
