export function isValidHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function normalizeLocaleList(locales: string[] | undefined): string[] {
  const cleaned = (locales ?? [])
    .map((l) => l.trim())
    .filter(Boolean);
  const unique = Array.from(new Set(cleaned));
  return unique.length > 0 ? unique : ["en-ZA", "af-ZA"];
}

export function formatMoneyFromCents(
  amountCents: number,
  currency: string,
  locale: string
): string {
  const amount = amountCents / 100;
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency.toUpperCase()} ${amount.toFixed(2)}`;
  }
}
