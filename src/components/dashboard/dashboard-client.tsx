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
import { formatCurrency } from "@/lib/utils";
import { useCurrency } from "@/components/providers/currency-provider";
import type { AppUser, Payslip } from "@/lib/types";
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

      <div className="rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm font-semibold text-foreground">Stats period</p>
            <p className="text-xs text-muted-foreground">
              Cards below show {rangeLabel}. Attendance today is unchanged.
            </p>
          </div>
          <StatsPeriodFilter
            allowAllTime
            value={statsPeriod}
            onChange={onStatsPeriodChange}
          />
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

      <div className={`grid gap-5 lg:grid-cols-2 ${statsRefreshing ? "opacity-60" : ""}`}>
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
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="xl:col-span-1">
          <AttendanceWidget todayAttendance={todayAttendance} attendanceSettings={attendanceSettings} />
        </div>
      </div>

      {companySettings && (
        <PayslipDashboardCard
          payslips={recentPayslips}
          title="Latest Payslips"
          companySettings={companySettings}
        />
      )}

      {/* Performance Analytics & AI Recommendations (with Admin Team Summary) */}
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

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-border bg-gradient-to-br from-primary/[0.08] via-card to-card p-6 shadow-sm">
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

            <div className="rounded-xl border border-border bg-gradient-to-br from-violet-500/[0.08] via-card to-card p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Sales outcomes</h3>
                  <p className="text-xs font-medium text-muted-foreground">Recorded vs rejected</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10">
                  <TrendingUp className="h-4 w-4 text-primary" />
                </div>
              </div>
              <ConversionChart recorded={stats.approvedSales} rejected={stats.rejectedSales} />
            </div>

            <div className="rounded-xl border border-border bg-gradient-to-br from-sky-500/[0.08] via-card to-card p-6 shadow-sm lg:col-span-2">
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
