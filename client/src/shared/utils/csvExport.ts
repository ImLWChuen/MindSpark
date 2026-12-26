/**
 * client/src/shared/utils/csvExport.ts
 * Responsibility: RFC-4180 CSV serialization with spreadsheet formula-injection
 * neutralization (OWASP CSV Injection mitigation) and UTF-8 BOM for Excel.
 */

const FORMULA_TRIGGER_PATTERN = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula triggers and properly escapes quotes/newlines.
 */
export function escapeCsvCell(raw: string | number | boolean | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  let text = String(raw);
  if (FORMULA_TRIGGER_PATTERN.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildCsvDocument(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number | boolean | null | undefined>>,
): string {
  const lines = [
    headers.map((h) => escapeCsvCell(h)).join(','),
    ...rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(',')),
  ];
  // UTF-8 BOM ensures Microsoft Excel preserves Malay/Mandarin/Tamil Unicode text cleanly
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function triggerCsvDownload(csvContent: string, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return;
  }
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
