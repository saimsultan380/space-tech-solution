"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parsePageSize } from "@/lib/page-size";
import { requireAuth, requireRole } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import type { ChargebackPriority, ChargebackStatus } from "@/lib/types";
import { createNotification } from "@/lib/actions/notifications";
import { sanitizeFilterValue } from "@/lib/utils";

export interface ChargebackStats {
  total: number;
  open: number;
  resolved: number;
  disputed: number;
  assigned: number;
  impactedAmount: number;
  avgResolutionDays: number;
  resolutionRate: number;
  disputeSuccessRate: number;
  byMonth: Array<{ month: string; count: number }>;
  topReasons: Array<{ reason: string; count: number }>;
}

const EMPTY_CHARGEBACK_STATS: ChargebackStats = {
  total: 0,
  open: 0,
  resolved: 0,
  disputed: 0,
  assigned: 0,
  impactedAmount: 0,
  avgResolutionDays: 0,
  resolutionRate: 0,
  disputeSuccessRate: 0,
  byMonth: [],
  topReasons: [],
};

interface ChargebackFilters {
  page?: number;
  pageSize?: number;
  q?: string;
  status?: ChargebackStatus | "all" | string;
  assigned_to?: string;
  from_date?: string;
  to_date?: string;
  min_amount?: number;
  max_amount?: number;
}

async function recordChargebackActivity(params: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  chargebackId: string;
  actorId?: string | null;
  eventType: string;
  details: string;
}) {
  await params.supabase.from("chargeback_activity").insert({
    chargeback_id: params.chargebackId,
    actor_id: params.actorId ?? null,
    event_type: params.eventType,
    details: params.details,
  });
}

interface ChargebackSearchContext {
  search: string;
  saleIds: string[];
  assigneeIds: string[];
}

// ─── Internal query-builder type ──────────────────────────────────────────────
// Supabase query builders share a common chainable interface. Using a minimal
// structural type avoids importing private Supabase generics while still
// providing full type safety for the filter helper.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseFilterBuilder = any;

function applyChargebackFilters(
  query: SupabaseFilterBuilder,
  filters?: ChargebackFilters,
  searchContext?: ChargebackSearchContext,
): SupabaseFilterBuilder {
  let scopedQuery: SupabaseFilterBuilder = query;

  if (searchContext) {
    const orParts = [`reason.ilike.%${searchContext.search}%`, `status.ilike.%${searchContext.search}%`];

    if (searchContext.saleIds.length > 0) {
      orParts.push(`sale_id.in.(${searchContext.saleIds.join(",")})`);
    }

    if (searchContext.assigneeIds.length > 0) {
      orParts.push(`assigned_to.in.(${searchContext.assigneeIds.join(",")})`);
    }

    scopedQuery = scopedQuery.or(orParts.join(","));
  }

  if (filters?.status && filters.status !== "all") {
    const selectedStatuses = filters.status
      .split(",")
      .map((status) => status.trim())
      .filter(Boolean);
    if (selectedStatuses.length > 1) {
      scopedQuery = scopedQuery.in("status", selectedStatuses);
    } else if (selectedStatuses.length === 1) {
      scopedQuery = scopedQuery.eq("status", selectedStatuses[0]);
    }
  }

  if (filters?.assigned_to && filters.assigned_to !== "all") {
    scopedQuery = scopedQuery.eq("assigned_to", filters.assigned_to);
  }

  if (filters?.from_date) {
    scopedQuery = scopedQuery.gte("date", filters.from_date);
  }

  if (filters?.to_date) {
    scopedQuery = scopedQuery.lte("date", filters.to_date);
  }

  return scopedQuery;
}

const CHARGEBACK_LIST_SELECT =
  "id, sale_id, date, reason, status, priority, assigned_to, created_at, updated_at, sale:sales(id, company_name, customer_name, customer_email, sale_type, subtype, charged_amount, created_at, agent_id, agent:users!sales_agent_id_fkey(full_name)), assignee:users!chargebacks_assigned_to_fkey(id, full_name)";

