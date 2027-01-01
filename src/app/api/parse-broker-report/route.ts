import { NextResponse } from 'next/server';
import { getDocumentProxy } from 'unpdf';
import { parseMexemCsv, parseMexemStatementRows } from '@/lib/mexemParser';

export const dynamic = 'force-dynamic';

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
}

/**
 * Reconstructs visual table rows from PDF text items using their (x, y) coordinates.
 * Items within ~2.5pt vertically are grouped onto the same row and sorted left-to-right.
 */
function reconstructPdfRows(items: PdfTextItem[]): string[][] {
  if (items.length === 0) return [];

  // Sort top-to-bottom (descending Y in PDF coords), then left-to-right (ascending X)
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

  // Within each row, sort by X and merge closely adjacent text runs into cells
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
        // Distinct column gap
        cells.push(currentCell.trim());
        currentCell = text;
      } else if (currentCell && gap > 1.2) {
        // Space within the same cell (e.g. "BRK B" or dividend description words)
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

async function extractRowsFromPdfBuffer(buffer: ArrayBuffer): Promise<string[][]> {
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const allRows: string[][] = [];

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageItems: PdfTextItem[] = [];

      for (const rawItem of textContent.items as any[]) {
        if (rawItem && typeof rawItem.str === 'string' && rawItem.str.trim()) {
          const transform = Array.isArray(rawItem.transform) ? rawItem.transform : [1, 0, 0, 1, 0, 0];
          pageItems.push({
            str: rawItem.str,
            x: Number(transform[4]) || 0,
            y: Number(transform[5]) || 0,
            width: Number(rawItem.width) || 0,
          });
        }
      }

      const pageRows = reconstructPdfRows(pageItems);
      allRows.push(...pageRows);
    }
  } finally {
    if (typeof pdf.destroy === 'function') {
      await pdf.destroy();
    }
  }

  return allRows;
}

/**
 * Stateless, strictly READ-ONLY endpoint that parses a MEXEM (Interactive Brokers)
 * yearly Activity Statement PDF or CSV into a structured chronological report layer.
 * Never writes to or modifies any database table or user portfolio data.
 */
export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file');

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: 'Please upload a MEXEM (IBKR) PDF or CSV report file.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: 'File exceeds the 15 MB upload limit.' },
        { status: 413 }
      );
    }

    const fileName = file.name || 'mexem-report.pdf';
    const lowerName = fileName.toLowerCase();
    const isPdf = lowerName.endsWith('.pdf') || file.type === 'application/pdf';
    const isCsv = lowerName.endsWith('.csv') || file.type === 'text/csv';

    if (!isPdf && !isCsv) {
      return NextResponse.json(
        { error: 'Unsupported file format. Please upload a .pdf or .csv MEXEM / Interactive Brokers Activity Statement.' },
        { status: 400 }
      );
    }

    let report;
    let sampleRows: string[] = [];

    if (isCsv) {
      const text = await file.text();
      report = parseMexemCsv(text, fileName);
      sampleRows = text.split(/\r?\n/).slice(0, 25);
    } else {
      const buffer = await file.arrayBuffer();
      const rows = await extractRowsFromPdfBuffer(buffer);
      report = parseMexemStatementRows(rows, fileName);
      sampleRows = rows.slice(0, 30).map((r) => r.join(' | '));
    }

    return NextResponse.json({
      report,
      diagnostics: {
        fileName,
        fileType: isPdf ? 'PDF' : 'CSV',
        rawRowCount: report.rawRowCount,
        sectionsDetected: report.sectionsDetected,
        sampleRows,
      },
    });
  } catch (error: any) {
    console.error('Error in POST /api/parse-broker-report:', error);
    return NextResponse.json(
      { error: `Failed to parse broker report: ${error?.message || 'Unknown error'}` },
      { status: 500 }
    );
  }
}
