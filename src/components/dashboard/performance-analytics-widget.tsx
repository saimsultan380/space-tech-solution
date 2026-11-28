"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  getPerformanceAnalytics,
  type PerformanceAnalyticsData,
  type DailyWorkTrend,
} from "@/lib/actions/performance-analytics";
import { Card, CardContent } from "@/components/ui/card";
import {
  BarChart3,
  Target,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Users,
  TrendingUp,
  Award,
} from "@/components/ui/icons";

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
    <div className={`space-y-4 ${className}`}>
      {/* ─── Top Enterprise Metrics Header Bar ─── */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-gradient-to-r from-card via-card to-muted/30 p-3.5 sm:px-5 sm:py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary shadow-2xs">
            <BarChart3 className="h-4.5 w-4.5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold tracking-wider uppercase text-foreground">
                Productivity & Attendance Metrics
              </h2>
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                30-Day Cycle
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Work hours tracking, punctuality ratios & operational shift consistency
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="rounded-lg border border-border bg-background px-3 py-1 font-medium shadow-2xs">
            <span className="text-muted-foreground text-[11px]">On-Time Rate: </span>
            <strong className="text-foreground font-bold">
              {isLoading ? "…" : `${data?.onTimeRate ?? 85}%`}
            </strong>
          </div>
          <div className="rounded-lg border border-border bg-background px-3 py-1 font-medium shadow-2xs">
            <span className="text-muted-foreground text-[11px]">Productivity Index: </span>
            <strong className="text-foreground font-bold">
              {isLoading ? "…" : `${data?.productivityRate ?? 75}%`}
            </strong>
          </div>
          {isSuperAdmin && (
            <div className="inline-flex rounded-lg border border-border p-0.5 bg-background shadow-2xs">
              <button
                type="button"
                onClick={() => {
                  setViewTab("personal");
                  setSelectedMemberId(null);
                }}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  viewTab === "personal" && !selectedMemberId
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => setViewTab("team")}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                  viewTab === "team"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Team Summary
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ─── Team Summary Table (for Admin view) ─── */}
      {isSuperAdmin && viewTab === "team" ? (
        <Card className="border-border/80 bg-card shadow-sm">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3 border-b border-border/50 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Users className="h-4 w-4 text-primary" />
                  Team Performance Summary
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Select any employee to view their individual 30-day shift trends and performance evaluation
                </p>
              </div>
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <span className="text-xs">Loading team metrics…</span>
              </div>
            ) : !data?.teamSummary || data.teamSummary.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No active team members found.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {data.teamSummary.map((member) => (
                  <button
                    key={member.userId}
                    type="button"
                    onClick={() => {
                      setSelectedMemberId(member.userId);
                      setViewTab("personal");
                    }}
                    className={`flex items-center justify-between rounded-xl border p-3 text-left transition-all hover:border-primary/50 hover:bg-primary/5 cursor-pointer ${
                      selectedMemberId === member.userId
                        ? "border-primary bg-primary/10 shadow-xs"
                        : "border-border/70 bg-background/60"
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground text-xs font-bold">
                        {member.name.charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-foreground">
                          {member.name}
                        </p>
                        <p className="text-[10px] text-muted-foreground capitalize">
                          {member.role.replace("_", " ")}
                        </p>
                        <div className="flex items-center gap-2 mt-1 text-[10px]">
                          <span className="text-muted-foreground">
                            Hours: <strong className="text-foreground">{member.totalHours}h</strong>
                          </span>
                          <span>&bull;</span>
                          <span className="text-muted-foreground">
                            On-Time: <strong className="text-foreground">{member.onTimeRate}%</strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="rounded-lg bg-primary/15 px-2 py-1 text-xs font-extrabold text-primary block">
                        {member.score}
                      </span>
                      <span className="text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">
                        SCORE
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* ─── Main Two-Column View (Shift Analytics + Action Items) ─── */}
      {viewTab === "personal" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* ─── Left Column: Working Hours & Shift Analytics (8 cols) ─── */}
          <Card className="lg:col-span-8 border-border/80 bg-card shadow-sm">
            <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full">
              {/* Header row */}
              <div className="flex items-start justify-between gap-3 border-b border-border/50 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-foreground">
                      Shift Attendance & Working Hours
                    </h3>
                    {selectedMemberId && (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                        Selected Member
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Daily logged work hours vs standard 8.0h shift target
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="rounded-xl border border-border bg-muted/30 px-3 py-1.5 text-center shadow-2xs">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground block">
                      SCORE
                    </span>
                    <span className="text-xl font-black text-foreground leading-none">
                      {isLoading ? "…" : (data?.score ?? 56)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Sub-Legend */}
              <div className="flex items-center justify-end gap-4 text-[11px] pt-2 text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-blue-600" />
                  Logged Hours
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Target (8.0h)
                </span>
              </div>

              {/* ─── Clean Area Chart (Responsive SVG) ─── */}
              <div className="relative mt-2 min-h-[220px] w-full flex-1">
                {isLoading ? (
                  <div className="flex h-full min-h-[220px] items-center justify-center gap-2 text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <span className="text-xs">Loading shift records…</span>
                  </div>
                ) : (
                  <PerformanceAreaChart trends={data?.dailyTrends || []} />
                )}
              </div>
            </CardContent>
          </Card>

          {/* ─── Right Column: Operational Feedback & Action Items (4 cols) ─── */}
          <Card className="lg:col-span-4 border-border/80 bg-card shadow-sm">
            <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-4">
              <div className="border-b border-border/50 pb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-foreground">
                    Evaluation & Action Items
                  </h3>
                </div>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Target className="h-4 w-4" />
                </span>
              </div>

              {isLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  <span className="text-xs">Evaluating performance metrics…</span>
                </div>
              ) : (
                <div className="space-y-3 flex-1 flex flex-col justify-center">
                  {(data?.recommendations || []).map((rec) => {
                    const isAlert = rec.type === "alert" || rec.category === "punctuality";
                    const isWarning = rec.type === "warning";

                    return (
                      <div
                        key={rec.id}
                        className={`rounded-xl border p-3.5 space-y-1.5 transition-all ${
                          isWarning
                            ? "border-rose-500/25 bg-rose-500/[0.03] dark:bg-rose-500/[0.06]"
                            : isAlert
                            ? "border-amber-500/25 bg-amber-500/[0.03] dark:bg-amber-500/[0.06]"
                            : "border-border/80 bg-muted/20"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-bold ${
                              isWarning
                                ? "bg-rose-500 text-white"
                                : isAlert
                                ? "bg-amber-500 text-white"
                                : "bg-primary text-primary-foreground"
                            }`}
                          >
                            {isWarning ? "!" : isAlert ? "⏰" : "✓"}
                          </span>
                          <h4 className="text-xs font-bold text-foreground">
                            {rec.title}
                          </h4>
                        </div>
                        <p className="text-[11px] leading-relaxed text-muted-foreground pl-7">
                          {rec.description}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="rounded-lg bg-muted/40 p-2.5 text-[10px] text-muted-foreground border border-border/40">
                <span className="font-semibold text-foreground">Note: </span>
                Productivity scores are calculated from biometric shift clock-ins & verified operational logs.
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

/* ─── Responsive Clean Area Chart ─── */
function PerformanceAreaChart({ trends }: { trends: DailyWorkTrend[] }) {
  if (trends.length === 0) {
    return <p className="text-center py-10 text-xs text-muted-foreground">No records logged yet.</p>;
  }

  const maxHour = 12.0;
  const targetHour = 8.0;
  const width = 600;
  const height = 180;
  const padLeft = 40;
  const padRight = 10;
  const padBottom = 20;
  const padTop = 10;

  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const points = trends.map((t, idx) => {
    const x = padLeft + (idx / (trends.length - 1)) * chartW;
    const y = padTop + chartH - (Math.min(maxHour, t.workHours) / maxHour) * chartH;
    return { x, y, hours: t.workHours, date: t.dayLabel };
  });

  const pathD = points.reduce((acc, p, idx) => {
    return idx === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`;
  }, "");

  const areaD = `${pathD} L ${points[points.length - 1].x} ${padTop + chartH} L ${points[0].x} ${padTop + chartH} Z`;

  const targetY = padTop + chartH - (targetHour / maxHour) * chartH;

  const yTicks = [12.0, 9.6, 7.2, 4.8, 2.4, 0.0];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-full w-full overflow-visible font-sans select-none"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2563eb" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#2563eb" stopOpacity="0.0" />
        </linearGradient>
      </defs>

      {/* Grid Lines */}
      {yTicks.map((val) => {
        const y = padTop + chartH - (val / maxHour) * chartH;
        return (
          <g key={val}>
            <line
              x1={padLeft}
              y1={y}
              x2={width - padRight}
              y2={y}
              stroke="currentColor"
              className="text-border/60"
              strokeDasharray="3 3"
              strokeWidth="0.8"
            />
            <text
              x={padLeft - 6}
              y={y + 3}
              textAnchor="end"
              className="fill-muted-foreground text-[8px]"
            >
              {val.toFixed(1)}h
            </text>
          </g>
        );
      })}

      {/* Target Line (8.0h in Gold/Amber) */}
      <line
        x1={padLeft}
        y1={targetY}
        x2={width - padRight}
        y2={targetY}
        stroke="#f59e0b"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />

      {/* Area polygon */}
      <path d={areaD} fill="url(#areaGradient)" />

      {/* Stroke line */}
      <path
        d={pathD}
        fill="none"
        stroke="#2563eb"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Points */}
      {points.map((p, idx) => (
        <circle
          key={idx}
          cx={p.x}
          cy={p.y}
          r={p.hours > 0 ? "2.5" : "1.5"}
          fill={p.hours > 0 ? "#2563eb" : "#94a3b8"}
          stroke="#ffffff"
          strokeWidth="1"
        >
          <title>{`${p.date}: ${p.hours} hours`}</title>
        </circle>
      ))}

      {/* Bottom X-axis dates */}
      <text
        x={padLeft}
        y={height - 2}
        textAnchor="start"
        className="fill-muted-foreground text-[8px]"
      >
        {trends[0]?.dayLabel}
      </text>
      <text
        x={width - padRight}
        y={height - 2}
        textAnchor="end"
        className="fill-muted-foreground text-[8px]"
      >
        {trends[trends.length - 1]?.dayLabel}
      </text>
    </svg>
  );
}
