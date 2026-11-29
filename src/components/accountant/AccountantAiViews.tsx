import React, { useState, useMemo } from 'react';
import {
  MasterTransaction,
  OutletSlug,
  User,
  AiAuditLog,
  BorrowRecord,
  DepositSlipRecord,
} from '../../types';
import { store, round2 } from '../../db/store';
import { StatTile } from '../common/StatTile';
import { StatusChip } from '../common/StatusChip';
import {
  downloadFinancialPdfReport,
  FinancialReportAiSummary,
} from '../../utils/pdfReport';
import { formatDateTimeManila, getManilaTodayDateString } from '../../utils/timeFormat';
import {
  Upload,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  FileDown,
  TrendingUp,
  Send,
  Calendar,
  Bot,
  Eye,
  Loader2,
  Search,
  ChevronDown,
  Save,
} from 'lucide-react';

async function fileToBase64(
  file: File
): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        base64,
        mimeType: file.type || 'image/png',
        previewUrl: result,
      });
    };
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.readAsDataURL(file);
  });
}

function getManilaDateKey(isoStr: string): string {
  const ms = new Date(isoStr).getTime();
  if (Number.isNaN(ms)) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ms));
  } catch {
    return isoStr.slice(0, 10);
  }
}

const SHORT_OUTLET_LABELS: Record<string, string> = {
  pickleball: 'Pickle',
  hostel: 'Hostel',
  gym: 'Gym',
  pool: 'Pool',
  ktv: 'KTV',
  fnb: 'F&B',
  billiards: 'Billiards',
  tabletennis: 'TT',
  parking: 'Park',
  events: 'Events',
};

