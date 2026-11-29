/**
 * Updated Uzbek Latin orthography. Markdown code spans and fenced code blocks
 * are intentionally preserved so examples and source code remain executable.
 */
export function normalizeUzbekLatin(value: string): string {
  return value.split(/(```[\s\S]*?```|`[^`\n]*`)/g).map((part, index) => {
    if (index % 2 === 1) return part;
    return part
      .replace(/[gG][’‘ʻʼ']/g, (match) => match[0] === 'G' ? 'Ğ' : 'ğ')
      .replace(/[oO][’‘ʻʼ']/g, (match) => match[0] === 'O' ? 'Ö' : 'ö')
      .replace(/sh/gi, (match) => match === 'SH' ? 'Ş' : match === 'Sh' ? 'Ş' : 'ş')
      .replace(/ch/gi, (match) => match === 'CH' ? 'Ç' : match === 'Ch' ? 'Ç' : 'ç');
  }).join('');
}
