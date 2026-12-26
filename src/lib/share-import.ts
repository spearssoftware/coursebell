import { flattenForFree } from './qr-codec';
import { fromBinary, toBase64Utf8 } from './base64';
import type { DecodedShare } from './qr-codec';

/**
 * Longest version 3 QR payload, in UTF-8 bytes, shown as a code; longer ones get the "too large"
 * message. Version 2 codes keep v1.1.1's behaviour and are never capped.
 */
export const MAX_QR_CHARS = 1200;

/** Number of weekdays that will ring after importing this code. */
export const importedDayCount = (decoded: DecodedShare) =>
  flattenForFree(decoded).filter((d) => d.periods.length > 0).length;

/** The alert after an import; a free user is told what was left out. */
export function importedMessage(decoded: DecodedShare, isPro: boolean): string {
  return decoded.hadProContent && !isPro
    ? 'Imported the weekly schedule. Day types and calendar dates need CourseBell Pro.'
    : 'Schedule has been imported successfully.';
}

export const IMPORT_FAILED = 'The schedule could not be saved. Please try again.';

/**
 * The link's data parameter for a share string. Version 2 stays plain btoa,
 * byte for byte what v1.1.1 reads, unless a label holds a character btoa
 * cannot take (above U+00FF); then, like version 3, it is sent as UTF-8.
 */
export function encodeLinkData(data: string): string {
  if (data.startsWith('3|')) return encodeURIComponent(toBase64Utf8(data));
  try {
    return encodeURIComponent(btoa(data));
  } catch {
    return encodeURIComponent(toBase64Utf8(data));
  }
}

/**
 * The share string from a link's data parameter. Throws if it is not base64
 * or, for version 3, not UTF-8.
 */
export function decodeLinkData(param: string): string {
  // expo-router decodes the query twice, turning an encoded "+" into a space.
  // Base64 never contains spaces, so any space was a "+".
  const binary = atob(decodeURIComponent(param).replace(/ /g, '+'));
  if (binary.startsWith('3|')) return fromBinary(binary);
  // Version 2: UTF-8 from this build when a label needed it, else Latin-1
  // bytes from btoa, which are almost never valid multi-byte UTF-8.
  try {
    return fromBinary(binary);
  } catch {
    return binary;
  }
}
