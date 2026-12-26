// UTF-8 aware base64. btoa/atob handle only one byte per character, so text
// is converted to and from a "binary string" of its UTF-8 bytes first.

/** The text's UTF-8 bytes, one per character. */
function toBinary(text: string): string {
  return encodeURIComponent(text).replace(/%([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/** Text from a string holding UTF-8 bytes one per character. Throws on invalid UTF-8. */
export function fromBinary(binary: string): string {
  let escaped = '';
  for (let i = 0; i < binary.length; i++) {
    escaped += `%${binary.charCodeAt(i).toString(16).padStart(2, '0')}`;
  }
  return decodeURIComponent(escaped);
}

/** Length of the text in UTF-8 bytes, which is what a QR code holds. */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    // An unpaired surrogate counts as the 3-byte replacement character.
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

export function toBase64Utf8(text: string): string {
  return btoa(toBinary(text));
}

export function fromBase64Utf8(base64: string): string {
  return fromBinary(atob(base64));
}
