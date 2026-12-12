const FORMULA_TRIGGER_PATTERN = /^[\t\r\n ]*[=+\-@]/;

/**
 * Neutralizes Excel/LibreOffice CSV formula injection and escapes quotes per RFC 4180.
 */
export function neutralizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let text = String(value).replace(/\r\n|\r|\n/g, " ");
  if (FORMULA_TRIGGER_PATTERN.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(neutralizeCsvCell).join(",");
  const bodyLines = rows.map((row) => row.map(neutralizeCsvCell).join(","));
  return `\uFEFF${[headerLine, ...bodyLines].join("\r\n")}\r\n`;
}
