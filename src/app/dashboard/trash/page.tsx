import { requireAuth } from "@/lib/auth";
import { getTrashItems } from "@/lib/actions/trash";
import { TrashClient } from "@/components/trash/trash-client";

export default async function TrashPage() {
  const user = await requireAuth();
  const trashSummary = await getTrashItems();

  return (
    <TrashClient
      initialData={trashSummary}
      userRole={user.role}
      userId={user.id}
    />
  );
}
