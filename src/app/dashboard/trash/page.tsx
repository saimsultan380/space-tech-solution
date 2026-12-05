import { requireAuth } from "@/lib/auth";
import { getTrashItems } from "@/lib/actions/trash";
import { TrashClient } from "@/components/trash/trash-client";

interface TrashPageProps {
  searchParams?: Promise<{
    page?: string;
  }>;
}

export default async function TrashPage(props: TrashPageProps) {
  const user = await requireAuth();
  const params = await (props.searchParams || Promise.resolve({ page: '1' }));
  const page = Number(params.page) || 1;
  
  const trashSummary = await getTrashItems(page, 20);

  return (
    <TrashClient
      initialData={trashSummary}
      userRole={user.role}
      userId={user.id}
    />
  );
}
