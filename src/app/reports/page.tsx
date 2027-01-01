"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  UploadCloud,
  FileText,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Search,
  RefreshCw,
  Trash2,
  Eye,
  EyeOff,
  ArrowUpDown,
  Clock,
  Layers,
  Scale,
  Wrench,
  Coins,
  Lock,
  Download,
} from 'lucide-react';
import { useUser, SignUpButton, UserButton } from '@clerk/nextjs';
import { ParsedBrokerReport } from '@/lib/mexemParser';
import { parseBrokerReportLocally, LocalParseDiagnostics } from '@/lib/localPdfParser';
import { exportBrokerReportToPdf } from '@/lib/exportPdf';
import {
  ManualHoldingSnapshot,
  reconcileBrokerReport,
  TradeDiscrepancyStatus,
  PositionDiscrepancyStatus,
} from '@/lib/reconcileReport';
import { computeHoldingMetrics } from '@/lib/portfolioMath';

interface StoredReportEntry {
  report: ParsedBrokerReport;
  diagnostics?: LocalParseDiagnostics;
}

const STORAGE_KEY = 'mexem_broker_reports_v1';

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  ILS: '₪',
  EUR: '€',
  GBP: '£',
};

export default function ReportsPage() {
  const { user, isLoaded } = useUser();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [storedReports, setStoredReports] = useState<StoredReportEntry[]>([]);
  const [activeReportId, setActiveReportId] = useState<string | null>(null);
  const [showUploadBox, setShowUploadBox] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  // Privacy default: keep parsed reports in browser tab RAM only (not persisted to disk unless opted in)
  const [saveLocallyInBrowser, setSaveLocallyInBrowser] = useState(false);

  // Strictly READ-ONLY snapshot of manual portfolio for discrepancy comparison
  const [manualHoldings, setManualHoldings] = useState<ManualHoldingSnapshot[]>([]);
  const [loadingManual, setLoadingManual] = useState(true);

  // Display state
  const [selectedCurrency, setSelectedCurrency] = useState('USD');
  const [rates, setRates] = useState<Record<string, number>>({ USD: 1 });
  const [hideValues, setHideValues] = useState(false);

  // Tabs & filters
  const [activeTab, setActiveTab] = useState<'discrepancies' | 'chronological' | 'positions' | 'diagnostics'>('chronological');
  const [timelineFilter, setTimelineFilter] = useState<'ALL' | 'BUY' | 'SELL' | 'DIVIDEND' | 'TAX'>('ALL');
  const [timelineSortAsc, setTimelineSortAsc] = useState(true);
  const [symbolSearch, setSymbolSearch] = useState('');
  const [discFilter, setDiscFilter] = useState<'DISCREPANCIES' | 'ALL' | 'MISSING' | 'MISMATCH' | 'EXTRA' | 'MATCHED'>('DISCREPANCIES');

  // Load any previously opted-in browser-local reports (only if user explicitly saved locally)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: StoredReportEntry[] = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setStoredReports(parsed);
          setActiveReportId(parsed[0].report.id);
          setShowUploadBox(false);
          setSaveLocallyInBrowser(true);
        }
      }
    } catch {
      // ignore corrupted storage
    }
  }, []);

  // Load FX rates & read-only manual portfolio snapshot
  useEffect(() => {
    fetch('/api/exchange-rates')
      .then((r) => r.json())
      .then((d) => {
        if (d?.rates) setRates(d.rates);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    let cancelled = false;

    const loadReadOnlyPortfolio = async () => {
      setLoadingManual(true);
      try {
        if (user) {
          const res = await fetch('/api/portfolio');
          if (res.ok) {
            const data = await res.json();
            if (!cancelled) setManualHoldings(data.holdings || []);
          }
        } else {
          const localHoldings = JSON.parse(localStorage.getItem('ghost_holdings') || '[]');
          const hydrated = localHoldings.map((h: any) => {
            if (Array.isArray(h.transactions) && h.transactions.length > 0) {
              const m = computeHoldingMetrics(h.transactions);
              return { ...h, quantity: m.quantity, avgBuyPrice: m.avgBuyPrice };
            }
            return h;
          });
          if (!cancelled) setManualHoldings(hydrated);
        }
      } catch {
        // leave empty on error
      } finally {
        if (!cancelled) setLoadingManual(false);
      }
    };

    loadReadOnlyPortfolio();
    return () => {
      cancelled = true;
    };
  }, [isLoaded, user]);

  const convertValue = (value: number, fromCurrency: string = 'USD') => {
    const from = (fromCurrency || 'USD').toUpperCase();
    const to = selectedCurrency.toUpperCase();
    if (from === to) return value;
    const usdValue = from === 'USD' ? value : value / (rates[from] || 1);
    return to === 'USD' ? usdValue : usdValue * (rates[to] || 1);
  };

  const formatCurrency = (value: number, noDecimals: boolean = false) => {
    const sym = CURRENCY_SYMBOLS[selectedCurrency] || '$';
    return `${sym}${value.toLocaleString('en-US', {
      minimumFractionDigits: noDecimals ? 0 : 2,
      maximumFractionDigits: noDecimals ? 0 : 2,
    })}`;
  };

  const formatSigned = (value: number) => {
    if (hideValues) return '****';
    if (Math.abs(value) < 0.005) return formatCurrency(0);
    return `${value > 0 ? '+' : '-'}${formatCurrency(Math.abs(value))}`;
  };

  const persistReports = (next: StoredReportEntry[], shouldSave: boolean = saveLocallyInBrowser) => {
    setStoredReports(next);
    try {
      if (shouldSave && next.length > 0) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore quota errors
    }
  };

  const toggleSaveLocally = () => {
    const nextSave = !saveLocallyInBrowser;
    setSaveLocallyInBrowser(nextSave);
    persistReports(storedReports, nextSave);
  };

  const handleFileUpload = async (file: File) => {
    setUploadError(null);
    setUploading(true);

    try {
      // 100% local in-browser parsing — zero bytes leave this device
      const entry = await parseBrokerReportLocally(file);

      const filtered = storedReports.filter(
        (item) =>
          !(
            item.report.reportYear === entry.report.reportYear &&
            item.report.fileName === entry.report.fileName
          )
      );
      const next = [entry, ...filtered].sort((a, b) => b.report.reportYear - a.report.reportYear);
      persistReports(next, saveLocallyInBrowser);
      setActiveReportId(entry.report.id);
      setShowUploadBox(false);
      setActiveTab('chronological');
    } catch (err: any) {
      setUploadError(err?.message || 'Failed to parse report locally.');
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileUpload(file);
  };

  const handleDeleteReport = (id: string) => {
    const next = storedReports.filter((r) => r.report.id !== id);
    persistReports(next);
    if (activeReportId === id) {
      setActiveReportId(next[0]?.report.id || null);
      if (next.length === 0) setShowUploadBox(true);
    }
  };

  const activeEntry = useMemo(
    () => storedReports.find((r) => r.report.id === activeReportId) || storedReports[0] || null,
    [storedReports, activeReportId]
  );

  const activeReport = activeEntry?.report || null;

  const reconciliation = useMemo(() => {
    if (!activeReport) return null;
    return reconcileBrokerReport(activeReport, manualHoldings, convertValue);
  }, [activeReport, manualHoldings, selectedCurrency, rates]);

  const filteredTimeline = useMemo(() => {
    if (!activeReport) return [];
    const query = symbolSearch.trim().toUpperCase();
    const list = activeReport.timeline.filter((ev) => {
      if (timelineFilter !== 'ALL' && ev.kind !== timelineFilter) return false;
      if (query && !ev.symbol.toUpperCase().includes(query)) return false;
      return true;
    });
    return timelineSortAsc ? list : [...list].reverse();
  }, [activeReport, timelineFilter, timelineSortAsc, symbolSearch]);

  const filteredReconciledTrades = useMemo(() => {
    if (!reconciliation) return [];
    const query = symbolSearch.trim().toUpperCase();
    return reconciliation.trades.filter((t) => {
      if (query && !t.symbol.toUpperCase().includes(query)) return false;
      if (discFilter === 'DISCREPANCIES') return t.status !== 'MATCHED';
      if (discFilter === 'MISSING') return t.status === 'MISSING_IN_MANUAL';
      if (discFilter === 'EXTRA') return t.status === 'EXTRA_IN_MANUAL';
      if (discFilter === 'MISMATCH') {
        return (
          t.status === 'QTY_MISMATCH' ||
          t.status === 'PRICE_MISMATCH' ||
          t.status === 'QTY_AND_PRICE_MISMATCH'
        );
      }
      if (discFilter === 'MATCHED') return t.status === 'MATCHED';
      return true;
    });
  }, [reconciliation, discFilter, symbolSearch]);

  const renderTradeStatusBadge = (status: TradeDiscrepancyStatus) => {
    switch (status) {
      case 'MATCHED':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 size={11} /> MATCHED
          </span>
        );
      case 'MISSING_IN_MANUAL':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40">
            <XCircle size={11} /> MISSING IN MANUAL
          </span>
        );
      case 'EXTRA_IN_MANUAL':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
            <AlertTriangle size={11} /> EXTRA MANUAL
          </span>
        );
      case 'QTY_MISMATCH':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
            <AlertTriangle size={11} /> QTY MISMATCH
          </span>
        );
      case 'PRICE_MISMATCH':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
            <AlertTriangle size={11} /> PRICE MISMATCH
          </span>
        );
      case 'QTY_AND_PRICE_MISMATCH':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-300 border border-orange-500/40">
            <AlertTriangle size={11} /> QTY &amp; PRICE DIFF
          </span>
        );
    }
  };

  const renderPositionStatusBadge = (status: PositionDiscrepancyStatus) => {
    switch (status) {
      case 'MATCHED':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 size={11} /> MATCHED
          </span>
        );
      case 'MISSING_IN_MANUAL':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40">
            <XCircle size={11} /> NOT IN MANUAL
          </span>
        );
      case 'EXTRA_IN_MANUAL':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
            <AlertTriangle size={11} /> ONLY IN MANUAL
          </span>
        );
      case 'QTY_MISMATCH':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
            <AlertTriangle size={11} /> SHARES DIFF
          </span>
        );
      case 'COST_MISMATCH':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
            <AlertTriangle size={11} /> AVG COST DIFF
          </span>
        );
    }
  };

  return (
    <div className="min-h-screen bg-fintech-bg text-fintech-text p-4 md:p-10 pb-20 max-w-[1440px] mx-auto">
      {/* Top Navigation & Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-8">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-fintech-accent hover:text-white transition-colors mb-2"
          >
            <ArrowLeft size={14} /> Back to Portfolio Tracker
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-fintech-accent to-emerald-400">
              Broker Yearly Reports
            </h1>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
              <Lock size={13} />
              100% Local In-Browser · Never Uploaded
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 text-xs font-bold">
              <ShieldCheck size={14} />
              Read-Only Layer · Manual Data Untouched
            </span>
          </div>
          <p className="text-sm text-fintech-muted mt-1.5">
            Drop your MEXEM (Interactive Brokers) yearly Activity Statement PDF or CSV. Your file is parsed{' '}
            <strong className="text-emerald-300">entirely inside your browser&apos;s memory</strong>—0 bytes are sent to Vercel, Supabase, GitHub, or any server.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-end lg:self-auto">
          <div className="flex bg-fintech-card border border-fintech-border rounded-full p-1">
            {Object.keys(CURRENCY_SYMBOLS).map((curr) => (
              <button
                key={curr}
                type="button"
                onClick={() => setSelectedCurrency(curr)}
                className={`px-2.5 py-1 rounded-full text-xs font-bold transition-all ${
                  selectedCurrency === curr
                    ? 'bg-fintech-accent text-white shadow'
                    : 'text-fintech-muted hover:text-white'
                }`}
              >
                {curr}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setHideValues(!hideValues)}
            className="p-2 rounded-full bg-fintech-card border border-fintech-border hover:bg-fintech-border transition-colors"
            title={hideValues ? 'Show Values' : 'Hide Values'}
          >
            {hideValues ? <EyeOff size={18} className="text-fintech-accent" /> : <Eye size={18} />}
          </button>
          {activeReport && (
            <button
              type="button"
              onClick={() => setShowUploadBox(!showUploadBox)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-fintech-accent hover:bg-blue-600 text-white text-xs font-bold shadow-lg transition-all"
            >
              <UploadCloud size={15} />
              {showUploadBox ? 'Hide Upload' : 'Upload Report'}
            </button>
          )}
          {isLoaded &&
            (user ? (
              <UserButton
                appearance={{
                  elements: { userButtonAvatarBox: 'w-9 h-9 border border-fintech-border' },
                }}
              />
            ) : (
              <SignUpButton mode="modal">
                <button className="px-4 py-2 bg-fintech-card border border-fintech-border text-white rounded-full text-xs font-bold hover:border-fintech-accent">
                  Sign Up
                </button>
              </SignUpButton>
            ))}
        </div>
      </div>

      {/* Privacy Storage Mode + Loaded Reports Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 bg-fintech-card/60 border border-fintech-border/70 rounded-xl px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Lock size={14} className="text-emerald-400 shrink-0" />
          <span className="text-xs text-slate-300 font-medium">
            {saveLocallyInBrowser
              ? 'Saved in this browser’s localStorage only (never synced to any server).'
              : 'Memory-Only mode active: parsed data lives only in this tab and clears automatically when you close it.'}
          </span>
        </div>
        <button
          type="button"
          onClick={toggleSaveLocally}
          className={`px-3 py-1 rounded-lg text-xs font-bold border transition-all shrink-0 ${
            saveLocallyInBrowser
              ? 'bg-amber-500/15 border-amber-500/35 text-amber-300 hover:bg-amber-500/25'
              : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
          }`}
        >
          {saveLocallyInBrowser ? 'Switch to Memory-Only (Clear Storage)' : 'Memory-Only (Click to Keep Locally)'}
        </button>
      </div>

      {/* Saved Reports Switcher Bar */}
      {storedReports.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-6">
          <span className="text-xs font-bold uppercase tracking-wider text-fintech-muted mr-1">
            Loaded Layers:
          </span>
          {storedReports.map((entry) => {
            const isSelected = activeReport?.id === entry.report.id;
            return (
              <div
                key={entry.report.id}
                className={`inline-flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                  isSelected
                    ? 'bg-fintech-accent/20 border-fintech-accent text-white'
                    : 'bg-fintech-card border-fintech-border text-slate-300 hover:border-slate-500'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveReportId(entry.report.id)}
                  className="flex items-center gap-1.5"
                >
                  <FileText size={13} className="text-fintech-accent" />
                  <span>{entry.report.reportYear}</span>
                  <span className="text-[11px] font-normal text-fintech-muted max-w-[140px] truncate">
                    ({entry.report.fileName})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteReport(entry.report.id)}
                  className="p-0.5 text-slate-500 hover:text-rose-400 transition-colors"
                  title="Remove uploaded report layer (does not affect manual portfolio)"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Drag & Drop Upload Box */}
      {(showUploadBox || !activeReport) && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => !uploading && fileInputRef.current?.click()}
          className={`mb-8 rounded-2xl border-2 border-dashed p-8 md:p-12 text-center cursor-pointer transition-all ${
            isDragging
              ? 'border-fintech-accent bg-fintech-accent/10 scale-[1.01]'
              : 'border-fintech-border bg-fintech-card/70 hover:border-fintech-accent/60 hover:bg-fintech-card'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.csv,application/pdf,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileUpload(file);
              e.target.value = '';
            }}
          />

          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-fintech-accent/15 border border-fintech-accent/30 flex items-center justify-center">
            {uploading ? (
              <RefreshCw size={28} className="text-fintech-accent animate-spin" />
            ) : (
              <UploadCloud size={30} className="text-fintech-accent" />
            )}
          </div>

          <h2 className="text-xl font-extrabold text-white">
            {uploading
              ? 'Parsing locally in your browser...'
              : 'Drop your 2026 MEXEM (IB) Yearly Report here'}
          </h2>
          <p className="text-sm text-fintech-muted mt-2 max-w-xl mx-auto">
            Supports <strong className="text-emerald-300">CSV (Recommended — 100% exact)</strong> and{' '}
            <strong className="text-slate-200">PDF</strong> Activity Statements exported from MEXEM / Interactive Brokers. Parsed{' '}
            <strong className="text-emerald-300">100% offline inside your browser</strong>—your file never leaves your computer, and your manual portfolio is never modified.
          </p>

          <div className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-fintech-accent text-white font-bold text-sm shadow-lg hover:bg-blue-600 transition-colors">
            <FileText size={16} />
            Choose CSV or PDF File
          </div>

          {uploadError && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="mt-5 max-w-xl mx-auto rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 p-3 text-xs font-medium flex items-center justify-center gap-2"
            >
              <AlertTriangle size={15} />
              <span>{uploadError}</span>
            </div>
          )}
        </div>
      )}

      {/* Active Report Layer Dashboard */}
      {activeReport && reconciliation && (
        <div className="space-y-6">
          {/* Report Metadata & Warnings */}
          <div className="bg-fintech-card border border-fintech-border rounded-2xl p-5 shadow-xl">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 pb-4 border-b border-fintech-border/70">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-fintech-accent/20 text-fintech-accent border border-fintech-accent/30">
                    {activeReport.broker}
                  </span>
                  <span className="text-sm font-bold text-white">{activeReport.periodLabel}</span>
                  {activeReport.accountMasked && (
                    <span className="text-xs font-mono text-fintech-muted">
                      Acct {activeReport.accountMasked}
                    </span>
                  )}
                </div>
                <p className="text-xs text-fintech-muted mt-1">
                  Source: <span className="text-slate-300 font-mono">{activeReport.fileName}</span> ·
                  Sections detected: {activeReport.sectionsDetected.join(', ') || 'None'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await exportBrokerReportToPdf({
                      report: activeReport,
                      reconciliation,
                      selectedCurrency,
                      convertValue,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25 transition-all"
                  title="Download a clean PDF audit report generated locally in your browser"
                >
                  <Download size={14} />
                  Export PDF
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('discrepancies')}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold border transition-all ${
                    reconciliation.counts.totalDiscrepancies > 0
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                      : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  }`}
                >
                  {reconciliation.counts.totalDiscrepancies > 0 ? (
                    <>
                      <AlertTriangle size={15} />
                      {reconciliation.counts.totalDiscrepancies} Discrepancies Found vs Manual
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={15} />
                      Zero Discrepancies vs Manual
                    </>
                  )}
                </button>
              </div>
            </div>

            {activeReport.warnings.length > 0 && (
              <div className="mt-4 rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-200 space-y-1">
                {activeReport.warnings.map((w, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-400" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {/* 4 Key Broker Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
              <div className="rounded-xl bg-fintech-bg/60 border border-fintech-border/70 p-4">
                <div className="text-xs text-fintech-muted font-semibold uppercase tracking-wider">
                  Trades Executed ({activeReport.reportYear})
                </div>
                <div className="text-2xl font-extrabold text-white font-mono mt-1">
                  {activeReport.summary.totalTrades}
                </div>
                <div className="text-[11px] text-fintech-muted mt-1 font-mono">
                  <span className="text-emerald-400">{activeReport.summary.buyCount} Buys</span> ·{' '}
                  <span className="text-rose-400">{activeReport.summary.sellCount} Sells</span> · Fees:{' '}
                  {hideValues
                    ? '****'
                    : formatCurrency(
                        convertValue(Math.abs(activeReport.summary.totalCommissions), activeReport.baseCurrency)
                      )}
                </div>
              </div>

              <div className="rounded-xl bg-fintech-bg/60 border border-fintech-border/70 p-4">
                <div className="text-xs text-fintech-muted font-semibold uppercase tracking-wider">
                  Broker Realized Trades P/L
                </div>
                <div
                  className={`text-2xl font-extrabold font-mono mt-1 ${
                    reconciliation.totals.brokerRealizedTradesPL >= 0
                      ? 'text-fintech-profit'
                      : 'text-fintech-loss'
                  }`}
                >
                  {formatSigned(reconciliation.totals.brokerRealizedTradesPL)}
                </div>
                <div className="text-[11px] text-fintech-muted mt-1 font-mono">
                  Gains:{' '}
                  <span className="text-emerald-400">
                    {hideValues
                      ? '****'
                      : `+${formatCurrency(convertValue(activeReport.summary.soldAtProfitTotal, activeReport.baseCurrency))}`}
                  </span>{' '}
                  · Loss:{' '}
                  <span className="text-rose-400">
                    {hideValues
                      ? '****'
                      : formatCurrency(convertValue(activeReport.summary.soldAtLossTotal, activeReport.baseCurrency))}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-fintech-bg/60 border border-[#00FF88]/25 p-4">
                <div className="text-xs text-fintech-muted font-semibold uppercase tracking-wider">
                  Net Dividends (After Tax)
                </div>
                <div className="text-2xl font-extrabold font-mono text-[#00FF88] mt-1">
                  {hideValues ? '****' : `+${formatCurrency(reconciliation.totals.brokerNetDividends)}`}
                </div>
                <div className="text-[11px] text-fintech-muted mt-1 font-mono">
                  Gross:{' '}
                  {hideValues ? '****' : formatCurrency(reconciliation.totals.brokerGrossDividends)} · Tax:{' '}
                  <span className="text-rose-400">
                    {hideValues
                      ? '****'
                      : formatCurrency(
                          convertValue(activeReport.summary.withholdingTaxTotal, activeReport.baseCurrency)
                        )}
                  </span>
                </div>
              </div>

              <div
                className={`rounded-xl p-4 border ${
                  reconciliation.totals.brokerBottomLineNet >= 0
                    ? 'bg-emerald-950/30 border-emerald-500/40'
                    : 'bg-rose-950/30 border-rose-500/40'
                }`}
              >
                <div className="text-xs text-white font-bold uppercase tracking-wider">
                  Broker Bottom Line ({activeReport.reportYear})
                </div>
                <div
                  className={`text-2xl font-extrabold font-mono mt-1 ${
                    reconciliation.totals.brokerBottomLineNet >= 0
                      ? 'text-fintech-profit'
                      : 'text-fintech-loss'
                  }`}
                >
                  {formatSigned(reconciliation.totals.brokerBottomLineNet)}
                </div>
                <div className="text-[11px] text-slate-300/80 mt-1">
                  Realized Trades + Net Dividends
                </div>
              </div>
            </div>
          </div>

          {/* Section Tabs + Symbol Search */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
            <div className="flex flex-wrap bg-fintech-card border border-fintech-border rounded-xl p-1 gap-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setActiveTab('chronological')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all ${
                  activeTab === 'chronological'
                    ? 'bg-fintech-accent text-white shadow'
                    : 'text-fintech-muted hover:text-white'
                }`}
              >
                <Clock size={14} />
                Chronological Ledger ({activeReport.timeline.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('discrepancies')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all ${
                  activeTab === 'discrepancies'
                    ? 'bg-fintech-accent text-white shadow'
                    : 'text-fintech-muted hover:text-white'
                }`}
              >
                <Scale size={14} />
                Discrepancies
                {reconciliation.counts.totalDiscrepancies > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-amber-500/25 text-amber-300 text-[10px]">
                    {reconciliation.counts.totalDiscrepancies}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('positions')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all ${
                  activeTab === 'positions'
                    ? 'bg-fintech-accent text-white shadow'
                    : 'text-fintech-muted hover:text-white'
                }`}
              >
                <Layers size={14} />
                Year-End Positions ({activeReport.openPositions.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('diagnostics')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition-all ${
                  activeTab === 'diagnostics'
                    ? 'bg-fintech-accent text-white shadow'
                    : 'text-fintech-muted hover:text-white'
                }`}
              >
                <Wrench size={14} />
                Diagnostics
              </button>
            </div>

            {(activeTab === 'chronological' || activeTab === 'discrepancies') && (
              <div className="relative w-full md:w-64">
                <Search size={15} className="absolute left-3 top-2.5 text-fintech-muted" />
                <input
                  type="text"
                  value={symbolSearch}
                  onChange={(e) => setSymbolSearch(e.target.value)}
                  placeholder="Filter by symbol (e.g. NVDA)"
                  className="w-full bg-fintech-card border border-fintech-border rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-fintech-accent"
                />
              </div>
            )}
          </div>

          {/* TAB 1: CHRONOLOGICAL ACTIVITY LEDGER */}
          {activeTab === 'chronological' && (
            <div className="bg-fintech-card border border-fintech-border rounded-2xl shadow-xl overflow-hidden">
              <div className="p-4 border-b border-fintech-border flex flex-wrap justify-between items-center gap-3 bg-slate-900/40">
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                  {(['ALL', 'BUY', 'SELL', 'DIVIDEND', 'TAX'] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setTimelineFilter(kind)}
                      className={`px-3 py-1 rounded-lg transition-colors ${
                        timelineFilter === kind
                          ? 'bg-fintech-accent text-white'
                          : 'bg-fintech-bg text-fintech-muted hover:text-white'
                      }`}
                    >
                      {kind === 'ALL'
                        ? `All (${activeReport.timeline.length})`
                        : kind === 'BUY'
                        ? `Buys (${activeReport.summary.buyCount})`
                        : kind === 'SELL'
                        ? `Sells (${activeReport.summary.sellCount})`
                        : kind === 'DIVIDEND'
                        ? `Dividends (${activeReport.dividends.length})`
                        : `Tax (${activeReport.withholdingTaxes.length})`}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setTimelineSortAsc(!timelineSortAsc)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-fintech-bg border border-fintech-border text-xs font-semibold text-slate-300 hover:text-white"
                >
                  <ArrowUpDown size={13} />
                  {timelineSortAsc ? 'Oldest → Newest (Chronological)' : 'Newest → Oldest'}
                </button>
              </div>

              {filteredTimeline.length === 0 ? (
                <div className="p-10 text-center text-sm text-fintech-muted italic">
                  No matching chronological events in this report.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-fintech-bg/60 border-b border-fintech-border text-[11px] uppercase tracking-wider text-fintech-muted">
                        <th className="py-3 px-4 font-semibold">Date / Time</th>
                        <th className="py-3 px-4 font-semibold">Event</th>
                        <th className="py-3 px-4 font-semibold">Symbol</th>
                        <th className="py-3 px-4 font-semibold text-right">Shares</th>
                        <th className="py-3 px-4 font-semibold text-right">Price</th>
                        <th className="py-3 px-4 font-semibold text-right">Amount / Proceeds</th>
                        <th className="py-3 px-4 font-semibold text-right">Fee</th>
                        <th className="py-3 px-4 font-semibold text-right">Realized P/L</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {filteredTimeline.map((ev) => (
                        <tr key={ev.id} className="hover:bg-slate-800/35 transition-colors">
                          <td className="py-2.5 px-4 font-mono text-xs text-slate-300 whitespace-nowrap">
                            {ev.dateTime}
                          </td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                                ev.kind === 'BUY'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : ev.kind === 'SELL'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : ev.kind === 'DIVIDEND'
                                  ? 'bg-[#00FF88]/15 text-[#00FF88]'
                                  : 'bg-amber-500/15 text-amber-300'
                              }`}
                            >
                              {ev.kind === 'TAX' ? 'WITHHOLDING TAX' : ev.kind}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 font-bold text-white">{ev.symbol}</td>
                          <td className="py-2.5 px-4 text-right font-mono text-slate-300">
                            {ev.quantity !== undefined ? (hideValues ? '****' : ev.quantity) : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-fintech-muted">
                            {ev.price !== undefined
                              ? hideValues
                                ? '****'
                                : formatCurrency(convertValue(ev.price, ev.currency))
                              : '—'}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono font-semibold ${
                              ev.kind === 'DIVIDEND'
                                ? 'text-[#00FF88]'
                                : ev.kind === 'TAX'
                                ? 'text-amber-300'
                                : 'text-slate-200'
                            }`}
                          >
                            {formatSigned(convertValue(ev.amount, ev.currency))}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-xs text-fintech-muted">
                            {ev.commission
                              ? hideValues
                                ? '****'
                                : formatCurrency(convertValue(ev.commission, ev.currency))
                              : '—'}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono font-bold ${
                              ev.realizedPL && ev.realizedPL > 0.005
                                ? 'text-fintech-profit'
                                : ev.realizedPL && ev.realizedPL < -0.005
                                ? 'text-fintech-loss'
                                : 'text-slate-500'
                            }`}
                          >
                            {ev.realizedPL && Math.abs(ev.realizedPL) > 0.005
                              ? formatSigned(convertValue(ev.realizedPL, ev.currency))
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DISCREPANCIES & RECONCILIATION */}
          {activeTab === 'discrepancies' && (
            <div className="space-y-6">
              {loadingManual ? (
                <div className="bg-fintech-card border border-fintech-border rounded-2xl p-10 text-center text-fintech-muted flex items-center justify-center gap-2">
                  <RefreshCw size={18} className="animate-spin text-fintech-accent" />
                  Loading your manual portfolio for read-only comparison...
                </div>
              ) : (
                <>
                  {/* Side-by-Side Annual Bottom Line Comparison */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-fintech-card border border-fintech-border rounded-2xl p-5">
                      <div className="text-xs font-bold uppercase tracking-wider text-fintech-muted mb-2">
                        Realized Trades P/L ({reconciliation.year})
                      </div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-slate-400">MEXEM Report:</span>
                        <span className="font-mono font-bold text-white">
                          {formatSigned(reconciliation.totals.brokerRealizedTradesPL)}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm mb-2">
                        <span className="text-slate-400">Manual Tracker:</span>
                        <span className="font-mono font-bold text-slate-300">
                          {formatSigned(reconciliation.totals.manualRealizedTradesPL)}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-fintech-border/60 flex justify-between text-xs font-bold">
                        <span className="text-fintech-muted">Delta (MEXEM − Manual):</span>
                        <span
                          className={`font-mono ${
                            Math.abs(reconciliation.totals.realizedTradesDelta) < 1
                              ? 'text-emerald-400'
                              : 'text-amber-300'
                          }`}
                        >
                          {formatSigned(reconciliation.totals.realizedTradesDelta)}
                        </span>
                      </div>
                    </div>

                    <div className="bg-fintech-card border border-fintech-border rounded-2xl p-5">
                      <div className="text-xs font-bold uppercase tracking-wider text-fintech-muted mb-2">
                        Dividends ({reconciliation.year})
                      </div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-slate-400">MEXEM Gross / Net:</span>
                        <span className="font-mono font-bold text-[#00FF88]">
                          {hideValues
                            ? '****'
                            : `${formatCurrency(reconciliation.totals.brokerGrossDividends)} / ${formatCurrency(
                                reconciliation.totals.brokerNetDividends
                              )}`}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm mb-2">
                        <span className="text-slate-400">App Estimated:</span>
                        <span className="font-mono font-bold text-slate-300">
                          {hideValues ? '****' : formatCurrency(reconciliation.totals.manualDividends)}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-fintech-border/60 flex justify-between text-xs font-bold">
                        <span className="text-fintech-muted">Net Delta:</span>
                        <span className="font-mono text-amber-300">
                          {formatSigned(reconciliation.totals.dividendsNetDelta)}
                        </span>
                      </div>
                    </div>

                    <div className="bg-fintech-card border border-fintech-border rounded-2xl p-5">
                      <div className="text-xs font-bold uppercase tracking-wider text-fintech-muted mb-2">
                        Discrepancy Summary
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                        <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 px-2.5 py-1.5 text-rose-300">
                          Missing: <strong>{reconciliation.counts.missingInManual}</strong>
                        </div>
                        <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 px-2.5 py-1.5 text-amber-300">
                          Mismatches: <strong>{reconciliation.counts.mismatches}</strong>
                        </div>
                        <div className="rounded-lg bg-indigo-500/10 border border-indigo-500/25 px-2.5 py-1.5 text-indigo-300">
                          Extra Manual: <strong>{reconciliation.counts.extraInManual}</strong>
                        </div>
                        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1.5 text-emerald-300">
                          Matched: <strong>{reconciliation.counts.matchedTrades}</strong>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Trade-by-Trade Discrepancy Table */}
                  <div className="bg-fintech-card border border-fintech-border rounded-2xl shadow-xl overflow-hidden">
                    <div className="p-4 border-b border-fintech-border flex flex-wrap justify-between items-center gap-3 bg-slate-900/40">
                      <div>
                        <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                          Trade Reconciliation ({reconciliation.year})
                        </h3>
                        <p className="text-xs text-fintech-muted">
                          Split broker fills on the same symbol &amp; day are automatically combined before comparing (±1 day date tolerance).
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1 text-xs font-bold">
                        {[
                          { id: 'DISCREPANCIES', label: `Discrepancies (${reconciliation.counts.tradeDiscrepancies})` },
                          { id: 'MISSING', label: `Missing (${reconciliation.counts.missingInManual})` },
                          { id: 'MISMATCH', label: `Diffs (${reconciliation.counts.mismatches})` },
                          { id: 'EXTRA', label: `Extra Manual (${reconciliation.counts.extraInManual})` },
                          { id: 'MATCHED', label: `Matched (${reconciliation.counts.matchedTrades})` },
                          { id: 'ALL', label: `All (${reconciliation.trades.length})` },
                        ].map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setDiscFilter(f.id as any)}
                            className={`px-2.5 py-1 rounded-lg transition-colors ${
                              discFilter === f.id
                                ? 'bg-fintech-accent text-white'
                                : 'bg-fintech-bg text-fintech-muted hover:text-white'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {filteredReconciledTrades.length === 0 ? (
                      <div className="p-10 text-center text-sm text-emerald-300 flex flex-col items-center gap-2">
                        <CheckCircle2 size={28} className="text-emerald-400" />
                        <span>
                          {discFilter === 'DISCREPANCIES'
                            ? 'No trade discrepancies found—your manual entries match the MEXEM report!'
                            : 'No trades match this filter.'}
                        </span>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-sm">
                          <thead>
                            <tr className="bg-fintech-bg/60 border-b border-fintech-border text-[11px] uppercase tracking-wider text-fintech-muted">
                              <th className="py-3 px-4 font-semibold">Date</th>
                              <th className="py-3 px-4 font-semibold">Symbol</th>
                              <th className="py-3 px-4 font-semibold">Side</th>
                              <th className="py-3 px-4 font-semibold">Status</th>
                              <th className="py-3 px-4 font-semibold text-right">MEXEM (Qty @ Price)</th>
                              <th className="py-3 px-4 font-semibold text-right">Manual (Qty @ Price)</th>
                              <th className="py-3 px-4 font-semibold">Details</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70">
                            {filteredReconciledTrades.map((item) => (
                              <tr key={item.id} className="hover:bg-slate-800/35">
                                <td className="py-2.5 px-4 font-mono text-xs text-slate-300 whitespace-nowrap">
                                  {item.date}
                                </td>
                                <td className="py-2.5 px-4 font-bold text-white">{item.symbol}</td>
                                <td className="py-2.5 px-4">
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                      item.type === 'BUY'
                                        ? 'bg-emerald-500/20 text-emerald-300'
                                        : 'bg-rose-500/20 text-rose-300'
                                    }`}
                                  >
                                    {item.type}
                                  </span>
                                </td>
                                <td className="py-2.5 px-4 whitespace-nowrap">
                                  {renderTradeStatusBadge(item.status)}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono text-xs text-white whitespace-nowrap">
                                  {item.brokerQty !== undefined
                                    ? hideValues
                                      ? '****'
                                      : `${Number(item.brokerQty.toFixed(4))} @ ${formatCurrency(
                                          item.brokerPrice || 0
                                        )}`
                                    : <span className="text-slate-600">—</span>}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-300 whitespace-nowrap">
                                  {item.manualQty !== undefined
                                    ? hideValues
                                      ? '****'
                                      : `${Number(item.manualQty.toFixed(4))} @ ${formatCurrency(
                                          item.manualPrice || 0
                                        )}`
                                    : <span className="text-slate-600">—</span>}
                                </td>
                                <td className="py-2.5 px-4 text-xs text-fintech-muted max-w-xs">
                                  {item.note}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Year-End Open Position Audit */}
                  {reconciliation.positions.length > 0 && (
                    <div className="bg-fintech-card border border-fintech-border rounded-2xl shadow-xl overflow-hidden">
                      <div className="p-4 border-b border-fintech-border bg-slate-900/40">
                        <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                          Year-End Position Audit ({reconciliation.counts.positionDiscrepancies} diffs)
                        </h3>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-sm">
                          <thead>
                            <tr className="bg-fintech-bg/60 border-b border-fintech-border text-[11px] uppercase tracking-wider text-fintech-muted">
                              <th className="py-3 px-4 font-semibold">Symbol</th>
                              <th className="py-3 px-4 font-semibold">Status</th>
                              <th className="py-3 px-4 font-semibold text-right">MEXEM Shares</th>
                              <th className="py-3 px-4 font-semibold text-right">Manual Shares</th>
                              <th className="py-3 px-4 font-semibold text-right">MEXEM Cost/Sh</th>
                              <th className="py-3 px-4 font-semibold text-right">Manual Avg/Sh</th>
                              <th className="py-3 px-4 font-semibold">Note</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70">
                            {reconciliation.positions.map((pos) => (
                              <tr key={pos.symbol} className="hover:bg-slate-800/35">
                                <td className="py-2.5 px-4 font-bold text-white">{pos.symbol}</td>
                                <td className="py-2.5 px-4 whitespace-nowrap">
                                  {renderPositionStatusBadge(pos.status)}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono text-white">
                                  {hideValues ? '****' : Number(pos.brokerQty.toFixed(4))}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono text-slate-300">
                                  {hideValues ? '****' : Number(pos.manualQty.toFixed(4))}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono text-slate-200">
                                  {pos.brokerCostPrice > 0
                                    ? hideValues
                                      ? '****'
                                      : formatCurrency(convertValue(pos.brokerCostPrice, pos.currency))
                                    : '—'}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono text-fintech-muted">
                                  {pos.manualAvgPrice > 0
                                    ? hideValues
                                      ? '****'
                                      : formatCurrency(convertValue(pos.manualAvgPrice, pos.currency))
                                    : '—'}
                                </td>
                                <td className="py-2.5 px-4 text-xs text-fintech-muted">{pos.note}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Dividends Comparison by Symbol */}
                  {reconciliation.dividends.length > 0 && (
                    <div className="bg-fintech-card border border-fintech-border rounded-2xl shadow-xl overflow-hidden">
                      <div className="p-4 border-b border-fintech-border bg-slate-900/40 flex items-center gap-2">
                        <Coins size={16} className="text-[#00FF88]" />
                        <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                          Dividends Audit by Symbol ({reconciliation.year})
                        </h3>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-sm">
                          <thead>
                            <tr className="bg-fintech-bg/60 border-b border-fintech-border text-[11px] uppercase tracking-wider text-fintech-muted">
                              <th className="py-3 px-4 font-semibold">Symbol</th>
                              <th className="py-3 px-4 font-semibold text-right">MEXEM Gross</th>
                              <th className="py-3 px-4 font-semibold text-right">US Tax Withheld</th>
                              <th className="py-3 px-4 font-semibold text-right">MEXEM Net</th>
                              <th className="py-3 px-4 font-semibold text-right">App Estimated</th>
                              <th className="py-3 px-4 font-semibold text-right">Net Delta</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70">
                            {reconciliation.dividends.map((d) => (
                              <tr key={d.symbol} className="hover:bg-slate-800/35">
                                <td className="py-2.5 px-4 font-bold text-white">{d.symbol}</td>
                                <td className="py-2.5 px-4 text-right font-mono text-slate-200">
                                  {hideValues ? '****' : formatCurrency(d.brokerGross)}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono text-rose-400">
                                  {hideValues ? '****' : formatCurrency(d.brokerTax)}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono font-bold text-[#00FF88]">
                                  {hideValues ? '****' : formatCurrency(d.brokerNet)}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono text-fintech-muted">
                                  {hideValues ? '****' : formatCurrency(d.manualGross)}
                                </td>
                                <td
                                  className={`py-2.5 px-4 text-right font-mono font-bold ${
                                    d.hasDiscrepancy ? 'text-amber-300' : 'text-emerald-400'
                                  }`}
                                >
                                  {formatSigned(d.deltaVsNet)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 3: YEAR-END OPEN POSITIONS (BROKER LAYER) */}
          {activeTab === 'positions' && (
            <div className="bg-fintech-card border border-fintech-border rounded-2xl shadow-xl overflow-hidden">
              {activeReport.openPositions.length === 0 ? (
                <div className="p-10 text-center text-sm text-fintech-muted italic">
                  No Open Positions table was found in this broker statement.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-fintech-bg/60 border-b border-fintech-border text-[11px] uppercase tracking-wider text-fintech-muted">
                        <th className="py-3 px-4 font-semibold">Symbol</th>
                        <th className="py-3 px-4 font-semibold text-right">Shares</th>
                        <th className="py-3 px-4 font-semibold text-right">Cost Price</th>
                        <th className="py-3 px-4 font-semibold text-right">Cost Basis</th>
                        <th className="py-3 px-4 font-semibold text-right">Year-End Close</th>
                        <th className="py-3 px-4 font-semibold text-right">Year-End Value</th>
                        <th className="py-3 px-4 font-semibold text-right">Unrealized P/L</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {activeReport.openPositions.map((pos, idx) => (
                        <tr key={`${pos.symbol}-${idx}`} className="hover:bg-slate-800/35">
                          <td className="py-2.5 px-4 font-bold text-white">{pos.symbol}</td>
                          <td className="py-2.5 px-4 text-right font-mono text-slate-200">
                            {hideValues ? '****' : pos.quantity}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-fintech-muted">
                            {hideValues
                              ? '****'
                              : formatCurrency(convertValue(pos.costPrice, pos.currency))}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-slate-300">
                            {hideValues
                              ? '****'
                              : formatCurrency(convertValue(pos.costBasis, pos.currency))}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-slate-200">
                            {hideValues
                              ? '****'
                              : formatCurrency(convertValue(pos.closePrice, pos.currency))}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono font-semibold text-white">
                            {hideValues
                              ? '****'
                              : formatCurrency(convertValue(pos.marketValue, pos.currency))}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono font-bold ${
                              pos.unrealizedPL >= 0 ? 'text-fintech-profit' : 'text-fintech-loss'
                            }`}
                          >
                            {formatSigned(convertValue(pos.unrealizedPL, pos.currency))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: PARSER DIAGNOSTICS */}
          {activeTab === 'diagnostics' && (
            <div className="bg-fintech-card border border-fintech-border rounded-2xl p-6 shadow-xl space-y-4">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                Extraction Diagnostics
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                <div className="rounded-xl bg-fintech-bg p-3 border border-fintech-border">
                  <div className="text-fintech-muted">Raw Rows</div>
                  <div className="text-lg font-bold text-white">{activeReport.rawRowCount}</div>
                </div>
                <div className="rounded-xl bg-fintech-bg p-3 border border-fintech-border">
                  <div className="text-fintech-muted">Trades</div>
                  <div className="text-lg font-bold text-white">{activeReport.trades.length}</div>
                </div>
                <div className="rounded-xl bg-fintech-bg p-3 border border-fintech-border">
                  <div className="text-fintech-muted">Dividends</div>
                  <div className="text-lg font-bold text-white">{activeReport.dividends.length}</div>
                </div>
                <div className="rounded-xl bg-fintech-bg p-3 border border-fintech-border">
                  <div className="text-fintech-muted">Open Positions</div>
                  <div className="text-lg font-bold text-white">{activeReport.openPositions.length}</div>
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-fintech-muted mb-1.5">
                  Detected Sections:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeReport.sectionsDetected.map((s) => (
                    <span
                      key={s}
                      className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-slate-900 border border-fintech-border text-slate-300"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
              {activeEntry?.diagnostics?.sampleRows && activeEntry.diagnostics.sampleRows.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-fintech-muted mb-1.5">
                    Sample Extracted Rows (first 30):
                  </div>
                  <pre className="text-[11px] font-mono text-slate-300 bg-slate-950 border border-fintech-border rounded-xl p-3 overflow-x-auto max-h-72">
                    {activeEntry.diagnostics.sampleRows.join('\n')}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
