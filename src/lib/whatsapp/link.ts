/**
 * wa.me links.
 *
 * wa.me wants the number as digits only (no '+', no spaces, no punctuation) and takes an optional
 * prefilled message. The message is only filled in, never sent: the guest still presses send.
 *
 * No 'use client' on purpose, so server code can build these links too. A helper exported from a
 * 'use client' module reaches server code as a client reference and can't be called there.
 */
export function waDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

export function waLink(phone: string, text?: string | null): string {
  const base = `https://wa.me/${waDigits(phone)}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}
