import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const gewuenscht = await requestLocale;
  const locale = hasLocale(routing.locales, gewuenscht) ? gewuenscht : routing.defaultLocale;
  return { locale, timeZone: process.env.TIMEZONE ?? "Europe/Berlin", messages: (await import(`../../messages/${locale}.json`)).default };
});
