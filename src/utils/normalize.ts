/**
 * Normalize serial numbers consistently for storage and lookup.
 */
export const normalizeSerial = (serial: string): string => serial.trim().toUpperCase();

/**
 * Normalize phone numbers by stripping spaces, dashes, and parentheses,
 * and unifying common Bangladesh prefixes (+880 / 880 -> 0) so
 * equivalent numbers cannot create duplicate contacts.
 */
export const normalizePhone = (phone: string): string => {
  const stripped = phone.replace(/[\s\-()]/g, '').trim();
  if (stripped.startsWith('+880') && stripped.length >= 14) {
    return `0${stripped.slice(4)}`;
  }
  if (stripped.startsWith('880') && stripped.length === 13) {
    return `0${stripped.slice(3)}`;
  }
  return stripped;
};
