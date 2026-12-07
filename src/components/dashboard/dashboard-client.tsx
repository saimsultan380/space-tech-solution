"use client";

import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { AttendanceWidget } from "./attendance-widget";
import { RevenueChart } from "@/components/reports/charts/revenue-chart";
import { SalesPerAgentChart } from "@/components/reports/charts/sales-per-agent-chart";
import { ConversionChart } from "@/components/reports/charts/conversion-chart";
import { PayslipDashboardCard } from "@/components/payslips/payslip-dashboard-card";
import { PerformanceAnalyticsWidget } from "./performance-analytics-widget";
import Link from "next/link";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { ROLE_LABELS } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
import { useCurrency } from "@/components/providers/currency-provider";
import type { AppUser, Payslip, LoginLog } from "@/lib/types";
import type { CompanySettings } from "@/lib/actions/company-settings";
import { StatsPeriodFilter } from "@/components/ui/stats-period-filter";
import { periodLabel, type StatsPeriod } from "@/lib/stats-period";
import {
  DollarSign,
  ShoppingCart,
  Users,
  TrendingUp,
  AlertTriangle,
  BarChart3,
  Eye,
  EyeOff,
  CalendarDays,
  Shield,
  type LucideIcon,
} from "@/components/ui/icons";

interface DashboardClientProps {
  user: AppUser;
  stats: {
    totalSales: number;
    totalRevenue: number;
    totalCustomers: number;
    pendingSales: number;
    approvedSales: number;
    rejectedSales: number;
    totalChargebacks: number;
    openChargebacks: number;
    conversionRate: string;
    pendingLeaves: number;
    todayOnLeave: number;
  };
  todayAttendance: {
    id: string;
    check_in: string;
    check_out: string | null;
  } | null;
  salesPerAgent: Array<{ name: string; total: number; approved: number; revenue: number }>;
  revenueData: Array<{ date: string; revenue: number }>;
  recentPayslips: Payslip[];
  attendanceSettings?: {
    shift_start_12h: string;
    shift_end_12h: string;
    checkout_latest_12h: string;
    shift_end_time: string;
    checkout_latest_time: string;
    checkout_grace_minutes: number;
    allow_early_checkout: boolean;
    early_checkout_minutes: number;
  };
  companySettings?: CompanySettings;
  recentLogins?: { logs: LoginLog[]; afterHoursToday: number };
  secondaryLoading?: boolean;
  statsPeriod: StatsPeriod;
  onStatsPeriodChange: (period: StatsPeriod) => void;
  statsRefreshing?: boolean;
}

