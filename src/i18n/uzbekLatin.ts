/**
 * Converts Uzbek Latin text to the requested updated orthography.
 * URLs, email addresses and code fragments are left untouched.
 */
export function normalizeUzbekLatin(value: string): string {
  return value.split(/(https?:\\/\\/[^\\s]+|[\\w.+-]+@[\\w.-]+\\.[A-Za-z]{2,}|\x60\x60\x60[\\s\\S]*?\x60\x60\x60|\x60[^\x60\\n]*\x60)/g).map((part, index) => {
    if (index % 2 === 1) return part;
    return part
      .replace(/[gG][’‘ʻʼ']/g, (match) => match[0] === 'G' ? 'Ğ' : 'ğ')
      .replace(/[oO][’‘ʻʼ']/g, (match) => match[0] === 'O' ? 'Ö' : 'ö')
      .replace(/sh/gi, (match) => match === 'SH' ? 'Ş' : match === 'Sh' ? 'Ş' : 'ş')
      .replace(/ch/gi, (match) => match === 'CH' ? 'Ç' : match === 'Ch' ? 'Ç' : 'ç');
  }).join('');
}
