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
  chargebackCount: number;
  uncheckedCount: number;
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
    chargebackCount: 0,
    uncheckedCount: 0,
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
    chargebackCount: 0,
    uncheckedCount: 0,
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
  let chargebackCount = 0;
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
        chargebackCount += 1;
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
    chargebackCount,
    uncheckedCount: 0,
  };
}

/**
 * Computes filtered chargeback IDs and unchecked (0 active notes & no chargeback)
 * sale IDs in created_at DESC order, paginating past PostgREST's 1000-row cap.
 */
async function getFilteredStatusBuckets(
  supabase: ReturnType<typeof createClient>,
  filters?: {
    status?: string;
    sale_type?: string;
    subtype?: string;
    agent_id?: string;
    from_date?: string;
    to_date?: string;
    search?: string;
  },
): Promise<{ chargebackIds: string[]; uncheckedIds: string[] }> {
  type BucketRow = {
    id: string;
    chargebacks: Array<{ sale_id: string }> | null;
    notes: Array<{ id: string; deleted_at: string | null }> | null;
  };

  const chargebackIds: string[] = [];
  const uncheckedIds: string[] = [];

  for (let from = 0; ; from += 1000) {
    const query = applySalesFilters(
      supabase
        .from("sales")
        .select("id, chargebacks(sale_id), notes(id, deleted_at)")
        .order("created_at", { ascending: false })
        .range(from, from + 999),
      filters,
    );

    const { data, error } = await query;
    if (error || !data || data.length === 0) break;

    for (const row of data as unknown as BucketRow[]) {
      const hasChargeback = Boolean(row.chargebacks && row.chargebacks.length > 0);
      if (hasChargeback) {
        chargebackIds.push(row.id);
        continue;
      }
      const hasActiveNote = Boolean(
        row.notes && row.notes.some((n) => !n.deleted_at),
      );
      if (!hasActiveNote) {
        uncheckedIds.push(row.id);
      }
    }

    if (data.length < 1000) break;
  }

  return { chargebackIds, uncheckedIds };
}

export interface DuplicateGroupMeta {
  groupId: string;
  count: number;
  reason: string;
  peerIds: string[];
}

export interface DuplicateGroupsResult {
  dupIds: Set<string>;
  metaById: Map<string, DuplicateGroupMeta>;
  groupById: Map<string, string[]>;
  orderedDupIds: string[];
}

function normPhone10(v: string | null | undefined): string {
  const digits = (v || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits.length >= 7 ? digits.slice(-10) : "";
}

function isUsTollFree10(digits10: string): boolean {
  return /^(800|888|877|866|855|844|833)\d{7}$/.test(digits10);
}

function isPlaceholderDigits(digits: string): boolean {
  if (!digits) return true;
  if (/^(\d)\1+$/.test(digits)) return true;
  return digits === "1234567890" || digits === "0123456789";
}

function looksLikeFormattedUsPhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (/^\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}$/.test(trimmed)) return true;
  const digits = trimmed.replace(/\D/g, "");
  const d10 = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return d10.length === 10 && isUsTollFree10(d10);
}

function namesLikelyMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const clean = (s: string | null | undefined) =>
    (s || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const na = clean(a);
  const nb = clean(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const ta = na.split(" ").filter((t) => t.length >= 2);
  const tb = nb.split(" ").filter((t) => t.length >= 2);
  if (ta.length === 0 || tb.length === 0) return false;
  return ta[0] === tb[0] && ta[ta.length - 1] === tb[tb.length - 1];
}

export async function getDuplicateGroups(
  supabase: ReturnType<typeof createClient>,
): Promise<DuplicateGroupsResult> {
  type DupRow = {
    id: string;
    customer_name: string | null;
    customer_phone: string | null;
    utility_company_service_number: string | null;
    utility_company_phone: string | null;
    created_at: string;
    customer: { account_no: string | null } | Array<{ account_no: string | null }> | null;
  };

  // Paginate past PostgREST's 1000-row cap so older/newer sale pairs are never missed.
  const allSales: DupRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("sales")
      .select(
        "id, customer_name, customer_phone, utility_company_service_number, utility_company_phone, created_at, customer:customers(account_no)",
      )
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .range(from, from + 999);

    if (error || !data || data.length === 0) break;
    allSales.push(...(data as unknown as DupRow[]));
    if (data.length < 1000) break;
  }

  const parent = new Map<string, string>();
  const find = (x: string): string => {
    while (parent.get(x) !== x) {
      const p = parent.get(x)!;
      parent.set(x, parent.get(p)!);
      x = p;
    }
    return x;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  const phoneBuckets = new Map<string, DupRow[]>();
  const accBuckets = new Map<string, DupRow[]>();

  for (const r of allSales) {
    parent.set(r.id, r.id);

    const p = normPhone10(r.customer_phone);
    const ucp = normPhone10(r.utility_company_phone);
    if (p && !isUsTollFree10(p) && !isPlaceholderDigits(p) && p !== ucp) {
      if (!phoneBuckets.has(p)) phoneBuckets.set(p, []);
      phoneBuckets.get(p)!.push(r);
    }

    const cust = Array.isArray(r.customer) ? r.customer[0] : r.customer;
    const rawCustAcc = (cust?.account_no || "").trim();
    const rawServ = (r.utility_company_service_number || "").trim();
    // utility_company_service_number often holds the utility's customer-service phone (e.g. PG&E 800-743-5000);
    // skip any phone-like value so unrelated customers of the same utility company are never paired.
    const candidateAcc =
      rawCustAcc && !looksLikeFormattedUsPhone(rawCustAcc)
        ? rawCustAcc
        : rawServ && !looksLikeFormattedUsPhone(rawServ)
          ? rawServ
          : "";

    const accDigits = candidateAcc.replace(/\D/g, "");
    if (
      candidateAcc &&
      candidateAcc.length >= 5 &&
      !(ucp && normPhone10(candidateAcc) === ucp) &&
      !isPlaceholderDigits(accDigits)
    ) {
      const key = candidateAcc.toUpperCase();
      if (!accBuckets.has(key)) accBuckets.set(key, []);
      accBuckets.get(key)!.push(r);
    }
  }

  const matchedPhonesById = new Map<string, Set<string>>();
  for (const [phone, rows] of phoneBuckets) {
    if (rows.length > 1) {
      for (let i = 0; i < rows.length; i++) {
        if (!matchedPhonesById.has(rows[i].id)) matchedPhonesById.set(rows[i].id, new Set());
        matchedPhonesById.get(rows[i].id)!.add(phone);
        if (i > 0) union(rows[0].id, rows[i].id);
      }
    }
  }

  const matchedAccsById = new Map<string, Set<string>>();
  for (const [acc, rows] of accBuckets) {
    if (rows.length > 1) {
      for (let i = 0; i < rows.length; i++) {
        for (let j = i + 1; j < rows.length; j++) {
          if (namesLikelyMatch(rows[i].customer_name, rows[j].customer_name)) {
            union(rows[i].id, rows[j].id);
            if (!matchedAccsById.has(rows[i].id)) matchedAccsById.set(rows[i].id, new Set());
            if (!matchedAccsById.has(rows[j].id)) matchedAccsById.set(rows[j].id, new Set());
            matchedAccsById.get(rows[i].id)!.add(acc);
            matchedAccsById.get(rows[j].id)!.add(acc);
          }
        }
      }
    }
  }

  const rawGroups = new Map<string, DupRow[]>();
  for (const r of allSales) {
    const root = find(r.id);
    if (!rawGroups.has(root)) rawGroups.set(root, []);
    rawGroups.get(root)!.push(r);
  }

  const dupGroups = Array.from(rawGroups.values())
    .filter((g) => g.length > 1)
    .map((g) => {
      const sorted = [...g].sort((a, b) => b.created_at.localeCompare(a.created_at));
      const groupId = [...g].map((r) => r.id).sort()[0];
      return {
        groupId,
        rows: sorted,
        latestAt: sorted[0].created_at,
      };
    })
    .sort((a, b) => b.latestAt.localeCompare(a.latestAt));

  const dupIds = new Set<string>();
  const metaById = new Map<string, DuplicateGroupMeta>();
  const groupById = new Map<string, string[]>();
  const orderedDupIds: string[] = [];

  for (const group of dupGroups) {
    const peerIds = group.rows.map((r) => r.id);
    groupById.set(group.groupId, peerIds);

    const phones = new Set<string>();
    const accs = new Set<string>();
    for (const r of group.rows) {
      matchedPhonesById.get(r.id)?.forEach((p) => phones.add(p));
      matchedAccsById.get(r.id)?.forEach((a) => accs.add(a));
    }

    const parts: string[] = [];
    if (phones.size > 0) parts.push(`phone ${Array.from(phones).join(", ")}`);
    if (accs.size > 0) parts.push(`account ${Array.from(accs).join(", ")}`);
    const reason = `${group.rows.length} sales share ${parts.join(" & ") || "customer details"}`;

    for (const r of group.rows) {
      dupIds.add(r.id);
      orderedDupIds.push(r.id);
      metaById.set(r.id, {
        groupId: group.groupId,
        count: group.rows.length,
        reason,
        peerIds,
      });
    }
  }

  return { dupIds, metaById, groupById, orderedDupIds };
}

export async function getDuplicateSaleIds(
  supabase: ReturnType<typeof createClient>,
): Promise<Set<string>> {
  const { dupIds } = await getDuplicateGroups(supabase);
  return dupIds;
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
  dup_group?: string;
  unchecked_only?: string | boolean;
  chargebacks_only?: string | boolean;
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

  const dupGroupsPromise = getDuplicateGroups(supabase);
  const statusBucketsPromise = getFilteredStatusBuckets(supabase, filters);

  const isDupGroupFilter = Boolean(filters?.dup_group?.trim());
  const isDuplicatesOnly =
    isDupGroupFilter ||
    filters?.duplicates_only === "true" ||
    filters?.duplicates_only === true;
  const isUncheckedOnly =
    !isDuplicatesOnly &&
    (filters?.unchecked_only === "true" || filters?.unchecked_only === true);
  const isChargebacksOnly =
    !isDuplicatesOnly &&
    !isUncheckedOnly &&
    (filters?.chargebacks_only === "true" || filters?.chargebacks_only === true);

  let salesRows: Sale[] = [];
  let count = 0;
  let dupGroupsResult: DuplicateGroupsResult;
  let statusBuckets: { chargebackIds: string[]; uncheckedIds: string[] };
  let rpcStats: SalesStats | null = null;

  if (isDuplicatesOnly) {
    [dupGroupsResult, statusBuckets] = await Promise.all([
      dupGroupsPromise,
      statusBucketsPromise,
    ]);
    const { dupIds, metaById, groupById, orderedDupIds } = dupGroupsResult;

    const orderIndex = new Map<string, number>();
    orderedDupIds.forEach((id, idx) => orderIndex.set(id, idx));

    let matchedIds: string[] = [];

    if (isDupGroupFilter) {
      const groupIds = groupById.get(filters!.dup_group!.trim()) || [];
      if (filters?.agent_id && filters.agent_id !== "all") {
        // Respect agent scoping if selected
        const { data: scopedRows } = groupIds.length
          ? await applySalesFilters(
              supabase.from("sales").select("id").in("id", groupIds),
              filters,
            )
          : { data: [] };
        matchedIds = ((scopedRows || []) as Array<{ id: string }>).map((r) => r.id);
      } else {
        matchedIds = [...groupIds];
      }
    } else {
      const hasNarrowingFilters = Boolean(
        (filters?.status && filters.status !== "all") ||
          (filters?.sale_type && filters.sale_type !== "all") ||
          (filters?.subtype && filters.subtype !== "all") ||
          (filters?.agent_id && filters.agent_id !== "all") ||
          filters?.from_date ||
          filters?.to_date ||
          filters?.search?.trim(),
      );

      if (!hasNarrowingFilters) {
        matchedIds = [...orderedDupIds];
      } else {
        const allDupIdList = Array.from(dupIds);
        if (allDupIdList.length > 0) {
          // Query matching IDs across dupIds (chunked by 500 to keep URL limits safe)
          const foundIds = new Set<string>();
          for (let i = 0; i < allDupIdList.length; i += 500) {
            const chunk = allDupIdList.slice(i, i + 500);
            const { data: idRows, error: idErr } = await applySalesFilters(
              supabase.from("sales").select("id").in("id", chunk).limit(1000),
              filters,
            );
            if (idErr) throw new Error(idErr.message);
            for (const r of (idRows || []) as Array<{ id: string }>) {
              foundIds.add(r.id);
            }
          }

          // When searching by name/text in Duplicate view without explicit agent narrowing,
          // include peer entries from the matched duplicate group so all 2+ entries appear together.
          if (
            filters?.search?.trim() &&
            (!filters?.agent_id || filters.agent_id === "all")
          ) {
            for (const id of Array.from(foundIds)) {
              const meta = metaById.get(id);
              meta?.peerIds.forEach((pid) => foundIds.add(pid));
            }
          }

          matchedIds = Array.from(foundIds);
        }
      }

      matchedIds.sort(
        (a, b) => (orderIndex.get(a) ?? 999999) - (orderIndex.get(b) ?? 999999),
      );
    }

    count = matchedIds.length;
    const pageIds = matchedIds.slice(offset, offset + pageSize);

    if (pageIds.length > 0) {
      const { data, error } = await supabase
        .from("sales")
        .select(SALE_LIST_SELECT)
        .in("id", pageIds);
      if (error) throw new Error(error.message);

      const pageOrder = new Map<string, number>();
      pageIds.forEach((id, idx) => pageOrder.set(id, idx));
      salesRows = ((data || []) as unknown as Sale[]).sort(
        (a, b) => (pageOrder.get(a.id) ?? 999) - (pageOrder.get(b.id) ?? 999),
      );
    }

    // Compute stats scoped to matched duplicate rows (or emptyStats if none)
    if (matchedIds.length > 0) {
      const statsRows: Array<{
        id: string;
        sale_type: string | null;
        amount: number | null;
        charged_amount: number | null;
        chargebacks: Array<{ sale_id: string }> | null;
      }> = [];
      for (let i = 0; i < matchedIds.length; i += 500) {
        const chunk = matchedIds.slice(i, i + 500);
        const { data: chunkStats } = await supabase
          .from("sales")
          .select("id, sale_type, amount, charged_amount, chargebacks(sale_id)")
          .in("id", chunk)
          .limit(1000);
        if (chunkStats) statsRows.push(...(chunkStats as typeof statsRows));
      }
      let cbImpact = 0;
      const totals = statsRows.reduce(
        (acc, row) => {
          const amt = Number(row.amount || 0);
          const chg = Number(row.charged_amount || 0);
          acc.totalAmount += amt;
          acc.totalChargedAmount += chg;
          if (row.sale_type === "utility") acc.utilityCount += 1;
          if (row.sale_type === "insurance") acc.insuranceCount += 1;
          if (row.chargebacks && row.chargebacks.length > 0) cbImpact += chg;
          return acc;
        },
        { totalAmount: 0, totalChargedAmount: 0, utilityCount: 0, insuranceCount: 0 },
      );
      const netCharged = totals.totalChargedAmount - cbImpact;
      rpcStats = {
        totalRecords: statsRows.length,
        totalAmount: totals.totalAmount,
        grossChargedAmount: totals.totalChargedAmount,
        chargebackImpactedAmount: cbImpact,
        totalChargedAmount: netCharged,
        avgChargedAmount: statsRows.length > 0 ? netCharged / statsRows.length : 0,
        utilityCount: totals.utilityCount,
        insuranceCount: totals.insuranceCount,
        duplicateCount: dupIds.size,
        chargebackCount: statusBuckets.chargebackIds.length,
        uncheckedCount: statusBuckets.uncheckedIds.length,
      };
    } else {
      rpcStats = {
        ...emptyStats(),
        duplicateCount: dupIds.size,
        chargebackCount: statusBuckets.chargebackIds.length,
        uncheckedCount: statusBuckets.uncheckedIds.length,
      };
    }
  } else if (isUncheckedOnly || isChargebacksOnly) {
    const statsPromise =
      filters?.subtype && filters.subtype !== "all"
        ? fetchSalesStatsFallback(supabase, filters)
        : fetchSalesStatsRpc(supabase, filters).then(
            (s) => s || fetchSalesStatsFallback(supabase, filters),
          );

    [dupGroupsResult, statusBuckets, rpcStats] = await Promise.all([
      dupGroupsPromise,
      statusBucketsPromise,
      statsPromise,
    ]);

    const bucketIds = isUncheckedOnly
      ? statusBuckets.uncheckedIds
      : statusBuckets.chargebackIds;

    count = bucketIds.length;
    const pageIds = bucketIds.slice(offset, offset + pageSize);

    if (pageIds.length > 0) {
      const { data, error } = await supabase
        .from("sales")
        .select(SALE_LIST_SELECT)
        .in("id", pageIds);
      if (error) throw new Error(error.message);

      const pageOrder = new Map<string, number>();
      pageIds.forEach((id, idx) => pageOrder.set(id, idx));
      salesRows = ((data || []) as unknown as Sale[]).sort(
        (a, b) => (pageOrder.get(a.id) ?? 999) - (pageOrder.get(b.id) ?? 999),
      );
    }
  } else {
    let query = supabase
      .from("sales")
      .select(SALE_LIST_SELECT, { count: "exact" })
      .order("created_at", { ascending: false });

    query = applySalesFilters(query, filters);

    const statsPromise =
      filters?.subtype && filters.subtype !== "all"
        ? fetchSalesStatsFallback(supabase, filters)
        : fetchSalesStatsRpc(supabase, filters).then(
            (s) => s || fetchSalesStatsFallback(supabase, filters),
          );

    const [{ data, error, count: totalCount }, resolvedStats, resolvedDups, resolvedBuckets] =
      await Promise.all([
        query.range(offset, offset + pageSize - 1),
        statsPromise,
        dupGroupsPromise,
        statusBucketsPromise,
      ]);

    if (error) throw new Error(error.message);

    salesRows = (data || []) as unknown as Sale[];
    count = totalCount || 0;
    rpcStats = resolvedStats;
    dupGroupsResult = resolvedDups;
    statusBuckets = resolvedBuckets;
  }

  const { dupIds, metaById } = dupGroupsResult;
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
      const dupMeta = metaById.get(sale.id);
      sale.is_duplicate = Boolean(dupMeta);
      sale.duplicate_count = dupMeta?.count ?? 0;
      sale.duplicate_group_id = dupMeta?.groupId ?? null;
      sale.duplicate_reason = dupMeta?.reason ?? null;
    }
  }

  const stats =
    rpcStats ?? (await fetchSalesStatsFallback(supabase, filters)) ?? emptyStats();
  stats.duplicateCount = dupIds.size;
  stats.chargebackCount = statusBuckets.chargebackIds.length;
  stats.uncheckedCount = statusBuckets.uncheckedIds.length;

  return {
    data: salesRows,
    count: count || 0,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil((count || 0) / pageSize)),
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

    const { metaById } = await getDuplicateGroups(supabase);
    for (const sale of salesRows) {
      const cb = cbBySale.get(String(sale.id));
      sale.has_chargeback = Boolean(cb);
      sale.chargeback_id = cb?.id ?? null;
      sale.chargeback_status = cb?.status ?? null;
      sale.chargeback_date = cb?.date ?? null;
      sale.chargeback_reason = cb?.reason ?? null;
      const dupMeta = metaById.get(sale.id);
      sale.is_duplicate = Boolean(dupMeta);
      sale.duplicate_count = dupMeta?.count ?? 0;
      sale.duplicate_group_id = dupMeta?.groupId ?? null;
      sale.duplicate_reason = dupMeta?.reason ?? null;
    }
  }

  return salesRows;
}
