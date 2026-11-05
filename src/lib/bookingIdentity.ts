export function normalizeBookingPhone(value: unknown): string {
  return String(value || '').replace(/\D/g, '').replace(/^00/, '').replace(/^213/, '0');
}
export function bookingPhoneVariants(value: unknown): string[] {
  const raw = String(value || '').trim(), local = normalizeBookingPhone(raw);
  const national = local.replace(/^0/, '');
  return [...new Set([raw, local, national ? `+213${national}` : '', national ? `213${national}` : ''].filter(Boolean))];
}
export function bookingNamesMatch(a: { firstName?: unknown; lastName?: unknown }, b: { firstName?: unknown; lastName?: unknown }) {
  const key = (p: typeof a) => `${p.firstName || ''} ${p.lastName || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().split(/\s+/).sort().join(' ');
  return Boolean(key(a)) && key(a) === key(b);
}
