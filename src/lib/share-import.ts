import { flattenForFree } from './qr-codec';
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
