import { requireAuth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getLoginLogs, getLoginStats } from "@/lib/actions/login-logs";
import { getUsers } from "@/lib/actions/users";
import { LoginLogsClient } from "@/components/login-logs/login-logs-client";

export default async function LoginLogsPage(props: {
  searchParams: Promise<{
    user_id?: string;
    status?: string;
    flag?: string;
    role?: string;
    start_date?: string;
    end_date?: string;
    page?: string;
    pageSize?: string;
  }>;
}) {
  const user = await requireAuth();
  const searchParams = await props.searchParams;

  // Only super admin can access
  if (user.role !== "super_admin") {
    redirect("/dashboard");
  }

  const page = Number(searchParams.page) || 1;
  const pageSize = Number(searchParams.pageSize) || 50;

  const filters = {
    userId: searchParams.user_id !== "all" ? searchParams.user_id : undefined,
    status: searchParams.status !== "all" ? (searchParams.status as any) : undefined,
    flag: searchParams.flag === "after_hours" ? "after_hours" : undefined,
    role: searchParams.role !== "all" ? searchParams.role : undefined,
    startDate: searchParams.start_date,
    endDate: searchParams.end_date,
    page,
    pageSize,
  };

  const [logsResponse, stats, usersResponse] = await Promise.all([
    getLoginLogs(filters),
    getLoginStats({
      startDate: searchParams.start_date,
      endDate: searchParams.end_date,
    }),
    getUsers({ pageSize: 500 }),
  ]);

  return (
    <LoginLogsClient
      logsResponse={logsResponse}
      stats={stats}
      users={usersResponse.data}
    />
  );
}