function formatPhp(val: number): string {
  return `₱${Math.abs(val).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

// =========================================================================
// 1. CASH DEPOSIT VALIDATION (Revision 004 Rework)
// =========================================================================
export const CashDepositValidationView: React.FC<{
  user: User;
  transactions: MasterTransaction[];
  borrowRecords: BorrowRecord[];
  depositSlips: DepositSlipRecord[];
  onInspectTx: (tx: MasterTransaction) => void;
}> = ({ user, transactions, borrowRecords, depositSlips, onInspectTx }) => {
  const outlets = store.getOutlets();
  const [targetDate, setTargetDate] = useState<string>(getManilaTodayDateString());
  const [outletFilter, setOutletFilter] = useState<OutletSlug | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [slipFile, setSlipFile] = useState<File | null>(null);
  const [slipPreview, setSlipPreview] = useState<string | null>(null);
  const [slipBase64, setSlipBase64] = useState<{ base64: string; mimeType: string } | null>(null);
  const [reconciledInput, setReconciledInput] = useState<string>('');
  const [extractedJson, setExtractedJson] = useState<Record<string, any> | null>(null);
  const [extractedTotalFromAi, setExtractedTotalFromAi] = useState<number>(0);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AiAuditLog[]>(() =>
    store.getAiAuditLogs().filter((l) => l.auditType === 'deposit_validation')
  );

  // Collect all non-borrow, non-void cash collections for the chosen date
  const allDayCashEntries = useMemo(() => {
    const installments = store.getInstallments();
    const matchedTxIds = new Set<string>();
    const entries: Array<{
      transactionID: string;
      outletSlug: OutletSlug;
      outletName: string;
      outletService: string;
      customerName: string;
      amount: number;
      cashReceivedBy: string;
      phaseLabel: string;
      status: string;
      dateTime: string;
      tx: MasterTransaction;
    }> = [];

    installments.forEach((inst) => {
      if (inst.paymentChannel !== 'Cash' || inst.status !== 'confirmed') return;
      const dateSource = inst.paidAt || inst.createdAt;
      if (getManilaDateKey(dateSource) !== targetDate) return;
      const tx = transactions.find((t) => t.transactionID === inst.transactionId);
      if (!tx || tx.transactionStatus === 'void' || tx.isBorrowEntry) return;
      matchedTxIds.add(tx.transactionID);
      entries.push({
        transactionID: tx.transactionID,
        outletSlug: tx.outletSlug,
        outletName: tx.outletName,
        outletService: tx.outletService,
        customerName: tx.customerName,
        amount: inst.amount,
        cashReceivedBy: inst.cashReceivedBy || tx.cashReceivedBy || tx.employeeHandler,
        phaseLabel: inst.phase === 'initial' ? 'Initial' : 'Balance',
        status: tx.transactionStatus,
        dateTime: dateSource,
        tx,
      });
    });

    // Fallback for cash transactions without matching installment rows
    transactions.forEach((tx) => {
      if (matchedTxIds.has(tx.transactionID)) return;
      if (tx.transactionStatus === 'void' || tx.isBorrowEntry) return;
      if (tx.paymentChannel !== 'Cash' || tx.amountPaid <= 0) return;
      const dateSource = tx.paidAt || tx.transactionDateTime;
      if (getManilaDateKey(dateSource) !== targetDate) return;
      entries.push({
        transactionID: tx.transactionID,
        outletSlug: tx.outletSlug,
        outletName: tx.outletName,
        outletService: tx.outletService,
        customerName: tx.customerName,
        amount: tx.amountPaid,
        cashReceivedBy: tx.cashReceivedBy || tx.employeeHandler,
        phaseLabel: 'Full',
        status: tx.transactionStatus,
        dateTime: dateSource,
        tx,
      });
    });

    return entries;
  }, [transactions, targetDate]);

  // Scoped entries by outlet filter
  const outletScopedEntries = useMemo(() => {
    if (outletFilter === 'all') return allDayCashEntries;
    return allDayCashEntries.filter((e) => e.outletSlug === outletFilter);
  }, [allDayCashEntries, outletFilter]);

  // Multi-attribute search on scoped entries
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return outletScopedEntries;
    return outletScopedEntries.filter((e) => {
      const formattedTime = formatDateTimeManila(e.dateTime).toLowerCase();
      return (
        e.transactionID.toLowerCase().includes(q) ||
        e.customerName.toLowerCase().includes(q) ||
        e.outletName.toLowerCase().includes(q) ||
        e.outletService.toLowerCase().includes(q) ||
        e.cashReceivedBy.toLowerCase().includes(q) ||
        e.status.toLowerCase().includes(q) ||
        String(e.amount).includes(q) ||
        formattedTime.includes(q)
      );
    });
  }, [outletScopedEntries, searchQuery]);

  // Per-outlet daily cash summary cards
  const perOutletSummary = useMemo(() => {
    return outlets.map((o) => {
      const entries = allDayCashEntries.filter((e) => e.outletSlug === o.slug);
      const grossCash = round2(entries.reduce((sum, e) => sum + e.amount, 0));
      const borrowed = round2(
        borrowRecords
          .filter(
            (b) =>
              b.status === 'active' &&
              b.outletSlug === o.slug &&
              (getManilaDateKey(b.borrowedAt) === targetDate ||
                b.borrowedAt.slice(0, 10) === targetDate)
          )
          .reduce((sum, b) => sum + b.amount, 0)
      );
      return {
        outlet: o,
        count: entries.length,
        grossCash,
        borrowed,
        netFixed: round2(grossCash - borrowed),
      };
    });
  }, [outlets, allDayCashEntries, borrowRecords, targetDate]);

  const originalSalesTotal = round2(
    outletScopedEntries.reduce((sum, e) => sum + e.amount, 0)
  );

  const activeBorrowedTotal = useMemo(() => {
    return round2(
      borrowRecords
        .filter((b) => {
          if (b.status !== 'active') return false;
          if (outletFilter !== 'all' && b.outletSlug !== outletFilter) return false;
          return (
            getManilaDateKey(b.borrowedAt) === targetDate ||
            b.borrowedAt.slice(0, 10) === targetDate
          );
        })
        .reduce((sum, b) => sum + b.amount, 0)
    );
  }, [borrowRecords, outletFilter, targetDate]);

  const fixedTotal = round2(originalSalesTotal - activeBorrowedTotal);

  const parsedReconciledInput =
    reconciledInput.trim() === '' ? null : Number(reconciledInput);
  const hasValidInput =
    parsedReconciledInput !== null && !Number.isNaN(parsedReconciledInput);
  const discrepancy = hasValidInput
    ? round2(parsedReconciledInput - fixedTotal)
    : 0;

  const liveStatus: 'balanced' | 'surplus' | 'deficit' | 'pending' = !hasValidInput
    ? 'pending'
    : Math.abs(discrepancy) < 0.01
    ? 'balanced'
    : discrepancy > 0
    ? 'surplus'
    : 'deficit';

  const liveComparisonLabel = !hasValidInput
    ? 'Awaiting amount'
    : liveStatus === 'balanced'
    ? 'balanced'
    : liveStatus === 'surplus'
    ? `+ ${formatPhp(discrepancy)}`
    : `- ${formatPhp(discrepancy)}`;

  const selectedOutletName =
    outletFilter === 'all'
      ? 'All Outlets'
      : outlets.find((o) => o.slug === outletFilter)?.name || outletFilter;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setSavedMsg(null);
    setSlipFile(file);
    try {
      const parsed = await fileToBase64(file);
      setSlipPreview(parsed.previewUrl);
      setSlipBase64({ base64: parsed.base64, mimeType: parsed.mimeType });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not read image.');
    }
  };

  const persistDepositRecord = (
    inputAmount: number,
    aiExtractedAmount: number,
    previewUrl: string,
    filename: string
  ) => {
    const diff = round2(inputAmount - fixedTotal);
    const status: DepositSlipRecord['status'] =
      Math.abs(diff) < 0.01 ? 'balanced' : diff > 0 ? 'surplus' : 'deficit';

    store.addDepositSlipRecord({
      targetDate,
      outletSlug: outletFilter,
      outletName: selectedOutletName,
      filename,
      imagePreviewUrl: previewUrl,
      extractedTotal: aiExtractedAmount,
      reconciledInputTotal: inputAmount,
      fixedTotal,
      borrowedDeduction: activeBorrowedTotal,
      discrepancy: diff,
      status,
      uploadedBy: user.name,
    });
  };

  const handleValidateDeposit = async () => {
    if (!slipBase64 || !slipPreview) {
      setErrorMsg('Please upload a bank deposit slip image first.');
      return;
    }
    setIsAnalyzing(true);
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      const resp = await fetch('/api/ai/deposit-validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetDate,
          imageBase64: slipBase64.base64,
          mimeType: slipBase64.mimeType,
          systemCashTotal: fixedTotal,
          systemCashTransactions: outletScopedEntries.map((e) => ({
            transactionID: e.transactionID,
            outletName: e.outletName,
            customerName: e.customerName,
            amount: e.amount,
            cashReceivedBy: e.cashReceivedBy,
          })),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Deposit validation request failed.');
      }

      const aiExtracted = round2(Number(data.extractedTotal ?? 0));
      setExtractedTotalFromAi(aiExtracted);
      setExtractedJson(data.extracted || {});
      setReconciledInput(aiExtracted.toFixed(2));

      const diff = round2(aiExtracted - fixedTotal);
      const isMatch = Math.abs(diff) < 0.01;

      store.addAiAuditLog({
        auditType: 'deposit_validation',
        targetDate,
        systemTotal: fixedTotal,
        extractedTotal: aiExtracted,
        discrepancyAmount: diff,
        matchStatus: isMatch ? 'matched' : 'conflict',
        extractedJson: data.extracted || {},
        summaryText:
          data.extracted?.notes ||
          `${selectedOutletName}: Slip ${isMatch ? 'balanced' : `variance ${diff >= 0 ? '+' : '-'}${formatPhp(diff)}`}.`,
        createdBy: user.name,
      });

      persistDepositRecord(
        aiExtracted,
        aiExtracted,
        slipPreview,
        slipFile?.name || `deposit-${targetDate}.png`
      );

      setAuditLogs(
        store.getAiAuditLogs().filter((l) => l.auditType === 'deposit_validation')
      );
      setSavedMsg(
        `Slip extracted (${formatPhp(aiExtracted)}) and logged for Admin audit. You may still adjust the Reconciled Amount below.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to validate deposit slip.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveManualAdjustment = () => {
    if (!hasValidInput || parsedReconciledInput === null) {
      setErrorMsg('Enter a valid reconciled amount before saving.');
      return;
    }
    setErrorMsg(null);
    persistDepositRecord(
      round2(parsedReconciledInput),
      extractedTotalFromAi || round2(parsedReconciledInput),
      slipPreview || '',
      slipFile?.name || `manual-recon-${targetDate}`
    );
    setSavedMsg(
      `Saved reconciliation record (${liveComparisonLabel}) for ${selectedOutletName} on ${targetDate}.`
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
            Cash Deposit Validation
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Validate daily cash collections per outlet against bank deposit slips, borrow deductions, and live variance
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <select
              value={outletFilter}
              onChange={(e) => setOutletFilter(e.target.value as OutletSlug | 'all')}
              aria-label="Filter Cash Deposit Validation by outlet"
              className="pl-3.5 pr-8 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold text-[#1A1A1A] appearance-none cursor-pointer outline-none"
            >
              <option value="all">All Outlets</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.slug}>
                  {o.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-gray-500 absolute right-2.5 top-2.5 pointer-events-none" />
          </div>

          <div className="flex items-center gap-2 bg-white px-3.5 py-2 rounded-xl border border-gray-200">
            <Calendar className="w-4 h-4 text-gray-500" />
            <label htmlFor="deposit-date" className="text-xs font-semibold text-gray-500">
              Date
            </label>
            <input
              id="deposit-date"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="text-xs font-bold text-[#1A1A1A] outline-none bg-transparent"
            />
          </div>
        </div>
      </div>

      {/* KPI Strip with Fixed Total & Borrow Deduction */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl p-5 bg-[#FFE27A] border border-[#1A1A1A]/10 flex flex-col justify-between">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#1A1A1A]/65">
            Fixed Cash Total ({selectedOutletName})
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-2">
            <span className="text-2xl font-extrabold text-[#1A1A1A] tabular-nums">
              {formatPhp(fixedTotal)}
            </span>
            {activeBorrowedTotal > 0 && (
              <span className="text-xs font-bold text-red-700 tabular-nums">
                (-{formatPhp(activeBorrowedTotal)} borrowed)
              </span>
            )}
          </div>
          <div className="text-[11px] text-[#1A1A1A]/75 mt-1 tabular-nums">
            Gross sales: {formatPhp(originalSalesTotal)} · {outletScopedEntries.length} cash collections
          </div>
        </div>

        <StatTile
          label="Reconciled Slip Amount"
          value={hasValidInput && parsedReconciledInput !== null ? formatPhp(parsedReconciledInput) : '—'}
          sub={
            extractedTotalFromAi > 0
              ? `AI OCR extracted ${formatPhp(extractedTotalFromAi)} (editable)`
              : 'Upload slip or enter cash count'
          }
        />

        <div
          className={`rounded-2xl p-5 border flex flex-col justify-between ${
            liveStatus === 'balanced'
              ? 'bg-[#FFE27A]/40 border-[#1A1A1A]/15'
              : liveStatus === 'surplus' || liveStatus === 'deficit'
              ? 'bg-red-50 border-red-200'
              : 'bg-white border-gray-200/90'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
            Comparison Status
          </div>
          <div
            className={`mt-2 text-2xl font-extrabold tabular-nums ${
              liveStatus === 'balanced'
                ? 'text-[#1A1A1A]'
                : liveStatus === 'deficit'
                ? 'text-red-700'
                : liveStatus === 'surplus'
                ? 'text-amber-800'
                : 'text-gray-400'
            }`}
          >
            {liveComparisonLabel}
          </div>
          <div className="text-[11px] text-gray-600 mt-1">
            {liveStatus === 'balanced'
              ? 'Reconciled input matches net fixed cash total'
              : liveStatus === 'surplus'
              ? 'Slip exceeds net fixed cash total'
              : liveStatus === 'deficit'
              ? 'Slip is short of net fixed cash total'
              : 'Compare input against net cash total'}
          </div>
        </div>
      </div>

      {/* Per-Outlet Daily Cash Selector Cards */}
      <div className="bg-white rounded-2xl p-4 border border-gray-200/90 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold uppercase tracking-wider text-gray-500">
            Per-Outlet Cash Breakdown ({targetDate})
          </span>
          {outletFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setOutletFilter('all')}
              className="text-xs font-bold text-[#1A1A1A] underline cursor-pointer"
            >
              Show All Outlets
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {perOutletSummary.map((item) => {
            const isActive = outletFilter === item.outlet.slug;
            return (
              <button
                key={item.outlet.id}
                type="button"
                onClick={() =>
                  setOutletFilter(isActive ? 'all' : item.outlet.slug)
                }
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#FFE27A] border-[#1A1A1A] shadow-2xs'
                    : 'bg-[#F7F7F7]/70 border-gray-200/80 hover:border-gray-300'
                }`}
              >
                <div className="text-[11px] font-bold text-[#1A1A1A] truncate">
                  {item.outlet.name}
                </div>
                <div className="text-sm font-extrabold text-[#1A1A1A] tabular-nums mt-0.5">
                  {formatPhp(item.netFixed)}
                </div>
                <div className="text-[10px] text-gray-600 tabular-nums mt-0.5">
                  {item.count} tx
                  {item.borrowed > 0 ? (
                    <span className="text-red-700 font-bold">
                      {' '}
                      (-{formatPhp(item.borrowed)})
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Split Workspace: Slip Upload & Live Edit vs Cash Transactions Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-gray-200/90 space-y-4">
          <div className="text-sm font-bold text-[#1A1A1A]">
            Upload &amp; Reconcile Deposit Slip
          </div>

          <label className="block border-2 border-dashed border-gray-300 hover:border-[#1A1A1A] rounded-2xl p-5 text-center cursor-pointer transition-colors bg-[#F7F7F7]/60">
            <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            {slipPreview ? (
              <div className="space-y-2">
                <img
                  src={slipPreview}
                  alt="Uploaded deposit slip"
                  className="max-h-48 mx-auto rounded-xl object-contain border border-gray-200 bg-white"
                />
                <div className="text-[11px] font-semibold text-gray-600 truncate">
                  {slipFile?.name} (Click to replace)
                </div>
              </div>
            ) : (
              <div className="space-y-1.5 py-4">
                <Upload className="w-7 h-7 mx-auto text-gray-400" />
                <div className="text-xs font-bold text-[#1A1A1A]">
                  Choose bank deposit slip photo
                </div>
                <div className="text-[11px] text-gray-500">PNG or JPG image</div>
              </div>
            )}
          </label>

          {/* Editable Reconciled Amount Input */}
          <div className="p-4 rounded-xl bg-[#F7F7F7] border border-gray-200/80 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="reconciled-input" className="font-bold text-[#1A1A1A]">
                Reconciled Slip Amount (₱)
              </label>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tabular-nums ${
                  liveStatus === 'balanced'
                    ? 'bg-[#FFE27A] text-[#1A1A1A]'
                    : liveStatus === 'surplus' || liveStatus === 'deficit'
                    ? 'bg-[#FF5252] text-[#1A1A1A]'
                    : 'bg-gray-200 text-gray-600'
                }`}
              >
                {liveComparisonLabel}
              </span>
            </div>
            <input
              id="reconciled-input"
              type="number"
              min="0"
              step="0.01"
              value={reconciledInput}
              onChange={(e) => setReconciledInput(e.target.value)}
              placeholder="Auto-filled by AI OCR or enter amount..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-extrabold text-[#1A1A1A] tabular-nums outline-none focus:border-[#1A1A1A]"
            />
            <div className="text-[11px] text-gray-500 flex items-center justify-between">
              <span>Net Fixed Target: {formatPhp(fixedTotal)}</span>
              {activeBorrowedTotal > 0 && (
                <span className="text-red-700 font-semibold">
                  (-{formatPhp(activeBorrowedTotal)} borrowed)
                </span>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {savedMsg && (
            <div className="p-3 rounded-xl bg-[#FFE27A]/60 border border-[#1A1A1A]/15 text-[#1A1A1A] text-xs font-semibold">
              {savedMsg}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleValidateDeposit}
              disabled={isAnalyzing || !slipBase64}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 min-h-[42px]"
            >
              {isAnalyzing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {isAnalyzing ? 'Analyzing slip...' : 'Extract & Validate Slip'}
            </button>

            <button
              type="button"
              onClick={handleSaveManualAdjustment}
              disabled={!hasValidInput}
              className="py-2.5 px-4 rounded-xl bg-white border border-gray-300 hover:bg-gray-50 text-[#1A1A1A] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 min-h-[42px]"
              title="Save current reconciled amount to Admin deposit slip audit log"
            >
              <Save className="w-3.5 h-3.5" />
              Save Check
            </button>
          </div>

          {extractedJson && (
            <div className="space-y-2 pt-2 border-t border-gray-100">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#1A1A1A]">
                  Extracted OCR Details
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                    liveStatus === 'balanced'
                      ? 'bg-[#FFE27A] text-[#1A1A1A]'
                      : 'bg-[#FF5252] text-[#1A1A1A]'
                  }`}
                >
                  {liveComparisonLabel}
                </span>
              </div>
              <pre className="p-3 rounded-xl bg-[#1A1A1A] text-[#FFE27A] text-[11px] font-mono overflow-x-auto max-h-52">
                {JSON.stringify(extractedJson, null, 2)}
              </pre>
            </div>
          )}
        </div>

        {/* Right Column: Cash Transactions Table + Multi-Attribute Search */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-gray-200/90 overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-[#1A1A1A]">
                Cash collections · {selectedOutletName} ({targetDate})
              </div>
              <div className="text-[11px] text-gray-500 tabular-nums">
                Fixed Net: {formatPhp(fixedTotal)}
                {activeBorrowedTotal > 0 ? (
                  <span className="text-red-700 font-bold">
                    {' '}
                    (-{formatPhp(activeBorrowedTotal)} borrowed)
                  </span>
                ) : null}
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, customer, outlet, amount, status..."
                className="pl-8 pr-3 py-1.5 rounded-xl border border-gray-200 text-xs text-[#1A1A1A] outline-none focus:border-[#1A1A1A] w-full sm:w-60"
              />
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-100 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  <th className="py-3 px-5">ID</th>
                  <th className="py-3 px-3">Outlet / Customer</th>
                  <th className="py-3 px-3">Received By</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-right">Cash Amount</th>
                  <th className="py-3 px-5 text-right">View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-xs">
                {filteredEntries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-gray-400">
                      No cash collections match the selected outlet, date, and search filters.
                    </td>
                  </tr>
                ) : (
                  filteredEntries.map((entry, idx) => (
                    <tr key={`${entry.transactionID}-${idx}`} className="hover:bg-gray-50/70">
                      <td className="py-3 px-5 font-mono text-gray-500 whitespace-nowrap">
                        {entry.transactionID}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-[#1A1A1A]">{entry.customerName}</div>
                        <div className="text-[11px] text-gray-500 truncate max-w-[200px]">
                          {entry.outletName} · {entry.outletService}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-gray-700 whitespace-nowrap">
                        {entry.cashReceivedBy}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <StatusChip status={entry.tx.transactionStatus} size="sm" />
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-[#1A1A1A] tabular-nums whitespace-nowrap">
                        {formatPhp(entry.amount)}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectTx(entry.tx)}
                          className="p-1.5 rounded-lg text-gray-500 hover:text-[#1A1A1A] hover:bg-gray-100 cursor-pointer"
                          title="View transaction details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {(depositSlips.length > 0 || auditLogs.length > 0) && (
            <div className="p-4 border-t border-gray-100 bg-[#F7F7F7]/60 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                Recent Persisted Deposit Validations
              </div>
              {depositSlips.slice(0, 4).map((slip) => (
                <div
                  key={slip.slipID}
                  className="flex items-center justify-between text-xs bg-white px-3 py-2 rounded-xl border border-gray-200/80 gap-2"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-bold text-[#1A1A1A]">
                      {slip.targetDate} · {slip.outletName}
                    </span>{' '}
                    <span className="text-gray-500 tabular-nums">
                      · Fixed {formatPhp(slip.fixedTotal)} vs Slip {formatPhp(slip.reconciledInputTotal)}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                      slip.status === 'balanced'
                        ? 'bg-[#FFE27A] text-[#1A1A1A]'
                        : 'bg-[#FF5252] text-[#1A1A1A]'
                    }`}
                  >
                    {slip.status === 'balanced'
                      ? 'balanced'
                      : slip.discrepancy > 0
                      ? `+ ${formatPhp(slip.discrepancy)}`
                      : `- ${formatPhp(slip.discrepancy)}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 2. FINANCIAL ANALYSIS DASHBOARD + PDF EXPORT
// =========================================================================
export const FinancialAnalysisView: React.FC<{
  user: User;
  transactions: MasterTransaction[];
}> = ({ user, transactions }) => {
  const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'year'>('month');
  const [aiSummary, setAiSummary] = useState<FinancialReportAiSummary | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const now = Date.now();
  const scopedTxs = useMemo(() => {
    return transactions.filter((t) => {
      if (t.transactionStatus === 'void' || t.isBorrowEntry) return false;
      const diffHours = (now - new Date(t.transactionDateTime).getTime()) / 3_600_000;
      if (period === 'day') return diffHours <= 24;
      if (period === 'week') return diffHours <= 24 * 7;
      if (period === 'month') return diffHours <= 24 * 30;
      return diffHours <= 24 * 365;
    });
  }, [transactions, period, now]);

  const paidSales = round2(
    scopedTxs.filter((t) => t.transactionStatus === 'paid').reduce((a, t) => a + t.totalAmount, 0)
  );
  const pendingSales = round2(
    scopedTxs.filter((t) => t.transactionStatus === 'pending').reduce((a, t) => a + t.totalAmount, 0)
  );
  const totalSales = round2(paidSales + pendingSales);

  const cashTotal = round2(
    scopedTxs.filter((t) => t.paymentChannel === 'Cash').reduce((a, t) => a + t.amountPaid, 0)
  );
  const qrPhTotal = round2(
    scopedTxs.filter((t) => t.paymentChannel === 'QRPh').reduce((a, t) => a + t.amountPaid, 0)
  );

  const outletRows = useMemo(() => {
    return store.getOutlets().map((o) => {
      const oTx = scopedTxs.filter((t) => t.outletSlug === o.slug);
      const paid = round2(
        oTx.filter((t) => t.transactionStatus === 'paid').reduce((a, t) => a + t.totalAmount, 0)
      );
      const pending = round2(
        oTx.filter((t) => t.transactionStatus === 'pending').reduce((a, t) => a + t.totalAmount, 0)
      );
      return {
        slug: o.slug,
        shortName: SHORT_OUTLET_LABELS[o.slug] || o.name.slice(0, 8),
        outletName: o.name,
        paid,
        pending,
        total: round2(paid + pending),
        txCount: oTx.length,
      };
    });
  }, [scopedTxs]);

  const maxOutletTotal = Math.max(1, ...outletRows.map((r) => r.total));

  const handleGenerateAiSummary = async () => {
    setLoadingAi(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/ai/financial-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          periodLabel: period,
          metrics: {
            totalSales,
            paidSales,
            pendingSales,
            transactionCount: scopedTxs.length,
          },
          outletBreakdown: outletRows.map((r) => ({
            outlet: r.outletName,
            txCount: r.txCount,
            paid: r.paid,
            pending: r.pending,
            total: r.total,
          })),
          channelBreakdown: {
            cashCollected: cashTotal,
            qrPhCollected: qrPhTotal,
          },
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to generate AI financial summary.');
      }
      setAiSummary(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to summarize financial data.');
    } finally {
      setLoadingAi(false);
    }
  };

  const handleDownloadPdf = () => {
    downloadFinancialPdfReport({
      periodLabel: period,
      generatedBy: user.name,
      totalSales,
      paidSales,
      pendingSales,
      cashTotal,
      qrPhTotal,
      transactionCount: scopedTxs.length,
      outletRows,
      aiSummary,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
            Financial analysis dashboard
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Historical outlet analytics, AI executive briefing, and PDF report export
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-white border border-gray-200 rounded-xl gap-0.5">
            {(['day', 'week', 'month', 'year'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                  period === p ? 'bg-[#FFE27A] text-[#1A1A1A] font-bold' : 'text-gray-600'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="px-4 py-2 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] text-xs font-bold flex items-center gap-1.5 cursor-pointer min-h-[38px]"
          >
            <FileDown className="w-4 h-4" />
            Download PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatTile
          label="Total revenue"
          value={`₱${totalSales.toLocaleString()}`}
          sub={`${scopedTxs.length} active records`}
          isHighlight={true}
        />
        <StatTile
          label="Cash collected"
          value={`₱${cashTotal.toLocaleString()}`}
          sub="Walk-in & cash settlements"
        />
        <StatTile
          label="QR Ph collected"
          value={`₱${qrPhTotal.toLocaleString()}`}
          sub="Digital instant settlements"
        />
        <StatTile
          label="Pending receivables"
          value={`₱${pendingSales.toLocaleString()}`}
          sub="Open & down-payment balances"
        />
      </div>

      {/* Subtle AI Summarization Strip */}
      <div className="bg-white rounded-2xl p-6 border border-gray-200/90 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-[#FFE27A] flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-[#1A1A1A]" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[#1A1A1A]">AI Executive Summary</h2>
              <p className="text-[11px] text-gray-500">
                Concise narrative generated from live {period} financial metrics (included in PDF)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleGenerateAiSummary}
            disabled={loadingAi}
            className="px-4 py-2 rounded-xl bg-[#1A1A1A] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
          >
            {loadingAi ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {aiSummary ? 'Refresh AI Summary' : 'Generate AI Summary'}
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        {aiSummary ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs pt-2 border-t border-gray-100">
            <div className="lg:col-span-7 space-y-2">
              <div className="font-extrabold text-sm text-[#1A1A1A]">{aiSummary.headline}</div>
              <p className="text-gray-700 leading-relaxed">{aiSummary.executiveSummary}</p>
              <div className="p-3 rounded-xl bg-[#F7F7F7] border border-gray-200/70">
                <span className="font-bold text-[#1A1A1A]">Channel Mix: </span>
                <span className="text-gray-700">{aiSummary.channelInsight}</span>
              </div>
            </div>
            <div className="lg:col-span-5 space-y-2.5 bg-[#FFE27A]/35 p-4 rounded-xl border border-[#FFE27A]">
              <div className="font-bold text-[#1A1A1A]">Key Recommendations</div>
              <ul className="space-y-1.5 list-disc pl-4 text-gray-800">
                {(aiSummary.recommendations || []).map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <div className="text-xs text-gray-400">
            Click &ldquo;Generate AI Summary&rdquo; to attach an executive brief before downloading your PDF report.
          </div>
        )}
      </div>

      {/* Outlet Revenue Performance Chart + Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-gray-200/90 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-sm font-bold text-[#1A1A1A]">Revenue distribution by outlet</h2>
            <div className="flex items-center gap-3 text-[11px] text-gray-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#FFE27A]" />
                Paid
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#FF5252]" />
                Pending
              </span>
            </div>
          </div>
          <div className="h-52 flex items-end justify-between gap-2 pt-4 border-b border-gray-100 pb-2">
            {outletRows.map((bar) => {
              const paidPct = Math.round((bar.paid / maxOutletTotal) * 100);
              const pendingPct = Math.round((bar.pending / maxOutletTotal) * 100);
              return (
                <div
                  key={bar.slug}
                  className="flex-1 flex flex-col items-center justify-end h-full"
                  title={`${bar.outletName}: ₱${bar.total.toLocaleString()}`}
                >
                  <div className="w-full max-w-[30px] flex flex-col justify-end h-full gap-0.5">
                    {bar.pending > 0 && (
                      <div
                        className="w-full bg-[#FF5252] rounded-t-sm"
                        style={{ height: `${Math.max(4, pendingPct)}%` }}
                      />
                    )}
                    {bar.paid > 0 && (
                      <div
                        className="w-full bg-[#FFE27A] rounded-t-sm"
                        style={{ height: `${Math.max(4, paidPct)}%` }}
                      />
                    )}
                    {bar.total === 0 && <div className="w-full bg-gray-100 rounded-t-sm h-1" />}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2 pt-2">
            {outletRows.map((bar) => (
              <div
                key={bar.slug}
                className="flex-1 text-center text-[10px] font-semibold text-gray-500 truncate"
              >
                {bar.shortName}
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-gray-200/90">
          <h2 className="text-sm font-bold text-[#1A1A1A] mb-3">Outlet performance table</h2>
          <div className="divide-y divide-gray-100 text-xs">
            {outletRows.map((row) => (
              <div key={row.slug} className="py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[#1A1A1A] truncate">{row.outletName}</div>
                  <div className="text-[11px] text-gray-400">{row.txCount} transactions</div>
                </div>
                <span className="font-bold text-[#1A1A1A] tabular-nums shrink-0">
                  ₱{row.total.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 3. PER-OUTLET FORECASTING & PROPOSED BUSINESS ACTION PLAN
// =========================================================================
export interface ForecastResult {
  overallOutlook: string;
  externalImpactNote: string;
  outletPlans: Array<{
    outletName: string;
    priority: string;
    projectedChangePct: number;
    trendSignal: string;
    actionPlan: string;
  }>;
}

export const ForecastingView: React.FC<{
  user: User;
  transactions: MasterTransaction[];
  forecast: ForecastResult | null;
  onForecastUpdated: (next: ForecastResult) => void;
}> = ({ user, transactions, forecast, onForecastUpdated }) => {
  const [externalContext, setExternalContext] = useState(
    'Upcoming weekend & Antipolo rainy evening advisory with local corporate group inquiries'
  );
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const outletMetrics = useMemo(() => {
    return store.getOutlets().map((o) => {
      const txs = transactions.filter(
        (t) => t.outletSlug === o.slug && t.transactionStatus !== 'void' && !t.isBorrowEntry
      );
      const paid = round2(
        txs.filter((t) => t.transactionStatus === 'paid').reduce((a, t) => a + t.totalAmount, 0)
      );
      const pending = round2(
        txs.filter((t) => t.transactionStatus === 'pending').reduce((a, t) => a + t.balanceDue, 0)
      );
      return {
        outletName: o.name,
        category: o.category,
        txCount: txs.length,
        paidRevenue: paid,
        pendingBalance: pending,
      };
    });
  }, [transactions]);

  const totalRevenue = round2(outletMetrics.reduce((a, m) => a + m.paidRevenue, 0));
  const pendingBalance = round2(outletMetrics.reduce((a, m) => a + m.pendingBalance, 0));

  const handleGenerateForecast = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/ai/forecasting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outletMetrics,
          externalContext,
          totalRevenue,
          pendingBalance,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Forecast generation failed.');
      }
      onForecastUpdated(data);
      store.addAiAuditLog({
        auditType: 'forecast_plan',
        targetDate: getManilaTodayDateString(),
        systemTotal: totalRevenue,
        extractedTotal: totalRevenue,
        discrepancyAmount: 0,
        matchStatus: 'info',
        extractedJson: data,
        summaryText: data.overallOutlook || 'Per-outlet forecast generated.',
        createdBy: user.name,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate forecast.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
          Forecasting &amp; business action plan
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">
          Per-outlet revenue forecast combining historical performance and external events
        </p>
      </div>

      <form
        onSubmit={handleGenerateForecast}
        className="bg-white rounded-2xl p-6 border border-gray-200/90 space-y-4"
      >
        <div>
          <label className="block text-xs font-bold text-[#1A1A1A] mb-1.5">
            External Events / Weather / Seasonality Context
          </label>
          <textarea
            value={externalContext}
            onChange={(e) => setExternalContext(e.target.value)}
            rows={2}
            placeholder="Describe upcoming holidays, weather advisories, tournaments, or corporate events..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] outline-none"
          />
          <div className="flex flex-wrap gap-1.5 mt-2">
            {[
              'Pre-Christmas corporate bookings surge',
              'Rainy weekend (indoor courts & KTV favored)',
              'Long holiday weekend staycation rush',
            ].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setExternalContext(preset)}
                className="px-2.5 py-1 rounded-lg bg-[#F7F7F7] hover:bg-[#FFE27A]/50 text-[11px] font-semibold text-gray-700 cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={isLoading}
          className="px-5 py-2.5 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 min-h-[42px]"
        >
          {isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <TrendingUp className="w-4 h-4" />
          )}
          {isLoading ? 'Forecasting all outlets...' : 'Generate Per-Outlet Action Plans'}
        </button>
      </form>

      {forecast && (
        <div className="space-y-5">
          <div className="rounded-2xl p-5 bg-[#FFE27A] border border-[#1A1A1A]/15 space-y-1.5 text-xs">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#1A1A1A]/70">
              Overall Outlook
            </div>
            <p className="text-sm font-bold text-[#1A1A1A]">{forecast.overallOutlook}</p>
            <p className="text-[#1A1A1A]/80">{forecast.externalImpactNote}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {forecast.outletPlans.map((plan, idx) => {
              const isPositive = plan.projectedChangePct >= 0;
              return (
                <div
                  key={`${plan.outletName}-${idx}`}
                  className="bg-white rounded-2xl p-5 border border-gray-200/90 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-sm text-[#1A1A1A]">{plan.outletName}</div>
                      <div className="text-[11px] text-gray-500 mt-0.5">{plan.trendSignal}</div>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                          isPositive
                            ? 'bg-[#FFE27A] text-[#1A1A1A]'
                            : 'bg-[#FF5252] text-[#1A1A1A]'
                        }`}
                      >
                        {isPositive ? '+' : ''}
                        {plan.projectedChangePct}% proj.
                      </span>
                      <div className="text-[10px] font-bold uppercase text-gray-400">
                        {plan.priority} priority
                      </div>
                    </div>
                  </div>
                  <p className="text-gray-700 leading-relaxed pt-2 border-t border-gray-100">
                    {plan.actionPlan}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 4. DECISION ANALYSIS SYSTEM (AI BUSINESS ADVISOR)
// =========================================================================
export const DecisionAdvisorView: React.FC<{
  transactions: MasterTransaction[];
  latestForecast: ForecastResult | null;
}> = ({ transactions, latestForecast }) => {
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'advisor'; text: string }>>([
    {
      role: 'advisor',
      text: 'I am Cafe Lupe’s Decision Analysis Business Advisor. Ask me about outlet margins, pending down-payment collections, Cash vs QR Ph cashflow, or staffing/pricing decisions based on live figures.',
    },
  ]);
  const [question, setQuestion] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const financialSnapshot = useMemo(() => {
    const active = transactions.filter(
      (t) => t.transactionStatus !== 'void' && !t.isBorrowEntry
    );
    const paidTotal = round2(
      active.filter((t) => t.transactionStatus === 'paid').reduce((a, t) => a + t.totalAmount, 0)
    );
    const pendingBalance = round2(
      active.filter((t) => t.transactionStatus === 'pending').reduce((a, t) => a + t.balanceDue, 0)
    );
    const byOutlet = store.getOutlets().map((o) => {
      const oTx = active.filter((t) => t.outletSlug === o.slug);
      return {
        outlet: o.name,
        count: oTx.length,
        paidTotal: round2(
          oTx.filter((t) => t.transactionStatus === 'paid').reduce((a, t) => a + t.totalAmount, 0)
        ),
        pendingBalance: round2(oTx.reduce((a, t) => a + t.balanceDue, 0)),
      };
    });
    return {
      totalActiveTransactions: active.length,
      paidTotal,
      pendingBalance,
      byOutlet,
    };
  }, [transactions]);

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isSending) return;

    const nextHistory = [...messages, { role: 'user' as const, text: trimmed }];
    setMessages(nextHistory);
    setQuestion('');
    setIsSending(true);
    setErrorMsg(null);

    try {
      const resp = await fetch('/api/ai/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          financialSnapshot,
          forecastSummary: latestForecast,
          history: messages,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Advisor request failed.');
      }
      setMessages([...nextHistory, { role: 'advisor', text: data.reply }]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach Business Advisor.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1A1A]">
          Decision analysis system
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">
          AI Business Advisor grounded in Cafe Lupe financial analysis and outlet forecasts
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          'Which outlets have the highest pending balances to follow up today?',
          'What pricing or bundle adjustments should we prioritize this week?',
          'Summarize Cash vs digital settlement risk across our top 3 outlets.',
        ].map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => sendPrompt(q)}
            disabled={isSending}
            className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 hover:border-[#1A1A1A] text-xs font-semibold text-[#1A1A1A] cursor-pointer disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-gray-200/90 overflow-hidden flex flex-col h-[520px]">
        <div className="px-5 py-3.5 border-b border-gray-100 flex items-center gap-2.5 bg-[#FFE27A]/35">
          <Bot className="w-4 h-4 text-[#1A1A1A]" />
          <span className="text-xs font-extrabold text-[#1A1A1A]">Business Advisor Agent</span>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-[#FFE27A] text-[#1A1A1A] font-semibold'
                    : 'bg-[#F7F7F7] border border-gray-200/70 text-[#1A1A1A]'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}
          {isSending && (
            <div className="flex justify-start">
              <div className="px-4 py-2.5 rounded-2xl bg-[#F7F7F7] text-xs text-gray-500 inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Analyzing Cafe Lupe figures...
              </div>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="mx-5 mb-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(question);
          }}
          className="p-4 border-t border-gray-100 flex items-center gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask the Business Advisor a financial or operational question..."
            className="flex-1 px-4 py-2.5 rounded-xl border border-gray-300 text-xs text-[#1A1A1A] outline-none focus:border-[#1A1A1A]"
          />
          <button
            type="submit"
            disabled={isSending || !question.trim()}
            className="px-4 py-2.5 rounded-xl bg-[#FF5252] hover:bg-[#ff3b3b] text-[#1A1A1A] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 min-h-[40px]"
          >
            <Send className="w-3.5 h-3.5" />
            Ask
          </button>
        </form>
      </div>
    </div>
  );
};
