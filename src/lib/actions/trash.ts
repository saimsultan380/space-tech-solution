"use server";

import { createClient } from "@/lib/supabase/server";
import { requireAuth } from "@/lib/auth";
import { revalidatePath } from "next/cache";

export interface TrashNote {
  id: string;
  content: string;
  type: string | null;
  sale_id: string | null;
  customer_id: string | null;
  user_id: string;
  created_at: string;
  deleted_at: string;
  deleted_by: string | null;
  user?: {
    id: string;
    full_name: string | null;
    role: string;
  } | null;
  deleter?: {
    id: string;
    full_name: string | null;
  } | null;
}

export interface TrashSale {
  id: string;
  customer_name: string;
  customer_phone: string;
  company_name: string;
  amount: number;
  sale_type: string;
  subtype: string;
  sale_date: string;
  created_at: string;
  deleted_at: string;
  agent_id: string;
  agent?: {
    id: string;
    full_name: string | null;
  } | null;
}

export interface TrashSummary {
  notes: TrashNote[];
  sales: TrashSale[];
  counts: {
    notes: number;
    sales: number;
    total: number;
  };
  pagination: {
    page: number;
    limit: number;
    totalNotes: number;
    totalSales: number;
    totalPages: number;
  };
}

export async function getTrashItems(
  page: number = 1,
  limit: number = 20
): Promise<TrashSummary> {
  const user = await requireAuth();
  const supabase = await createClient();

  const isSuperAdmin = user.role === "super_admin";
  const offset = (page - 1) * limit;

  let notesQuery = supabase
    .from("notes")
    .select(
      `id, content, type, sale_id, customer_id, user_id, created_at, deleted_at, deleted_by,
       user:users!user_id(id, full_name, role),
       deleter:users!deleted_by(id, full_name)`,
      { count: "exact" }
    )
    .not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false })
    .range(offset, offset + limit - 1);

  let salesQuery = supabase
    .from("sales")
    .select(
      `id, customer_name, customer_phone, company_name, amount, sale_type, subtype, sale_date, created_at, deleted_at, agent_id,
       agent:users!sales_agent_id_fkey(id, full_name)`,
      { count: "exact" }
    )
    .not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false })
    .range(offset, offset + limit - 1);

  // If not super admin, non-admins only see items they deleted or authored
  if (!isSuperAdmin) {
    notesQuery = notesQuery.or(`user_id.eq.${user.id},deleted_by.eq.${user.id}`);
    salesQuery = salesQuery.eq("agent_id", user.id);
  }

  const [{ data: rawNotes, error: notesErr, count: notesCount }, { data: rawSales, error: salesErr, count: salesCount }] =
    await Promise.all([notesQuery, salesQuery]);

  if (notesErr) {
    console.error("[getTrashItems] notes error:", notesErr.message);
  }
  if (salesErr) {
    console.error("[getTrashItems] sales error:", salesErr.message);
  }

  const notes: TrashNote[] = (rawNotes || []).map((n: any) => ({
    id: n.id,
    content: n.content,
    type: n.type,
    sale_id: n.sale_id,
    customer_id: n.customer_id,
    user_id: n.user_id,
    created_at: n.created_at,
    deleted_at: n.deleted_at,
    deleted_by: n.deleted_by,
    user: Array.isArray(n.user) ? n.user[0] ?? null : n.user ?? null,
    deleter: Array.isArray(n.deleter) ? n.deleter[0] ?? null : n.deleter ?? null,
  }));

  const sales: TrashSale[] = (rawSales || []).map((s: any) => ({
    id: s.id,
    customer_name: s.customer_name || "Unknown",
    customer_phone: s.customer_phone || "",
    company_name: s.company_name || "",
    amount: Number(s.amount || 0),
    sale_type: s.sale_type || "utility",
    subtype: s.subtype || "new",
    sale_date: s.sale_date || s.created_at,
    created_at: s.created_at,
    deleted_at: s.deleted_at,
    agent_id: s.agent_id,
    agent: Array.isArray(s.agent) ? s.agent[0] ?? null : s.agent ?? null,
  }));

  const totalItems = (notesCount || 0) + (salesCount || 0);
  const totalPages = Math.ceil(totalItems / limit);

  return {
    notes,
    sales,
    counts: {
      notes: notes.length,
      sales: sales.length,
      total: notes.length + sales.length,
    },
    pagination: {
      page,
      limit,
      totalNotes: notesCount || 0,
      totalSales: salesCount || 0,
      totalPages,
    },
  };
}

export async function restoreTrashNote(noteId: string) {
  const user = await requireAuth();
  const supabase = await createClient();

  // If not super admin, check ownership
  if (user.role !== "super_admin") {
    const { data: note } = await supabase
      .from("notes")
      .select("user_id, deleted_by")
      .eq("id", noteId)
      .single();

    if (note && note.user_id !== user.id && note.deleted_by !== user.id) {
      throw new Error("You can only restore notes that you created or deleted.");
    }
  }

  const { error } = await supabase
    .from("notes")
    .update({
      deleted_at: null,
      deleted_by: null,
    })
    .eq("id", noteId);

  if (error) throw new Error(error.message);

  revalidatePath("/dashboard/trash");
  revalidatePath("/dashboard/sales");
}

export async function permanentlyDeleteTrashNote(noteId: string) {
  const user = await requireAuth();
  if (user.role !== "super_admin") {
    throw new Error("Only Super Admin can permanently delete items.");
  }
  const supabase = await createClient();

  const { error } = await supabase.from("notes").delete().eq("id", noteId);
  if (error) throw new Error(error.message);

  revalidatePath("/dashboard/trash");
}

export async function restoreTrashSale(saleId: string) {
  const user = await requireAuth();
  const supabase = await createClient();

  if (user.role === "processor") {
    throw new Error("Processors do not have permission to restore sales.");
  }

  if (user.role === "sales_agent") {
    const { data: sale } = await supabase
      .from("sales")
      .select("agent_id")
      .eq("id", saleId)
      .single();

    if (sale?.agent_id !== user.id) {
      throw new Error("You can only restore your own sales.");
    }
  }

  const { error } = await supabase
    .from("sales")
    .update({
      deleted_at: null,
    })
    .eq("id", saleId);

  if (error) throw new Error(error.message);

  revalidatePath("/dashboard/trash");
  revalidatePath("/dashboard/sales");
}

export async function permanentlyDeleteTrashSale(saleId: string) {
  const user = await requireAuth();
  if (user.role !== "super_admin") {
    throw new Error("Only Super Admin can permanently delete items.");
  }
  const supabase = await createClient();

  const { error } = await supabase.from("sales").delete().eq("id", saleId);
  if (error) throw new Error(error.message);

  revalidatePath("/dashboard/trash");
  revalidatePath("/dashboard/sales");
}

export async function emptyTrash() {
  const user = await requireAuth();
  if (user.role !== "super_admin") {
    throw new Error("Only Super Admin can empty the recycle bin.");
  }
  const supabase = await createClient();

  await Promise.all([
    supabase.from("notes").delete().not("deleted_at", "is", null),
    supabase.from("sales").delete().not("deleted_at", "is", null),
  ]);

  revalidatePath("/dashboard/trash");
  revalidatePath("/dashboard/sales");
}
