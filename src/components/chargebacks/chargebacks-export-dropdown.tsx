"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Download,
  FileSpreadsheet,
  FileDown,
  Loader2,
  ChevronDown,
  CalendarDays,
} from "@/components/ui/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { APP_TIMEZONE } from "@/lib/constants";
import {
  getAllChargebacksForExport,
  type ChargebackExportRow,
} from "@/lib/actions/chargebacks";
import {
  downloadTableCsv,
  downloadTableXlsx,
  type TableExportCell,
} from "@/lib/table-export";
import { formatCurrency, formatDate } from "@/lib/utils";

interface ChargebacksExportDropdownProps {
  filters: {
    q?: string;
    status?: string;
    assigned_to?: string;
    from_date?: string;
    to_date?: string;
    min_amount?: number;
    max_amount?: number;
  };
  currency: string;
  className?: string;
}

function getAppDateString(offsetDays = 0): string {
  const target = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(target);
}

function getMonthStartString(): string {
  const today = getAppDateString(0);
  return `${today.slice(0, 7)}-01`;
}

export function ChargebacksExportDropdown({
  filters,
  currency,
  className,
}: ChargebacksExportDropdownProps) {
  const [open, setOpen] = useState(false);
  const [fromDate, setFromDate] = useState(filters.from_date || "");
  const [toDate, setToDate] = useState(filters.to_date || "");
  const [exporting, setExporting] = useState<"xlsx" | "csv" | null>(null);
  const [error, setError] = useState("");

  // Sync export date range with active page filters when popover opens
  useEffect(() => {
    if (!open) {
      setFromDate(filters.from_date || "");
      setToDate(filters.to_date || "");
      setError("");
    }
  }, [open, filters.from_date, filters.to_date]);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setFromDate(filters.from_date || "");
      setToDate(filters.to_date || "");
      setError("");
    }
  };

  const applyPreset = (preset: "all" | "today" | "last7" | "last30" | "month") => {
    setError("");
    if (preset === "all") {
      setFromDate("");
      setToDate("");
    } else if (preset === "today") {
      const today = getAppDateString(0);
      setFromDate(today);
      setToDate(today);
    } else if (preset === "last7") {
      setFromDate(getAppDateString(-6));
      setToDate(getAppDateString(0));
    } else if (preset === "last30") {
      setFromDate(getAppDateString(-29));
      setToDate(getAppDateString(0));
    } else {
      setFromDate(getMonthStartString());
      setToDate(getAppDateString(0));
    }
  };

  const handleExport = async (format: "xlsx" | "csv") => {
    if (exporting) return;
    if (fromDate && toDate && fromDate > toDate) {
      setError("'From' date cannot be after 'To' date.");
      return;
    }

    setError("");
    setExporting(format);

    try {
      const rowsData: ChargebackExportRow[] = await getAllChargebacksForExport({
        q: filters.q,
        status: filters.status,
        assigned_to: filters.assigned_to,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        min_amount: filters.min_amount,
        max_amount: filters.max_amount,
      });

      if (!rowsData || rowsData.length === 0) {
        setError("No chargebacks found for the selected date range and filters.");
        return;
      }

      const headers = [
        "Chargeback Date",
        "Sale Date",
        "Customer Name",
        "Customer Email",
        "Customer Phone",
        "Company",
        "Type",
        "Sale Amount",
        "Charged Amount",
        "Agent",
        "Assigned to",
        "Reason",
        "Status",
        "Priority",
      ];

      const tableRows: TableExportCell[][] = rowsData.map((cb) => [
        cb.date ? formatDate(cb.date) : "N/A",
        cb.sale?.sale_date
          ? formatDate(cb.sale.sale_date)
          : cb.sale?.created_at
            ? formatDate(cb.sale.created_at)
            : "N/A",
        cb.sale?.customer_name || "N/A",
        cb.sale?.customer_email || "—",
        cb.sale?.customer_phone || "—",
        cb.sale?.company_name || "N/A",
        cb.sale?.sale_type
          ? `${cb.sale.sale_type}${cb.sale.subtype ? ` (${cb.sale.subtype})` : ""}`
          : "N/A",
        cb.sale?.amount != null ? formatCurrency(Number(cb.sale.amount), currency) : "N/A",
        cb.sale?.charged_amount != null
          ? formatCurrency(Number(cb.sale.charged_amount), currency)
          : "N/A",
        cb.sale?.agent?.full_name || "N/A",
        cb.assignee?.full_name || "—",
        cb.reason || "—",
        cb.status,
        cb.priority,
      ]);

      const rangeSuffix =
        fromDate && toDate
          ? `${fromDate}-to-${toDate}`
          : fromDate
            ? `from-${fromDate}`
            : toDate
              ? `until-${toDate}`
              : `all-${getAppDateString(0)}`;
      const filenameBase = `chargebacks-${rangeSuffix}`;

      if (format === "xlsx") {
        await downloadTableXlsx(headers, tableRows, filenameBase);
      } else {
        downloadTableCsv(headers, tableRows, filenameBase);
      }

      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export chargebacks");
    } finally {
      setExporting(null);
    }
  };

  const rangeLabel =
    fromDate && toDate
      ? `${fromDate} to ${toDate}`
      : fromDate
        ? `From ${fromDate}`
        : toDate
          ? `Until ${toDate}`
          : "All dates (all pages)";

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={className}
          disabled={exporting !== null}
        >
          {exporting ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          ) : (
            <Download className="h-4 w-4 shrink-0" />
          )}
          <span>{exporting ? `Exporting (${exporting.toUpperCase()})…` : "Export"}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-3 shadow-xl">
        <div className="border-b border-border pb-2 mb-2.5">
          <p className="text-xs font-semibold text-foreground">Export Chargebacks</p>
          <p className="text-[11px] text-muted-foreground">
            Downloads all matching rows across pages for selected dates
          </p>
        </div>

        {/* Date Range (From - To) */}
        <div className="space-y-2 mb-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 text-[11px] font-semibold text-foreground">
              <CalendarDays className="h-3.5 w-3.5 text-primary" />
              Chargeback Date Range
            </span>
            {(fromDate || toDate) && (
              <button
                type="button"
                onClick={() => applyPreset("all")}
                className="text-[11px] font-medium text-primary hover:underline"
              >
                Reset (All)
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="cb-export-from"
                className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1"
              >
                From
              </label>
              <input
                id="cb-export-from"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setError("");
                }}
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
              />
            </div>
            <div>
              <label
                htmlFor="cb-export-to"
                className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1"
              >
                To
              </label>
              <input
                id="cb-export-to"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setError("");
                }}
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground focus:border-primary focus:outline-hidden"
              />
            </div>
          </div>

          {/* Quick presets */}
          <div className="flex flex-wrap gap-1">
            {[
              { id: "all" as const, label: "All" },
              { id: "today" as const, label: "Today" },
              { id: "last7" as const, label: "Last 7d" },
              { id: "last30" as const, label: "Last 30d" },
              { id: "month" as const, label: "This Month" },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className="rounded border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {p.label}
              </button>
            ))}
          </div>

          <p className="text-[10px] text-muted-foreground">
            Scope: <span className="font-medium text-foreground">{rangeLabel}</span>
          </p>
        </div>

        {error && (
          <p className="mb-2.5 rounded border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-[11px] font-medium text-destructive">
            {error}
          </p>
        )}

        {/* Format Actions */}
        <div className="space-y-1 border-t border-border pt-2">
          <button
            type="button"
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs transition-colors hover:bg-muted disabled:opacity-50"
            disabled={exporting !== null}
            onClick={() => void handleExport("xlsx")}
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div className="flex-1 truncate">
              <p className="font-medium text-foreground">Excel Spreadsheet</p>
              <p className="text-[10px] text-muted-foreground">.xlsx (All matching rows)</p>
            </div>
          </button>

          <button
            type="button"
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs transition-colors hover:bg-muted disabled:opacity-50"
            disabled={exporting !== null}
            onClick={() => void handleExport("csv")}
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <FileDown className="h-4 w-4" />
            </div>
            <div className="flex-1 truncate">
              <p className="font-medium text-foreground">CSV Document</p>
              <p className="text-[10px] text-muted-foreground">.csv (Comma-separated values)</p>
            </div>
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
