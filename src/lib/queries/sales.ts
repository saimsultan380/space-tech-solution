import { parsePageSize } from "@/lib/page-size";
import { createClient } from "@/lib/supabase/client";
import { sanitizeFilterValue } from "@/lib/utils";
import type { Sale } from "@/lib/types";

export interface SalesStats {
  totalRecords: number;
  totalAmount: number;
  grossChargedAmount: number;
  chargebackImpactedAmount: number;
  totalChargedAmount: number;
  avgChargedAmount: number;
  utilityCount: number;
  insuranceCount: number;
  duplicateCount: number;
}

const SALE_LIST_SELECT =
  "id, sale_type, subtype, status, amount, discount, charged_amount, company_name, customer_name, customer_email, customer_phone, sale_date, created_at, agent_id, processor_id, account_holder_name, card_last_four, utility_company_service_number, utility_company_phone, policy_holder_name, bill_payment_status, customer:customers(id, name, email, phone, account_no), agent:users!sales_agent_id_fkey(id, full_name), processor:users!sales_processor_id_fkey(id, full_name)";

function applySalesFilters(
  query: any,
  filters?: {
    status?: string;
    sale_type?: string;
    subtype?: string;
    agent_id?: string;
    from_date?: string;
    to_date?: string;
    search?: string;
  },
) {
  let next = query.is("deleted_at", null);

  if (filters?.status && filters.status !== "all") {
    next = next.eq("status", filters.status);
  }
  if (filters?.sale_type && filters.sale_type !== "all") {
    next = next.eq("sale_type", filters.sale_type);
  }
  if (filters?.subtype && filters.subtype !== "all") {
    if (filters.subtype === "bill_premium") {
      next = next.in("subtype", ["bill", "premium"]);
    } else {
      next = next.eq("subtype", filters.subtype);
    }
  }
  if (filters?.agent_id && filters.agent_id !== "all") {
    next = next.eq("agent_id", filters.agent_id);
  }
  if (filters?.from_date) {
    next = next.gte("sale_date", filters.from_date);
  }
  if (filters?.to_date) {
    next = next.lte("sale_date", filters.to_date);
  }

  const searchTerm = filters?.search?.trim();
  if (searchTerm) {
    const safe = sanitizeFilterValue(searchTerm);
    const like = `%${safe}%`;
    const numericSearch = Number(searchTerm.replace(/[^0-9.-]/g, ""));
    const isNumericSearch =
      Number.isFinite(numericSearch) &&
      searchTerm.replace(/[^0-9.-]/g, "").length > 0;
    const textMatch = `customer_name.ilike.${like},customer_email.ilike.${like},customer_phone.ilike.${like},company_name.ilike.${like},utility_company_service_number.ilike.${like},policy_holder_name.ilike.${like},account_holder_name.ilike.${like},card_last_four.ilike.${like}`;
    const amountMatch = isNumericSearch
      ? `amount.eq.${numericSearch},charged_amount.eq.${numericSearch}`
      : "";
    const textOrAmount = amountMatch ? `${textMatch},${amountMatch}` : textMatch;
    next = next.or(textOrAmount);
  }

  return next;
}

function emptyStats(): SalesStats {
  return {
    totalRecords: 0,
    totalAmount: 0,
    grossChargedAmount: 0,
    chargebackImpactedAmount: 0,
    totalChargedAmount: 0,
    avgChargedAmount: 0,
    utilityCount: 0,
    insuranceCount: 0,
    duplicateCount: 0,
  };
}

