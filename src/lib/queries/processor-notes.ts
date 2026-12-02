import { createClient } from "@/lib/supabase/client";
import {
  createDefaultShiftFilter,
  resolveNoteWindowUtc,
  type NoteTimeFilter,
} from "@/lib/note-time-filter";

export interface ProcessorDailyStat {
  id: string;
  name: string;
  role: string;
  count: number;
}

export interface ProcessorDailySummary {
  date: string;
  windowLabel: string;
  totalNotes: number;
  processors: ProcessorDailyStat[];
}

export interface ProcessorNote {
  id: string;
  content: string;
  created_at: string;
  sale_id: string | null;
  user_id: string | null;
  sale?: {
    id: string;
    customer_name?: string | null;
    company_name?: string | null;
    amount?: number | null;
    charged_amount?: number | null;
    customer_phone?: string | null;
    utility_company_service_number?: string | null;
    sales_notes?: string | null;
    agent_name?: string | null;
    sale_type?: string | null;
  } | null;
}

export async function getDailyProcessorNotes(
  targetFilter?: NoteTimeFilter | string,
): Promise<ProcessorDailySummary> {
  const supabase = createClient();
  const resolved = resolveNoteWindowUtc(targetFilter || createDefaultShiftFilter());
  const shiftDate =
    typeof targetFilter === "string"
      ? targetFilter
      : targetFilter?.shiftDate || createDefaultShiftFilter().shiftDate;

  let notesQuery = supabase
    .from("notes")
    .select("id, user_id, created_at, sale_id, user:users!user_id(id, full_name, role)")
    .eq("type", "processing")
    .is("deleted_at", null);

  if (resolved) {
    notesQuery = notesQuery
      .gte("created_at", resolved.startIso)
      .lte("created_at", resolved.endIso);
  }

  const [{ data: notes, error: notesErr }, { data: processors, error: procErr }] =
    await Promise.all([
      notesQuery.limit(1000),
      supabase
        .from("users")
        .select("id, full_name, role")
        .eq("role", "processor")
        .eq("is_active", true),
    ]);

  if (notesErr) {
    console.error("[getDailyProcessorNotes] error:", notesErr.message);
  }
  if (procErr) {
    console.error("[getDailyProcessorNotes] proc error:", procErr.message);
  }

  const countByUser = new Map<string, number>();
  for (const n of notes || []) {
    if (n.user_id) {
      countByUser.set(n.user_id, (countByUser.get(n.user_id) || 0) + 1);
    }
  }

  const userMap = new Map<string, { id: string; name: string; role: string }>();
  for (const p of processors || []) {
    userMap.set(p.id, {
      id: p.id,
      name: p.full_name?.trim() || "Processor",
      role: "processor",
    });
  }
  for (const n of notes || []) {
    const u = Array.isArray(n.user) ? n.user[0] : (n.user as any);
    if (u && !userMap.has(u.id)) {
      userMap.set(u.id, {
        id: u.id,
        name: u.full_name?.trim() || "Staff",
        role: u.role || "processor",
      });
    }
  }

  const processorList: ProcessorDailyStat[] = Array.from(userMap.values())
    .map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      count: countByUser.get(p.id) || 0,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    date: shiftDate,
    windowLabel: resolved?.label || "All Dates (PKT)",
    totalNotes: (notes || []).length,
    processors: processorList,
  };
}

/** Fetch full notes for a specific processor within a shift/date/time filter, with sale context */
export async function getProcessorNoteDetail(
  processorId: string,
  targetFilter: NoteTimeFilter | string,
): Promise<ProcessorNote[]> {
  const supabase = createClient();
  const resolved = resolveNoteWindowUtc(targetFilter);

  let query = supabase
    .from("notes")
    .select(
      `id, content, created_at, sale_id, user_id,
       sale:sales(
         id,
         customer_name,
         company_name,
         amount,
         charged_amount,
         customer_phone,
         utility_company_service_number,
         sales_notes,
         agent_name,
         sale_type
       )`,
    )
    .eq("type", "processing")
    .eq("user_id", processorId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (resolved) {
    query = query.gte("created_at", resolved.startIso).lte("created_at", resolved.endIso);
  }

  const { data, error } = await query.limit(1000);

  if (error) {
    console.error("[getProcessorNoteDetail] error:", error.message);
    return [];
  }

  return (data || []).map((n: any) => ({
    id: n.id,
    content: n.content ?? "",
    created_at: n.created_at,
    sale_id: n.sale_id,
    user_id: n.user_id,
    sale: Array.isArray(n.sale) ? n.sale[0] ?? null : n.sale ?? null,
  }));
}
