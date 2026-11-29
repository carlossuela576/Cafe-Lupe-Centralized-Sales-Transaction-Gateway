import { jsPDF } from 'jspdf';

export interface FinancialReportOutletRow {
  outletName: string;
  paid: number;
  pending: number;
  total: number;
  txCount: number;
}

export interface FinancialReportAiSummary {
  headline?: string;
  executiveSummary?: string;
  keyFindings?: string[];
  channelInsight?: string;
  recommendations?: string[];
}

export interface FinancialReportPayload {
  periodLabel: string;
  generatedBy: string;
  totalSales: number;
  paidSales: number;
  pendingSales: number;
  cashTotal: number;
  qrPhTotal: number;
  transactionCount: number;
  outletRows: FinancialReportOutletRow[];
  aiSummary?: FinancialReportAiSummary | null;
}

export interface EventContractPdfPayload {
  transactionID?: string;
  contactPerson: string;
  pax: number;
  mobileNumber: string;
  emailAddress: string;
  eventTitle: string;
  timeRangeStart: string;
  timeRangeEnd: string;
  specificTimeStart: string;
  eventDate: string;
  venue: string;
  category: string;
  fnbItems: string[];
  handledBy: string;
}

function formatPhp(val: number): string {
  return `PHP ${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function downloadFinancialPdfReport(payload: FinancialReportPayload): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  let y = 48;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 48;
    }
  };

  // Warm Gold Header Band
  doc.setFillColor(255, 226, 122);
  doc.roundedRect(margin, y, contentWidth, 68, 8, 8, 'F');

  doc.setTextColor(26, 26, 26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('Cafe Lupe Financial Analysis Report', margin + 16, y + 28);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `Period: ${payload.periodLabel.toUpperCase()}  |  Generated: ${new Date().toLocaleString()}  |  By: ${payload.generatedBy}`,
    margin + 16,
    y + 48
  );

  y += 88;

  // KPI Summary Grid
  const cardWidth = (contentWidth - 20) / 3;
  const kpis = [
    { label: 'TOTAL REVENUE', value: formatPhp(payload.totalSales), sub: `${payload.transactionCount} transactions` },
    { label: 'COLLECTED (PAID)', value: formatPhp(payload.paidSales), sub: `Cash: ${formatPhp(payload.cashTotal)}` },
    { label: 'PENDING RECEIVABLES', value: formatPhp(payload.pendingSales), sub: `QR Ph: ${formatPhp(payload.qrPhTotal)}` },
  ];

  kpis.forEach((k, idx) => {
    const x = margin + idx * (cardWidth + 10);
    doc.setFillColor(247, 247, 247);
    doc.setDrawColor(225, 225, 225);
    doc.roundedRect(x, y, cardWidth, 58, 6, 6, 'FD');

    doc.setTextColor(110, 110, 110);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(k.label, x + 10, y + 17);

    doc.setTextColor(26, 26, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(k.value, x + 10, y + 35);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(95, 95, 95);
    doc.text(k.sub, x + 10, y + 49);
  });

  y += 78;

  // AI Executive Summary (if generated)
  if (payload.aiSummary?.executiveSummary) {
    ensureSpace(120);
    doc.setTextColor(26, 26, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Executive AI Summary', margin, y);
    y += 16;

    if (payload.aiSummary.headline) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      const headLines = doc.splitTextToSize(payload.aiSummary.headline, contentWidth);
      doc.text(headLines, margin, y);
      y += headLines.length * 13 + 4;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(55, 55, 55);
    const execLines = doc.splitTextToSize(payload.aiSummary.executiveSummary, contentWidth);
    doc.text(execLines, margin, y);
    y += execLines.length * 13 + 8;

    if (payload.aiSummary.channelInsight) {
      ensureSpace(40);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(26, 26, 26);
      doc.text('Payment Channel Mix:', margin, y);
      y += 12;
      doc.setFont('helvetica', 'normal');
      const chLines = doc.splitTextToSize(payload.aiSummary.channelInsight, contentWidth);
      doc.text(chLines, margin, y);
      y += chLines.length * 12 + 8;
    }

    if (payload.aiSummary.keyFindings && payload.aiSummary.keyFindings.length > 0) {
      ensureSpace(60);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(26, 26, 26);
      doc.text('Key Findings', margin, y);
      y += 14;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      payload.aiSummary.keyFindings.forEach((f) => {
        const lines = doc.splitTextToSize(`• ${f}`, contentWidth - 10);
        ensureSpace(lines.length * 12 + 4);
        doc.text(lines, margin + 6, y);
        y += lines.length * 12 + 3;
      });
      y += 6;
    }

    if (payload.aiSummary.recommendations && payload.aiSummary.recommendations.length > 0) {
      ensureSpace(60);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(26, 26, 26);
      doc.text('Recommended Actions', margin, y);
      y += 14;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      payload.aiSummary.recommendations.forEach((rec, idx) => {
        const lines = doc.splitTextToSize(`${idx + 1}. ${rec}`, contentWidth - 10);
        ensureSpace(lines.length * 12 + 4);
        doc.text(lines, margin + 6, y);
        y += lines.length * 12 + 3;
      });
      y += 10;
    }
  }

  // Per-Outlet Breakdown Table
  ensureSpace(90);
  doc.setTextColor(26, 26, 26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Revenue Breakdown by Outlet', margin, y);
  y += 14;

  doc.setFillColor(26, 26, 26);
  doc.rect(margin, y, contentWidth, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('OUTLET', margin + 10, y + 14);
  doc.text('TX', margin + 215, y + 14, { align: 'right' });
  doc.text('PAID', margin + 315, y + 14, { align: 'right' });
  doc.text('PENDING', margin + 410, y + 14, { align: 'right' });
  doc.text('TOTAL', margin + contentWidth - 10, y + 14, { align: 'right' });
  y += 22;

  payload.outletRows.forEach((row, idx) => {
    ensureSpace(22);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 248, 248);
      doc.rect(margin, y, contentWidth, 20, 'F');
    }
    doc.setDrawColor(235, 235, 235);
    doc.line(margin, y + 20, margin + contentWidth, y + 20);

    doc.setTextColor(26, 26, 26);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const label = row.outletName.length > 34 ? `${row.outletName.slice(0, 32)}...` : row.outletName;
    doc.text(label, margin + 10, y + 13);
    doc.text(String(row.txCount), margin + 215, y + 13, { align: 'right' });
    doc.text(formatPhp(row.paid), margin + 315, y + 13, { align: 'right' });
    doc.text(formatPhp(row.pending), margin + 410, y + 13, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatPhp(row.total), margin + contentWidth - 10, y + 13, { align: 'right' });

    y += 20;
  });

  const stamp = new Date().toISOString().split('T')[0];
  doc.save(`CafeLupe_Financial_Report_${payload.periodLabel}_${stamp}.pdf`);
}

/**
 * Revision 004 Events & Location Rentals Contract PDF Generator
 */
export function downloadEventContractPdf(payload: EventContractPdfPayload): void {
  try {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 44;
    const contentWidth = pageWidth - margin * 2;
    let y = 44;

    const ensureSpace = (needed: number) => {
      if (y + needed > pageHeight - 54) {
        doc.addPage();
        y = 48;
      }
    };

    // Header Banner
    doc.setFillColor(26, 26, 26);
    doc.roundedRect(margin, y, contentWidth, 74, 8, 8, 'F');

    doc.setTextColor(255, 226, 122);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text('CAFE LUPE EVENTS & LOCATION RENTAL CONTRACT', margin + 18, y + 30);

    doc.setTextColor(230, 230, 230);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const refText = payload.transactionID ? `Contract Ref: ${payload.transactionID}` : 'Pre-Booking Agreement';
    doc.text(
      `${refText}  |  Venue: ${payload.venue}  |  Prepared By: ${payload.handledBy}`,
      margin + 18,
      y + 52
    );

    y += 96;

    // Section 1: Client & Contact Information
    doc.setTextColor(26, 26, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('1. CLIENT & CONTACT DETAILS', margin, y);
    y += 10;

    doc.setFillColor(248, 248, 248);
    doc.setDrawColor(225, 225, 225);
    doc.roundedRect(margin, y, contentWidth, 76, 6, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(90, 90, 90);
    doc.text('Contact Person:', margin + 14, y + 20);
    doc.text('Mobile Number:', margin + 14, y + 40);
    doc.text('Email Address:', margin + 14, y + 60);
    doc.text('Number of Pax:', margin + contentWidth / 2 + 10, y + 20);
    doc.text('Generated On:', margin + contentWidth / 2 + 10, y + 40);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(26, 26, 26);
    doc.text(payload.contactPerson || '—', margin + 105, y + 20);
    doc.text(payload.mobileNumber || '—', margin + 105, y + 40);
    doc.text(payload.emailAddress || '—', margin + 105, y + 60);
    doc.text(`${payload.pax} guest(s)`, margin + contentWidth / 2 + 95, y + 20);
    doc.text(new Date().toLocaleDateString('en-PH'), margin + contentWidth / 2 + 95, y + 40);

    y += 98;

    // Section 2: Event Schedule & Venue
    ensureSpace(120);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(26, 26, 26);
    doc.text('2. EVENT SCHEDULE & VENUE RESERVATION', margin, y);
    y += 10;

    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(245, 217, 122);
    doc.roundedRect(margin, y, contentWidth, 92, 6, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(90, 90, 90);
    doc.text('Event Title:', margin + 14, y + 20);
    doc.text('Event Date:', margin + 14, y + 40);
    doc.text('Time Range:', margin + 14, y + 60);
    doc.text('Category / Scope:', margin + 14, y + 80);

    doc.text('Reserved Venue:', margin + contentWidth / 2 + 10, y + 20);
    doc.text('Specific Start:', margin + contentWidth / 2 + 10, y + 40);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(26, 26, 26);
    doc.text(payload.eventTitle || '—', margin + 105, y + 20);
    doc.text(payload.eventDate || '—', margin + 105, y + 40);
    doc.text(`${payload.timeRangeStart || '—'} to ${payload.timeRangeEnd || '—'}`, margin + 105, y + 60);
    const catLines = doc.splitTextToSize(payload.category || '—', contentWidth - 120);
    doc.text(catLines[0] || '—', margin + 105, y + 80);

    doc.setFont('helvetica', 'bold');
    doc.text(payload.venue || '—', margin + contentWidth / 2 + 95, y + 20);
    doc.setFont('helvetica', 'normal');
    doc.text(payload.specificTimeStart || '—', margin + contentWidth / 2 + 95, y + 40);

    y += 116;

    // Section 3: Food & Beverage Package Items
    ensureSpace(110);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(26, 26, 26);
    doc.text('3. FOOD & BEVERAGE CLIENT REQUIREMENTS', margin, y);
    y += 14;

    if (payload.fnbItems.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9.5);
      doc.setTextColor(110, 110, 110);
      doc.text('No specific F&B items listed in this contract draft.', margin + 8, y);
      y += 22;
    } else {
      payload.fnbItems.forEach((item, idx) => {
        ensureSpace(20);
        doc.setFillColor(idx % 2 === 0 ? 250 : 255, idx % 2 === 0 ? 250 : 255, idx % 2 === 0 ? 250 : 255);
        doc.setDrawColor(230, 230, 230);
        doc.rect(margin, y - 10, contentWidth, 20, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(26, 26, 26);
        doc.text(`${idx + 1}.  ${item}`, margin + 12, y + 4);
        y += 20;
      });
      y += 12;
    }

    // Section 4: Standard Contract Terms & Signatures
    ensureSpace(160);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(26, 26, 26);
    doc.text('4. AGREEMENT & SIGNATURES', margin, y);
    y += 14;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(75, 75, 75);
    const terms =
      'By signing below, both the Client and Cafe Lupe Management confirm the reserved venue, schedule, pax estimate, and food & beverage inclusions outlined above. Final F&B billing and incidental charges shall be settled through Cafe Lupe POS / Accounting prior to event completion.';
    const termLines = doc.splitTextToSize(terms, contentWidth);
    doc.text(termLines, margin, y);
    y += termLines.length * 12 + 38;

    const sigWidth = (contentWidth - 40) / 2;
    doc.setDrawColor(120, 120, 120);
    doc.line(margin, y, margin + sigWidth, y);
    doc.line(margin + sigWidth + 40, y, margin + contentWidth, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(26, 26, 26);
    doc.text(payload.contactPerson || 'Client Representative', margin, y + 14);
    doc.text(payload.handledBy || 'Cafe Lupe Representative', margin + sigWidth + 40, y + 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(110, 110, 110);
    doc.text('Client Signature over Printed Name & Date', margin, y + 26);
    doc.text('Authorized Cafe Lupe Staff / Date', margin + sigWidth + 40, y + 26);

    const safeName = (payload.eventTitle || 'Event').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32);
    const dateStamp = payload.eventDate || new Date().toISOString().split('T')[0];
    doc.save(`CafeLupe_Event_Contract_${safeName}_${dateStamp}.pdf`);
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `Unable to export event contract PDF: ${err.message}`
        : 'Unable to export event contract PDF.'
    );
  }
}