async function fetchSalesStatsRpc(
  supabase: ReturnType<typeof createClient>,
  filters?: {
    sale_type?: string;
    agent_id?: string;
    from_date?: string;
    to_date?: string;
    search?: string;
  },
): Promise<SalesStats | null> {
  const agentId =
    filters?.agent_id && filters.agent_id !== "all" ? filters.agent_id : null;
  const saleType =
    filters?.sale_type && filters.sale_type !== "all" ? filters.sale_type : null;

  // RPC added in migration 058; cast until generated types are refreshed in all envs.
  const { data, error } = await (supabase as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>;
  }).rpc("get_filtered_sales_stats", {
    p_sale_type: saleType,
    p_agent_id: agentId,
    p_from_date: filters?.from_date
      ? `${filters.from_date}T00:00:00.000Z`
      : null,
    p_to_date: filters?.to_date ? `${filters.to_date}T23:59:59.999Z` : null,
    p_search: filters?.search?.trim() || null,
  });

  if (error || !data) return null;

  const row = data as {
    total_records?: number;
    total_amount?: number;
    gross_charged_amount?: number;
    chargeback_impacted_amount?: number;
    utility_count?: number;
    insurance_count?: number;
  };

  const totalRecords = Number(row.total_records || 0);
  const grossChargedAmount = Number(row.gross_charged_amount || 0);
  const chargebackImpactedAmount = Number(row.chargeback_impacted_amount || 0);
  const netTotalChargedAmount = grossChargedAmount - chargebackImpactedAmount;

  return {
    totalRecords,
    totalAmount: Number(row.total_amount || 0),
    grossChargedAmount,
    chargebackImpactedAmount,
    totalChargedAmount: netTotalChargedAmount,
    avgChargedAmount:
      totalRecords > 0 ? netTotalChargedAmount / totalRecords : 0,
    utilityCount: Number(row.utility_count || 0),
    insuranceCount: Number(row.insurance_count || 0),
    duplicateCount: 0,
  };
}

/** Fallback if RPC is not deployed yet — capped to avoid downloading entire table. */
async function fetchSalesStatsFallback(
  supabase: ReturnType<typeof createClient>,
  filters?: {
    status?: string;
    sale_type?: string;
    agent_id?: string;
    from_date?: string;
    to_date?: string;
    search?: string;
  },
): Promise<SalesStats> {
  const statsQuery = applySalesFilters(
    supabase
      .from("sales")
      .select("id, sale_type, amount, charged_amount, chargebacks(sale_id)")
      .limit(2000),
    filters,
  );

  const { data: statsRows, error: statsError } = await statsQuery;
  if (statsError) throw new Error(statsError.message);

  const rows = (statsRows || []) as Array<{
    id: string;
    sale_type: string | null;
    amount: number | null;
    charged_amount: number | null;
    chargebacks: Array<{ sale_id: string }> | null;
  }>;

  let chargebackImpactedAmount = 0;
  const totals = rows.reduce(
    (acc, row) => {
      const amount = Number(row.amount || 0);
      const charged = Number(row.charged_amount || 0);
      acc.totalAmount += amount;
      acc.totalChargedAmount += charged;
      if (row.sale_type === "utility") acc.utilityCount += 1;
      if (row.sale_type === "insurance") acc.insuranceCount += 1;
      if (row.chargebacks && row.chargebacks.length > 0) {
        chargebackImpactedAmount += charged;
      }
      return acc;
    },
    {
      totalAmount: 0,
      totalChargedAmount: 0,
      utilityCount: 0,
      insuranceCount: 0,
    },
  );

  const netTotalChargedAmount =
    totals.totalChargedAmount - chargebackImpactedAmount;
  const totalRecords = rows.length;

  return {
    totalRecords,
    totalAmount: totals.totalAmount,
    grossChargedAmount: totals.totalChargedAmount,
    chargebackImpactedAmount,
    totalChargedAmount: netTotalChargedAmount,
    avgChargedAmount:
      totalRecords > 0 ? netTotalChargedAmount / totalRecords : 0,
    utilityCount: totals.utilityCount,
    insuranceCount: totals.insuranceCount,
    duplicateCount: 0,
  };
}

