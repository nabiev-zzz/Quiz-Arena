/**
 * Converts Uzbek Latin text to the requested updated orthography.
 * Only Uzbek-specific digraphs and apostrophe letters are converted.
 */
export function normalizeUzbekLatin(value: string): string {
  return value
    .replace(/[gG][’‘ʻʼ']/g, (match) => match[0] === 'G' ? 'Ğ' : 'ğ')
    .replace(/[oO][’‘ʻʼ']/g, (match) => match[0] === 'O' ? 'Ö' : 'ö')
    .replace(/sh/gi, (match) => match === 'SH' ? 'Ş' : match === 'Sh' ? 'Ş' : 'ş')
    .replace(/ch/gi, (match) => match === 'CH' ? 'Ç' : match === 'Ch' ? 'Ç' : 'ç');
}
