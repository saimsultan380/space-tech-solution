"use client";

import { useState, useTransition, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  TrashSummary,
  TrashNote,
  TrashSale,
  restoreTrashNote,
  permanentlyDeleteTrashNote,
  restoreTrashSale,
  permanentlyDeleteTrashSale,
  emptyTrash,
} from "@/lib/actions/trash";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Trash2,
  RotateCcw,
  Search,
  FileText,
  TrendingUp,
  AlertTriangle,
  Clock,
  User,
  ExternalLink,
  Loader2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
} from "@/components/ui/icons";
import { parseBillCheckNote } from "@/lib/bill-check-note";
import { formatCurrency } from "@/lib/utils";
import type { UserRole } from "@/lib/types";

interface TrashClientProps {
  initialData: TrashSummary;
  userRole: UserRole;
  userId: string;
}

function formatPktTime(iso: string) {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Karachi",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function TrashClient({ initialData, userRole, userId }: TrashClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentPage = Number(searchParams.get("page")) || 1;
  const [data, setData] = useState<TrashSummary>(initialData);
  const [activeTab, setActiveTab] = useState<"all" | "notes" | "sales">("all");
  const [search, setSearch] = useState("");
  const [actionPendingId, setActionPendingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const isSuperAdmin = userRole === "super_admin";

  const showFeedback = (success: string, error?: string) => {
    if (error) {
      setErrorMsg(error);
      setSuccessMsg("");
    } else {
      setSuccessMsg(success);
      setErrorMsg("");
      setTimeout(() => setSuccessMsg(""), 4000);
    }
  };

  const handleRestoreNote = (noteId: string) => {
    setActionPendingId(`restore-note-${noteId}`);
    startTransition(async () => {
      try {
        await restoreTrashNote(noteId);
        setData((prev) => ({
          ...prev,
          notes: prev.notes.filter((n) => n.id !== noteId),
          counts: {
            ...prev.counts,
            notes: prev.counts.notes - 1,
            total: prev.counts.total - 1,
          },
        }));
        showFeedback("Note restored successfully! It is now back in its sale record.");
        router.refresh();
      } catch (e) {
        showFeedback("", e instanceof Error ? e.message : "Failed to restore note");
      } finally {
        setActionPendingId(null);
      }
    });
  };

  const handlePermanentlyDeleteNote = (noteId: string) => {
    if (!confirm("Permanently delete this note? This action cannot be undone.")) return;
    setActionPendingId(`delete-note-${noteId}`);
    startTransition(async () => {
      try {
        await permanentlyDeleteTrashNote(noteId);
        setData((prev) => ({
          ...prev,
          notes: prev.notes.filter((n) => n.id !== noteId),
          counts: {
            ...prev.counts,
            notes: prev.counts.notes - 1,
            total: prev.counts.total - 1,
          },
        }));
        showFeedback("Note permanently deleted.");
        router.refresh();
      } catch (e) {
        showFeedback("", e instanceof Error ? e.message : "Failed to delete note");
      } finally {
        setActionPendingId(null);
      }
    });
  };

  const handleRestoreSale = (saleId: string) => {
    setActionPendingId(`restore-sale-${saleId}`);
    startTransition(async () => {
      try {
        await restoreTrashSale(saleId);
        setData((prev) => ({
          ...prev,
          sales: prev.sales.filter((s) => s.id !== saleId),
          counts: {
            ...prev.counts,
            sales: prev.counts.sales - 1,
            total: prev.counts.total - 1,
          },
        }));
        showFeedback("Sale restored successfully! It is now visible on the sales table.");
        router.refresh();
      } catch (e) {
        showFeedback("", e instanceof Error ? e.message : "Failed to restore sale");
      } finally {
        setActionPendingId(null);
      }
    });
  };

  const handlePermanentlyDeleteSale = (saleId: string) => {
    if (!confirm("Permanently delete this sale record? This action cannot be undone.")) return;
    setActionPendingId(`delete-sale-${saleId}`);
    startTransition(async () => {
      try {
        await permanentlyDeleteTrashSale(saleId);
        setData((prev) => ({
          ...prev,
          sales: prev.sales.filter((s) => s.id !== saleId),
          counts: {
            ...prev.counts,
            sales: prev.counts.sales - 1,
            total: prev.counts.total - 1,
          },
        }));
        showFeedback("Sale permanently deleted.");
        router.refresh();
      } catch (e) {
        showFeedback("", e instanceof Error ? e.message : "Failed to delete sale");
      } finally {
        setActionPendingId(null);
      }
    });
  };

  const handleEmptyTrash = () => {
    if (
      !confirm(
        "Are you sure you want to permanently empty all items in the Recycle Bin? This cannot be undone."
      )
    )
      return;
    startTransition(async () => {
      try {
        await emptyTrash();
        setData({
          notes: [],
          sales: [],
          counts: { notes: 0, sales: 0, total: 0 },
          pagination: {
            page: 1,
            limit: data.pagination.limit,
            totalNotes: 0,
            totalSales: 0,
            totalPages: 0,
          },
        });
        showFeedback("Recycle bin emptied.");
        router.refresh();
      } catch (e) {
        showFeedback("", e instanceof Error ? e.message : "Failed to empty recycle bin");
      }
    });
  };

  // Filter items by search text
  const filteredNotes = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return data.notes;
    return data.notes.filter(
      (n) =>
        n.content.toLowerCase().includes(q) ||
        n.user?.full_name?.toLowerCase().includes(q) ||
        n.deleter?.full_name?.toLowerCase().includes(q) ||
        (n.type && n.type.toLowerCase().includes(q))
    );
  }, [data.notes, search]);

  const filteredSales = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return data.sales;
    return data.sales.filter(
      (s) =>
        s.customer_name.toLowerCase().includes(q) ||
        s.customer_phone.toLowerCase().includes(q) ||
        s.company_name.toLowerCase().includes(q) ||
        s.agent?.full_name?.toLowerCase().includes(q) ||
        s.subtype.toLowerCase().includes(q) ||
        s.sale_type.toLowerCase().includes(q)
    );
  }, [data.sales, search]);

  const totalFiltered =
    activeTab === "notes"
      ? filteredNotes.length
      : activeTab === "sales"
      ? filteredSales.length
      : filteredNotes.length + filteredSales.length;

  const handlePageChange = (newPage: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", newPage.toString());
    router.push(`/dashboard/trash?${params.toString()}`);
  };

  const { totalPages, totalNotes, totalSales } = data.pagination;

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      {/* Header */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-foreground">
                  Recycle Bin
                </h1>
                <p className="text-xs text-muted-foreground">
                  Deleted notes and sales are safely held here and can be restored at any time.
                </p>
              </div>
            </div>
          </div>

          {isSuperAdmin && data.counts.total > 0 && (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleEmptyTrash}
              disabled={isPending}
              className="gap-1.5"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Empty Bin
            </Button>
          )}
        </div>

        {/* Stats Cards */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Total Items</p>
                  <p className="mt-1 text-2xl font-bold">{totalNotes + totalSales}</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
                  <Trash2 className="h-5 w-5 text-muted-foreground" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Deleted Notes</p>
                  <p className="mt-1 text-2xl font-bold">{totalNotes}</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <FileText className="h-5 w-5 text-primary" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Deleted Sales</p>
                  <p className="mt-1 text-2xl font-bold">{totalSales}</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-success/10">
                  <TrendingUp className="h-5 w-5 text-success" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Alerts */}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-medium text-emerald-700 dark:text-emerald-300 animate-in fade-in">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-medium text-rose-700 dark:text-rose-300 animate-in fade-in">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filter / Search Bar */}
      <Card>
        <CardContent className="p-3.5 sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {/* Tabs */}
            <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/30 p-1">
              <button
                type="button"
                onClick={() => setActiveTab("all")}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === "all"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span>All Items</span>
                <span className="rounded-full bg-muted px-1.5 py-0.2 text-[10px] font-bold">
                  {data.counts.total}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("notes")}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === "notes"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Notes</span>
                <span className="rounded-full bg-muted px-1.5 py-0.2 text-[10px] font-bold">
                  {data.counts.notes}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("sales")}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === "sales"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5" />
                <span>Sales</span>
                <span className="rounded-full bg-muted px-1.5 py-0.2 text-[10px] font-bold">
                  {data.counts.sales}
                </span>
              </button>
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search deleted items..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 pl-9 text-xs"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Content Area */}
      {totalFiltered === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
              <Trash2 className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-foreground">Recycle Bin is empty</h3>
            <p className="mt-1 text-xs text-muted-foreground max-w-sm">
              {search
                ? "No deleted items matched your search query."
                : "No deleted notes or sales currently in the recycle bin. Any deleted records will appear here."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Notes Section */}
          {(activeTab === "all" || activeTab === "notes") && filteredNotes.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                  Deleted Notes ({filteredNotes.length})
                </h2>
              </div>

              <div className="grid gap-3">
                {filteredNotes.map((note) => {
                  const parsed = parseBillCheckNote(note.content);
                  const isActioning =
                    actionPendingId === `restore-note-${note.id}` ||
                    actionPendingId === `delete-note-${note.id}`;

                  return (
                    <Card
                      key={note.id}
                      className="border-border/80 transition-all hover:border-border hover:shadow-sm"
                    >
                      <CardContent className="p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/50 pb-2.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-foreground flex items-center gap-1">
                              <User className="h-3 w-3 text-muted-foreground" />
                              {note.user?.full_name || "Unknown Author"}
                            </span>
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground capitalize">
                              {note.type || "Note"}
                            </span>
                            <span className="text-muted-foreground">&bull;</span>
                            <span className="text-muted-foreground flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              Deleted {formatPktTime(note.deleted_at)}
                            </span>
                            {note.deleter && (
                              <span className="text-muted-foreground italic">
                                by {note.deleter.full_name || "Staff"}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleRestoreNote(note.id)}
                              disabled={isActioning || isPending}
                              className="h-7 gap-1 px-2.5 text-xs text-primary border-primary/30 hover:bg-primary/10"
                            >
                              {actionPendingId === `restore-note-${note.id}` ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <RotateCcw className="h-3 w-3" />
                              )}
                              Restore Note
                            </Button>

                            {isSuperAdmin && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handlePermanentlyDeleteNote(note.id)}
                                disabled={isActioning || isPending}
                                className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10"
                                title="Permanently Delete"
                              >
                                {actionPendingId === `delete-note-${note.id}` ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3 w-3" />
                                )}
                              </Button>
                            )}
                          </div>
                        </div>

                        {/* Note Content */}
                        {parsed.isStructured ? (
                          <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5 text-xs space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center rounded bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">
                                Due: {parsed.dueAmount}
                              </span>
                              <span className="inline-flex items-center rounded bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                                Last: {parsed.lastPayment}
                              </span>
                              {parsed.isReversed ? (
                                <span className="inline-flex items-center rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                                  ⚠️ Reversed
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                  Normal
                                </span>
                              )}
                              {parsed.confirmationNumber && (
                                <span className="font-mono text-xs font-semibold text-primary">
                                  Conf #: {parsed.confirmationNumber}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs leading-relaxed text-foreground whitespace-pre-wrap break-words">
                            {note.content}
                          </p>
                        )}

                        {/* Linked record info */}
                        {note.sale_id && (
                          <div className="flex items-center gap-1.5 pt-1 text-[11px] text-muted-foreground">
                            <span>Linked Sale:</span>
                            <Link
                              href={`/dashboard/sales/${note.sale_id}`}
                              target="_blank"
                              className="font-mono font-medium text-primary hover:underline flex items-center gap-0.5"
                            >
                              <span>{note.sale_id.slice(0, 8)}…</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </Link>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sales Section */}
          {(activeTab === "all" || activeTab === "sales") && filteredSales.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                  Deleted Sales ({filteredSales.length})
                </h2>
              </div>

              <div className="grid gap-3">
                {filteredSales.map((sale) => {
                  const isActioning =
                    actionPendingId === `restore-sale-${sale.id}` ||
                    actionPendingId === `delete-sale-${sale.id}`;

                  return (
                    <Card
                      key={sale.id}
                      className="border-border/80 transition-all hover:border-border hover:shadow-sm"
                    >
                      <CardContent className="p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/50 pb-2.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-bold text-foreground text-sm">
                              {sale.customer_name}
                            </span>
                            {sale.customer_phone && (
                              <span className="text-muted-foreground font-mono">
                                ({sale.customer_phone})
                              </span>
                            )}
                            <span className="rounded bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase text-primary">
                              {sale.sale_type} &middot; {sale.subtype}
                            </span>
                            <span className="text-muted-foreground">&bull;</span>
                            <span className="text-muted-foreground flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              Deleted {formatPktTime(sale.deleted_at)}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleRestoreSale(sale.id)}
                              disabled={isActioning || isPending}
                              className="h-7 gap-1 px-2.5 text-xs text-primary border-primary/30 hover:bg-primary/10"
                            >
                              {actionPendingId === `restore-sale-${sale.id}` ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <RotateCcw className="h-3 w-3" />
                              )}
                              Restore Sale
                            </Button>

                            {isSuperAdmin && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handlePermanentlyDeleteSale(sale.id)}
                                disabled={isActioning || isPending}
                                className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10"
                                title="Permanently Delete"
                              >
                                {actionPendingId === `delete-sale-${sale.id}` ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3 w-3" />
                                )}
                              </Button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          <div>
                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                              Company
                            </span>
                            <span className="font-medium text-foreground">
                              {sale.company_name || "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                              Amount
                            </span>
                            <span className="font-bold text-foreground">
                              {formatCurrency(sale.amount)}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                              Sales Agent
                            </span>
                            <span className="font-medium text-foreground">
                              {sale.agent?.full_name || "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                              Sale Date
                            </span>
                            <span className="font-medium text-foreground">
                              {formatPktTime(sale.sale_date)}
                            </span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <Card>
          <CardContent className="p-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <p className="text-xs text-muted-foreground">
                Page {currentPage} of {totalPages} · {totalNotes + totalSales} total items ({totalNotes} notes, {totalSales} sales)
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1}
                  className="gap-1"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>
                
                <div className="flex items-center gap-1">
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    let pageNum;
                    if (totalPages <= 5) {
                      pageNum = i + 1;
                    } else if (currentPage <= 3) {
                      pageNum = i + 1;
                    } else if (currentPage >= totalPages - 2) {
                      pageNum = totalPages - 4 + i;
                    } else {
                      pageNum = currentPage - 2 + i;
                    }

                    return (
                      <Button
                        key={pageNum}
                        variant={currentPage === pageNum ? "default" : "outline"}
                        size="sm"
                        onClick={() => handlePageChange(pageNum)}
                        className="h-8 w-8 p-0"
                      >
                        {pageNum}
                      </Button>
                    );
                  })}
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  className="gap-1"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
