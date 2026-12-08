import { Suspense } from "react";
import { requireAuth } from "@/lib/auth";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { canAccessDashboard } from "@/lib/actions/office-hours";
import { logBlockedAccessOnce } from "@/lib/actions/login-logs";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { DashboardLayoutFallback } from "@/components/layout/dashboard-layout-fallback";
import { parseThemeColors } from "@/lib/theme-cookie";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<DashboardLayoutFallback />}>
      <DashboardAuthenticatedLayout>{children}</DashboardAuthenticatedLayout>
    </Suspense>
  );
}

async function DashboardAuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Theme comes from cookie (instant) — no DB wait on every navigation.
  // DashboardShell refreshes theme in the background and updates the cookie.
  const [user, cookieStore] = await Promise.all([requireAuth(), cookies()]);

  // Office-hours gate (replaces the removed middleware). Super admins are always allowed;
  // when enforcement is off this is a single settings lookup.
  if (user.role !== "super_admin") {
    const access = await canAccessDashboard(user.id, user.role);
    if (!access.allowed) {
      await logBlockedAccessOnce(user.id, access.reason);
      redirect(access.blockReason === "network" ? "/blocked-hours?reason=network" : "/blocked-hours");
    }
  }
  const themeColors = parseThemeColors(
    cookieStore.get("crm-theme-colors")?.value,
  );

  return (
    <DashboardShell
      role={user.role}
      userName={user.full_name}
      userAvatarUrl={user.avatar_url ?? null}
      currency={user.preferred_currency ?? "USD"}
      userId={user.id}
      allowedModules={user.allowed_modules ?? null}
      themeColors={themeColors ?? undefined}
    >
      {children}
    </DashboardShell>
  );
}