export async function getDuplicateSaleIds(
  supabase: ReturnType<typeof createClient>,
): Promise<Set<string>> {
  const { data: sales } = await supabase
    .from("sales")
    .select("id, customer_phone, utility_company_service_number")
    .is("deleted_at", null)
    .limit(3000);

  const phoneMap = new Map<string, string[]>();
  const servMap = new Map<string, string[]>();
  const dupSaleIds = new Set<string>();

  for (const s of sales || []) {
    const p = (s.customer_phone || "").replace(/\D/g, "").slice(-10);
    const acc = (s.utility_company_service_number || "").trim();
    if (p && p.length >= 7) {
      if (!phoneMap.has(p)) phoneMap.set(p, []);
      phoneMap.get(p)!.push(s.id);
    }
    if (acc && acc.length >= 4) {
      if (!servMap.has(acc)) servMap.set(acc, []);
      servMap.get(acc)!.push(s.id);
    }
  }

  for (const [, ids] of phoneMap) {
    if (ids.length > 1) ids.forEach((id) => dupSaleIds.add(id));
  }
  for (const [, ids] of servMap) {
    if (ids.length > 1) ids.forEach((id) => dupSaleIds.add(id));
  }

  return dupSaleIds;
}

export async function getSales(filters?: {
  status?: string;
  sale_type?: string;
  subtype?: string;
  agent_id?: string;
  from_date?: string;
  to_date?: string;
  page?: number;
  pageSize?: number;
  search?: string;
  duplicates_only?: string | boolean;
}): Promise<{
  data: Sale[];
  count: number;
  page: number;
  pageSize: number;
  totalPages: number;
  stats: SalesStats;
}> {
  const supabase = createClient();
  const page = filters?.page || 1;
  const pageSize = parsePageSize(filters?.pageSize);
  const offset = (page - 1) * pageSize;

  const dupSaleIdsPromise = getDuplicateSaleIds(supabase);

  let query = supabase
    .from("sales")
    .select(SALE_LIST_SELECT, { count: "exact" })
    .order("created_at", { ascending: false });

  query = applySalesFilters(query, filters);

  const isDuplicatesOnly =
    filters?.duplicates_only === "true" || filters?.duplicates_only === true;

  if (isDuplicatesOnly) {
    const dupIds = Array.from(await dupSaleIdsPromise);
    query = query.in(
      "id",
      dupIds.length > 0 ? dupIds : ["00000000-0000-0000-0000-000000000000"],
    );
  }

  const statsPromise =
    filters?.subtype && filters.subtype !== "all"
      ? fetchSalesStatsFallback(supabase, filters)
      : fetchSalesStatsRpc(supabase, filters).then(
          (s) => s || fetchSalesStatsFallback(supabase, filters),
        );

  const [{ data, error, count }, rpcStats, dupSaleIds] = await Promise.all([
    query.range(offset, offset + pageSize - 1),
    statsPromise,
    dupSaleIdsPromise,
  ]);

  if (error) throw new Error(error.message);

  const salesRows = (data || []) as unknown as Sale[];
  const saleIds = salesRows.map((sale) => sale.id);
  if (saleIds.length > 0) {
    const [{ data: charges }, { data: cbRows, error: cbError }] = await Promise.all([
      (supabase as any)
        .from("sale_charge_requests")
        .select(
          "id, sale_id, agent_id, merchant_user_id, status, viewed_at, charging_at, decided_at, decline_reason, remarks, created_at, merchant:users!sale_charge_requests_merchant_user_id_fkey(full_name)",
        )
        .in("sale_id", saleIds),
      supabase
        .from("chargebacks")
        .select("id, sale_id, status, date, reason")
        .in("sale_id", saleIds)
        .order("created_at", { ascending: false }),
    ]);

    if (cbError) {
      console.error("[getSales/queries] chargeback query error:", cbError.message);
    }

    const bySale = new Map<string, Sale["charge_request"]>();
    for (const charge of charges || []) {
      bySale.set(charge.sale_id, {
        id: charge.id,
        sale_id: charge.sale_id,
        agent_id: charge.agent_id,
        merchant_user_id: charge.merchant_user_id,
        status: charge.status,
        viewed_at: charge.viewed_at,
        charging_at: charge.charging_at,
        decided_at: charge.decided_at,
        decline_reason: charge.decline_reason,
        remarks: charge.remarks ?? charge.decline_reason ?? null,
        created_at: charge.created_at,
        merchant_name: charge.merchant?.full_name ?? null,
      });
    }

    const cbBySale = new Map<
      string,
      { id: string; status: any; date: string | null; reason: string | null }
    >();
    for (const cb of cbRows || []) {
      const sid = String(cb.sale_id);
      if (!cbBySale.has(sid)) {
        cbBySale.set(sid, {
          id: String(cb.id),
          status: cb.status ?? null,
          date: cb.date ?? null,
          reason: cb.reason ?? null,
        });
      }
    }

    for (const sale of salesRows) {
      sale.charge_request = bySale.get(sale.id) ?? null;
      const cb = cbBySale.get(String(sale.id));
      sale.has_chargeback = Boolean(cb);
      sale.chargeback_id = cb?.id ?? null;
      sale.chargeback_status = cb?.status ?? null;
      sale.chargeback_date = cb?.date ?? null;
      sale.chargeback_reason = cb?.reason ?? null;
      sale.is_duplicate = dupSaleIds.has(sale.id);
      sale.duplicate_reason = sale.is_duplicate
        ? "Shares phone number or utility account with another sale"
        : null;
    }
  }

  const stats =
    rpcStats ?? (await fetchSalesStatsFallback(supabase, filters)) ?? emptyStats();
  stats.duplicateCount = dupSaleIds.size;

  return {
    data: salesRows,
    count: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize),
    stats,
  };
}

