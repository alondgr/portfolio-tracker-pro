import { parseMexemCsv, parseMexemStatementRows, ParsedBrokerReport } from './mexemParser';

export interface LocalParseDiagnostics {
  fileName: string;
  fileType: 'PDF' | 'CSV';
  rawRowCount: number;
  sectionsDetected: string[];
  sampleRows: string[];
}

export interface LocalParseResult {
  report: ParsedBrokerReport;
  diagnostics: LocalParseDiagnostics;
}

interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
}

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB local cap

/**
 * Reconstructs visual table rows from PDF text items using their (x, y) coordinates.
 * Runs 100% locally in the browser—zero bytes are ever sent over the network.
 */
export function reconstructPdfRows(items: PdfTextItem[]): string[][] {
  if (items.length === 0) return [];

  const sorted = [...items].sort((a, b) => {
    if (Math.abs(a.y - b.y) > 2.5) return b.y - a.y;
    return a.x - b.x;
  });

  const rows: PdfTextItem[][] = [];
  for (const item of sorted) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(lastRow[0].y - item.y) <= 2.5) {
      lastRow.push(item);
    } else {
      rows.push([item]);
    }
  }

  return rows.map((rowItems) => {
    rowItems.sort((a, b) => a.x - b.x);
    const cells: string[] = [];
    let currentCell = '';
    let prevRight = -Infinity;

    for (const it of rowItems) {
      const text = it.str;
      if (!text || !text.trim()) continue;

      const gap = it.x - prevRight;
      if (currentCell && gap > 6) {
        cells.push(currentCell.trim());
        currentCell = text;
      } else if (currentCell && gap > 1.2) {
        currentCell += ' ' + text;
      } else {
        currentCell += text;
      }
      prevRight = it.x + Math.max(it.width, text.length * 3.5);
    }
    if (currentCell.trim()) {
      cells.push(currentCell.trim());
    }
    return cells;
  });
}

/**
 * Redacts personal identifiers (account IDs, emails, phone numbers, name/address lines)
 * from diagnostic sample rows so sensitive PII is never displayed or retained.
 */
export function redactDiagnosticRow(line: string): string {
  return line
    .replace(/\bU\d{5,12}\b/g, 'U***REDACTED***')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email-redacted]')
    .replace(/(?<![.\d])\d{9,}(?!\d)/g, '[id-redacted]');
}

function buildRedactedSampleRows(rows: string[][]): string[] {
  const safe: string[] = [];
  let inAccountInfo = false;

  for (const row of rows) {
    const joined = row.join(' | ').trim();
    if (!joined) continue;

    if (/^Account Information/i.test(joined)) {
      inAccountInfo = true;
      safe.push('Account Information (redacted for privacy)');
      continue;
    }

    if (
      inAccountInfo &&
      /^(Net Asset Value|Change in NAV|Mark-to-Market|Realized|Cash Report|Open Positions|Trades|Dividends|Withholding Tax)/i.test(
        joined
      )
    ) {
      inAccountInfo = false;
    }

    if (inAccountInfo) continue;

    // Skip lines that look like personal name/address/tax ID headers
    if (/^(Name|Address|Account\s+Type|Customer\s+Type|Tax\s+ID|TIN|SSN)\b/i.test(joined)) {
      continue;
    }

    safe.push(redactDiagnosticRow(joined));
    if (safe.length >= 30) break;
  }

  return safe;
}

/**
 * Parses a MEXEM / Interactive Brokers Activity Statement (PDF or CSV) 100% locally
 * inside the user's browser. No network requests are made.
 */
export async function parseBrokerReportLocally(file: File): Promise<LocalParseResult> {
  if (!file) {
    throw new Error('Please choose a MEXEM (IBKR) PDF or CSV file.');
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('File exceeds the 25 MB local browser limit.');
  }

  const fileName = file.name || 'mexem-report.pdf';
  const lowerName = fileName.toLowerCase();
  const isPdf = lowerName.endsWith('.pdf') || file.type === 'application/pdf';
  const isCsv = lowerName.endsWith('.csv') || file.type === 'text/csv';

  if (!isPdf && !isCsv) {
    throw new Error('Unsupported format. Please drop a .pdf or .csv MEXEM / Interactive Brokers Activity Statement.');
  }

  if (isCsv) {
    const text = await file.text();
    const report = parseMexemCsv(text, fileName);
    // Strip accountMasked completely for strict privacy
    report.accountMasked = undefined;
    const rawLines = text
      .split(/\r?\n/)
      .filter((l) => !/^Account Information/i.test(l.trim()))
      .slice(0, 25)
      .map(redactDiagnosticRow);

    return {
      report,
      diagnostics: {
        fileName,
        fileType: 'CSV',
        rawRowCount: report.rawRowCount,
        sectionsDetected: report.sectionsDetected,
        sampleRows: rawLines,
      },
    };
  }

  // Dynamic import keeps unpdf out of initial page load and runs 100% in browser RAM
  const { getDocumentProxy } = await import('unpdf');
  const buffer = await file.arrayBuffer();
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const allRows: string[][] = [];

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageItems: PdfTextItem[] = [];

      for (const rawItem of textContent.items as any[]) {
        if (rawItem && typeof rawItem.str === 'string' && rawItem.str.trim()) {
          const transform = Array.isArray(rawItem.transform)
            ? rawItem.transform
            : [1, 0, 0, 1, 0, 0];
          pageItems.push({
            str: rawItem.str,
            x: Number(transform[4]) || 0,
            y: Number(transform[5]) || 0,
            width: Number(rawItem.width) || 0,
          });
        }
      }

      allRows.push(...reconstructPdfRows(pageItems));
    }
  } finally {
    if (typeof pdf.destroy === 'function') {
      await pdf.destroy();
    }
  }

  const report = parseMexemStatementRows(allRows, fileName);
  // Never retain account IDs in memory/storage
  report.accountMasked = undefined;

  return {
    report,
    diagnostics: {
      fileName,
      fileType: 'PDF',
      rawRowCount: report.rawRowCount,
      sectionsDetected: report.sectionsDetected,
      sampleRows: buildRedactedSampleRows(allRows),
    },
  };
}