const CHARGEBACK_EXPORT_SELECT =
  "id, sale_id, date, reason, status, priority, assigned_to, created_at, sale:sales(id, company_name, customer_name, customer_email, customer_phone, sale_type, subtype, amount, charged_amount, sale_date, created_at, agent:users!sales_agent_id_fkey(full_name)), assignee:users!chargebacks_assigned_to_fkey(id, full_name)";

export interface ChargebackExportRow {
  id: string;
  sale_id: string;
  date: string;
  reason: string;
  status: string;
  priority: ChargebackPriority;
  created_at: string;
  sale: {
    id: string;
    company_name: string;
    customer_name?: string | null;
    customer_email?: string | null;
    customer_phone?: string | null;
    sale_type?: string | null;
    subtype?: string | null;
    amount?: number | null;
    charged_amount?: number | null;
    sale_date?: string | null;
    created_at: string;
    agent: { full_name: string } | null;
  } | null;
  assignee: { id: string; full_name: string } | null;
}

async function buildChargebackQueryContext(
  supabase: Awaited<ReturnType<typeof createClient>>,
  filters?: ChargebackFilters,
): Promise<{
  search: string;
  amountFilteredSaleIds: string[] | null;
  searchContext?: ChargebackSearchContext;
}> {
  const search = filters?.q?.trim() || "";
  const hasMinAmount = typeof filters?.min_amount === "number" && Number.isFinite(filters.min_amount);
  const hasMaxAmount = typeof filters?.max_amount === "number" && Number.isFinite(filters.max_amount);

  let amountFilteredSaleIds: string[] | null = null;
  if (hasMinAmount || hasMaxAmount) {
    let amountQuery = supabase.from("sales").select("id");
    if (hasMinAmount) {
      amountQuery = amountQuery.gte("charged_amount", Number(filters?.min_amount));
    }
    if (hasMaxAmount) {
      amountQuery = amountQuery.lte("charged_amount", Number(filters?.max_amount));
    }
    const { data: amountFilteredSales, error: amountError } = await amountQuery.limit(5000);
    if (amountError) throw new Error(amountError.message);
    amountFilteredSaleIds = (amountFilteredSales || []).map((row: { id: string }) => row.id);
  }

  let searchContext: ChargebackSearchContext | undefined;
  if (search) {
    const safe = sanitizeFilterValue(search);
    const numericSearch = Number(search.replace(/[^0-9.-]/g, ""));
    const isNumericSearch = Number.isFinite(numericSearch) && search.replace(/[^0-9.-]/g, "").length > 0;
    const amountOr = isNumericSearch ? `,charged_amount.eq.${numericSearch}` : "";

    const { data: peopleMatch, error: peopleError } = await supabase
      .from("users")
      .select("id")
      .ilike("full_name", `%${safe}%`)
      .limit(50);
    if (peopleError) throw new Error(peopleError.message);
    const personIds = (peopleMatch || []).map((row: { id: string }) => row.id);
    const agentMatchOr = personIds.length > 0 ? `,agent_id.in.(${personIds.join(",")})` : "";

    const [salesResult, assigneesResult] = await Promise.all([
      supabase
        .from("sales")
        .select("id")
        .or(
          `company_name.ilike.%${safe}%,customer_name.ilike.%${safe}%,customer_email.ilike.%${safe}%,sale_type.ilike.%${safe}%,subtype.ilike.%${safe}%${amountOr}${agentMatchOr}`,
        )
        .limit(100),
      Promise.resolve({ data: peopleMatch || [] }),
    ]);

    const saleIds = (salesResult.data || []).map((row: { id: string }) => row.id);
    const assigneeIds = (assigneesResult.data || []).map((row: { id: string }) => row.id);

    searchContext = {
      search,
      saleIds,
      assigneeIds,
    };
  }

  return { search, amountFilteredSaleIds, searchContext };
}

