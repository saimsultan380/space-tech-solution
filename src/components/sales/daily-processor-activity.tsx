"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  getDailyProcessorNotes,
  getProcessorNoteDetail,
  type ProcessorDailyStat,
  type ProcessorNote,
} from "@/lib/queries/processor-notes";
import { Card, CardContent } from "@/components/ui/card";
import {
  FileText,
  ChevronDown,
  ChevronUp,
  Loader2,
  X,
  Clock,
  User,
  Phone,
  Building,
  FileText as NoteIcon,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Filter,
  Moon,
} from "@/components/ui/icons";
import { parseBillCheckNote } from "@/lib/bill-check-note";
import {
  addDaysToIsoDate,
  createDefaultShiftFilter,
  createShiftFilterForDate,
  formatNoteDateTimePkt,
  formatNoteTimeOnlyPkt,
  getActiveShiftDatePkt,
  getPktNowParts,
  resolveNoteWindowUtc,
  type NoteTimeFilter,
} from "@/lib/note-time-filter";

const SHOW_TIMESTAMPS_KEY = "crm_notes_show_timestamps";

interface DailyProcessorActivityProps {
  onSelectProcessor?: (processorName: string) => void;
  className?: string;
  userRole?: string;
  currentUserId?: string;
}

/* ─── Notes Detail Modal ─── */
function ProcessorNotesModal({
  processor,
  initialFilter,
  showTimestamps,
  onToggleTimestamps,
  onClose,
}: {
  processor: ProcessorDailyStat;
  initialFilter: NoteTimeFilter;
  showTimestamps: boolean;
  onToggleTimestamps: (next: boolean) => void;
  onClose: () => void;
}) {
  const [modalFilter, setModalFilter] = useState<NoteTimeFilter>(initialFilter);

  const resolvedWindow = resolveNoteWindowUtc(modalFilter);
  const queryKeyFilter = JSON.stringify(modalFilter);

  const { data: notes, isLoading } = useQuery<ProcessorNote[]>({
    queryKey: ["processor-note-detail", processor.id, queryKeyFilter],
    queryFn: () => getProcessorNoteDetail(processor.id, modalFilter),
    staleTime: 30000,
  });

  const handleBackdrop = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-5"
      onClick={handleBackdrop}
      aria-modal="true"
      role="dialog"
      aria-label={`Processing Notes by ${processor.name}`}
    >
      <div className="relative flex w-full max-w-3xl flex-col rounded-2xl border border-border bg-background shadow-2xl max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-xs">
              {processor.name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-foreground truncate">
                  {processor.name}
                </h2>
                <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-semibold text-primary capitalize">
                  {processor.role || "Processor"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5 mt-0.5">
                <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="font-medium text-foreground">
                  {resolvedWindow?.label || "All Dates (PKT)"}
                </span>
                <span>&bull;</span>
                <span>
                  {notes ? notes.length : processor.count} Note
                  {(notes ? notes.length : processor.count) !== 1 ? "s" : ""}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Time/Date Filter + Timestamp Setting Bar */}
        <div className="border-b border-border bg-muted/30 px-4 py-2.5 sm:px-6 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setModalFilter(createShiftFilterForDate(modalFilter.shiftDate))}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium border transition-colors ${
                modalFilter.mode === "shift"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              <Moon className="h-3 w-3" />
              Shift (8 PM–5 AM PKT)
            </button>
            <button
              type="button"
              onClick={() =>
                setModalFilter((prev) => ({
                  ...prev,
                  mode: "custom",
                  fromDate: prev.fromDate || prev.shiftDate,
                  toDate: prev.toDate || addDaysToIsoDate(prev.shiftDate, 1),
                }))
              }
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium border transition-colors ${
                modalFilter.mode === "custom"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              <Filter className="h-3 w-3" />
              Custom Time
            </button>
            {modalFilter.mode === "custom" && (
              <div className="flex flex-wrap items-center gap-1.5 pl-1">
                <input
                  type="date"
                  value={modalFilter.fromDate}
                  onChange={(e) =>
                    setModalFilter((prev) => ({ ...prev, fromDate: e.target.value }))
                  }
                  className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px]"
                />
                <input
                  type="time"
                  value={modalFilter.fromTime}
                  onChange={(e) =>
                    setModalFilter((prev) => ({ ...prev, fromTime: e.target.value }))
                  }
                  className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px]"
                />
                <span className="text-muted-foreground">to</span>
                <input
                  type="date"
                  value={modalFilter.toDate}
                  onChange={(e) =>
                    setModalFilter((prev) => ({ ...prev, toDate: e.target.value }))
                  }
                  className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px]"
                />
                <input
                  type="time"
                  value={modalFilter.toTime}
                  onChange={(e) =>
                    setModalFilter((prev) => ({ ...prev, toTime: e.target.value }))
                  }
                  className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px]"
                />
              </div>
            )}
          </div>

          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-[11px] font-medium text-foreground">
            <input
              type="checkbox"
              checked={showTimestamps}
              onChange={(e) => onToggleTimestamps(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-border accent-primary"
            />
            <span>Timestamps (PKT)</span>
          </label>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-4">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-16 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span className="text-sm font-medium">
                Loading bills and notes ({resolvedWindow?.label || "PKT"})…
              </span>
            </div>
          ) : !notes || notes.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-16 text-muted-foreground text-center">
              <NoteIcon className="h-10 w-10 opacity-30" />
              <p className="text-sm font-semibold text-foreground">
                No processing notes found for this time window.
              </p>
              <p className="text-xs text-muted-foreground max-w-sm">
                Window checked: {resolvedWindow?.label || "Selected filter"}
              </p>
            </div>
          ) : (
            notes.map((note, idx) => {
              const sale = note.sale;
              const hasAgentNote = Boolean(sale?.sales_notes?.trim());
              const hasProcessorNote = Boolean(note.content?.trim());

              return (
                <div
                  key={note.id}
                  className="rounded-xl border border-border/80 bg-card p-4 shadow-xs space-y-3.5 hover:border-primary/40 transition-colors"
                >
                  {/* Top Bar: Note sequence + PKT Timestamp + Sale link */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">
                        <NoteIcon className="h-3 w-3" />
                        Bill #{idx + 1}
                      </span>
                      {showTimestamps && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground">
                          <Clock className="h-3 w-3 text-primary" />
                          {formatNoteDateTimePkt(note.created_at, true)}
                        </span>
                      )}
                    </div>

                    {note.sale_id && (
                      <Link
                        href={`/dashboard/sales/${note.sale_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline hover:text-primary/80"
                      >
                        <span>View Full Sale</span>
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                  </div>

                  {/* Bill / Customer Info Strip */}
                  {sale ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 rounded-lg bg-muted/40 p-2.5 text-xs border border-border/40">
                      <div>
                        <span className="text-[10px] uppercase font-semibold text-muted-foreground block">
                          Customer
                        </span>
                        <p className="font-semibold text-foreground truncate">
                          {sale.customer_name || "—"}
                        </p>
                        {sale.customer_phone && (
                          <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                            <Phone className="h-2.5 w-2.5" />
                            {sale.customer_phone}
                          </p>
                        )}
                      </div>

                      <div>
                        <span className="text-[10px] uppercase font-semibold text-muted-foreground block">
                          Company / Bill #
                        </span>
                        <p className="font-semibold text-foreground truncate flex items-center gap-1">
                          <Building className="h-3 w-3 text-muted-foreground shrink-0" />
                          {sale.company_name || "—"}
                        </p>
                        {sale.utility_company_service_number && (
                          <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                            Acc: {sale.utility_company_service_number}
                          </p>
                        )}
                      </div>

                      <div>
                        <span className="text-[10px] uppercase font-semibold text-muted-foreground block">
                          Amount
                        </span>
                        <p className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                          ${(sale.amount ?? 0).toFixed(2)}
                        </p>
                        {sale.charged_amount != null && sale.charged_amount !== sale.amount && (
                          <p className="text-[10px] text-muted-foreground">
                            Charged: ${sale.charged_amount.toFixed(2)}
                          </p>
                        )}
                      </div>

                      <div>
                        <span className="text-[10px] uppercase font-semibold text-muted-foreground block">
                          Sales Agent
                        </span>
                        <p className="font-medium text-foreground truncate flex items-center gap-1">
                          <User className="h-3 w-3 text-muted-foreground shrink-0" />
                          {sale.agent_name || "—"}
                        </p>
                        {sale.sale_type && (
                          <span className="inline-block mt-0.5 rounded bg-foreground/5 px-1.5 py-0.2 text-[10px] font-medium text-muted-foreground capitalize">
                            {sale.sale_type}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : null}

                  {/* Notes Comparison (Agent vs Processor) */}
                  {(() => {
                    const parsedAgent = parseBillCheckNote(sale?.sales_notes || "");
                    const parsedProc = parseBillCheckNote(note.content || "");

                    return (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        {/* Agent End Note */}
                        <div className="rounded-lg border border-sky-500/20 bg-sky-500/[0.04] p-3 flex flex-col justify-between">
                          <div>
                            <div className="flex items-center justify-between gap-1 mb-2">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400 flex items-center gap-1">
                                <User className="h-3 w-3" />
                                Agent Note (Sales End)
                              </span>
                              {parsedAgent.isStructured && (
                                <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-700 dark:text-sky-300">
                                  Verified Check
                                </span>
                              )}
                            </div>

                            {hasAgentNote ? (
                              parsedAgent.isStructured ? (
                                <div className="space-y-2 text-xs">
                                  <div className="grid grid-cols-2 gap-2">
                                    <div className="rounded border border-sky-500/20 bg-background/80 p-2">
                                      <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                                        Due Amount
                                      </span>
                                      <span className="text-sm font-bold text-foreground">
                                        {parsedAgent.dueAmount}
                                      </span>
                                    </div>
                                    <div className="rounded border border-sky-500/20 bg-background/80 p-2">
                                      <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                                        Last Payment
                                      </span>
                                      <span className="text-sm font-bold text-foreground">
                                        {parsedAgent.lastPayment}
                                      </span>
                                    </div>
                                  </div>
                                  <div>
                                    {parsedAgent.isReversed ? (
                                      <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                                        <AlertTriangle className="h-3 w-3" />
                                        ⚠️ Payment Reversed / Alert
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                        <CheckCircle2 className="h-3 w-3" />
                                        Normal (Not Reversed)
                                      </span>
                                    )}
                                  </div>
                                  {parsedAgent.confirmationNumber && (
                                    <p className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                                      Confirmation #:{" "}
                                      <span className="font-mono">
                                        {parsedAgent.confirmationNumber}
                                      </span>
                                    </p>
                                  )}
                                  {parsedAgent.remarks && (
                                    <p className="text-xs text-foreground/80 italic pt-1 border-t border-sky-500/15">
                                      &ldquo;{parsedAgent.remarks}&rdquo;
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <p className="text-xs text-foreground/90 whitespace-pre-wrap break-words leading-relaxed">
                                  {sale?.sales_notes}
                                </p>
                              )
                            ) : (
                              <p className="text-xs italic text-muted-foreground">
                                No agent notes on this bill.
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Processor End Note */}
                        <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.05] p-3 flex flex-col justify-between">
                          <div>
                            <div className="flex items-center justify-between gap-1 mb-2">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                                <CheckCircle2 className="h-3 w-3" />
                                Processor Note
                              </span>
                              <div className="flex items-center gap-1.5">
                                {showTimestamps && (
                                  <span className="rounded bg-background/80 border border-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-muted-foreground">
                                    {formatNoteTimeOnlyPkt(note.created_at)} PKT
                                  </span>
                                )}
                                {parsedProc.isStructured ? (
                                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                                    Verified Check
                                  </span>
                                ) : (
                                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:text-amber-300">
                                    Note
                                  </span>
                                )}
                              </div>
                            </div>

                            {hasProcessorNote ? (
                              parsedProc.isStructured ? (
                                <div className="space-y-2 text-xs">
                                  <div className="grid grid-cols-2 gap-2">
                                    <div className="rounded border border-emerald-500/25 bg-background/80 p-2">
                                      <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                                        Due Amount
                                      </span>
                                      <span className="text-sm font-bold text-foreground">
                                        {parsedProc.dueAmount}
                                      </span>
                                    </div>
                                    <div className="rounded border border-emerald-500/25 bg-background/80 p-2">
                                      <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                                        Last Payment
                                      </span>
                                      <span className="text-sm font-bold text-foreground">
                                        {parsedProc.lastPayment}
                                      </span>
                                    </div>
                                  </div>
                                  <div>
                                    {parsedProc.isReversed ? (
                                      <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                                        <AlertTriangle className="h-3 w-3" />
                                        ⚠️ Payment Reversed / Alert
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                        <CheckCircle2 className="h-3 w-3" />
                                        Normal (Not Reversed)
                                      </span>
                                    )}
                                  </div>
                                  {parsedProc.confirmationNumber && (
                                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                      Confirmation #:{" "}
                                      <span className="font-mono">
                                        {parsedProc.confirmationNumber}
                                      </span>
                                    </p>
                                  )}
                                  {parsedProc.remarks && (
                                    <p className="text-xs text-foreground/80 italic pt-1 border-t border-emerald-500/20">
                                      &ldquo;{parsedProc.remarks}&rdquo;
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <p className="text-xs text-foreground/90 whitespace-pre-wrap break-words leading-relaxed font-medium">
                                  {note.content}
                                </p>
                              )
                            ) : (
                              <p className="text-xs italic text-muted-foreground">
                                No processor note recorded.
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="border-t border-border px-4 py-3 sm:px-6 sm:py-3.5 flex items-center justify-between gap-2 bg-muted/20">
          <span className="text-xs text-muted-foreground">
            {notes
              ? `${notes.length} bill note${notes.length !== 1 ? "s" : ""} · ${resolvedWindow?.label || "PKT"}`
              : ""}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg bg-foreground text-background px-4 py-2 text-xs font-semibold hover:bg-foreground/90 transition-colors shadow-xs"
          >
            <X className="h-3.5 w-3.5" />
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Main Widget ─── */
export function DailyProcessorActivity({
  onSelectProcessor,
  className,
  userRole,
  currentUserId,
}: DailyProcessorActivityProps) {
  const [filter, setFilter] = useState<NoteTimeFilter>(() => createDefaultShiftFilter());
  const [showFilterSettings, setShowFilterSettings] = useState(false);
  const [showTimestamps, setShowTimestamps] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [openProcessor, setOpenProcessor] = useState<ProcessorDailyStat | null>(null);
  const [pktNowLabel, setPktNowLabel] = useState(() => getPktNowParts().formattedTime);
  const isSuperAdmin = userRole === "super_admin";

  // Load persisted timestamp setting and keep live PKT clock fresh
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SHOW_TIMESTAMPS_KEY);
      if (saved === "false") setShowTimestamps(false);
    } catch {
      // ignore storage errors
    }
    const timer = window.setInterval(() => {
      setPktNowLabel(getPktNowParts().formattedTime);
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const handleToggleTimestamps = (next: boolean) => {
    setShowTimestamps(next);
    try {
      window.localStorage.setItem(SHOW_TIMESTAMPS_KEY, String(next));
    } catch {
      // ignore storage errors
    }
  };

  const queryFilterKey = JSON.stringify(filter);
  const { data, isLoading } = useQuery({
    queryKey: ["daily-processor-notes", queryFilterKey],
    queryFn: () => getDailyProcessorNotes(filter),
    staleTime: 30000,
    refetchInterval: 30000,
  });

  // Non-admins only see their own row
  const visibleProcessors = data
    ? isSuperAdmin || !currentUserId
      ? data.processors
      : data.processors.filter((p) => p.id === currentUserId)
    : [];

  const myNoteCount = visibleProcessors.reduce((acc, p) => acc + p.count, 0);

  const activeShiftDate = getActiveShiftDatePkt();
  const prevShiftDate = addDaysToIsoDate(activeShiftDate, -1);
  const isCurrentShift = filter.mode === "shift" && filter.shiftDate === activeShiftDate;
  const isPrevShift = filter.mode === "shift" && filter.shiftDate === prevShiftDate;
  const resolvedWindow = resolveNoteWindowUtc(filter);

  return (
    <>
      <Card
        className={`border-border/70 bg-gradient-to-br from-card via-card to-muted/20 shadow-sm ${className || ""}`}
      >
        <CardContent className="p-3.5 sm:p-4">
          {/* Header row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileText className="h-4 w-4" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    {isSuperAdmin ? "Shift Processor Activity" : "My Shift Activity"}
                  </h3>
                  <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                    {isLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      `${myNoteCount} Bills Noted`
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-background/80 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                    <Clock className="h-2.5 w-2.5 text-primary" />
                    {resolvedWindow?.label || "All Dates (PKT)"}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {isSuperAdmin
                    ? "Shift hours 8:00 PM – 5:00 AM PKT · Click a processor to view timestamped notes"
                    : "Your bill verifications for the active 8:00 PM – 5:00 AM PKT shift"}
                </p>
              </div>
            </div>

            {/* Shift Date Selector, Time Filter Settings & Toggle */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="hidden sm:inline-flex items-center gap-1 rounded-md border border-border/70 bg-background/80 px-2 py-1 text-[11px] font-medium text-muted-foreground"
                title="Current Pakistan Standard Time"
              >
                <Clock className="h-3 w-3 text-primary" />
                {pktNowLabel} PKT
              </span>

              <div className="inline-flex items-center rounded-md border border-border bg-background p-0.5 text-xs">
                <button
                  type="button"
                  className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                    isCurrentShift
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  onClick={() => setFilter(createShiftFilterForDate(getActiveShiftDatePkt()))}
                  title="Current Shift (8:00 PM – 5:00 AM PKT)"
                >
                  Current Shift
                </button>
                <button
                  type="button"
                  className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                    isPrevShift
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  onClick={() =>
                    setFilter(
                      createShiftFilterForDate(addDaysToIsoDate(getActiveShiftDatePkt(), -1)),
                    )
                  }
                  title="Previous Shift (8:00 PM – 5:00 AM PKT)"
                >
                  Prev Shift
                </button>
                <input
                  type="date"
                  value={filter.shiftDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      const nextDate = e.target.value;
                      setFilter((prev) =>
                        prev.mode === "full_day"
                          ? { ...prev, shiftDate: nextDate }
                          : createShiftFilterForDate(nextDate),
                      );
                    }
                  }}
                  className="rounded bg-transparent px-1.5 py-0.5 text-xs text-foreground focus:outline-hidden"
                  title="Select shift start date (PKT)"
                />
              </div>

              <button
                type="button"
                className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                  showFilterSettings || filter.mode === "custom" || filter.mode === "full_day"
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
                title="Notes Time/Date Filter & Timestamp Settings"
                onClick={() => setShowFilterSettings(!showFilterSettings)}
              >
                <Filter className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Time Filter</span>
              </button>

              <button
                type="button"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                title={collapsed ? "Expand" : "Collapse"}
                onClick={() => setCollapsed(!collapsed)}
              >
                {collapsed ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronUp className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {/* Expandable Time/Date Filter & Timestamp Setting Panel */}
          {showFilterSettings && !collapsed && (
            <div className="mt-3 rounded-lg border border-border/80 bg-background/80 p-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-muted-foreground mr-1">
                    Mode (PKT):
                  </span>
                  <button
                    type="button"
                    onClick={() => setFilter(createShiftFilterForDate(filter.shiftDate))}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium border transition-colors ${
                      filter.mode === "shift"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Shift (8:00 PM – 5:00 AM)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFilter((prev) => ({
                        ...prev,
                        mode: "custom",
                        fromDate: prev.fromDate || prev.shiftDate,
                        toDate: prev.toDate || addDaysToIsoDate(prev.shiftDate, 1),
                      }))
                    }
                    className={`rounded px-2.5 py-1 text-[11px] font-medium border transition-colors ${
                      filter.mode === "custom"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Custom Date & Time
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFilter((prev) => ({
                        ...prev,
                        mode: "full_day",
                      }))
                    }
                    className={`rounded px-2.5 py-1 text-[11px] font-medium border transition-colors ${
                      filter.mode === "full_day"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Full Calendar Day (24h)
                  </button>
                </div>

                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-[11px] font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={showTimestamps}
                    onChange={(e) => handleToggleTimestamps(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-border accent-primary"
                  />
                  <span>Show PKT timestamps on notes</span>
                </label>
              </div>

              {filter.mode === "custom" && (
                <div className="flex flex-wrap items-end gap-2 pt-2 border-t border-border/50">
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-muted-foreground mb-1">
                      From Date (PKT)
                    </label>
                    <input
                      type="date"
                      value={filter.fromDate}
                      onChange={(e) =>
                        setFilter((prev) => ({ ...prev, fromDate: e.target.value }))
                      }
                      className="h-7 rounded border border-border bg-background px-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-muted-foreground mb-1">
                      From Time (PKT)
                    </label>
                    <input
                      type="time"
                      value={filter.fromTime}
                      onChange={(e) =>
                        setFilter((prev) => ({ ...prev, fromTime: e.target.value }))
                      }
                      className="h-7 rounded border border-border bg-background px-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-muted-foreground mb-1">
                      To Date (PKT)
                    </label>
                    <input
                      type="date"
                      value={filter.toDate}
                      onChange={(e) =>
                        setFilter((prev) => ({ ...prev, toDate: e.target.value }))
                      }
                      className="h-7 rounded border border-border bg-background px-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold uppercase text-muted-foreground mb-1">
                      To Time (PKT)
                    </label>
                    <input
                      type="time"
                      value={filter.toTime}
                      onChange={(e) =>
                        setFilter((prev) => ({ ...prev, toTime: e.target.value }))
                      }
                      className="h-7 rounded border border-border bg-background px-2 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setFilter(createDefaultShiftFilter())}
                    className="h-7 rounded border border-border px-2.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    Reset to Shift (8PM–5AM)
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Processor Cards */}
          {!collapsed && (
            <div className="mt-3">
              {isLoading ? (
                <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                  <span>Loading shift processor activity…</span>
                </div>
              ) : !data || visibleProcessors.length === 0 ? (
                <p className="py-2 text-xs text-muted-foreground">
                  {isSuperAdmin
                    ? `No processing notes recorded for ${resolvedWindow?.label || filter.shiftDate}.`
                    : `No notes recorded by you for ${resolvedWindow?.label || filter.shiftDate}.`}
                </p>
              ) : (
                <div
                  className={`grid gap-2 ${
                    isSuperAdmin
                      ? "sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
                      : "sm:grid-cols-1"
                  }`}
                >
                  {visibleProcessors.map((proc) => {
                    const hasActivity = proc.count > 0;
                    return (
                      <button
                        key={proc.id}
                        type="button"
                        disabled={!hasActivity}
                        onClick={() => {
                          if (hasActivity) setOpenProcessor(proc);
                          if (onSelectProcessor) onSelectProcessor(proc.name);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border p-2.5 text-left transition-all ${
                          hasActivity
                            ? "border-primary/25 bg-primary/5 hover:border-primary/50 hover:bg-primary/10 hover:shadow-sm cursor-pointer"
                            : "border-border/50 bg-background/50 opacity-60 cursor-not-allowed"
                        }`}
                        title={
                          hasActivity
                            ? `Click to view ${proc.count} notes by ${proc.name}`
                            : "No notes in selected shift window"
                        }
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                              hasActivity
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {proc.name.charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-foreground">
                              {proc.name}
                            </p>
                            <p className="text-[10px] text-muted-foreground capitalize">
                              {proc.role || "Processor"}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold ${
                              hasActivity
                                ? "bg-primary/15 text-primary"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {proc.count}
                          </span>
                          <p className="text-[9px] text-muted-foreground uppercase">notes</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Notes Detail Modal */}
      {openProcessor && (
        <ProcessorNotesModal
          processor={openProcessor}
          initialFilter={filter}
          showTimestamps={showTimestamps}
          onToggleTimestamps={handleToggleTimestamps}
          onClose={() => setOpenProcessor(null)}
        />
      )}
    </>
  );
}
