import { flattenForFree } from './qr-codec';
import { isProOffered } from '../components/ProLock';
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

/** The alert after an import; a free user is told what was left out, naming Pro only where it is offered. */
export function importedMessage(decoded: DecodedShare, isPro: boolean): string {
  if (!decoded.hadProContent || isPro) return 'Schedule has been imported successfully.';
  return isProOffered()
    ? 'Imported the weekly schedule. Day types and calendar dates need CourseBell Pro.'
    : 'Imported the weekly schedule. Day types and calendar dates were left out.';
}

export const IMPORT_FAILED = 'The schedule could not be saved. Please try again.';

/** True when a free user would import an empty week: the code held only Pro content. */
export const nothingForFreeUser = (decoded: DecodedShare, isPro: boolean) =>
  !isPro && decoded.hadProContent && importedDayCount(decoded) === 0;

export const nothingForFreeMessage = () =>
  isProOffered()
    ? 'This schedule has only day types or calendar dates, which need CourseBell Pro.'
    : 'This schedule has only day types or calendar dates, which CourseBell on Android doesn’t use.';

/**
 * The link's query string for a share string. Version 2 stays plain btoa,
 * byte for byte what v1.1.x reads, unless a label holds a character btoa
 * cannot take (above U+00FF); then it is sent as UTF-8 and marked
 * `enc=utf8`, which older versions ignore. Version 3 is always UTF-8.
 */
export function encodeLinkData(data: string): string {
  if (data.startsWith('3|')) return `data=${encodeURIComponent(toBase64Utf8(data))}`;
  try {
    return `data=${encodeURIComponent(btoa(data))}`;
  } catch {
    return `data=${encodeURIComponent(toBase64Utf8(data))}&enc=utf8`;
  }
}

/**
 * The share string from a link's data and enc parameters. Throws if the data
 * is not base64 or, when it is UTF-8, not valid UTF-8.
 */
export function decodeLinkData(param: string, enc?: string): string {
  // expo-router decodes the query twice, turning an encoded "+" into a space.
  // Base64 never contains spaces, so any space was a "+".
  const binary = atob(decodeURIComponent(param).replace(/ /g, '+'));
  return binary.startsWith('3|') || enc === 'utf8' ? fromBinary(binary) : binary;
}
