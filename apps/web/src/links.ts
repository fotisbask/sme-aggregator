export function safeUrl(value: unknown) {
  if (typeof value !== "string" || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
}

export function safeEmail(value: unknown) {
  return typeof value === "string" && /^[^\s@?&]+@[^\s@?&]+\.[^\s@?&]+$/.test(value) ? value : null;
}

export function safeReturnPath(value: string | null) {
  if (!value) return "/";
  const base = "https://portal.invalid";
  if (!value.startsWith("/") || !URL.canParse(value, base)) return "/";
  const url = new URL(value, base);
  return url.origin === base ? `${url.pathname}${url.search}` : "/";
}