export async function getChargebacks(filters?: {
  page?: number;
  pageSize?: number;
  q?: string;
  status?: ChargebackStatus | "all" | string;
  assigned_to?: string;
  from_date?: string;
  to_date?: string;
  min_amount?: number;
  max_amount?: number;
}) {
  await requireAuth();
  const supabase = await createClient();
  const page = filters?.page || 1;
  const pageSize = parsePageSize(filters?.pageSize);
  const offset = (page - 1) * pageSize;

  const { search, amountFilteredSaleIds, searchContext } = await buildChargebackQueryContext(
    supabase,
    filters,
  );

  const baseQuery = applyChargebackFilters(
    supabase
      .from("chargebacks")
      .select(CHARGEBACK_LIST_SELECT, { count: "exact" })
      .order("created_at", { ascending: false }),
    filters,
    searchContext,
  );

  if (amountFilteredSaleIds) {
    if (amountFilteredSaleIds.length === 0) {
      return {
        data: [],
        count: 0,
        page,
        pageSize,
        totalPages: 0,
        stats: EMPTY_CHARGEBACK_STATS,
      };
    }
    baseQuery.in("sale_id", amountFilteredSaleIds);
  }

  const statsArgs = {
    p_status:
      filters?.status && filters.status !== "all" ? filters.status : null,
    p_assigned_to:
      filters?.assigned_to && filters.assigned_to !== "all"
        ? filters.assigned_to
        : null,
    p_from_date: filters?.from_date || null,
    p_to_date: filters?.to_date || null,
    p_search: search || null,
    p_sale_ids: searchContext?.saleIds?.length
      ? searchContext.saleIds
      : null,
    p_assignee_ids: searchContext?.assigneeIds?.length
      ? searchContext.assigneeIds
      : null,
    p_amount_sale_ids: amountFilteredSaleIds,
  };

  const [{ data, error, count }, stats] = await Promise.all([
    baseQuery.range(offset, offset + pageSize - 1),
    fetchChargebackStatsRpc(supabase, statsArgs),
  ]);

  if (error) throw new Error(error.message);

  return {
    data: data || [],
    count: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize),
    stats: stats ?? EMPTY_CHARGEBACK_STATS,
  };
}

/**
 * Fetch all matching chargebacks across all pages for export,
 * applying optional From/To date filters and active search/status/assignee/amount filters.
 */
export async function getAllChargebacksForExport(filters?: {
  q?: string;
  status?: ChargebackStatus | "all" | string;
  assigned_to?: string;
  from_date?: string;
  to_date?: string;
  min_amount?: number;
  max_amount?: number;
}): Promise<ChargebackExportRow[]> {
  const user = await requireAuth();
  const supabase = await createClient();

  const effectiveFilters: ChargebackFilters = {
    ...filters,
    assigned_to: user.role === "sales_agent" ? user.id : filters?.assigned_to,
  };

  const { amountFilteredSaleIds, searchContext } = await buildChargebackQueryContext(
    supabase,
    effectiveFilters,
  );

  if (amountFilteredSaleIds && amountFilteredSaleIds.length === 0) {
    return [];
  }

  const rows: ChargebackExportRow[] = [];
  for (let from = 0; ; from += 1000) {
    let query = applyChargebackFilters(
      supabase
        .from("chargebacks")
        .select(CHARGEBACK_EXPORT_SELECT)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false }),
      effectiveFilters,
      searchContext,
    );

    if (amountFilteredSaleIds) {
      query = query.in("sale_id", amountFilteredSaleIds);
    }

    const { data, error } = await query.range(from, from + 999);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;

    rows.push(...(data as unknown as ChargebackExportRow[]));
    if (data.length < 1000) break;
  }

  return rows;
}

