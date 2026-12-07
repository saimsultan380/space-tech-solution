"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  getPerformanceAnalytics,
  type PerformanceAnalyticsData,
  type DailyWorkTrend,
} from "@/lib/actions/performance-analytics";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  BarChart3,
  Clock,
  Loader2,
  Users,
  TrendingUp,
} from "@/components/ui/icons";
import { Button } from "@/components/ui/button";

interface PerformanceAnalyticsWidgetProps {
  userId?: string;
  userName?: string;
  isSuperAdmin?: boolean;
  className?: string;
}

export function PerformanceAnalyticsWidget({
  userId,
  isSuperAdmin = false,
  className = "",
}: PerformanceAnalyticsWidgetProps) {
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [viewTab, setViewTab] = useState<"personal" | "team">("personal");

  // Super admin without a selected member views aggregated team performance;
  // staff always view their own performance.
  const queryTargetId = isSuperAdmin ? selectedMemberId ?? undefined : userId;

  const { data, isLoading } = useQuery<PerformanceAnalyticsData>({
    queryKey: ["performance-analytics", isSuperAdmin ? selectedMemberId ?? "team" : userId],
    queryFn: () => getPerformanceAnalytics(queryTargetId),
    staleTime: 60000,
  });

  const targetHours = data?.targetHoursPerShift ?? 9;

  return (
    <div className={`space-y-5 ${className}`}>
      {/* Header Section */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
            <BarChart3 className="h-4 w-4 text-primary" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-foreground">Attendance &amp; Performance</h2>
              {data?.scopeLabel && (
                <Badge variant="secondary" className="text-[11px] font-medium">
                  {data.scopeLabel}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Last 30 days (PKT) · {data?.totalWorkingHours ?? 0}h total logged
            </p>
          </div>
        </div>

        {isSuperAdmin && (
          <div className="flex gap-2">
            {selectedMemberId && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedMemberId(null)}
              >
                All Team
              </Button>
            )}
            <Button
              variant={viewTab === "personal" ? "default" : "outline"}
              size="sm"
              onClick={() => setViewTab("personal")}
            >
              Overview
            </Button>
            <Button
              variant={viewTab === "team" ? "default" : "outline"}
              size="sm"
              onClick={() => setViewTab("team")}
            >
              <Users className="mr-1.5 h-4 w-4" />
              Team
            </Button>
          </div>
        )}
      </div>

      {/* Team Summary */}
      {isSuperAdmin && viewTab === "team" && (
        <Card>
          <CardHeader>
            <CardTitle>Team Performance (Last 30 Days)</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-10">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <span className="text-sm">Loading...</span>
              </div>
            ) : !data?.teamSummary || data.teamSummary.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No active team members found.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.teamSummary.map((member) => (
                  <button
                    key={member.userId}
                    type="button"
                    onClick={() => {
                      setSelectedMemberId(member.userId);
                      setViewTab("personal");
                    }}
                    className={`flex items-center justify-between rounded-lg border p-4 text-left transition-all hover:border-primary hover:bg-primary/5 ${
                      selectedMemberId === member.userId
                        ? "border-primary bg-primary/5"
                        : "border-border"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-sm">{member.name}</p>
                      <p className="text-xs text-muted-foreground capitalize">
                        {member.role.replace("_", " ")} · {member.daysAttended} shift{member.daysAttended !== 1 ? "s" : ""}
                      </p>
                      <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                        <span>{member.totalHours}h logged</span>
                        <span>{member.onTimeRate}% on-time</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-3">
                      <div className="text-lg font-bold text-primary">{member.score}</div>
                      <div className="text-xs text-muted-foreground">Score</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Main Performance View */}
      {viewTab === "personal" && (
        <div className="grid gap-5 lg:grid-cols-3">
          {/* Performance Stats Cards */}
          <div className="space-y-4">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-muted-foreground">On-Time Rate</p>
                    <p className="mt-1 text-2xl font-semibold">
                      {isLoading ? "..." : `${data?.onTimeRate ?? 0}%`}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Checked in before late cutoff
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-success/10">
                    <Clock className="h-5 w-5 text-success" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-muted-foreground">Hours Completion</p>
                    <p className="mt-1 text-2xl font-semibold">
                      {isLoading ? "..." : `${data?.productivityRate ?? 0}%`}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {data?.totalWorkingHours ?? 0}h logged ({targetHours}h/shift target)
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                    <TrendingUp className="h-5 w-5 text-primary" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-muted-foreground">Performance Score</p>
                    <p className="mt-1 text-2xl font-semibold">
                      {isLoading ? "..." : (data?.score ?? 0)}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Weighted attendance, punctuality &amp; hours
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-warning/10">
                    <BarChart3 className="h-5 w-5 text-warning" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Working Hours Chart */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-4 w-4" />
                Daily Working Hours
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                {isSuperAdmin && !selectedMemberId
                  ? `Average logged hours per active staff vs ${targetHours}h shift target`
                  : `Logged hours vs ${targetHours}h shift target`}
              </p>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex h-[200px] items-center justify-center gap-2">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span className="text-sm">Loading...</span>
                </div>
              ) : (
                <PerformanceBarChart
                  trends={data?.dailyTrends || []}
                  targetHour={targetHours}
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function PerformanceBarChart({
  trends,
  targetHour,
}: {
  trends: DailyWorkTrend[];
  targetHour: number;
}) {
  const hasAnyHours = trends.some((t) => t.workHours > 0 || (t.checkIns ?? 0) > 0);
  if (trends.length === 0 || !hasAnyHours) {
    return (
      <div className="flex h-[200px] items-center justify-center">
        <p className="text-sm text-muted-foreground">
          No completed shift hours recorded in the last 30 days yet.
        </p>
      </div>
    );
  }

  const maxValue = Math.max(...trends.map((t) => t.workHours), targetHour, 1);
  const ceiling = maxValue * 1.1;
  const targetPct = Math.min(100, (targetHour / ceiling) * 100);

  return (
    <div className="relative h-[210px] w-full">
      {/* Legend */}
      <div className="flex items-center justify-end gap-4 text-xs text-muted-foreground mb-2">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-primary" />
          Target Met (≥{targetHour}h)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-amber-500/80" />
          Below Target
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 border-t-2 border-dashed border-warning" />
          Target ({targetHour}h)
        </span>
      </div>

      {/* Chart Area */}
      <div className="relative flex h-[155px] items-end gap-1 border-b border-border/60">
        {/* Global horizontal target line */}
        <div
          className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-warning/80 z-10"
          style={{ bottom: `${targetPct}%` }}
        />

        {trends.map((trend, idx) => {
          const barPct = trend.workHours > 0 ? Math.max(4, (trend.workHours / ceiling) * 100) : 0;
          const belowTarget = trend.workHours > 0 && trend.workHours < targetHour;

          return (
            <div
              key={idx}
              className="group relative flex h-full flex-1 flex-col justify-end items-center"
            >
              {barPct > 0 ? (
                <div
                  className={`w-full rounded-t transition-all ${
                    belowTarget
                      ? "bg-amber-500/80 group-hover:bg-amber-500"
                      : "bg-primary/90 group-hover:bg-primary"
                  }`}
                  style={{ height: `${barPct}%` }}
                />
              ) : (
                <div
                  className={`w-full h-[2px] rounded-full ${
                    (trend.checkIns ?? 0) > 0 ? "bg-rose-500/60" : "bg-muted/50"
                  }`}
                />
              )}

              {/* Hover Tooltip */}
              <div className="invisible group-hover:visible absolute bottom-full mb-2 z-20 rounded-md bg-popover px-2.5 py-1.5 text-xs shadow-lg border border-border whitespace-nowrap">
                <div className="font-semibold">{trend.dayLabel}</div>
                <div className="text-muted-foreground">
                  {trend.workHours.toFixed(1)}h logged
                  {trend.checkIns ? ` · ${trend.checkIns} check-in${trend.checkIns !== 1 ? "s" : ""}` : ""}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* X-axis labels */}
      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
        <span>{trends[0]?.dayLabel || ""}</span>
        <span>{trends[Math.floor(trends.length / 2)]?.dayLabel || ""}</span>
        <span>{trends[trends.length - 1]?.dayLabel || ""}</span>
      </div>
    </div>
  );
}
