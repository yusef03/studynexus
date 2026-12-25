import Link from "next/link";
import { Logo } from "@/components/ui/Logo";

export function AuthShell({ locale, title, subtitle, children }: {
  locale: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <Link href={`/${locale}`} aria-label="StudyNexus">
          <Logo className="mx-auto h-20 w-auto" />
        </Link>
        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {children}
      </div>
    </main>
  );
}
