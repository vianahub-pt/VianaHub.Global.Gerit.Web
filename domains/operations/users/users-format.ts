export function formatLastAccess(value: string | null, locale: string, timezone: string): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: timezone || "UTC",
    }).format(parsed);
  } catch {
    return "—";
  }
}