async function fetchChargebackStatsRpc(
  supabase: Awaited<ReturnType<typeof createClient>>,
  args: {
    p_status: string | null;
    p_assigned_to: string | null;
    p_from_date: string | null;
    p_to_date: string | null;
    p_search: string | null;
    p_sale_ids: string[] | null;
    p_assignee_ids: string[] | null;
    p_amount_sale_ids: string[] | null;
  },
): Promise<ChargebackStats | null> {
  const { data, error } = await (
    supabase as unknown as {
      rpc: (
        fn: string,
        params: Record<string, unknown>,
      ) => Promise<{ data: unknown; error: { message: string } | null }>;
    }
  ).rpc("get_filtered_chargeback_stats", args);

  if (error || !data) {
    // RPC missing (migration not applied) — capped fallback so the page still works.
    return fetchChargebackStatsFallback(supabase, args);
  }

  const row = data as {
    total?: number;
    open?: number;
    resolved?: number;
    disputed?: number;
    assigned?: number;
    impacted_amount?: number;
    avg_resolution_days?: number;
    resolution_rate?: number;
    dispute_success_rate?: number;
    by_month?: Array<{ month: string; count: number }>;
    top_reasons?: Array<{ reason: string; count: number }>;
  };

  return {
    total: Number(row.total || 0),
    open: Number(row.open || 0),
    resolved: Number(row.resolved || 0),
    disputed: Number(row.disputed || 0),
    assigned: Number(row.assigned || 0),
    impactedAmount: Number(row.impacted_amount || 0),
    avgResolutionDays: Number(row.avg_resolution_days || 0),
    resolutionRate: Number(row.resolution_rate || 0),
    disputeSuccessRate: Number(row.dispute_success_rate || 0),
    byMonth: Array.isArray(row.by_month) ? row.by_month : [],
    topReasons: Array.isArray(row.top_reasons) ? row.top_reasons : [],
  };
}

