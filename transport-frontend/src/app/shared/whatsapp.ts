/**
 * 1-tap WhatsApp share helper (wa.me). Formats Indian 10-digit mobile numbers with the 91 country code.
 */
export function cleanWhatsAppPhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

/**
 * Opens WhatsApp Web / App with a pre-filled message.
 * Returns true if a recipient phone number was used, false if opened without a number so the user can pick a contact.
 */
export function openWhatsApp(phone: string | null | undefined, message: string): boolean {
  const cleaned = cleanWhatsAppPhone(phone);
  const text = encodeURIComponent(message);
  const url = cleaned ? `https://wa.me/${cleaned}?text=${text}` : `https://wa.me/?text=${text}`;
  window.open(url, '_blank', 'noopener,noreferrer');
  return cleaned != null;
}

export function formatInr(amount: number | string | null | undefined): string {
  const n = Number(amount ?? 0);
  if (!Number.isFinite(n)) return '₹0.00';
  return '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
