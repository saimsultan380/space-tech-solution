"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { createNote, updateNote, deleteNote } from "@/lib/actions/notes";
import {
  CreditCard,
  FileText,
  Loader2,
  Plus,
  Pencil,
  X,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Filter,
  Clock,
} from "@/components/ui/icons";
import type { Note } from "@/lib/types";
import {
  formatBillCheckNote,
  parseBillCheckNote,
  isGenericNoteBanned,
} from "@/lib/bill-check-note";
import {
  addDaysToIsoDate,
  createDefaultShiftFilter,
  formatNoteDateTimePkt,
  getActiveShiftDatePkt,
  isIsoInNoteWindow,
  type NoteTimeFilter,
} from "@/lib/note-time-filter";

const SHOW_TIMESTAMPS_KEY = "crm_notes_show_timestamps";

interface SaleDetailNoteFieldsProps {
  saleId: string;
  notes: Note[];
}

function NoteItem({
  note,
  showTimestamp,
  onUpdate,
  onDelete,
}: {
  note: Note;
  showTimestamp: boolean;
  onUpdate: (id: string, content: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [content, setContent] = useState(note.content);
  const [pending, setPending] = useState(false);

  const parsed = parseBillCheckNote(note.content);

  const handleUpdate = async () => {
    if (!content.trim() || content === note.content) {
      setIsEditing(false);
      return;
    }
    if (isGenericNoteBanned(content)) {
      alert("Generic notes like 'checked' or 'paid' are not allowed.");
      return;
    }
    setPending(true);
    try {
      await onUpdate(note.id, content);
      setIsEditing(false);
    } catch (e) {
      console.error(e);
    }
    setPending(false);
  };

  const handleDelete = async () => {
    if (!confirm("Are you sure you want to delete this note?")) return;
    setPending(true);
    try {
      await onDelete(note.id);
    } catch (e) {
      console.error(e);
    }
    setPending(false);
  };

  return (
    <div className="group relative rounded-lg border border-border/50 bg-muted/10 p-3 transition-colors hover:bg-muted/20">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground/80">
          {note.user?.full_name || "System"}
        </span>
        <div className="flex items-center gap-2">
          {showTimestamp && (
            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground tracking-wider">
              <Clock className="h-2.5 w-2.5 text-primary" />
              {formatNoteDateTimePkt(note.created_at, true)}
            </span>
          )}
          {!isEditing && (
            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                onClick={() => setIsEditing(true)}
                className="text-muted-foreground hover:text-primary"
                title="Edit note"
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                onClick={handleDelete}
                className="text-muted-foreground hover:text-destructive"
                title="Delete note"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      </div>
      {isEditing ? (
        <div className="space-y-2">
          <Textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="min-h-[60px] text-sm"
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setIsEditing(false)} disabled={pending}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleUpdate} disabled={pending}>
              {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : "Update"}
            </Button>
          </div>
        </div>
      ) : parsed.isStructured ? (
        <div className="space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 font-medium">
            <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">
              Due: {parsed.dueAmount}
            </span>
            <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-foreground">
              Last: {parsed.lastPayment}
            </span>
            {parsed.isReversed ? (
              <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-0.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-3 w-3" />
                ⚠️ Reversed
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3 w-3" />
                Normal
              </span>
            )}
          </div>
          {parsed.confirmationNumber && (
            <p className="text-xs font-semibold text-primary pl-0.5">
              Conf #: {parsed.confirmationNumber}
            </p>
          )}
          {parsed.remarks && (
            <p className="text-xs text-muted-foreground italic pl-0.5">
              &ldquo;{parsed.remarks}&rdquo;
            </p>
          )}
        </div>
      ) : (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
          {note.content}
        </p>
      )}
    </div>
  );
}

function MultiNoteCard({
  title,
  icon,
  notes,
  saleId,
  type,
  placeholder,
}: {
  title: string;
  icon?: ReactNode;
  notes: Note[];
  saleId: string;
  type: string;
  placeholder: string;
}) {
  const router = useRouter();
  const [isAdding, setIsAdding] = useState(false);
  const [content, setContent] = useState("");
  const [dueAmount, setDueAmount] = useState("");
  const [lastPayment, setLastPayment] = useState("");
  const [isReversed, setIsReversed] = useState(false);
  const [confirmationNumber, setConfirmationNumber] = useState("");
  const isStructuredType = type === "processing" || type === "sales";
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [showFilter, setShowFilter] = useState(notes.length > 0);
  const [showTimestamps, setShowTimestamps] = useState(true);
  const [timeFilter, setTimeFilter] = useState<NoteTimeFilter>(() => ({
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

  const filteredNotes =
    timeFilter.mode === "all"
      ? notes
      : notes.filter((n) => isIsoInNoteWindow(n.created_at, timeFilter));

  const handleAdd = () => {
    let finalContent = "";
    if (isStructuredType) {
      if (!dueAmount.trim() || !lastPayment.trim()) {
        setError("Both Due Amount and Last Payment are required to verify the bill.");
        return;
      }
      if (isReversed && !confirmationNumber.trim()) {
        setError("Please enter the Reverse Paid Confirmation Number.");
        return;
      }
      finalContent = formatBillCheckNote({
        dueAmount,
        lastPayment,
        isReversed,
        confirmationNumber,
      });
    } else {
      finalContent = content.trim();
      if (!finalContent) return;
    }

    setError("");
    startTransition(async () => {
      try {
        await createNote({
          content: finalContent,
          sale_id: saleId,
          type,
        });
        setContent("");
        setDueAmount("");
        setLastPayment("");
        setIsReversed(false);
        setConfirmationNumber("");
        setIsAdding(false);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to add note");
      }
    });
  };

  const handleUpdateNote = async (id: string, newContent: string) => {
    try {
      await updateNote(id, newContent);
      router.refresh();
    } catch (e) {
      throw e;
    }
  };

  const handleDeleteNote = async (id: string) => {
    try {
      await deleteNote(id);
      router.refresh();
    } catch (e) {
      throw e;
    }
  };

  return (
    <Card className="flex flex-col h-full">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          {icon}
          <span>{title}</span>
        </CardTitle>
        <div className="flex items-center gap-1.5">
          {notes.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant={showFilter || timeFilter.mode !== "all" ? "secondary" : "ghost"}
              className="h-8 px-2.5 gap-1 text-xs"
              onClick={() => setShowFilter(!showFilter)}
              title="Notes time/date filter & timestamp setting (PKT)"
            >
              <Filter className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Filter</span>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant={isAdding ? "ghost" : "outline"}
            className="h-8 px-3 gap-1.5"
            onClick={() => {
              setIsAdding(!isAdding);
              setError("");
            }}
            disabled={pending}
          >
            {isAdding ? (
              <>
                <X className="h-3.5 w-3.5" />
                Cancel
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                Add Note
              </>
            )}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col gap-4">
        {showFilter && (
          <div className="rounded-lg border border-border/80 bg-muted/20 p-2.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTimeFilter((prev) => ({ ...prev, mode: "all" }))}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium border ${
                    timeFilter.mode === "all"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setTimeFilter(createDefaultShiftFilter())}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium border ${
                    timeFilter.mode === "shift"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Shift (8PM–5AM PKT)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTimeFilter((prev) => ({
                      ...prev,
                      mode: "custom",
                      fromDate: prev.fromDate || getActiveShiftDatePkt(),
                      toDate: prev.toDate || addDaysToIsoDate(getActiveShiftDatePkt(), 1),
                    }))
                  }
                  className={`rounded px-2 py-0.5 text-[11px] font-medium border ${
                    timeFilter.mode === "custom"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Custom Time
                </button>
              </div>
              <label className="inline-flex items-center gap-1 cursor-pointer select-none text-[11px] font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={showTimestamps}
                  onChange={(e) => handleToggleTimestamps(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-border accent-primary"
                />
                <span>Timestamps (PKT)</span>
              </label>
            </div>
            {timeFilter.mode === "custom" && (
              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-border/50">
                <input
                  type="date"
                  value={timeFilter.fromDate}
                  onChange={(e) => setTimeFilter((prev) => ({ ...prev, fromDate: e.target.value }))}
                  className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px]"
                />
                <input
                  type="time"
                  value={timeFilter.fromTime}
                  onChange={(e) => setTimeFilter((prev) => ({ ...prev, fromTime: e.target.value }))}
                  className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px]"
                />
                <input
                  type="date"
                  value={timeFilter.toDate}
                  onChange={(e) => setTimeFilter((prev) => ({ ...prev, toDate: e.target.value }))}
                  className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px]"
                />
                <input
                  type="time"
                  value={timeFilter.toTime}
                  onChange={(e) => setTimeFilter((prev) => ({ ...prev, toTime: e.target.value }))}
                  className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px]"
                />
              </div>
            )}
          </div>
        )}
        {isAdding && (
          <div className="space-y-3 rounded-lg border border-border/80 bg-muted/20 p-3 animate-in fade-in slide-in-from-top-2 duration-200">
            {isStructuredType && (
              <div className="flex items-center justify-between border-b border-border/50 pb-2">
                <span className="text-xs font-semibold text-foreground">
                  Structured Bill Verification Check
                </span>
                <span className="text-[10px] font-medium text-muted-foreground">
                  Required: Due & Last Payment
                </span>
              </div>
            )}

            {isStructuredType ? (
              <div className="space-y-2.5 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Due Amount ($) *
                    </label>
                    <input
                      type="text"
                      value={dueAmount}
                      onChange={(e) => setDueAmount(e.target.value)}
                      placeholder="e.g. 150.00"
                      className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-hidden"
                      disabled={pending}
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
                      className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-hidden"
                      disabled={pending}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
                  <span className="text-xs font-medium text-foreground">
                    Payment Reversed / Chargeback Alert?
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsReversed(!isReversed)}
                    className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                      isReversed
                        ? "bg-rose-500 text-white shadow-xs"
                        : "border border-border bg-muted/60 text-muted-foreground hover:text-foreground"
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
                    className="mt-1 w-full rounded border border-border bg-background px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-hidden"
                    disabled={pending}
                  />
                </div>
              </div>
            ) : (
              <Textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={placeholder}
                className="min-h-[90px] resize-y border-border/80 text-sm shadow-none focus-visible:ring-1"
                autoFocus
                disabled={pending}
              />
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setIsAdding(false)}
                disabled={pending}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleAdd}
                disabled={
                  pending ||
                  (isStructuredType
                    ? !dueAmount.trim() || !lastPayment.trim()
                    : !content.trim())
                }
              >
                {pending ? (
                  <>
                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                    Saving
                  </>
                ) : (
                  "Save Note"
                )}
              </Button>
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
        )}

        <div className="space-y-3 max-h-[400px] overflow-y-auto pr-1 custom-scrollbar">
          {filteredNotes.length === 0 && !isAdding ? (
            <p className="text-sm text-muted-foreground italic py-4">
              {notes.length === 0
                ? "No notes recorded yet."
                : "No notes match the selected shift/time filter."}
            </p>
          ) : (
            filteredNotes.map((note) => (
              <NoteItem
                key={note.id}
                note={note}
                showTimestamp={showTimestamps}
                onUpdate={handleUpdateNote}
                onDelete={handleDeleteNote}
              />
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function SaleDetailNoteFields({
  saleId,
  notes,
}: SaleDetailNoteFieldsProps) {
  const otherNotes = notes.filter((n) => n.type === "other");
  const salesNotes = notes.filter((n) => n.type === "sales");
  const processingNotes = notes.filter((n) => n.type === "processing");

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      <MultiNoteCard
        title="Other Sale Data"
        icon={<FileText className="h-4 w-4 text-orange-500" />}
        notes={otherNotes}
        saleId={saleId}
        type="other"
        placeholder="Any additional information regarding this sale…"
      />
      <MultiNoteCard
        title="Sales Notes"
        icon={<CreditCard className="h-4 w-4 text-blue-500" />}
        notes={salesNotes}
        saleId={saleId}
        type="sales"
        placeholder="Notes for the team (Due Amount, Last Payment, etc.)…"
      />
      <MultiNoteCard
        title="Processing Notes"
        icon={<Pencil className="h-4 w-4 text-violet-500" />}
        notes={processingNotes}
        saleId={saleId}
        type="processing"
        placeholder="Processing notes (Due Amount, Last Payment, etc.)…"
      />
    </div>
  );
}
