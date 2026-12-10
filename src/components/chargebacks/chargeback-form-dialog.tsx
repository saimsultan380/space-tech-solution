"use client";

import { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/ui/date-field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/loading";
import { X, AlertTriangle, CheckCircle2, FileText } from "@/components/ui/icons";
import {
  createChargeback,
  createManualChargeback,
  type ExistingChargebackInfo,
} from "@/lib/actions/chargebacks";
import { parseChargebackPaste } from "@/lib/chargeback-paste-parser";
import { createClient } from "@/lib/supabase/client";
import { CHARGEBACK_PRIORITIES } from "@/lib/constants";
import type { ChargebackPriority } from "@/lib/types";

interface ChargebackFormDialogProps {
  open: boolean;
  onClose: () => void;
  onOpenExistingCase?: (chargebackId: string) => void;
}

interface SaleSearchResult {
  id: string;
  company_name: string;
  agent_id: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  amount: number | null;
  charged_amount: number | null;
  created_at: string;
}

export function ChargebackFormDialog({
  open,
  onClose,
  onOpenExistingCase,
}: ChargebackFormDialogProps) {
  const [entryMode, setEntryMode] = useState<"portal" | "manual">("portal");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sales, setSales] = useState<SaleSearchResult[]>([]);
  const [saleCardLastFourById, setSaleCardLastFourById] = useState<Record<string, string>>({});
  const [existingChargebacksBySaleId, setExistingChargebacksBySaleId] = useState<
    Record<string, ExistingChargebackInfo>
  >({});
  const [saleSearch, setSaleSearch] = useState("");
  const [salesLoading, setSalesLoading] = useState(false);
  const [showSaleOptions, setShowSaleOptions] = useState(false);
  const [selectedSaleSnapshot, setSelectedSaleSnapshot] = useState<SaleSearchResult | null>(null);
  const [assignableUsers, setAssignableUsers] = useState<
    Array<{ id: string; full_name: string; role: string }>
  >([]);

  // Duplicate chargeback pop-up modal
  const [duplicatePopup, setDuplicatePopup] = useState<ExistingChargebackInfo | null>(null);

  // Manual (Not in Portal) + Smart Auto-Fill state
  const [pasteText, setPasteText] = useState("");
  const [pasteNotice, setPasteNotice] = useState("");
  const [manual, setManual] = useState({
    customer_name: "",
    customer_phone: "",
    customer_email: "",
    company_name: "",
    card_last_four: "",
    amount: "",
    sale_date: "",
  });

  const [form, setForm] = useState({
    sale_id: "",
    assigned_to: "",
    date: new Date().toISOString().split("T")[0],
    reason: "",
    priority: "medium" as ChargebackPriority,
  });

  useEffect(() => {
    if (!open) return;

    setEntryMode("portal");
    setError("");
    setDuplicatePopup(null);
    setPasteText("");
    setPasteNotice("");
    setManual({
      customer_name: "",
      customer_phone: "",
      customer_email: "",
      company_name: "",
      card_last_four: "",
      amount: "",
      sale_date: "",
    });
    setForm({
      sale_id: "",
      assigned_to: "",
      date: new Date().toISOString().split("T")[0],
      reason: "",
      priority: "medium" as ChargebackPriority,
    });
    setSaleSearch("");
    setSales([]);
    setSaleCardLastFourById({});
    setExistingChargebacksBySaleId({});
    setShowSaleOptions(false);
    setSelectedSaleSnapshot(null);

    const supabase = createClient();
    const loadUsers = async () => {
      const { data: usersData } = await supabase
        .from("users")
        .select("id, full_name, role")
        .eq("is_active", true)
        .order("full_name", { ascending: true });
      setAssignableUsers(usersData || []);
    };
    void loadUsers();
  }, [open]);

  useEffect(() => {
    if (!open || entryMode !== "portal") return;

    const supabase = createClient();
    const timer = setTimeout(async () => {
      setSalesLoading(true);
      const q = saleSearch.trim();
      const base = supabase
        .from("sales")
        .select(
          "id, company_name, agent_id, customer_id, customer_name, customer_phone, customer_email, amount, charged_amount, created_at",
        )
        .neq("status", "rejected")
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(100);

      const numericSearch = Number(q.replace(/[,$\s]/g, ""));
      const isNumericSearch = q.length > 0 && Number.isFinite(numericSearch) && numericSearch > 0;
      const amountOr = isNumericSearch
        ? `,amount.eq.${numericSearch},charged_amount.eq.${numericSearch}`
        : "";
      const query =
        q.length === 0
          ? base
          : base.or(
              `customer_name.ilike.%${q}%,company_name.ilike.%${q}%,customer_phone.ilike.%${q}%,customer_email.ilike.%${q}%,account_holder_name.ilike.%${q}%${amountOr}`,
            );

      const cardDigits = q.replace(/\D/g, "");
      const shouldSearchCardLast4 = cardDigits.length >= 2;

      const [{ data: salesData }, { data: paymentMatches }] = await Promise.all([
        query,
        shouldSearchCardLast4
          ? supabase
              .from("payments")
              .select("sale_id")
              .ilike("card_last_four", `%${cardDigits}%`)
              .limit(200)
          : Promise.resolve({ data: [] as Array<{ sale_id: string }> }),
      ]);

      const initialSales = (salesData || []) as SaleSearchResult[];
      const paymentMatchedSaleIds = Array.from(
        new Set((paymentMatches || []).map((row: { sale_id: string }) => row.sale_id).filter(Boolean)),
      );

      const missingSaleIds = paymentMatchedSaleIds.filter(
        (id) => !initialSales.some((sale) => sale.id === id),
      );

      let mergedSales: SaleSearchResult[] = initialSales;
      if (missingSaleIds.length > 0) {
        const { data: additionalSales } = await supabase
          .from("sales")
          .select(
            "id, company_name, agent_id, customer_id, customer_name, customer_phone, customer_email, amount, charged_amount, created_at",
          )
          .neq("status", "rejected")
          .is("deleted_at", null)
          .in("id", missingSaleIds)
          .order("created_at", { ascending: false });
        mergedSales = [...initialSales, ...((additionalSales || []) as SaleSearchResult[])];
      }

      const dedupedSales = Array.from(
        new Map(mergedSales.map((sale) => [sale.id, sale])).values(),
      ).slice(0, 100);
      setSales(dedupedSales);

      if (dedupedSales.length > 0) {
        const [{ data: paymentRows }, { data: cbRows }] = await Promise.all([
          supabase
            .from("payments")
            .select("sale_id, card_last_four, created_at")
            .in(
              "sale_id",
              dedupedSales.map((sale) => sale.id),
            )
            .not("card_last_four", "is", null)
            .order("created_at", { ascending: false }),
          supabase
            .from("chargebacks")
            .select("id, sale_id, status, date, reason, created_at")
            .in(
              "sale_id",
              dedupedSales.map((sale) => sale.id),
            ),
        ]);

        const lastFourBySaleId: Record<string, string> = {};
        for (const row of paymentRows || []) {
          if (!row.sale_id || !row.card_last_four || lastFourBySaleId[row.sale_id]) continue;
          lastFourBySaleId[row.sale_id] = row.card_last_four;
        }
        setSaleCardLastFourById(lastFourBySaleId);

        const salesById = new Map(dedupedSales.map((s) => [s.id, s]));
        const cbsMap: Record<string, ExistingChargebackInfo> = {};
        for (const cb of cbRows || []) {
          if (!cbsMap[cb.sale_id]) {
            const matchedSale = salesById.get(cb.sale_id);
            cbsMap[cb.sale_id] = {
              id: cb.id,
              status: cb.status || "open",
              date: cb.date || (cb.created_at ? cb.created_at.slice(0, 10) : ""),
              reason: cb.reason || "",
              customer_name:
                matchedSale?.customer_name?.trim() ||
                matchedSale?.company_name ||
                "Customer",
              company_name: matchedSale?.company_name || "",
              amount: matchedSale?.charged_amount ?? matchedSale?.amount ?? null,
            };
          }
        }
        setExistingChargebacksBySaleId(cbsMap);
      } else {
        setSaleCardLastFourById({});
        setExistingChargebacksBySaleId({});
      }

      setSalesLoading(false);
    }, 250);

    return () => clearTimeout(timer);
  }, [open, entryMode, saleSearch]);

  const selectedSale = useMemo(
    () => sales.find((s) => s.id === form.sale_id) ?? selectedSaleSnapshot,
    [sales, form.sale_id, selectedSaleSnapshot],
  );

  const selectedSaleExistingCb = form.sale_id
    ? existingChargebacksBySaleId[form.sale_id] ?? null
    : null;

  const isSaleNotAvailable =
    entryMode === "portal" &&
    !salesLoading &&
    saleSearch.trim().length >= 2 &&
    !form.sale_id &&
    sales.length === 0;

  const customerDisplay = !selectedSale
    ? "Select a sale first"
    : selectedSale.customer_name?.trim() || selectedSale.company_name || "—";

  const handleSelectSale = (s: SaleSearchResult, label: string) => {
    const existing = existingChargebacksBySaleId[s.id];
    setShowSaleOptions(false);
    if (existing) {
      // Show clear "Already a Chargeback" pop-up immediately so she knows not to add again
      setDuplicatePopup(existing);
      setSelectedSaleSnapshot(null);
      setForm((f) => ({ ...f, sale_id: "", assigned_to: "" }));
      setSaleSearch(label);
      return;
    }
    setError("");
    setSelectedSaleSnapshot(s);
    setForm((f) => ({ ...f, sale_id: s.id, assigned_to: s.agent_id ?? "" }));
    setSaleSearch(label);
  };

  const handleSwitchToManual = () => {
    const q = saleSearch.trim();
    setEntryMode("manual");
    setShowSaleOptions(false);
    setError("");
    if (q) {
      const parsed = parseChargebackPaste(q, assignableUsers);
      setManual((prev) => ({
        ...prev,
        customer_name: parsed.customer_name || (!q.includes("@") && !/^\d+$/.test(q) ? q : prev.customer_name),
        customer_phone: parsed.customer_phone || prev.customer_phone,
        customer_email: parsed.customer_email || prev.customer_email,
        card_last_four: parsed.card_last_four || prev.card_last_four,
        amount: parsed.amount || prev.amount,
      }));
    }
  };

  const handleAutoFillFromPaste = () => {
    const parsed = parseChargebackPaste(pasteText, assignableUsers);
    const matchedFields: string[] = [];
    if (parsed.customer_name) matchedFields.push("Customer");
    if (parsed.customer_phone) matchedFields.push("Phone");
    if (parsed.customer_email) matchedFields.push("Email");
    if (parsed.card_last_four) matchedFields.push("Card");
    if (parsed.amount) matchedFields.push("Amount");
    if (parsed.company_name) matchedFields.push("Company");
    if (parsed.sale_date) matchedFields.push("Sale Date");
    if (parsed.assigned_to) matchedFields.push("Agent");
    if (parsed.reason) matchedFields.push("Reason");

    setManual((prev) => ({
      customer_name: parsed.customer_name || prev.customer_name,
      customer_phone: parsed.customer_phone || prev.customer_phone,
      customer_email: parsed.customer_email || prev.customer_email,
      company_name: parsed.company_name || prev.company_name,
      card_last_four: parsed.card_last_four || prev.card_last_four,
      amount: parsed.amount || prev.amount,
      sale_date: parsed.sale_date || prev.sale_date,
    }));
    setForm((prev) => ({
      ...prev,
      assigned_to: parsed.assigned_to || prev.assigned_to,
      reason: parsed.reason || prev.reason || pasteText.trim().slice(0, 300),
    }));

    setPasteNotice(
      matchedFields.length > 0
        ? `Auto-filled: ${matchedFields.join(", ")}`
        : "Could not detect structured labels — please fill fields below.",
    );
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      if (entryMode === "portal") {
        if (!form.sale_id) {
          setError(
            isSaleNotAvailable
              ? "Not Available in Portal: Please switch to 'Manual (Not in Portal)' to record this chargeback."
              : "Please select a sale from the search list.",
          );
          setLoading(false);
          return;
        }
        if (selectedSaleExistingCb) {
          setDuplicatePopup(selectedSaleExistingCb);
          setLoading(false);
          return;
        }

        const res = await createChargeback(form);
        if (!res.ok) {
          if (res.code === "DUPLICATE_CHARGEBACK" && res.existingChargeback) {
            setDuplicatePopup(res.existingChargeback);
          } else {
            setError(res.error);
          }
          setLoading(false);
          return;
        }
        onClose();
      } else {
        const res = await createManualChargeback({
          customer_name: manual.customer_name,
          customer_phone: manual.customer_phone,
          customer_email: manual.customer_email,
          company_name: manual.company_name,
          card_last_four: manual.card_last_four,
          amount: Number(manual.amount || 0),
          sale_date: manual.sale_date,
          date: form.date,
          assigned_to: form.assigned_to,
          priority: form.priority,
          reason: form.reason,
          raw_paste: pasteText,
        });

        if (!res.ok) {
          if (res.code === "DUPLICATE_CHARGEBACK" && res.existingChargeback) {
            setDuplicatePopup(res.existingChargeback);
          } else {
            setError(res.error);
          }
          setLoading(false);
          return;
        }
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save chargeback.");
    }
    setLoading(false);
  };

  return (
    <>
      <Dialog open={open} onClose={onClose} className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>New Chargeback</DialogTitle>
        </DialogHeader>

        {/* Mode Switcher */}
        <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-muted/40 p-1">
          <button
            type="button"
            onClick={() => {
              setEntryMode("portal");
              setError("");
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              entryMode === "portal"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Search Portal Sale
          </button>
          <button
            type="button"
            onClick={() => {
              setEntryMode("manual");
              setError("");
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              entryMode === "manual"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Manual (Sale Not in Portal)
          </button>
        </div>

        {/* Clear "Not Available in Portal" heading banner when search returns 0 results */}
        {isSaleNotAvailable && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
              <div>
                <p className="text-sm font-bold text-amber-600 dark:text-amber-400">
                  Not Available in Portal
                </p>
                <p className="text-xs text-muted-foreground">
                  No matching sale found in the portal (for example, an older Aug/Sep sale). You can record it manually below.
                </p>
              </div>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={handleSwitchToManual}>
              <FileText className="mr-1.5 h-3.5 w-3.5" />
              Record Manually
            </Button>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="mt-4 space-y-4 overflow-y-auto px-0.5"
          style={{ maxHeight: "calc(100vh - 230px)" }}
        >
          {entryMode === "portal" ? (
            <>
              <div className="space-y-1.5">
                <label htmlFor="sale_search" className="text-sm font-medium text-foreground">
                  Check / Search Sale
                </label>
                <div className="relative">
                  <Input
                    id="sale_search"
                    aria-label="Sale"
                    placeholder="Search by customer name, phone, email, amount, or card last 4..."
                    value={saleSearch}
                    className={saleSearch ? "pr-10" : undefined}
                    onFocus={() => setShowSaleOptions(true)}
                    onBlur={() => setTimeout(() => setShowSaleOptions(false), 150)}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSaleSearch(next);
                      setShowSaleOptions(true);
                      setSelectedSaleSnapshot(null);
                      setError("");
                      setForm((f) => ({ ...f, sale_id: "", assigned_to: "" }));
                    }}
                  />
                  {saleSearch && (
                    <button
                      type="button"
                      aria-label="Clear selected sale"
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-1 text-red-500 transition-colors hover:bg-red-500/10 hover:text-red-400"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setSaleSearch("");
                        setSelectedSaleSnapshot(null);
                        setShowSaleOptions(false);
                        setError("");
                        setForm((f) => ({ ...f, sale_id: "", assigned_to: "" }));
                      }}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                  {showSaleOptions && (
                    <div className="absolute z-50 mt-1 w-full rounded-md border border-input bg-background shadow-lg">
                      <div className="max-h-64 overflow-y-auto py-1">
                        {salesLoading ? (
                          <p className="px-3 py-2 text-sm text-muted-foreground">Checking portal sales...</p>
                        ) : sales.length === 0 ? (
                          <div className="px-3 py-3 space-y-2">
                            <p className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                              Not Available in Portal
                            </p>
                            <p className="text-xs text-muted-foreground">
                              This sale is not in the portal. Record it manually instead:
                            </p>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={handleSwitchToManual}
                            >
                              Switch to Manual Entry
                            </Button>
                          </div>
                        ) : (
                          sales.map((s) => {
                            const cardLastFour = saleCardLastFourById[s.id];
                            const existingCb = existingChargebacksBySaleId[s.id];
                            const label = s.customer_name
                              ? `${s.customer_name} — ${s.company_name}${s.customer_phone ? ` (${s.customer_phone})` : ""}${s.charged_amount != null ? ` — $${Number(s.charged_amount).toFixed(2)}` : ""}${cardLastFour ? ` — Card ****${cardLastFour}` : ""}`
                              : `${s.company_name}${s.customer_phone ? ` (${s.customer_phone})` : ""}${s.charged_amount != null ? ` — $${Number(s.charged_amount).toFixed(2)}` : ""}${cardLastFour ? ` — Card ****${cardLastFour}` : ""}`;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted ${
                                  existingCb ? "bg-amber-500/10" : ""
                                }`}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  handleSelectSale(s, label);
                                }}
                              >
                                <span className="truncate">{label}</span>
                                {existingCb && (
                                  <Badge variant="warning" className="shrink-0 text-[10px]">
                                    Already a Chargeback ({existingCb.status})
                                  </Badge>
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                      <p className="border-t border-input px-3 py-1.5 text-xs text-muted-foreground">
                        {sales.length >= 100
                          ? "Showing first 100 results. Keep typing to narrow your search."
                          : `${sales.length} sale${sales.length === 1 ? "" : "s"} found`}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="chargeback_customer_display" className="text-sm font-medium text-foreground">
                  Customer
                </label>
                <div
                  id="chargeback_customer_display"
                  className="flex min-h-11 w-full items-center justify-between rounded-md border border-input bg-muted/40 px-3.5 py-2 text-sm text-muted-foreground"
                >
                  <span>{customerDisplay}</span>
                  {selectedSale && !selectedSaleExistingCb && (
                    <Badge variant="success" className="gap-1 text-[10px]">
                      <CheckCircle2 className="h-3 w-3" />
                      Ready to Add
                    </Badge>
                  )}
                </div>
              </div>
            </>
          ) : (
            /* Manual (Not in Portal) + Smart Auto-Fill from Teams Chat */
            <div className="space-y-4 rounded-xl border border-border bg-muted/20 p-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Paste Sale Details (From Teams Chat)
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleAutoFillFromPaste}
                    disabled={!pasteText.trim()}
                    className="h-7 text-xs"
                  >
                    Auto-Fill Details
                  </Button>
                </div>
                <Textarea
                  placeholder="Paste customer and sale details here..."
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  className="min-h-[76px] text-xs"
                />
                {pasteNotice && (
                  <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {pasteNotice}
                  </p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  id="manual_customer_name"
                  label="Customer Name"
                  placeholder="Full name"
                  value={manual.customer_name}
                  onChange={(e) => setManual((m) => ({ ...m, customer_name: e.target.value }))}
                  required
                />
                <Input
                  id="manual_phone"
                  label="Phone"
                  placeholder="Customer phone"
                  value={manual.customer_phone}
                  onChange={(e) => setManual((m) => ({ ...m, customer_phone: e.target.value }))}
                />
                <Input
                  id="manual_email"
                  label="Email"
                  type="email"
                  placeholder="Customer email"
                  value={manual.customer_email}
                  onChange={(e) => setManual((m) => ({ ...m, customer_email: e.target.value }))}
                />
                <Input
                  id="manual_company"
                  label="Company / Merchant"
                  placeholder="e.g. AT&T, Utility, Merchant"
                  value={manual.company_name}
                  onChange={(e) => setManual((m) => ({ ...m, company_name: e.target.value }))}
                />
                <Input
                  id="manual_amount"
                  label="Charged Amount ($)"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={manual.amount}
                  onChange={(e) => setManual((m) => ({ ...m, amount: e.target.value }))}
                  required
                />
                <Input
                  id="manual_card"
                  label="Card Last 4"
                  maxLength={4}
                  placeholder="1234"
                  value={manual.card_last_four}
                  onChange={(e) =>
                    setManual((m) => ({
                      ...m,
                      card_last_four: e.target.value.replace(/\D/g, "").slice(0, 4),
                    }))
                  }
                />
                <DateField
                  id="manual_sale_date"
                  label="Original Sale Date (Optional)"
                  value={manual.sale_date}
                  onChange={(val) => setManual((m) => ({ ...m, sale_date: val }))}
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Select
              id="assigned_to"
              label="Assign to"
              aria-label="Assign to"
              options={assignableUsers.map((u) => ({
                value: u.id,
                label: `${u.full_name} (${u.role.replace("_", " ")})`,
              }))}
              placeholder="Select a user"
              value={form.assigned_to}
              onChange={(e) => setForm((f) => ({ ...f, assigned_to: e.target.value }))}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <DateField
              id="date"
              label="Chargeback Date"
              value={form.date}
              onChange={(value) => setForm((f) => ({ ...f, date: value }))}
              required
            />
            <Select
              id="priority"
              label="Priority"
              options={CHARGEBACK_PRIORITIES}
              value={form.priority}
              onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as ChargebackPriority }))}
              required
            />
          </div>

          <Textarea
            id="reason"
            label="Reason"
            placeholder="Describe the reason for this chargeback..."
            value={form.reason}
            onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
          />

          {error && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? <Spinner /> : entryMode === "manual" ? "Save Manual Chargeback" : "Create Chargeback"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      {/* Pop-up Warning: Sale Already Has a Chargeback */}
      {duplicatePopup && (
        <Dialog open={!!duplicatePopup} onClose={() => setDuplicatePopup(null)} className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <span>Already a Chargeback!</span>
            </DialogTitle>
          </DialogHeader>
          <div className="mt-3 space-y-3 text-sm">
            <p className="text-muted-foreground">
              This sale is <strong>already recorded as a chargeback</strong> in the portal. You do not need to add it again.
            </p>
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Customer:</span>
                <span className="font-semibold text-foreground">{duplicatePopup.customer_name}</span>
              </div>
              {duplicatePopup.company_name && (
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Company:</span>
                  <span className="font-medium text-foreground">{duplicatePopup.company_name}</span>
                </div>
              )}
              {duplicatePopup.amount != null && (
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Amount:</span>
                  <span className="font-semibold text-foreground">${Number(duplicatePopup.amount).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Chargeback Date:</span>
                <span className="font-medium text-foreground">{duplicatePopup.date || "Recorded earlier"}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Current Status:</span>
                <Badge variant="warning" className="text-[10px] capitalize">
                  {duplicatePopup.status}
                </Badge>
              </div>
              {duplicatePopup.reason && (
                <div className="pt-1 border-t border-amber-500/20">
                  <span className="text-muted-foreground">Reason: </span>
                  <span className="text-foreground">{duplicatePopup.reason}</span>
                </div>
              )}
            </div>
          </div>
          <DialogFooter className="mt-5">
            {onOpenExistingCase && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const id = duplicatePopup.id;
                  setDuplicatePopup(null);
                  onOpenExistingCase(id);
                }}
              >
                View Existing Case
              </Button>
            )}
            <Button type="button" onClick={() => setDuplicatePopup(null)}>
              OK, Got It
            </Button>
          </DialogFooter>
        </Dialog>
      )}
    </>
  );
}
