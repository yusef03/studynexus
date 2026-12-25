const createNextIntlPlugin = require("next-intl/plugin");

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/** Die Content-Security-Policy steht in src/proxy.ts, weil sie bei jeder Antwort neu entsteht. */
const headers = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Next.js soll keine eigenen Dateien ins Projekt schreiben
  agentRules: false,
  devIndicators: false,
  // Weitere Adressen, unter denen der Entwicklungsserver laufen darf, z. B. fürs Handy im WLAN
  allowedDevOrigins: (process.env.DEV_ORIGINS ?? "").split(",").filter(Boolean),
  experimental: { agentUpgrade: false },
  // Die App hat keine Fotos. Ohne den Bilddienst fällt eine ganze Klasse von Angriffen weg.
  images: { unoptimized: true },
  headers: async () => [{ source: "/:path*", headers }],
};

module.exports = withNextIntl(nextConfig);
