import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { routing } from "@/i18n/routing";
import { COOKIE, istAdmin } from "@/lib/session";

const OEFFENTLICH = new Set(["/", "/login", "/register", "/passwort-vergessen"]);
const AENDERND = new Set(["POST", "PUT", "DELETE", "PATCH"]);

const sprachen = createMiddleware(routing);

/** Anfragen, die etwas ändern, dürfen nur von unserer eigenen Oberfläche kommen. */
function istFremd(request: NextRequest): boolean {
  if (request.headers.get("x-studynexus-client") !== "true") return true;
  const herkunft = request.headers.get("origin") ?? request.headers.get("referer");
  if (!herkunft) return false;
  try {
    const { host, origin } = new URL(herkunft);
    return host !== request.headers.get("host") && origin !== process.env.APP_URL;
  } catch {
    return true;
  }
}

/** Nur Skripte mit der Zufallszahl dieser Antwort laufen, eingeschleuste also nicht. */
function inhaltsregeln(nonce: string): string {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    return AENDERND.has(request.method) && istFremd(request)
      ? NextResponse.json({ detail: "Forbidden" }, { status: 403 })
      : NextResponse.next();
  }

  const [, sprache] = pathname.match(/^\/(de|en)(?=\/|$)/) ?? [];
  const locale = sprache ?? routing.defaultLocale;
  const seite = (sprache ? pathname.slice(3) : pathname) || "/";
  const token = request.cookies.get(COOKIE)?.value;
  if (!OEFFENTLICH.has(seite) && !token) {
    const login = new URL(`/${locale}/login`, request.url);
    login.searchParams.set("from", pathname);
    return NextResponse.redirect(login);
  }
  if (seite.startsWith("/admin") && !istAdmin(token)) {
    return NextResponse.redirect(new URL(`/${locale}/dashboard`, request.url));
  }

  const regeln = inhaltsregeln(btoa(crypto.randomUUID()));
  request.headers.set("Content-Security-Policy", regeln);
  const antwort = sprachen(request);
  antwort.headers.set("Content-Security-Policy", regeln);
  return antwort;
}

export const config = {
  matcher: ["/((?!_next|_vercel|.*\\..*).*)", "/api/:path*"],
};
