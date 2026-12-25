import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider, type AbstractIntlMessages } from "next-intl";
import de from "../../messages/de.json";
import en from "../../messages/en.json";

/** Rendert mit echten Texten, damit auch fehlende Übersetzungen auffallen. */
export function renderApp(ui: React.ReactElement, locale: "de" | "en" = "de") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <NextIntlClientProvider locale={locale} messages={(locale === "de" ? de : en) as unknown as AbstractIntlMessages} onError={(e) => { throw e; }}>
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </NextIntlClientProvider>,
  );
}