async function fetchChargebackStatsFallback(
  supabase: Awaited<ReturnType<typeof createClient>>,
  args: {
    p_status: string | null;
    p_assigned_to: string | null;
    p_from_date: string | null;
    p_to_date: string | null;
    p_search: string | null;
    p_sale_ids: string[] | null;
    p_assignee_ids: string[] | null;
    p_amount_sale_ids: string[] | null;
  },
): Promise<ChargebackStats> {
  let query = supabase
    .from("chargebacks")
    .select(
      "status, assigned_to, reason, created_at, updated_at, sale:sales(charged_amount)",
    )
    .limit(2000);

  query = applyChargebackFilters(
    query,
    {
      status: args.p_status || undefined,
      assigned_to: args.p_assigned_to || undefined,
      from_date: args.p_from_date || undefined,
      to_date: args.p_to_date || undefined,
    },
    args.p_search
      ? {
          search: args.p_search,
          saleIds: args.p_sale_ids || [],
          assigneeIds: args.p_assignee_ids || [],
        }
      : undefined,
  );

  if (args.p_amount_sale_ids?.length) {
    query = query.in("sale_id", args.p_amount_sale_ids);
  }

  const { data: statsRows } = await query;
  const rows = (statsRows || []) as Array<{
    status: ChargebackStatus | null;
    assigned_to: string | null;
    reason: string | null;
    created_at: string | null;
    updated_at: string | null;
    sale: { charged_amount?: number | null } | null;
  }>;

  const now = new Date();
  const monthBuckets = Array.from({ length: 6 }).map((_, index) => {
    const dt = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
    return {
      key: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`,
      month: dt.toLocaleString("en-US", { month: "short" }),
      count: 0,
    };
  });
  const monthMap = new Map(monthBuckets.map((bucket) => [bucket.key, bucket]));
  const reasonCounts = new Map<string, number>();
  let resolvedDurationTotalDays = 0;
  let resolvedDurationCount = 0;

  for (const row of rows) {
    if (row.created_at) {
      const created = new Date(row.created_at);
      const monthKey = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, "0")}`;
      const monthBucket = monthMap.get(monthKey);
      if (monthBucket) monthBucket.count += 1;
    }
    const normalizedReason = (row.reason || "").trim();
    if (normalizedReason) {
      reasonCounts.set(
        normalizedReason,
        (reasonCounts.get(normalizedReason) || 0) + 1,
      );
    }
    if (row.status === "resolved" && row.created_at && row.updated_at) {
      const createdTs = new Date(row.created_at).getTime();
      const updatedTs = new Date(row.updated_at).getTime();
      if (
        Number.isFinite(createdTs) &&
        Number.isFinite(updatedTs) &&
        updatedTs >= createdTs
      ) {
        resolvedDurationTotalDays +=
          (updatedTs - createdTs) / (1000 * 60 * 60 * 24);
        resolvedDurationCount += 1;
      }
    }
  }

  const resolvedCount = rows.filter((r) => r.status === "resolved").length;
  const disputedCount = rows.filter((r) => r.status === "disputed").length;
  const totalRows = rows.length;
  const resolvedOrDisputed = resolvedCount + disputedCount;
  const roundTwo = (value: number) => Math.round(value * 100) / 100;

  return {
    total: totalRows,
    open: rows.filter((r) => r.status === "open").length,
    resolved: resolvedCount,
    disputed: disputedCount,
    assigned: rows.filter((r) => !!r.assigned_to).length,
    impactedAmount: rows.reduce(
      (sum, r) => sum + Number(r.sale?.charged_amount || 0),
      0,
    ),
    avgResolutionDays:
      resolvedDurationCount > 0
        ? roundTwo(resolvedDurationTotalDays / resolvedDurationCount)
        : 0,
    resolutionRate:
      totalRows > 0 ? roundTwo((resolvedCount / totalRows) * 100) : 0,
    disputeSuccessRate:
      resolvedOrDisputed > 0
        ? roundTwo((resolvedCount / resolvedOrDisputed) * 100)
        : 0,
    byMonth: monthBuckets.map((bucket) => ({
      month: bucket.month,
      count: bucket.count,
    })),
    topReasons: Array.from(reasonCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([reason, count]) => ({ reason, count })),
  };
}

export interface ExistingChargebackInfo {
  id: string;
  status: string;
  date: string;
  reason: string;
  customer_name: string;
  company_name: string;
  amount: number | null;
}

export type CreateChargebackResult =
  | { ok: true; id: string }
  | {
      ok: false;
      code: "DUPLICATE_CHARGEBACK" | "SALE_NOT_FOUND" | "VALIDATION_ERROR" | "ERROR";
      error: string;
      existingChargeback?: ExistingChargebackInfo;
    };

export async function createChargeback(formData: {
  sale_id: string;
  date: string;
  reason: string;
  assigned_to: string;
  priority?: ChargebackPriority;
}): Promise<CreateChargebackResult> {
  try {
    const user = await requireRole(["super_admin", "processor", "sales_agent"]);
    const supabase = await createClient();

    if (!formData.sale_id?.trim()) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Please select a sale." };
    }
    if (!formData.assigned_to?.trim()) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Please assign this chargeback to a user." };
    }

    const { data: saleRow, error: saleErr } = await supabase
      .from("sales")
      .select("id, company_name, customer_name, charged_amount")
      .eq("id", formData.sale_id)
      .maybeSingle();

    if (saleErr || !saleRow) {
      return {
        ok: false,
        code: "SALE_NOT_FOUND",
        error: "Not Available in Portal: This sale could not be found in the CRM portal. Use Manual Chargeback to record it.",
      };
    }

    // Prevent duplicate chargebacks for the same sale
    const { data: existingCb } = await supabase
      .from("chargebacks")
      .select("id, status, date, reason, created_at")
      .eq("sale_id", formData.sale_id)
      .order("created_at", { ascending: false });

    if (existingCb && existingCb.length > 0) {
      const first = existingCb[0];
      const cbDate = first.date || (first.created_at ? first.created_at.slice(0, 10) : "");
      const custLabel = saleRow.customer_name?.trim() || saleRow.company_name || "Customer";
      return {
        ok: false,
        code: "DUPLICATE_CHARGEBACK",
        error: `Already a Chargeback: Recorded on ${cbDate || "earlier"} (Status: ${first.status || "open"}) for ${custLabel}.`,
        existingChargeback: {
          id: first.id,
          status: first.status || "open",
          date: cbDate,
          reason: first.reason || "",
          customer_name: custLabel,
          company_name: saleRow.company_name || "",
          amount: saleRow.charged_amount ?? null,
        },
      };
    }

    const { data: inserted, error } = await supabase
      .from("chargebacks")
      .insert({
        sale_id: formData.sale_id,
        date: formData.date,
        reason: formData.reason,
        assigned_to: formData.assigned_to.trim(),
        priority: formData.priority || "medium",
      })
      .select("id")
      .single();

    if (error || !inserted) {
      return {
        ok: false,
        code: "ERROR",
        error: error?.message || "Failed to save chargeback.",
      };
    }

    await recordChargebackActivity({
      supabase,
      chargebackId: inserted.id,
      actorId: user.id,
      eventType: "created",
      details: `Chargeback created and assigned to ${formData.assigned_to.trim()}.`,
    });

    await createNotification({
      user_id: formData.assigned_to.trim(),
      title: "New chargeback assigned to you",
      body: `${user.full_name || "Admin"} assigned you a chargeback for sale "${saleRow.company_name}". Open Chargebacks to review.`,
      type: "chargeback",
    });

    revalidatePath("/dashboard/chargebacks");
    revalidatePath("/dashboard/sales");
    revalidatePath("/dashboard");
    return { ok: true, id: inserted.id };
  } catch (err) {
    return {
      ok: false,
      code: "ERROR",
      error: err instanceof Error ? err.message : "Failed to create chargeback.",
    };
  }
}