export async function getAllSalesForExport(filters?: {
  status?: string;
  sale_type?: string;
  subtype?: string;
  agent_id?: string;
  from_date?: string;
  to_date?: string;
  search?: string;
}): Promise<Sale[]> {
  const supabase = createClient();
  let query = supabase
    .from("sales")
    .select(SALE_LIST_SELECT)
    .order("created_at", { ascending: false })
    .limit(5000);

  query = applySalesFilters(query, filters);
  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const salesRows = (data || []) as unknown as Sale[];
  const saleIds = salesRows.map((sale) => sale.id);
  if (saleIds.length > 0) {
    const { data: cbRows, error: cbError } = await supabase
      .from("chargebacks")
      .select("id, sale_id, status, date, reason")
      .in("sale_id", saleIds)
      .order("created_at", { ascending: false });

    if (cbError) {
      console.error("[getAllSalesForExport] chargeback query error:", cbError.message);
    }

    const cbBySale = new Map<
      string,
      { id: string; status: any; date: string | null; reason: string | null }
    >();
    for (const cb of cbRows || []) {
      const sid = String(cb.sale_id);
      if (!cbBySale.has(sid)) {
        cbBySale.set(sid, {
          id: String(cb.id),
          status: cb.status ?? null,
          date: cb.date ?? null,
          reason: cb.reason ?? null,
        });
      }
    }

    const dupSaleIds = await getDuplicateSaleIds(supabase);
    for (const sale of salesRows) {
      const cb = cbBySale.get(String(sale.id));
      sale.has_chargeback = Boolean(cb);
      sale.chargeback_id = cb?.id ?? null;
      sale.chargeback_status = cb?.status ?? null;
      sale.chargeback_date = cb?.date ?? null;
      sale.chargeback_reason = cb?.reason ?? null;
      sale.is_duplicate = dupSaleIds.has(sale.id);
      sale.duplicate_reason = sale.is_duplicate
        ? "Shares phone number or utility account with another sale"
        : null;
    }
  }

  return salesRows;
}