export function DashboardClient({
  user,
  stats,
  todayAttendance,
  salesPerAgent,
  revenueData,
  recentPayslips,
  attendanceSettings,
  companySettings,
  recentLogins,
  secondaryLoading = false,
  statsPeriod,
  onStatsPeriodChange,
  statsRefreshing = false,
}: DashboardClientProps) {
  const [showCharts, setShowCharts] = useState(true);
  const queryClient = useQueryClient();
  const { currency } = useCurrency();
  const revenueTrend = getRevenueTrend(revenueData);
  const conversionValue = Number(stats.conversionRate || 0);
  const rangeLabel = periodLabel(statsPeriod);

  useEffect(() => {
    const supabase = createClient();
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const invalidate = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
        void queryClient.invalidateQueries({ queryKey: ["sales-per-agent"] });
        void queryClient.invalidateQueries({ queryKey: ["revenue-over-time"] });
      }, 800);
    };

    const channel = supabase
      .channel("admin-dashboard-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "sales" }, invalidate)
      .on("postgres_changes", { event: "*", schema: "public", table: "chargebacks" }, invalidate)
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Good {getGreeting()}</p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight text-foreground">
            Welcome Back, {user.full_name}
          </h1>
          <p className="mt-1 text-sm font-medium text-muted-foreground">
            Here&apos;s an overview of your business today.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatsPeriodFilter
            allowAllTime
            value={statsPeriod}
            onChange={onStatsPeriodChange}
          />
          <button
            onClick={() => setShowCharts((v) => !v)}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-primary/20 bg-primary/[0.05] px-4 text-sm font-medium text-primary hover:bg-primary/[0.1]"
          >
            {showCharts ? (
              <><EyeOff className="h-4 w-4" /> Hide Charts</>
            ) : (
              <><Eye className="h-4 w-4" /> Show Charts</>
            )}
          </button>
        </div>
      </div>

      <div className={`grid gap-5 lg:grid-cols-4 ${statsRefreshing ? "opacity-60" : ""}`}>
        <MetricCard
          title="Total Revenue"
          value={formatCurrency(stats.totalRevenue, currency)}
          description={`Sales date · ${rangeLabel}`}
          trend={revenueTrend}
          Icon={DollarSign}
          iconBgClass="bg-primary/10"
          iconTextClass="text-primary"
          cardTintClass="from-blue-500/[0.12] to-indigo-500/[0.06]"
        />
        <MetricCard
          title="Total Sales"
          value={stats.totalSales}
          description={`${stats.rejectedSales} rejected · ${rangeLabel}`}
          trend={Math.round(((stats.totalSales - stats.rejectedSales) / Math.max(stats.totalSales, 1)) * 100)}
          Icon={ShoppingCart}
          iconBgClass="bg-success/10"
          iconTextClass="text-success"
          cardTintClass="from-emerald-500/[0.12] to-teal-500/[0.06]"
        />
        <MetricCard
          title="Call Logs Responses"
          value={stats.totalCustomers}
          trend={Math.max(1, Math.round((stats.totalCustomers / Math.max(stats.totalSales, 1)) * 10))}
          Icon={Users}
          iconBgClass="bg-primary/10"
          iconTextClass="text-primary"
          description={`Created · ${rangeLabel}`}
          cardTintClass="from-violet-500/[0.12] to-blue-500/[0.06]"
        />
        <MetricCard
          title="Recorded share"
          value={`${stats.conversionRate}%`}
          trend={conversionValue >= 50 ? 3 : -3}
          Icon={TrendingUp}
          iconBgClass="bg-success/10"
          iconTextClass="text-success"
          description={`${stats.approvedSales} recorded of ${stats.totalSales} · ${rangeLabel}`}
          cardTintClass="from-cyan-500/[0.12] to-sky-500/[0.06]"
        />
      </div>

      <div className={`grid gap-5 lg:grid-cols-3 ${statsRefreshing ? "opacity-60" : ""}`}>
        <MetricCard
          title="Open Chargebacks"
          value={stats.openChargebacks}
          trend={-Math.max(1, Math.round((stats.openChargebacks / Math.max(stats.totalChargebacks, 1)) * 100))}
          Icon={AlertTriangle}
          iconBgClass="bg-destructive/10"
          iconTextClass="text-destructive"
          valueClassName="text-destructive"
          description={`${stats.totalChargebacks} total · ${rangeLabel}`}
          cardTintClass="from-rose-500/[0.1] to-red-500/[0.05]"
        />
        <MetricCard
          title="Pending Leave Requests"
          value={stats.pendingLeaves}
          trend={-Math.max(1, Math.round((stats.pendingLeaves / Math.max(stats.todayOnLeave + stats.pendingLeaves, 1)) * 100))}
          Icon={CalendarDays}
          iconBgClass="bg-warning/10"
          iconTextClass="text-warning"
          valueClassName="text-warning"
          description={`${stats.todayOnLeave} on leave today · requests in ${rangeLabel}`}
          cardTintClass="from-amber-500/[0.12] to-yellow-500/[0.06]"
        />
        <AttendanceWidget todayAttendance={todayAttendance} attendanceSettings={attendanceSettings} />
      </div>

      {/* Recent Login Activity & After-Hours Security Watch (Super Admin) */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10">
              <Shield className="h-4 w-4 text-primary" />
            </div>
            <div>
              <h3 className="text-base font-semibold">Recent Login Activity (PKT)</h3>
              <p className="text-xs text-muted-foreground">
                Monitors dashboard sign-ins and flags unusual after-hours logins
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {(recentLogins?.afterHoursToday ?? 0) > 0 && (
              <Link href="/dashboard/login-logs?flag=after_hours">
                <Badge variant="warning" className="gap-1 cursor-pointer">
                  <AlertTriangle className="h-3 w-3" />
                  {recentLogins?.afterHoursToday} after-hours today
                </Badge>
              </Link>
            )}
            <Link
              href="/dashboard/login-logs"
              className="text-xs font-medium text-primary hover:underline"
            >
              View all logs →
            </Link>
          </div>
        </div>

        {!recentLogins || recentLogins.logs.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No login records yet. New password, face unlock, and blocked attempts will appear here.
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {recentLogins.logs.map((log) => {
              const afterHours =
                log.metadata?.after_hours === true || log.status === "blocked_hours";
              const unusual = afterHours && log.user?.role !== "super_admin";
              return (
                <div
                  key={log.id}
                  className={`flex items-start justify-between gap-2 rounded-lg border p-3 ${
                    unusual
                      ? "border-amber-500/60 bg-amber-500/10"
                      : "border-border bg-muted/20"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {log.user?.full_name || "Unknown"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {ROLE_LABELS[log.user?.role || ""] || "User"} · {formatDateTime(log.login_at)}
                    </p>
                    {log.metadata?.method && (
                      <p className="mt-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                        {String(log.metadata.method).replace("_", " ")}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <Badge
                      variant={
                        log.status === "success"
                          ? unusual
                            ? "warning"
                            : "success"
                          : "destructive"
                      }
                      className="text-[10px]"
                    >
                      {log.status === "blocked_hours"
                        ? "Blocked"
                        : log.status === "failed"
                          ? "Failed"
                          : unusual
                            ? "After Hours"
                            : "On Shift"}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Only show payslips if there are any */}
      {companySettings && recentPayslips && recentPayslips.length > 0 && (
        <PayslipDashboardCard
          payslips={recentPayslips}
          title="Latest Payslips"
          companySettings={companySettings}
        />
      )}

      {/* Performance & Productivity Analytics Overview */}
      <PerformanceAnalyticsWidget
        isSuperAdmin={user.role === "super_admin"}
        userId={user.id}
        userName={user.full_name}
      />

      {showCharts && (
        <div className="animate-[slide-up_0.3s_ease-out] space-y-5">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
              <BarChart3 className="h-4 w-4 text-primary" />
            </div>
            <h2 className="text-lg font-semibold text-foreground">Analytics Overview</h2>
            {secondaryLoading && (
              <span className="text-xs text-muted-foreground">Updating…</span>
            )}
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            {/* Revenue Trend - Takes 2 columns */}
            <div className="lg:col-span-2 rounded-xl border border-border bg-gradient-to-br from-primary/[0.08] via-card to-card p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Revenue Trend</h3>
                  <p className="text-xs font-medium text-muted-foreground">Daily revenue (excl. rejected)</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10">
                  <DollarSign className="h-4 w-4 text-primary" />
                </div>
              </div>
              <RevenueChart data={revenueData} />
            </div>

            {/* Sales Outcomes - Takes 1 column */}
            <div className="rounded-xl border border-border bg-gradient-to-br from-violet-500/[0.08] via-card to-card p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Sales Outcomes</h3>
                  <p className="text-xs font-medium text-muted-foreground">Recorded vs rejected</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10">
                  <TrendingUp className="h-4 w-4 text-primary" />
                </div>
              </div>
              <ConversionChart recorded={stats.approvedSales} rejected={stats.rejectedSales} />
            </div>

            {/* Sales per Agent - Full width */}
            <div className="lg:col-span-3 rounded-xl border border-border bg-gradient-to-br from-sky-500/[0.08] via-card to-card p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Sales per Agent</h3>
                  <p className="text-xs font-medium text-muted-foreground">Performance breakdown by agent</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10">
                  <Users className="h-4 w-4 text-primary" />
                </div>
              </div>
              <SalesPerAgentChart data={salesPerAgent} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

function getRevenueTrend(data: Array<{ date: string; revenue: number }>) {
  if (data.length < 2) return 0;
  const latest = Number(data[data.length - 1]?.revenue || 0);
  const previous = Number(data[data.length - 2]?.revenue || 0);
  if (previous === 0) return latest > 0 ? 100 : 0;
  return Math.round(((latest - previous) / previous) * 100);
}

interface MetricCardProps {
  title: string;
  value: string | number;
  description: string;
  trend: number;
  Icon: LucideIcon;
  iconBgClass: string;
  iconTextClass: string;
  valueClassName?: string;
  cardTintClass?: string;
}

function MetricCard({
  title,
  value,
  description,
  trend,
  Icon,
  iconBgClass,
  iconTextClass,
  valueClassName,
  cardTintClass,
}: MetricCardProps) {
  const trendPositive = trend >= 0;

  return (
    <div
      className={`rounded-xl border border-border bg-gradient-to-br ${cardTintClass ?? "from-card to-card"} px-6 py-5 shadow-sm`}
    >
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
        <div className={`flex h-12 w-12 items-center justify-center rounded-full ${iconBgClass}`}>
          <Icon className={`h-5 w-5 ${iconTextClass}`} />
        </div>
      </div>
      <div className="flex items-end gap-2">
        <p className={`text-3xl font-semibold text-foreground ${valueClassName || ""}`}>{value}</p>
        <span className={`pb-1 text-xs font-semibold ${trendPositive ? "text-success" : "text-destructive"}`}>
          {trendPositive ? "▲" : "▼"} {Math.abs(trend)}%
        </span>
      </div>
      <p className="mt-1 text-xs font-medium text-muted-foreground">{description}</p>
    </div>
  );
}
