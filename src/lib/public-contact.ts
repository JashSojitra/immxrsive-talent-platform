/** Contact details are private even if pasted into a public-facing text field. */
const address = /[\p{L}\p{N}.!#$%&'*+/=?^_`{|}~-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/giu;
const phone = /(?<![\w-])(?:\+?1[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]\d{3}[ .-]\d{4}(?![\w-])/g;
const contactTarget = /\b(?:mailto|tel|sms):[^\s<>"')\]]*|https?:\/\/(?:[\w-]+\.)?(?:linkedin\.com|wa\.me|t\.me|api\.whatsapp\.com)\/[^\s<>"')\]]*/gi;

function decodeContactSyntax(value: string) {
  return value
    .replace(/&#(?:x0*40|0*64);?|&commat;|%40/gi, "@")
    .replace(/&#(?:x0*3a|0*58);?|&colon;|%3a/gi, ":")
    .replace(/&#(?:x0*2e|0*46);?|&period;|%2e/gi, ".");
}

export function redactPublicContact(value: string) {
  const decoded = decodeContactSyntax(value);
  const safe = decoded.replace(contactTarget, "").replace(address, "").replace(phone, "");
  if (safe !== decoded) return safe;
  let encoded = value;
  for (let pass = 0; pass < 3; pass++) {
    try {
      const unescaped = decodeURIComponent(encoded);
      if (unescaped === encoded) break;
      const text = decodeContactSyntax(unescaped);
      if (text.replace(contactTarget, "").replace(address, "").replace(phone, "") !== text) return "";
      encoded = unescaped;
    } catch { break; }
  }
  return value;
}

export function publicContactSafeUrl(value: string) {
  return Boolean(value && redactPublicContact(value) === value);
}

/** Apply only to public response shapes after removing private database columns. */
export function withoutPublicContacts<T>(value: T): T {
  if (typeof value === "string") return redactPublicContact(value) as T;
  if (Array.isArray(value)) return value.map(withoutPublicContacts) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withoutPublicContacts(item)])) as T;
  }
  return value;
}
