import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

/**
 * Neutralizes Excel/Google Sheets CSV formula injection (=, +, -, @, tab, CR)
 */
export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = formulaSafe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(',');
  const dataLines = rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

export function buildAttendancePdfBuffer(params: {
  schoolName: string;
  title: string;
  subtitle: string;
  headers: string[];
  rows: (string | number)[][];
}): Uint8Array {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(params.schoolName, 40, 42);

  doc.setFontSize(12);
  doc.setTextColor(51, 65, 85);
  doc.text(params.title, 40, 62);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`${params.subtitle}  •  Generated ${new Date().toISOString()}`, 40, 78);

  autoTable(doc, {
    startY: 94,
    head: [params.headers],
    body: params.rows,
    styles: {
      fontSize: 8.5,
      cellPadding: 5,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  const arrayBuffer = doc.output('arraybuffer');
  return new Uint8Array(arrayBuffer);
}
