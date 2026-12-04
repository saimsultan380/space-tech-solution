"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  getPerformanceAnalytics,
  type PerformanceAnalyticsData,
  type DailyWorkTrend,
} from "@/lib/actions/performance-analytics";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  userName,
  isSuperAdmin = false,
  className = "",
}: PerformanceAnalyticsWidgetProps) {
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [viewTab, setViewTab] = useState<"personal" | "team">(
    isSuperAdmin ? "personal" : "personal"
  );

  const activeUserId = selectedMemberId || userId;

  const { data, isLoading } = useQuery<PerformanceAnalyticsData>({
    queryKey: ["performance-analytics", activeUserId],
    queryFn: () => getPerformanceAnalytics(activeUserId),
    staleTime: 60000,
  });

  return (
    <div className={`space-y-5 ${className}`}>
      {/* Header Section */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
            <BarChart3 className="h-4 w-4 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">Attendance & Performance</h2>
            <p className="text-xs text-muted-foreground">Last 30 days</p>
          </div>
        </div>

        {isSuperAdmin && (
          <div className="flex gap-2">
            <Button
              variant={viewTab === "personal" ? "default" : "outline"}
              size="sm"
              onClick={() => {
                setViewTab("personal");
                setSelectedMemberId(null);
              }}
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
            <CardTitle>Team Performance</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-10">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <span className="text-sm">Loading...</span>
              </div>
            ) : !data?.teamSummary || data.teamSummary.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No team members found.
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
                      <p className="truncate font-semibold text-sm">
                        {member.name}
                      </p>
                      <p className="text-xs text-muted-foreground capitalize">
                        {member.role.replace("_", " ")}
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
                    <p className="text-sm font-semibold text-muted-foreground">Productivity</p>
                    <p className="mt-1 text-2xl font-semibold">
                      {isLoading ? "..." : `${data?.productivityRate ?? 0}%`}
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
                Logged hours vs 8.0h target
              </p>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex h-[200px] items-center justify-center gap-2">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span className="text-sm">Loading...</span>
                </div>
              ) : (
                <PerformanceAreaChart trends={data?.dailyTrends || []} />
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

/* Clean Area Chart */
function PerformanceAreaChart({ trends }: { trends: DailyWorkTrend[] }) {
  if (trends.length === 0) {
    return (
      <div className="flex h-[200px] items-center justify-center">
        <p className="text-sm text-muted-foreground">No attendance data available</p>
      </div>
    );
  }

  const maxHour = 12.0;
  const targetHour = 8.0;
  const width = 100; // percentage
  const height = 200;

  const maxValue = Math.max(...trends.map(t => t.workHours), targetHour);
  const scale = height / (maxValue + 1);

  return (
    <div className="relative h-[200px] w-full">
      {/* Legend */}
      <div className="absolute top-0 right-0 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-primary" />
          Logged Hours
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-warning" />
          Target (8h)
        </span>
      </div>

      {/* Chart */}
      <div className="mt-8 flex h-[160px] items-end gap-1">
        {trends.map((trend, idx) => {
          const barHeight = (trend.workHours / (maxValue + 1)) * 100;
          const targetHeight = (targetHour / (maxValue + 1)) * 100;
          const isLate = trend.workHours < targetHour;

          return (
            <div
              key={idx}
              className="group relative flex-1 flex flex-col items-center"
            >
              {/* Bar */}
              <div className="relative w-full flex flex-col-reverse items-center">
                <div
                  className={`w-full rounded-t transition-all ${
                    isLate ? "bg-destructive/60" : "bg-primary"
                  }`}
                  style={{ height: `${barHeight}%` }}
                />
                {/* Target line indicator */}
                {barHeight > 0 && (
                  <div
                    className="absolute w-full border-t-2 border-warning border-dashed"
                    style={{ bottom: `${targetHeight}%` }}
                  />
                )}
              </div>

              {/* Tooltip */}
              <div className="invisible group-hover:visible absolute bottom-full mb-2 z-10 rounded bg-popover px-2 py-1 text-xs shadow-lg border border-border whitespace-nowrap">
                <div className="font-semibold">{trend.dayLabel}</div>
                <div className="text-muted-foreground">{trend.workHours.toFixed(1)}h</div>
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
