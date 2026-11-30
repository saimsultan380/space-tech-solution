import { createClient } from "@/lib/supabase/client";

export interface ProcessorDailyStat {
  id: string;
  name: string;
  role: string;
  count: number;
}

export interface ProcessorDailySummary {
  date: string;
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
  targetDate?: string,
): Promise<ProcessorDailySummary> {
  const supabase = createClient();
  const date =
    targetDate ||
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Karachi",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

  // Full calendar day in Pakistan Standard Time (UTC+5)
  const startIso = new Date(`${date}T00:00:00+05:00`).toISOString();
  const endIso = new Date(`${date}T23:59:59.999+05:00`).toISOString();

  const [{ data: notes, error: notesErr }, { data: processors, error: procErr }] =
    await Promise.all([
      supabase
        .from("notes")
        .select("id, user_id, created_at, sale_id, user:users!user_id(id, full_name, role)")
        .eq("type", "processing")
        .is("deleted_at", null)
        .gte("created_at", startIso)
        .lte("created_at", endIso),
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
    date,
    totalNotes: (notes || []).length,
    processors: processorList,
  };
}

/** Fetch full notes for a specific processor on a date, with sale context */
export async function getProcessorNoteDetail(
  processorId: string,
  targetDate: string,
): Promise<ProcessorNote[]> {
  const supabase = createClient();
  // Full calendar day in Pakistan Standard Time (UTC+5)
  const startIso = new Date(`${targetDate}T00:00:00+05:00`).toISOString();
  const endIso = new Date(`${targetDate}T23:59:59.999+05:00`).toISOString();

  const { data, error } = await supabase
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
    .gte("created_at", startIso)
    .lte("created_at", endIso)
    .order("created_at", { ascending: false });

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