export async function createManualChargeback(input: {
  customer_name: string;
  customer_phone?: string;
  customer_email?: string;
  company_name?: string;
  card_last_four?: string;
  amount: number;
  sale_date?: string;
  date: string;
  assigned_to: string;
  priority?: ChargebackPriority;
  reason: string;
  raw_paste?: string;
}): Promise<CreateChargebackResult> {
  try {
    const user = await requireRole(["super_admin", "processor", "sales_agent"]);
    const supabase = await createClient();
    const admin = createAdminClient();

    const customerName = input.customer_name.trim();
    if (!customerName) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Customer name is required." };
    }
    if (!input.assigned_to?.trim()) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Please select an agent/assignee." };
    }

    const phone = (input.customer_phone || "").trim();
    const email = (input.customer_email || "").trim().toLowerCase();
    const companyName = (input.company_name || "").trim() || "Manual / External Sale";
    const cardLastFour = (input.card_last_four || "").replace(/\D/g, "").slice(-4) || null;
    const amount = Number.isFinite(Number(input.amount)) ? Math.max(0, Number(input.amount)) : 0;
    const saleDate = (input.sale_date || "").trim() || input.date;

    // Duplicate guard across existing portal sales by email, phone, or customer name + amount
    const orParts: string[] = [];
    if (email) orParts.push(`customer_email.ilike.${sanitizeFilterValue(email)}`);
    if (phone) orParts.push(`customer_phone.ilike.%${sanitizeFilterValue(phone.slice(-7))}%`);
    if (customerName) orParts.push(`customer_name.ilike.${sanitizeFilterValue(customerName)}`);

    if (orParts.length > 0) {
      const { data: candidateSales } = await admin
        .from("sales")
        .select("id, customer_name, company_name, charged_amount, customer_email, customer_phone")
        .is("deleted_at", null)
        .or(orParts.join(","))
        .limit(20);

      const matchingSaleIds = (candidateSales || [])
        .filter((s) => {
          const emailMatch = email && s.customer_email?.toLowerCase() === email;
          const phoneMatch = phone && s.customer_phone && s.customer_phone.replace(/\D/g, "").endsWith(phone.replace(/\D/g, "").slice(-7));
          const nameAmountMatch =
            s.customer_name?.trim().toLowerCase() === customerName.toLowerCase() &&
            (amount <= 0 || Math.abs(Number(s.charged_amount || 0) - amount) < 1);
          return Boolean(emailMatch || phoneMatch || nameAmountMatch);
        })
        .map((s) => s.id);

      if (matchingSaleIds.length > 0) {
        const { data: dupCbs } = await admin
          .from("chargebacks")
          .select("id, sale_id, status, date, reason, created_at")
          .in("sale_id", matchingSaleIds)
          .order("created_at", { ascending: false })
          .limit(1);

        if (dupCbs && dupCbs.length > 0) {
          const first = dupCbs[0];
          const matchedSale = (candidateSales || []).find((s) => s.id === first.sale_id);
          const cbDate = first.date || (first.created_at ? first.created_at.slice(0, 10) : "");
          return {
            ok: false,
            code: "DUPLICATE_CHARGEBACK",
            error: `Already a Chargeback: A chargeback for ${matchedSale?.customer_name || customerName} already exists (recorded ${cbDate || "earlier"}, Status: ${first.status || "open"}).`,
            existingChargeback: {
              id: first.id,
              status: first.status || "open",
              date: cbDate,
              reason: first.reason || "",
              customer_name: matchedSale?.customer_name || customerName,
              company_name: matchedSale?.company_name || companyName,
              amount: matchedSale?.charged_amount ?? amount,
            },
          };
        }
      }
    }

    // Reuse or create customer record
    let customerId: string | null = null;
    if (email) {
      const { data: existingCust } = await admin
        .from("customers")
        .select("id")
        .ilike("email", email)
        .is("deleted_at", null)
        .limit(1)
        .maybeSingle();
      if (existingCust) customerId = existingCust.id;
    }
    if (!customerId) {
      const { data: newCust, error: custErr } = await admin
        .from("customers")
        .insert({
          name: customerName,
          email: email || `manual-${Date.now()}@no-email.local`,
          phone: phone || "N/A",
          source: "manual_chargeback",
          created_by: user.id,
        })
        .select("id")
        .single();
      if (custErr || !newCust) {
        return { ok: false, code: "ERROR", error: custErr?.message || "Failed to create customer record." };
      }
      customerId = newCust.id;
    }

    // Create historical sale row so all chargeback tables, exports & ledgers stay consistent
    const { data: newSale, error: saleErr } = await admin
      .from("sales")
      .insert({
        customer_id: customerId,
        agent_id: input.assigned_to.trim(),
        company_name: companyName,
        merchant_name: companyName,
        customer_name: customerName,
        customer_email: email,
        customer_phone: phone,
        card_last_four: cardLastFour,
        amount,
        charged_amount: amount,
        sale_date: saleDate,
        billed_month: saleDate.slice(0, 7),
        sale_type: "utility",
        subtype: "new",
        status: "approved",
        sales_notes: "Manual historical sale recorded during chargeback entry (not originally in portal).",
        sales_raw_data: input.raw_paste || "",
      })
      .select("id")
      .single();

    if (saleErr || !newSale) {
      return { ok: false, code: "ERROR", error: saleErr?.message || "Failed to create manual sale record." };
    }

    const { data: inserted, error: cbErr } = await admin
      .from("chargebacks")
      .insert({
        sale_id: newSale.id,
        date: input.date,
        reason: input.reason || "Manual chargeback (sale not originally in portal)",
        assigned_to: input.assigned_to.trim(),
        priority: input.priority || "medium",
      })
      .select("id")
      .single();

    if (cbErr || !inserted) {
      return { ok: false, code: "ERROR", error: cbErr?.message || "Failed to create manual chargeback." };
    }

    await recordChargebackActivity({
      supabase,
      chargebackId: inserted.id,
      actorId: user.id,
      eventType: "created",
      details: `Manual chargeback created for historical sale (${customerName}, $${amount.toFixed(2)}).`,
    });

    await createNotification({
      user_id: input.assigned_to.trim(),
      title: "New chargeback assigned to you",
      body: `${user.full_name || "Admin"} assigned you a manual chargeback for "${customerName}" ($${amount.toFixed(2)}).`,
      type: "chargeback",
    });

    revalidatePath("/dashboard/chargebacks");
    revalidatePath("/dashboard/sales");
    revalidatePath("/dashboard");
    return { ok: true, id: inserted.id };
  } catch (err) {
    return {
      ok: false,
      code: "ERROR",
      error: err instanceof Error ? err.message : "Failed to create manual chargeback.",
    };
  }
}

