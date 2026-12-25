"use client";

import { useState } from "react";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import { ApiError } from "@/lib/api";

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const locale = useLocale();
  const [client] = useState(() => {
    // Sitzung abgelaufen oder gesperrt: an einer Stelle für die ganze App.
    // Absichtlich ein voller Seitenwechsel, damit keine Daten des alten Kontos im Speicher bleiben.
    const onError = (e: Error) => {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      if (e instanceof ApiError && e.status === 401) window.location.assign(`/${locale}/login`);
    };
    return new QueryClient({
      queryCache: new QueryCache({ onError }),
      mutationCache: new MutationCache({ onError }),
      defaultOptions: {
        queries: { staleTime: 60_000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status < 500) },
      },
    });
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
