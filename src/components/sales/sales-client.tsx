"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, Spinner } from "@/components/ui/loading";
import { Pagination } from "@/components/ui/pagination";

import { formatCurrency, formatDate } from "@/lib/utils";
import {
  addDaysToIsoDate,
  createDefaultShiftFilter,
  formatNoteDateTimePkt,
  getActiveShiftDatePkt,
  isIsoInNoteWindow,
  type NoteTimeFilter,
} from "@/lib/note-time-filter";
import { useCurrency } from "@/components/providers/currency-provider";
import { BILL_PAYMENT_STATUSES, SALE_TYPES, SALE_SUBTYPE_FILTERS } from "@/lib/constants";
import { ChargeStatusPill } from "@/components/sales/charge-progress";
import { parsePageSize } from "@/lib/page-size";
import {
  deleteSale,
  getVisibleSalesRawData,
  updateSaleBillPaymentStatus,
} from "@/lib/actions/sales";
import { createNote, deleteNote, getNotes, updateNote } from "@/lib/actions/notes";
import { createSaleAttachment } from "@/lib/actions/sale-attachments";
import { createClient as createSupabaseClient } from "@/lib/supabase/client";
import {
  formatBillCheckNote,
  parseBillCheckNote,
  isGenericNoteBanned,
} from "@/lib/bill-check-note";
import type { Note, UserRole, Sale } from "@/lib/types";
import {
  Plus,
  Search,
  Eye,
  Pencil,
  Trash2,
  Database,
  Wallet,
  Target,
  Zap,
  Shield,
  ChevronDown,
  FileText,
  Loader2,
  AlertTriangle,
  Paperclip,
  ImageIcon,
  Upload,
  Filter,
  Clock,
} from "@/components/ui/icons";
import { sanitizeRichText } from "@/lib/rich-text";
import {
  DropdownRangeDatePicker,
  toDateRangeFromFilters,
  toFilterDates,
} from "@/components/ui/dropdown-range-date-picker";
import Link from "next/link";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { useDebouncedUrlSearchInput } from "@/hooks/use-debounced-url-search-input";
import { getSales } from "@/lib/queries/sales";
import { getSalesAgentOptions } from "@/lib/queries/users";
import { SalesExportDropdown } from "./sales-export-dropdown";
import { DailyProcessorActivity } from "./daily-processor-activity";

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

function isPhoneNumber(value: string, phone: string): boolean {
  const compact = value.replace(/[\s().+-]/g, "");
  if (!/^\d{7,}$/.test(compact)) return false;
  const phoneDigits = digitsOnly(phone);
  return !phoneDigits || compact === phoneDigits || phoneDigits.endsWith(compact) || compact.endsWith(phoneDigits);
}

function customerDisplayName(sale: Sale): string {
  const phone = sale.customer_phone || "";
  const candidates = [
    sale.customer_name,
    sale.account_holder_name,
    sale.policy_holder_name,
  ];
  for (const candidate of candidates) {
    const value = candidate?.trim() || "";
    if (!value || isPhoneNumber(value, phone)) continue;
    return value;
  }
  return "";
}

function customerDisplayPhone(sale: Sale): string {
  return sale.customer_phone?.trim() || "";
}

function companyDisplayNumber(sale: Sale): string {
  const phone = sale.customer_phone || "";
  const candidates = [
    sale.utility_company_service_number,
    sale.customer?.account_no,
  ];
  for (const candidate of candidates) {
    const value = candidate?.trim() || "";
    if (!value || isPhoneNumber(value, phone)) continue;
    return value;
  }
  return "";
}

function formatNoteTime(date: string): string {
  return formatNoteDateTimePkt(date, true);
}

const SHOW_TIMESTAMPS_KEY = "crm_notes_show_timestamps";

