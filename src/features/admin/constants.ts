export const TIMEZONES = ["Europe/Madrid", "Atlantic/Canary", "Europe/Lisbon", "Europe/London", "Europe/Paris", "UTC"] as const;
export const TIMEZONE_LABELS: Record<(typeof TIMEZONES)[number], string> = {
  "Europe/Madrid": "Península y Baleares (Madrid)",
  "Atlantic/Canary": "Canarias",
  "Europe/Lisbon": "Portugal (Lisboa)",
  "Europe/London": "Reino Unido (Londres)",
  "Europe/Paris": "Francia (París)",
  UTC: "UTC",
};
