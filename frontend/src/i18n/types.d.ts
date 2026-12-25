import type messages from "../../messages/de.json";

// Damit TypeScript fehlende Texte findet
declare module "next-intl" {
  interface AppConfig {
    Messages: typeof messages;
  }
}