function SalesRawDataPopover({ sale }: { sale: Sale }) {
  const queryClient = useQueryClient();
  const [rawHtml, setRawHtml] = useState("");
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [draft, setDraft] = useState("");
  const [dueAmount, setDueAmount] = useState("");
  const [lastPayment, setLastPayment] = useState("");
  const [isReversed, setIsReversed] = useState(false);
  const [confirmationNumber, setConfirmationNumber] = useState("");
  const [isStructuredMode, setIsStructuredMode] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [billPaymentStatus, setBillPaymentStatus] = useState(
    sale.bill_payment_status ?? "",
  );
  const [savingStatus, setSavingStatus] = useState(false);

  // Attachment / screenshot upload state
  const [attachments, setAttachments] = useState<{ name: string; url: string }[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const attachInputRef = useRef<HTMLInputElement>(null);

  // Notes time filter & timestamp setting
  const [showNoteFilter, setShowNoteFilter] = useState(true);
  const [showTimestamps, setShowTimestamps] = useState(true);
  const [noteTimeFilter, setNoteTimeFilter] = useState<NoteTimeFilter>(() => ({
    ...createDefaultShiftFilter(),
    mode: "all",
  }));

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SHOW_TIMESTAMPS_KEY);
      if (saved === "false") setShowTimestamps(false);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleToggleTimestamps = (next: boolean) => {
    setShowTimestamps(next);
    try {
      window.localStorage.setItem(SHOW_TIMESTAMPS_KEY, String(next));
    } catch {
      // ignore storage errors
    }
  };

  const visibleNotes =
    noteTimeFilter.mode === "all"
      ? notes
      : notes.filter((n) => isIsoInNoteWindow(n.created_at, noteTimeFilter));

  useEffect(() => {
    setBillPaymentStatus(sale.bill_payment_status ?? "");
  }, [sale.bill_payment_status, sale.id]);

  const loadNotes = async () => {
    setLoadingNotes(true);
    setError("");
    try {
      const [raw, rows] = await Promise.all([
        getVisibleSalesRawData(sale.id),
        getNotes({ sale_id: sale.id, type: "processing" }),
      ]);
      setRawHtml(sanitizeRichText(raw));
      setNotes(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load processing notes");
    } finally {
      setLoadingNotes(false);
    }
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      void loadNotes();
    } else {
      setEditingId(null);
      setDraft("");
      setDueAmount("");
      setLastPayment("");
      setIsReversed(false);
      setConfirmationNumber("");
      setError("");
    }
  };

  const handleBillPaymentStatusChange = async (value: string) => {
    const previous = billPaymentStatus;
    setBillPaymentStatus(value);
    setSavingStatus(true);
    setError("");
    try {
      await updateSaleBillPaymentStatus(sale.id, value || null);
      await queryClient.invalidateQueries({ queryKey: ["sales"] });
    } catch (e) {
      setBillPaymentStatus(previous);
      setError(e instanceof Error ? e.message : "Could not update bill payment status");
    } finally {
      setSavingStatus(false);
    }
  };

  const stampDraft = () => {
    const stamp = `[${formatNoteTime(new Date().toISOString())}]`;
    setDraft((current) => (current.trim() ? `${current.trim()} ${stamp}` : stamp));
  };

  const handleAdd = async () => {
    let content = "";
    if (isStructuredMode) {
      if (!dueAmount.trim() || !lastPayment.trim()) {
        setError("Both Due Amount and Last Payment are required to verify the bill.");
        return;
      }
      if (isReversed && !confirmationNumber.trim()) {
        setError("Please enter the Reverse Paid Confirmation Number.");
        return;
      }
      content = formatBillCheckNote({
        dueAmount,
        lastPayment,
        isReversed,
        confirmationNumber,
      });
    } else {
      content = draft.trim();
      if (!content) return;
      if (isGenericNoteBanned(content)) {
        setError("Generic notes like 'checked' or 'paid' are not allowed. Please enter the actual Due Amount and Last Payment.");
        return;
      }
    }

    if (!content || saving) return;
    setSaving(true);
    setError("");
    try {
      await createNote({
        content,
        sale_id: sale.id,
        type: "processing",
      });
      setDraft("");
      setDueAmount("");
      setLastPayment("");
      setIsReversed(false);
      setConfirmationNumber("");
      await loadNotes();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the note");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (noteId: string) => {
    const content = editDraft.trim();
    if (!content || saving) return;
    setSaving(true);
    setError("");
    try {
      await updateNote(noteId, content);
      setEditingId(null);
      await loadNotes();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the note");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    if (!confirm("Delete this processing note?")) return;
    setSaving(true);
    setError("");
    try {
      await deleteNote(noteId);
      if (editingId === noteId) setEditingId(null);
      await loadNotes();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the note");
    } finally {
      setSaving(false);
    }
  };

  const uploadImageFile = useCallback(
    async (file: File) => {
      setUploadingAttachment(true);
      setError("");
      try {
        const supabase = createSupabaseClient();
        const safeName = file.name.replace(/[^\w.\-()]/g, "_");
        const path = `sales/${sale.id}/${Date.now()}-${safeName}`;
        const { error: uploadError } = await supabase.storage
          .from("avatars")
          .upload(path, file, { upsert: false, cacheControl: "3600" });
        if (uploadError) throw new Error(uploadError.message);
        const { data } = supabase.storage.from("avatars").getPublicUrl(path);
        await createSaleAttachment({
          sale_id: sale.id,
          file_name: file.name,
          file_path: path,
          file_url: data.publicUrl,
          mime_type: file.type || "image/png",
          size_bytes: file.size || 0,
        });
        setAttachments((prev) => [{ name: file.name, url: data.publicUrl }, ...prev]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Upload failed");
      } finally {
        setUploadingAttachment(false);
      }
    },
    [sale.id],
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
      const items = Array.from(e.clipboardData.items);
      const imageItem = items.find((item) => item.type.startsWith("image/"));
      if (!imageItem) return;
      e.preventDefault();
      const file = imageItem.getAsFile();
      if (!file) return;
      const namedFile = new File([file], `paste-${Date.now()}.png`, { type: file.type });
      void uploadImageFile(namedFile);
    },
    [uploadImageFile],
  );

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex h-8 min-w-[80px] items-center justify-between gap-1 rounded-md border border-border px-2.5 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
          title="View sales raw data"
        >
          <FileText className="h-3.5 w-3.5 shrink-0" />
          <span>Raw data</span>
          <ChevronDown className="h-3 w-3 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[26rem] p-0 shadow-2xl">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-semibold text-foreground">Sales raw data</p>
        </div>
        <div className="max-h-52 overflow-y-auto px-4 py-3">
          {loadingNotes && !rawHtml ? (
            <p className="text-sm text-muted-foreground">Loading raw data…</p>
          ) : rawHtml.trim() ? (
            <div
              className="space-y-2 text-sm leading-relaxed text-foreground [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
              dangerouslySetInnerHTML={{ __html: rawHtml }}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No sales raw data yet.</p>
          )}
        </div>

        <div className="border-t border-border bg-muted/20 px-4 py-3">
          <Select
            id={`bill_payment_status_${sale.id}`}
            label="Bill payment status"
            placeholder="Select status"
            options={BILL_PAYMENT_STATUSES.map((opt) => ({
              value: opt.value,
              label: opt.label,
            }))}
            value={billPaymentStatus}
            onChange={(e) => void handleBillPaymentStatusChange(e.target.value)}
            disabled={savingStatus}
            className="h-9 text-xs sm:h-9 sm:text-xs"
          />
          {savingStatus ? (
            <p className="mt-1.5 text-[11px] text-muted-foreground">Saving status…</p>
          ) : null}

          <div className="mt-3 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-foreground">Processing Notes</p>
            <div className="flex items-center gap-2">
              {notes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowNoteFilter(!showNoteFilter)}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium border transition-colors ${
                    showNoteFilter || noteTimeFilter.mode !== "all"
                      ? "border-primary/50 bg-primary/10 text-primary"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                  title="Filter notes by PKT shift/time & toggle timestamps"
                >
                  <Filter className="h-2.5 w-2.5" />
                  <span>Filter</span>
                </button>
              )}
              <span className="text-[10px] text-muted-foreground font-medium">
                {visibleNotes.length} note{visibleNotes.length !== 1 ? "s" : ""}
              </span>
            </div>
          </div>

          {showNoteFilter && (
            <div className="mt-2 rounded-md border border-border bg-background p-2 space-y-1.5 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setNoteTimeFilter((prev) => ({ ...prev, mode: "all" }))}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium border ${
                      noteTimeFilter.mode === "all"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-muted/40 text-muted-foreground"
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteTimeFilter(createDefaultShiftFilter())}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium border ${
                      noteTimeFilter.mode === "shift"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-muted/40 text-muted-foreground"
                    }`}
                  >
                    Shift 8PM–5AM
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setNoteTimeFilter((prev) => ({
                        ...prev,
                        mode: "custom",
                        fromDate: prev.fromDate || getActiveShiftDatePkt(),
                        toDate: prev.toDate || addDaysToIsoDate(getActiveShiftDatePkt(), 1),
                      }))
                    }
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium border ${
                      noteTimeFilter.mode === "custom"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-muted/40 text-muted-foreground"
                    }`}
                  >
                    Custom Time
                  </button>
                </div>
                <label className="inline-flex items-center gap-1 cursor-pointer select-none text-[10px] font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={showTimestamps}
                    onChange={(e) => handleToggleTimestamps(e.target.checked)}
                    className="h-3 w-3 rounded border-border accent-primary"
                  />
                  <span>Timestamps (PKT)</span>
                </label>
              </div>
              {noteTimeFilter.mode === "custom" && (
                <div className="grid grid-cols-2 gap-1 pt-1 border-t border-border/50">
                  <input
                    type="date"
                    value={noteTimeFilter.fromDate}
                    onChange={(e) => setNoteTimeFilter((prev) => ({ ...prev, fromDate: e.target.value }))}
                    className="rounded border border-border bg-background px-1 py-0.5 text-[10px]"
                  />
                  <input
                    type="time"
                    value={noteTimeFilter.fromTime}
                    onChange={(e) => setNoteTimeFilter((prev) => ({ ...prev, fromTime: e.target.value }))}
                    className="rounded border border-border bg-background px-1 py-0.5 text-[10px]"
                  />
                  <input
                    type="date"
                    value={noteTimeFilter.toDate}
                    onChange={(e) => setNoteTimeFilter((prev) => ({ ...prev, toDate: e.target.value }))}
                    className="rounded border border-border bg-background px-1 py-0.5 text-[10px]"
                  />
                  <input
                    type="time"
                    value={noteTimeFilter.toTime}
                    onChange={(e) => setNoteTimeFilter((prev) => ({ ...prev, toTime: e.target.value }))}
                    className="rounded border border-border bg-background px-1 py-0.5 text-[10px]"
                  />
                </div>
              )}
            </div>
          )}

          <div className="mt-2 max-h-40 space-y-2 overflow-y-auto">
            {loadingNotes && notes.length === 0 ? (
              <p className="text-xs text-muted-foreground">Loading notes…</p>
            ) : visibleNotes.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">
                {notes.length === 0 ? "No processing notes yet." : "No notes in selected shift/time."}
              </p>
            ) : (
              visibleNotes.map((note) => {
                const parsed = parseBillCheckNote(note.content);
                return (
                  <div key={note.id} className="rounded-md border border-border bg-background px-2.5 py-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 text-[11px] text-muted-foreground">
                        <span className="font-medium text-foreground">
                          {note.user?.full_name || "Staff"}
                        </span>
                        {showTimestamps && (
                          <>
                            {" · "}
                            <span className="inline-flex items-center gap-0.5">
                              <Clock className="inline h-2.5 w-2.5 text-primary" />
                              {formatNoteTime(note.created_at)}
                            </span>
                          </>
                        )}
                      </p>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-primary"
                          title="Edit note"
                          onClick={() => {
                            setEditingId(note.id);
                            setEditDraft(note.content);
                          }}
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-destructive"
                          title="Delete note"
                          disabled={saving}
                          onClick={() => void handleDelete(note.id)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    {editingId === note.id ? (
                      <div className="mt-2 space-y-2">
                        <Textarea
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                          className="min-h-[64px] text-xs"
                          disabled={saving}
                        />
                        <div className="flex justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs"
                            onClick={() => setEditingId(null)}
                            disabled={saving}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => void handleUpdate(note.id)}
                            disabled={saving || !editDraft.trim()}
                          >
                            Save
                          </Button>
                        </div>
                      </div>
                    ) : parsed.isStructured ? (
                      <div className="mt-1.5 space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5 font-medium">
                          <span className="inline-flex items-center rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                            Due: {parsed.dueAmount}
                          </span>
                          <span className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground">
                            Last: {parsed.lastPayment}
                          </span>
                          {parsed.isReversed ? (
                            <span className="inline-flex items-center gap-0.5 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                              ⚠️ Reversed
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                              Normal
                            </span>
                          )}
                        </div>
                        {parsed.confirmationNumber && (
                          <p className="text-[11px] font-semibold text-primary pl-0.5">
                            Conf #: {parsed.confirmationNumber}
                          </p>
                        )}
                        {parsed.remarks && (
                          <p className="text-[11px] text-muted-foreground italic pl-0.5">
                            {parsed.remarks}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-foreground">
                        {note.content}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
            <p className="text-xs font-semibold text-foreground">Add Verification Check</p>
          </div>

          {/* Structured bill check form — always locked, no free-text bypass */}
          <div
            className="mt-2 space-y-2 rounded-lg border border-border/80 bg-background/60 p-2.5 text-xs"
            onPaste={handlePaste}
          >
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Due Amount ($) *
                </label>
                <input
                  type="text"
                  value={dueAmount}
                  onChange={(e) => setDueAmount(e.target.value)}
                  placeholder="e.g. 150.00"
                  className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-hidden"
                  disabled={saving}
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Last Payment *
                </label>
                <input
                  type="text"
                  value={lastPayment}
                  onChange={(e) => setLastPayment(e.target.value)}
                  placeholder="e.g. 120.00 or date"
                  className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-hidden"
                  disabled={saving}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
              <span className="text-[11px] font-medium text-foreground">
                Payment Reversed / Alert?
              </span>
              <button
                type="button"
                onClick={() => setIsReversed(!isReversed)}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  isReversed
                    ? "bg-rose-500 text-white shadow-xs"
                    : "border border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                }`}
              >
                {isReversed ? "⚠️ Alert: Reversed" : "Off (Normal)"}
              </button>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                {isReversed ? "Reverse Paid Confirmation # *" : "Confirmation # (If Bill Paid Online)"}
              </label>
              <input
                type="text"
                value={confirmationNumber}
                onChange={(e) => setConfirmationNumber(e.target.value)}
                placeholder={isReversed ? "Enter reverse confirmation # (required)" : "e.g. Guest pay confirmation #"}
                className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-hidden"
                disabled={saving}
              />
            </div>

            {/* Bill Screenshot Upload (file + Ctrl+V paste) - Optional */}
            <div className="border-t border-border/40 pt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  <Paperclip className="h-3 w-3" />
                  Bill Screenshot (Optional)
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-muted-foreground">Ctrl+V to paste</span>
                  <input
                    ref={attachInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void uploadImageFile(file);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => attachInputRef.current?.click()}
                    disabled={uploadingAttachment}
                    className="inline-flex items-center gap-1 rounded border border-border bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                  >
                    {uploadingAttachment ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Upload className="h-3 w-3" />
                    )}
                    Upload
                  </button>
                </div>
              </div>
              {/* Uploaded previews */}
              {attachments.length > 0 && (
                <div className="mt-1.5 space-y-1">
                  {attachments.map((a, i) => (
                    <a
                      key={i}
                      href={a.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-[11px] text-primary hover:underline truncate"
                    >
                      <ImageIcon className="h-3 w-3 shrink-0" />
                      <span className="truncate">{a.name}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end pt-1">
              <Button
                type="button"
                size="sm"
                className="h-7 gap-1 px-3 text-xs"
                onClick={() => void handleAdd()}
                disabled={saving || !dueAmount.trim() || !lastPayment.trim()}
              >
                {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                Save Bill Check
              </Button>
            </div>
          </div>
          {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

interface SalesClientProps {
  userRole: UserRole;
  userId: string;
}

export function SalesClient({ userRole, userId }: SalesClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { currency } = useCurrency();

  const [saleToDelete, setSaleToDelete] = useState<{
    id: string;
    label: string;
  } | null>(null);

  const page = Number(searchParams.get("page")) || 1;
  const pageSize = parsePageSize(searchParams.get("pageSize"));
  const typeFilter = searchParams.get("type") || "all";
  const subtypeFilter = searchParams.get("subtype") || "all";
  const agentFilterParam = searchParams.get("agent_id") || "all";
  const agentFilter = userRole === "sales_agent" ? userId : agentFilterParam;
  const fromDateFilter = searchParams.get("from_date") || "";
  const toDateFilter = searchParams.get("to_date") || "";
  const duplicatesFilter = searchParams.get("duplicates") || "";
  const dupGroupFilter = searchParams.get("dup_group") || "";
  const uncheckedFilter = searchParams.get("unchecked") || "";
  const chargebacksFilter = searchParams.get("chargebacks") || "";

  const updateFilters = (
    updates: Record<string, string | number | undefined>,
  ) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (value === undefined || value === "all" || value === "") {
        params.delete(key);
      } else {
        params.set(key, String(value));
      }
    });
    if (!updates.page) {
      params.delete("page");
    }
    router.push(`${pathname}?${params.toString()}`);
  };

  const {
    inputRef,
    inputValue: searchInput,
    onInputChange,
    urlValue: urlSearch,
  } = useDebouncedUrlSearchInput(searchParams, updateFilters);

  // React Query for fetching sales
  const {
    data: salesResponse,
    isLoading: salesLoading,
    error: salesError,
    refetch: refetchSales,
  } = useQuery({
    queryKey: [
      "sales",
      page,
      pageSize,
      typeFilter,
      subtypeFilter,
      agentFilter,
      fromDateFilter,
      toDateFilter,
      urlSearch,
      duplicatesFilter,
      dupGroupFilter,
      uncheckedFilter,
      chargebacksFilter,
    ],
    queryFn: () =>
      getSales({
        agent_id: agentFilter,
        sale_type: typeFilter,
        subtype: subtypeFilter,
        page,
        pageSize,
        from_date: fromDateFilter,
        to_date: toDateFilter,
        search: urlSearch,
        duplicates_only: duplicatesFilter === "true",
        dup_group: dupGroupFilter || undefined,
        unchecked_only: uncheckedFilter === "true",
        chargebacks_only: chargebacksFilter === "true",
      }),
    staleTime: 15000,
    refetchInterval: 15000,
    placeholderData: (prev) => prev,
  });

  // Lightweight agent picker — id + name only (not full payroll user rows)
  const { data: agentOptions = [], isLoading: usersLoading } = useQuery({
    queryKey: ["sales-agent-options"],
    queryFn: getSalesAgentOptions,
    staleTime: 5 * 60 * 1000,
    enabled: userRole === "super_admin" || userRole === "processor",
  });

  const {
    data: sales = [],
    count = 0,
    totalPages = 1,
    stats = {
      totalRecords: 0,
      totalAmount: 0,
      grossChargedAmount: 0,
      chargebackImpactedAmount: 0,
      totalChargedAmount: 0,
      avgChargedAmount: 0,
      utilityCount: 0,
      insuranceCount: 0,
      duplicateCount: 0,
      chargebackCount: 0,
      uncheckedCount: 0,
    },
  } = salesResponse || {};

  const agents = agentOptions;

  // Delete mutation with optimistic updates
  const deleteMutation = useMutation({
    mutationFn: (saleId: string) => deleteSale(saleId),
    onMutate: async (saleId: string) => {
      // Cancel outgoing queries
      await queryClient.cancelQueries({ queryKey: ["sales"] });

      // Snapshot the previous data
      const previousSalesResponse = queryClient.getQueryData([
        "sales",
        page,
        typeFilter,
        agentFilter,
        fromDateFilter,
        toDateFilter,
        urlSearch,
      ]);

      // Optimistically update the cache
      queryClient.setQueryData(
        [
          "sales",
          page,
          typeFilter,
          agentFilter,
          fromDateFilter,
          toDateFilter,
          urlSearch,
        ],
        (old: typeof salesResponse) => {
          if (!old) return old;
          return {
            ...old,
            data: old.data.filter((s) => s.id !== saleId),
            count: Math.max(0, (old.count || 0) - 1),
            totalPages: Math.max(
              1,
              Math.ceil(
                Math.max(0, (old.count || 0) - 1) / (old.pageSize || pageSize),
              ),
            ),
          };
        },
      );

      return { previousSalesResponse };
    },
    onError: (_err, _saleId, context) => {
      // Rollback on error
      if (context?.previousSalesResponse) {
        queryClient.setQueryData(
          [
            "sales",
            page,
            typeFilter,
            agentFilter,
            fromDateFilter,
            toDateFilter,
            urlSearch,
          ],
          context.previousSalesResponse,
        );
      }
    },
    onSuccess: () => {
      // Invalidate stats and refetch if needed
      queryClient.invalidateQueries({ queryKey: ["sales"] });
    },
  });

  const canCreate =
    userRole === "super_admin" ||
    userRole === "sales_agent" ||
    userRole === "processor";

  const canEditSale = (sale: (typeof sales)[number]) =>
    userRole === "super_admin" ||
    (userRole === "sales_agent" && sale.agent_id === userId);

  const canDeleteSale = (sale: (typeof sales)[number]) =>
    userRole === "super_admin" ||
    (userRole === "sales_agent" && sale.agent_id === userId);

  const handleConfirmDelete = async () => {
    if (!saleToDelete) return;
    try {
      await deleteMutation.mutateAsync(saleToDelete.id);
      setSaleToDelete(null);
    } catch {
      // Error handling is done in mutation.onError, user sees rollback
    }
  };

  const isLoading = salesLoading; // Don't block on usersLoading — agents load independently in the filter
  void usersLoading; // consumed below in the dropdown placeholder

  // Loading skeleton
  if (isLoading) {
    return (
      <div className="space-y-6">
        {/* Header Skeleton */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <div className="h-9 w-32 animate-pulse rounded-lg bg-muted/70" />
            <div className="h-5 w-64 animate-pulse rounded bg-muted/50" />
          </div>
          <div className="h-11 w-32 animate-pulse rounded-lg bg-muted/70" />
        </div>

        {/* Stats Cards Skeleton */}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[...Array(5)].map((_, i) => (
            <Card key={i}>
              <CardContent className="pt-5">
                <div className="mb-2 flex items-center justify-between">
                  <div className="h-3 w-24 animate-pulse rounded bg-muted/60" />
                  <div className="h-7 w-7 animate-pulse rounded-md bg-muted/70" />
                </div>
                <div className="h-8 w-20 animate-pulse rounded-lg bg-muted/80" />
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Table Card Skeleton */}
        <Card>
          <CardHeader>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-12">
              <div className="h-11 animate-pulse rounded-lg bg-muted/70 sm:col-span-2 xl:col-span-4" />
              <div className="h-11 animate-pulse rounded-lg bg-muted/70 xl:col-span-2" />
              <div className="h-11 animate-pulse rounded-lg bg-muted/70 xl:col-span-2" />
              <div className="h-11 animate-pulse rounded-lg bg-muted/70 sm:col-span-1 xl:col-span-4" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <div className="min-w-full">
                {/* Table Header */}
                <div className="mb-3 flex items-center gap-4 border-b border-border pb-3">
                  {[
                    "Customer",
                    "Company",
                    "Type",
                    "Amount",
                    "Agent",
                    "Date",
                    "Actions",
                  ].map((header, i) => (
                    <div
                      key={i}
                      className={`h-4 animate-pulse rounded bg-muted/60 ${i === 0 ? "w-40" : i === 5 ? "w-32" : "w-24"}`}
                    />
                  ))}
                </div>

                {/* Table Rows */}
                {[...Array(10)].map((_, rowIndex) => (
                  <div
                    key={rowIndex}
                    className="flex items-center gap-4 border-b border-border/50 py-4"
                  >
                    <div className="w-40 space-y-1">
                      <div className="h-5 w-32 animate-pulse rounded bg-muted/70" />
                      <div className="h-3 w-28 animate-pulse rounded bg-muted/50" />
                    </div>
                    <div className="h-5 w-24 animate-pulse rounded bg-muted/60" />
                    <div className="w-24 space-y-1">
                      <div className="h-5 w-20 animate-pulse rounded bg-muted/70" />
                      <div className="h-3 w-16 animate-pulse rounded bg-muted/50" />
                    </div>
                    <div className="h-5 w-24 animate-pulse rounded bg-muted/70" />
                    <div className="h-5 w-28 animate-pulse rounded bg-muted/60" />
                    <div className="w-32 space-y-1">
                      <div className="h-5 w-28 animate-pulse rounded bg-muted/60" />
                      <div className="h-5 w-28 animate-pulse rounded bg-muted/60" />
                    </div>
                    <div className="flex w-24 items-center justify-end gap-0.5">
                      <div className="h-8 w-8 animate-pulse rounded-md bg-muted/70" />
                      <div className="h-8 w-8 animate-pulse rounded-md bg-muted/70" />
                      <div className="h-8 w-8 animate-pulse rounded-md bg-muted/70" />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Pagination Skeleton */}
            <div className="mt-6 flex items-center justify-between">
              <div className="h-5 w-40 animate-pulse rounded bg-muted/60" />
              <div className="flex items-center gap-2">
                {[...Array(5)].map((_, i) => (
                  <div
                    key={i}
                    className="h-9 w-9 animate-pulse rounded-lg bg-muted/70"
                  />
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Error state
  if (salesError) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold">Sales</h1>
            <p className="text-muted-foreground">
              {userRole === "processor"
                ? "View and search all sales"
                : "Track your sales pipeline"}
            </p>
          </div>
        </div>
        <Card>
          <CardContent className="p-6">
            <EmptyState
              title="Error loading data"
              description={
                salesError instanceof Error
                  ? salesError.message
                  : "An error occurred while loading sales"
              }
              action={
                <Button variant="outline" size="sm" onClick={() => void refetchSales()}>
                  Retry
                </Button>
              }
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold">Sales</h1>
          <p className="text-muted-foreground">
            {userRole === "processor"
              ? "View and search all sales"
              : "Track your sales pipeline"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SalesExportDropdown
            filters={{
              sale_type: typeFilter,
              subtype: subtypeFilter,
              agent_id: agentFilter,
              from_date: fromDateFilter,
              to_date: toDateFilter,
              search: urlSearch,
            }}
          />
          {canCreate && (
            <Link href="/dashboard/sales/new">
              <Button>
                <Plus className="h-4 w-4" /> New Sale
              </Button>
            </Link>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
        <Card className="bg-gradient-to-br from-blue-500/[0.12] to-indigo-500/[0.06]">
          <CardContent className="pt-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs text-muted-foreground">Total sales</p>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary/10 text-primary">
                <Database className="h-4 w-4" />
              </span>
            </div>
            <p className="text-2xl font-semibold">{stats.totalRecords}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Shield className="h-3 w-3 text-blue-500" />
                Insurance ={" "}
                <strong className="font-semibold text-foreground">
                  {stats.insuranceCount}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <Zap className="h-3 w-3 text-amber-500" />
                Utility ={" "}
                <strong className="font-semibold text-foreground">
                  {stats.utilityCount}
                </strong>
              </span>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-emerald-500/[0.12] to-teal-500/[0.06]">
          <CardContent className="pt-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs text-muted-foreground">Total charged</p>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary/10 text-primary">
                <Wallet className="h-4 w-4" />
              </span>
            </div>
            <p className="text-2xl font-semibold">
              {formatCurrency(stats.totalChargedAmount, currency)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              <span className="text-foreground">
                {formatCurrency(stats.grossChargedAmount, currency)}
              </span>{" "}
              <span className="text-muted-foreground">-</span>{" "}
              <span className="text-destructive">
                {formatCurrency(stats.chargebackImpactedAmount, currency)}
              </span>{" "}
              <span className="text-muted-foreground">=</span>{" "}
              <span className="font-medium text-primary">
                {formatCurrency(stats.totalChargedAmount, currency)}
              </span>
            </p>
          </CardContent>
        </Card>
        <Card
          className={`cursor-pointer transition-all ${
            chargebacksFilter === "true"
              ? "ring-2 ring-rose-500 bg-rose-500/10"
              : "bg-gradient-to-br from-rose-500/[0.14] to-red-500/[0.06] hover:border-rose-500/50"
          }`}
          onClick={() =>
            updateFilters({
              chargebacks: chargebacksFilter === "true" ? undefined : "true",
              unchecked: undefined,
              duplicates: undefined,
              dup_group: undefined,
              page: 1,
            })
          }
          title={
            chargebacksFilter === "true"
              ? "Showing chargeback sales (click to reset)"
              : "Click to filter chargeback sales"
          }
        >
          <CardContent className="pt-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                Chargebacks
              </p>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-rose-500/20 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-4 w-4" />
              </span>
            </div>
            <p className="text-2xl font-bold text-rose-600 dark:text-rose-400">
              {stats.chargebackCount || 0}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {chargebacksFilter === "true" ? (
                <span className="font-semibold text-rose-600 dark:text-rose-400">
                  Active filter (click to reset)
                </span>
              ) : (
                "Click to view chargebacks"
              )}
            </p>
          </CardContent>
        </Card>
        <Card
          className={`cursor-pointer transition-all ${
            uncheckedFilter === "true"
              ? "ring-2 ring-violet-500 bg-violet-500/10"
              : "bg-gradient-to-br from-violet-500/[0.14] to-purple-500/[0.06] hover:border-violet-500/50"
          }`}
          onClick={() =>
            updateFilters({
              unchecked: uncheckedFilter === "true" ? undefined : "true",
              chargebacks: undefined,
              duplicates: undefined,
              dup_group: undefined,
              page: 1,
            })
          }
          title={
            uncheckedFilter === "true"
              ? "Showing unchecked sales without notes (click to reset)"
              : "Click to filter unchecked sales (no notes, excluding chargebacks)"
          }
        >
          <CardContent className="pt-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
                Unchecked
              </p>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-violet-500/20 text-violet-600 dark:text-violet-400">
                <FileText className="h-4 w-4" />
              </span>
            </div>
            <p className="text-2xl font-bold text-violet-600 dark:text-violet-400">
              {stats.uncheckedCount || 0}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {uncheckedFilter === "true" ? (
                <span className="font-semibold text-violet-600 dark:text-violet-400">
                  Active filter (click to reset)
                </span>
              ) : (
                "No notes (excl. chargebacks)"
              )}
            </p>
          </CardContent>
        </Card>
        <Card
          className={`cursor-pointer transition-all ${
            duplicatesFilter === "true" || dupGroupFilter
              ? "ring-2 ring-amber-500 bg-amber-500/10"
              : "bg-gradient-to-br from-amber-500/[0.15] to-rose-500/[0.06] hover:border-amber-500/50"
          }`}
          onClick={() =>
            updateFilters({
              duplicates: duplicatesFilter === "true" || dupGroupFilter ? undefined : "true",
              dup_group: undefined,
              unchecked: undefined,
              chargebacks: undefined,
              page: 1,
            })
          }
          title={
            duplicatesFilter === "true" || dupGroupFilter
              ? "Showing only duplicate sales (click to reset)"
              : "Click to filter duplicate sales"
          }
        >
          <CardContent className="pt-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                Duplicate sales
              </p>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-amber-500/20 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-4 w-4" />
              </span>
            </div>
            <p className="text-2xl font-bold text-amber-600 dark:text-amber-400">
              {stats.duplicateCount || 0}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {duplicatesFilter === "true" || dupGroupFilter ? (
                <span className="font-semibold text-amber-600 dark:text-amber-400">
                  Active filter (click to reset)
                </span>
              ) : (
                "Shares phone / account"
              )}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Daily Processor Notes Activity */}
      <DailyProcessorActivity userRole={userRole} currentUserId={userId} />

      <Card>
        <CardHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-12">
            <div className="relative sm:col-span-2 xl:col-span-3">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={inputRef}
                placeholder="Search by name, email, phone, account, policy, or company..."
                value={searchInput}
                onChange={(e) => onInputChange(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="xl:col-span-2 min-w-0">
              <Select
                options={[{ value: "all", label: "All Types" }, ...SALE_TYPES]}
                value={typeFilter}
                onChange={(e) => updateFilters({ type: e.target.value })}
              />
            </div>
            <div className="xl:col-span-2 min-w-0">
              <Select
                options={SALE_SUBTYPE_FILTERS}
                value={subtypeFilter}
                onChange={(e) => updateFilters({ subtype: e.target.value })}
              />
            </div>
            {userRole !== "sales_agent" && (
              <div className="xl:col-span-2 min-w-0">
                <Select
                  options={[
                    { value: "all", label: "All Agents" },
                    ...agents.map((a) => ({ value: a.id, label: a.full_name })),
                  ]}
                  value={agentFilter}
                  onChange={(e) => updateFilters({ agent_id: e.target.value })}
                />
              </div>
            )}
            <div className={`sm:col-span-1 ${userRole === "sales_agent" ? "xl:col-span-3" : "xl:col-span-2"} min-w-[180px]`}>
              <DropdownRangeDatePicker
                value={toDateRangeFromFilters(fromDateFilter, toDateFilter)}
                onApply={(range) =>
                  updateFilters({ ...toFilterDates(range), page: 1 })
                }
                triggerClassName="h-11 w-full justify-start text-left font-normal"
              />
            </div>
            <div className={`sm:col-span-2 ${userRole === "sales_agent" ? "xl:col-span-2" : "xl:col-span-1"} min-w-0`}>
              <Button
                variant="outline"
                className="w-full"
                onClick={() =>
                  updateFilters({
                    q: "",
                    type: "all",
                    subtype: "all",
                    agent_id: "all",
                    from_date: "",
                    to_date: "",
                    duplicates: undefined,
                    dup_group: undefined,
                  })
                }
              >
                Clear
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="relative">
          {dupGroupFilter ? (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Showing all {count} matching {count === 1 ? "entry" : "entries"} for this duplicate group
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 border-amber-500/40 bg-background/70 px-2.5 text-xs hover:bg-background"
                  onClick={() =>
                    updateFilters({
                      duplicates: "true",
                      dup_group: undefined,
                      page: 1,
                    })
                  }
                >
                  View all duplicates
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() =>
                    updateFilters({
                      duplicates: undefined,
                      dup_group: undefined,
                      page: 1,
                    })
                  }
                >
                  Clear
                </Button>
              </div>
            </div>
          ) : null}
          <div className="overflow-x-auto">
            {sales.length === 0 ? (
              <EmptyState
                title="No sales found"
                description="Adjust your filters or create a new sale"
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="min-w-[180px]">Date</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Company</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Merchant</TableHead>
                    <TableHead>Agent Name</TableHead>
                    <TableHead className="w-[120px]">Sales raw data</TableHead>
                    <TableHead className="w-[120px] text-right">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sales.map((sale) => {
                    const isChargeback = Boolean(sale.has_chargeback);
                    return (
                    <TableRow
                      key={sale.id}
                      className={
                        isChargeback
                          ? "bg-destructive/5 hover:bg-destructive/10 [&_td:first-child]:border-l-2 [&_td:first-child]:border-l-destructive"
                          : "hover:bg-muted/30"
                      }
                    >
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <span className="inline-flex w-fit items-center rounded bg-warning/10 px-1.5 py-0.5 text-[11px] font-medium text-warning">
                            Sale:{" "}
                            {sale.sale_date
                              ? formatDate(sale.sale_date)
                              : "N/A"}
                          </span>
                          <span className="inline-flex w-fit items-center rounded bg-success/10 px-1.5 py-0.5 text-[11px] font-medium text-success">
                            Recorded: {formatDate(sale.created_at)}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="font-medium">
                        <div className="flex flex-col">
                          <Link
                            href={`/dashboard/sales/${sale.id}`}
                            className={
                              isChargeback
                                ? "text-muted-foreground line-through decoration-destructive/70 hover:underline"
                                : "text-foreground hover:underline"
                            }
                          >
                            {customerDisplayName(sale) || "N/A"}
                          </Link>
                          {customerDisplayPhone(sale) ? (
                            <span className="text-[11px] text-muted-foreground">
                              {customerDisplayPhone(sale)}
                            </span>
                          ) : null}
                          {sale.is_duplicate ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (!sale.duplicate_group_id) return;
                                updateFilters({
                                  duplicates: "true",
                                  dup_group: sale.duplicate_group_id,
                                  q: "",
                                  type: "all",
                                  subtype: "all",
                                  agent_id: userRole === "sales_agent" ? userId : "all",
                                  from_date: "",
                                  to_date: "",
                                  page: 1,
                                });
                              }}
                              className="mt-1 inline-flex w-fit max-w-full cursor-pointer items-center gap-1 whitespace-nowrap rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 transition-colors hover:bg-amber-500/20 dark:text-amber-400 leading-none"
                              title={
                                `${sale.duplicate_reason || "Shares customer phone or account with another sale"} — Click to view all ${sale.duplicate_count || 2} entries`
                              }
                            >
                              <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                              <span>
                                Duplicate Sale
                                {sale.duplicate_count && sale.duplicate_count > 1
                                  ? ` (${sale.duplicate_count})`
                                  : ""}
                              </span>
                            </button>
                          ) : null}
                          {isChargeback ? (
                            <Link
                              href="/dashboard/chargebacks"
                              title={
                                sale.chargeback_reason
                                  ? `Chargeback (${sale.chargeback_status || "open"}): ${sale.chargeback_reason}`
                                  : "View in Chargebacks"
                              }
                              className="mt-1 inline-flex w-fit max-w-full items-center gap-1 whitespace-nowrap rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive hover:bg-destructive/20 leading-none"
                            >
                              <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                              <span>Chargeback: {sale.chargeback_status || "open"}</span>
                            </Link>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="text-foreground">
                            {sale.company_name}
                          </span>
                          {companyDisplayNumber(sale) ? (
                            <span className="text-[11px] text-muted-foreground">
                              {companyDisplayNumber(sale)}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="capitalize">
                            {sale.sale_type}
                          </span>
                          <span className="text-[11px] text-muted-foreground uppercase">
                            {sale.subtype}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="font-semibold text-foreground">
                        <div className="flex flex-col">
                          <span
                            className={
                              isChargeback
                                ? "text-destructive/80 line-through decoration-destructive"
                                : ""
                            }
                          >
                            {formatCurrency(sale.charged_amount, currency)}
                          </span>
                          {isChargeback ? (
                            <span className="text-[9px] font-medium uppercase tracking-wide text-destructive whitespace-nowrap">
                              Charged back
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        {sale.charge_request ? (
                          <ChargeStatusPill
                            status={sale.charge_request.status}
                            viewedAt={sale.charge_request.viewed_at}
                            declineReason={sale.charge_request.decline_reason}
                            remarks={sale.charge_request.remarks}
                          />
                        ) : (
                          <span className="inline-flex rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            Manual
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="text-sm font-medium">
                          {sale.agent?.full_name || "N/A"}
                        </span>
                      </TableCell>
                      <TableCell>
                        <SalesRawDataPopover sale={sale} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-0.5">
                          <Link href={`/dashboard/sales/${sale.id}`}>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-md text-muted-foreground hover:text-primary hover:bg-transparent"
                              aria-label="View sale"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                          </Link>
                          {canEditSale(sale) && (
                            <Link href={`/dashboard/sales/${sale.id}/edit`}>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 rounded-md text-muted-foreground hover:text-primary hover:bg-transparent"
                                aria-label="Edit sale"
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                            </Link>
                          )}
                          {canDeleteSale(sale) && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-md text-muted-foreground hover:text-destructive hover:bg-transparent"
                              aria-label="Delete sale"
                              onClick={() =>
                                setSaleToDelete({
                                  id: sale.id,
                                  label:
                                    sale.customer?.name ||
                                    sale.customer_name ||
                                    sale.company_name ||
                                    "this sale",
                                })
                              }
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            onPageChange={(p) => updateFilters({ page: p })}
            totalItems={count}
            pageSize={pageSize}
          />
        </CardContent>
      </Card>

      <Dialog
        open={!!saleToDelete}
        onClose={() => !deleteMutation.isPending && setSaleToDelete(null)}
      >
        <DialogHeader>
          <DialogTitle>Delete sale</DialogTitle>
        </DialogHeader>
        <DialogDescription className="mt-2 text-left">
          Are you sure you want to delete the sale for{" "}
          <strong>{saleToDelete?.label}</strong>? Related payments and
          attachments will be removed. This cannot be undone.
        </DialogDescription>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setSaleToDelete(null)}
            disabled={deleteMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => void handleConfirmDelete()}
            disabled={deleteMutation.isPending}
          >
            {deleteMutation.isPending ? <Spinner /> : "Delete"}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