export async function updateChargebackStatus(id: string, status: ChargebackStatus) {
  const actor = await requireRole(["super_admin", "processor"]);
  const supabase = await createClient();

  const { error } = await supabase
    .from("chargebacks")
    .update({ status })
    .eq("id", id);

  if (error) throw new Error(error.message);
  await recordChargebackActivity({
    supabase,
    chargebackId: id,
    actorId: actor.id,
    eventType: "status_changed",
    details: `Status changed to ${status}.`,
  });
  revalidatePath("/dashboard/chargebacks");
  revalidatePath("/dashboard/sales");
}

export async function updateChargebackPriority(id: string, priority: ChargebackPriority) {
  const actor = await requireRole(["super_admin", "processor"]);
  const supabase = await createClient();

  const { error } = await supabase
    .from("chargebacks")
    .update({ priority })
    .eq("id", id);
  if (error) throw new Error(error.message);

  await recordChargebackActivity({
    supabase,
    chargebackId: id,
    actorId: actor.id,
    eventType: "priority_changed",
    details: `Priority changed to ${priority}.`,
  });

  revalidatePath("/dashboard/chargebacks");
}

export async function addChargebackNote(chargebackId: string, content: string) {
  const actor = await requireAuth();
  const supabase = await createClient();
  const text = content.trim();
  if (!text) throw new Error("Note cannot be empty.");

  const { error } = await supabase.from("chargeback_notes").insert({
    chargeback_id: chargebackId,
    user_id: actor.id,
    content: text,
  });
  if (error) throw new Error(error.message);

  await recordChargebackActivity({
    supabase,
    chargebackId,
    actorId: actor.id,
    eventType: "note_added",
    details: text.length > 80 ? `${text.slice(0, 80)}...` : text,
  });

  revalidatePath("/dashboard/chargebacks");
}

export async function getChargebackCaseDetails(chargebackId: string) {
  await requireAuth();
  const supabase = await createClient();

  const [{ data: notes, error: notesError }, { data: activity, error: activityError }] = await Promise.all([
    supabase
      .from("chargeback_notes")
      .select("id, content, created_at, user:user_id(id, full_name)")
      .eq("chargeback_id", chargebackId)
      .order("created_at", { ascending: false }),
    supabase
      .from("chargeback_activity")
      .select("id, event_type, details, created_at, actor:actor_id(id, full_name)")
      .eq("chargeback_id", chargebackId)
      .order("created_at", { ascending: false }),
  ]);

  if (notesError) throw new Error(notesError.message);
  if (activityError) throw new Error(activityError.message);

  return {
    notes: notes || [],
    activity: activity || [],
  };
}

export async function deleteChargeback(id: string) {
  await requireRole(["super_admin", "processor"]);
  const supabase = await createClient();

  const { error } = await supabase.from("chargebacks").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/chargebacks");
  revalidatePath("/dashboard/sales");
}
