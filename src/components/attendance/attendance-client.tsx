"use client";

import { useTransition, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { MonthField } from "@/components/ui/date-field";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/loading";
import { Pagination } from "@/components/ui/pagination";
import { parsePageSize } from "@/lib/page-size";
import { TableLoadingOverlay } from "@/components/ui/table-loading-overlay";
import { TableDataExport } from "@/components/ui/table-data-export";
import { formatDate, formatDateTime, cn } from "@/lib/utils";
import { ROLE_LABELS } from "@/lib/constants";
import {
  formatHoursMinutes,
  getPktParts,
  getShiftPosition,
  getShiftWindow,
  isLateCheckIn,
  workedMinutes,
} from "@/lib/attendance-shift";
import type { AttendanceSettings, UserRole, Leave } from "@/lib/types";
import { Clock, CalendarDays, Users, TrendingUp, ListFilter, Bot } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { useRouter, usePathname, useSearchParams } from "next/navigation";

interface AttendanceRecord {
  id: string;
  check_in: string;
  check_out: string | null;
  date: string;
  user: { id: string; full_name: string; role: string } | null;
}

type DailyRow = AttendanceRecord & {
  isLeaveOnly?: boolean;
  leaveStatus?: "approved" | "rejected";
  leaveSource?: "manual" | "auto";
};

interface MonthlySummary {
  userId: string;
  name: string;
  role: string;
  daysPresent: number;
  workingDays: number;
  totalHours: number;
  avgHoursPerDay: number;
  attendanceRate: number;
}

interface AttendanceClientProps {
  attendanceResponse: {
    data: AttendanceRecord[];
    count: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
  users: Array<{ id: string; full_name: string; role: string }>;
  userRole: UserRole;
  monthlySummary: MonthlySummary[];
  leaves: Leave[];
  attendanceSettings: AttendanceSettings;
}

export function AttendanceClient({
  attendanceResponse,
  users,
  userRole,
  monthlySummary,
  leaves,
  attendanceSettings,
}: AttendanceClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const { data: attendance } = attendanceResponse;
  const activeTab = searchParams.get("tab") === "monthly" ? "monthly" : "daily";
  const monthlyPage = Math.max(1, Number(searchParams.get("monthly_page") || "1") || 1);
  const tablePageSize = parsePageSize(searchParams.get("pageSize"));
  const monthlyPageSize = tablePageSize;
  
  const updateFilters = (updates: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (value === undefined || value === "all" || value === "") {
        params.delete(key);
      } else {
        params.set(key, String(value));
      }
    });
    // Reset table pages unless this update explicitly sets them.
    if (!Object.prototype.hasOwnProperty.call(updates, "daily_page")) {
      params.delete("daily_page");
      params.delete("page"); // legacy param from older pagination
    }
    if (!Object.prototype.hasOwnProperty.call(updates, "monthly_page")) {
      params.delete("monthly_page");
    }
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  const currentMonth = getPktParts().date.slice(0, 7);
  const monthParam = searchParams.get("month") ?? currentMonth;
  const roleFilter = (searchParams.get("role") as UserRole | "all") || "all";
  const selectedEmployeeId = searchParams.get("user_id") || "all";
  const startDateFilter = searchParams.get("start_date") || "";
  const endDateFilter = searchParams.get("end_date") || "";
  
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);

  const handleMonthChange = (value: string) => {
    if (!value) return;
    // Clear date filters when month changes
    updateFilters({ month: value, start_date: undefined, end_date: undefined, daily_page: 1, monthly_page: 1 });
  };

  const handleDateRangeChange = (start: string, end: string) => {
    updateFilters({ 
      start_date: start || undefined, 
      end_date: end || undefined, 
      daily_page: 1 
    });
    setIsDatePickerOpen(false);
  };

  const clearDateFilters = () => {
    updateFilters({ start_date: undefined, end_date: undefined, daily_page: 1 });
  };
  
  const formatDateRange = () => {
    if (!startDateFilter && !endDateFilter) return "";
    if (startDateFilter && endDateFilter) {
      if (startDateFilter === endDateFilter) {
        return formatDate(startDateFilter);
      }
      return `${formatDate(startDateFilter)} - ${formatDate(endDateFilter)}`;
    }
    if (startDateFilter) return `From ${formatDate(startDateFilter)}`;
    if (endDateFilter) return `To ${formatDate(endDateFilter)}`;
    return "";
  };

  const monthStart = `${monthParam}-01`;
  const monthEndDate = new Date(monthParam + "-01");
  monthEndDate.setMonth(monthEndDate.getMonth() + 1);
  const monthEnd = monthEndDate.toISOString().split("T")[0];

  const attendanceSet = new Set(
    attendance.map((a) => `${a.user?.id ?? ""}-${a.date}`)
  );

  const leaveOnlyRows: DailyRow[] = [];
  leaves.forEach((leave) => {
    if ((leave.status !== "approved" && leave.status !== "rejected") || !leave.user)
      return;
    const start = leave.start_date;
    const end = leave.end_date || leave.start_date;
    for (let d = new Date(start); ; d.setDate(d.getDate() + 1)) {
      const dateStr = d.toISOString().split("T")[0];
      if (dateStr >= monthEnd || dateStr > end) break;
      if (dateStr < monthStart) continue;
      const key = `${leave.user_id}-${dateStr}`;
      if (!attendanceSet.has(key)) {
        leaveOnlyRows.push({
          id: `leave-${leave.id}-${dateStr}`,
          check_in: "",
          check_out: null,
          date: dateStr,
          user: leave.user as { id: string; full_name: string; role: string },
          isLeaveOnly: true,
          leaveStatus: leave.status,
          leaveSource: leave.source || "manual",
        });
      }
    }
  });

  const allDailyRows: DailyRow[] = [
    ...attendance.map((a) => ({ ...a, isLeaveOnly: false })),
    ...leaveOnlyRows,
  ].sort((a, b) => {
    // Sort by date descending (newest first)
    if (b.date !== a.date) {
      return b.date.localeCompare(a.date);
    }
    // If same date, sort by check_in time descending
    if (a.check_in && b.check_in) {
      return b.check_in.localeCompare(a.check_in);
    }
    return 0;
  });

  const filtered = allDailyRows.filter((a) => {
    const matchesUser =
      selectedEmployeeId === "all" ? true : a.user?.id === selectedEmployeeId;
    const matchesRole =
      userRole !== "super_admin" ||
      roleFilter === "all" ||
      (a.user?.role as UserRole | undefined) === roleFilter;
    
    // Date range filter
    let matchesDateRange = true;
    if (startDateFilter && a.date < startDateFilter) {
      matchesDateRange = false;
    }
    if (endDateFilter && a.date > endDateFilter) {
      matchesDateRange = false;
    }
    
    return matchesUser && matchesRole && matchesDateRange;
  });
  const dailyPage = Math.max(
    1,
    Number(searchParams.get("daily_page") || searchParams.get("page") || "1") || 1,
  );
  const dailyPageSize = tablePageSize;
  const dailyTotalPages = Math.max(1, Math.ceil(filtered.length / dailyPageSize));
  const dailyCurrentPage = Math.min(dailyPage, dailyTotalPages);
  const dailyStartIndex = (dailyCurrentPage - 1) * dailyPageSize;
  const paginatedDailyRows = filtered.slice(dailyStartIndex, dailyStartIndex + dailyPageSize);

  const isOnLeave = (userId: string | undefined, date: string) => {
    if (!userId) return false;
    return leaves.some((leave) => {
      if (leave.status !== "approved" || leave.user_id !== userId) return false;
      const start = leave.start_date;
      const end = leave.end_date || leave.start_date;
      return start <= date && date <= end;
    });
  };


  // PKT, overnight-aware "now": at 2 AM the active shift is the previous evening's shift.
  const shiftWindow = getShiftWindow(attendanceSettings);
  const nowPosition = getShiftPosition(new Date(), attendanceSettings);
  const today = nowPosition.shiftDate;
  const currentMinutes = nowPosition.relMinutes;
  const latestCheckOutMinutes = shiftWindow.latestCheckOutRel;

  const calculateHours = (checkIn: string, checkOut: string | null, date: string) => {
    if (!checkOut) {
      if (date !== today) return "0:00";
      return currentMinutes > latestCheckOutMinutes ? "0:00" : "In progress";
    }
    return formatHoursMinutes(workedMinutes(checkIn, checkOut));
  };

  // Accumulated shift hours per employee for the rows currently shown
  // (respects month, date range, role and employee filters).
  const accumulated = new Map<
    string,
    { userId: string; name: string; role: string; minutes: number; days: number; open: number }
  >();
  filtered.forEach((row) => {
    if (row.isLeaveOnly || !row.check_in || !row.user?.id) return;
    const entry = accumulated.get(row.user.id) ?? {
      userId: row.user.id,
      name: row.user.full_name,
      role: row.user.role,
      minutes: 0,
      days: 0,
      open: 0,
    };
    entry.days += 1;
    if (row.check_out) entry.minutes += workedMinutes(row.check_in, row.check_out);
    else entry.open += 1;
    accumulated.set(row.user.id, entry);
  });
  const accumulatedList = Array.from(accumulated.values()).sort((a, b) => b.minutes - a.minutes);
  const accumulatedTotalMinutes = accumulatedList.reduce((sum, e) => sum + e.minutes, 0);
  const getAccumulatedFor = (userId?: string) =>
    userId && accumulated.has(userId)
      ? formatHoursMinutes(accumulated.get(userId)!.minutes)
      : "0:00";
  const accumulatedRangeLabel =
    startDateFilter || endDateFilter
      ? formatDateRange()
      : formatDate(`${monthParam}-01`).replace(/ \d+,/, "");

  const getLateStatus = (record: DailyRow) => {
    const dayOfWeek = new Date(record.date + "T00:00:00").getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    if (isWeekend) {
      return { label: "Weekend", variant: "secondary" as const };
    }

    if (record.leaveStatus === "rejected") {
      return { label: "Absent", variant: "destructive" as const };
    }

    if (record.isLeaveOnly) {
      return { label: "Absent", variant: "secondary" as const, showBot: record.leaveSource === "auto" };
    }

    if (isOnLeave(record.user?.id, record.date)) {
      return { label: "Absent", variant: "secondary" as const };
    }

    if (!record.check_in) {
      return { label: "Absent", variant: "destructive" as const };
    }

    // PKT + overnight aware: late only after `late_after_time` (e.g. 8:10 PM).
    if (isLateCheckIn(record.check_in, attendanceSettings)) {
      return { label: "Late", variant: "warning" as const };
    }

    return { label: "On Time", variant: "success" as const };
  };

  const getStatus = (record: DailyRow) => {
    const dayOfWeek = new Date(record.date + "T00:00:00").getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    if (isWeekend) {
      return { label: "Off Day", variant: "secondary" as const };
    }

    if (record.leaveStatus === "rejected" || record.isLeaveOnly || isOnLeave(record.user?.id, record.date)) {
      return { label: "Absent", variant: "secondary" as const };
    }

    if (record.check_in) {
      return { label: "Present", variant: "success" as const };
    }

    return { label: "Absent", variant: "destructive" as const };
  };

  const getDayName = (dateStr: string) => {
    const date = new Date(dateStr + "T00:00:00");
    return date.toLocaleDateString("en-US", { weekday: "long" });
  };

  const format12Hour = (time24: string) => {
    const [h = "0", m = "00"] = time24.split(":");
    const hour = Number(h);
    const minutes = m.slice(0, 2);
    const suffix = hour >= 12 ? "PM" : "AM";
    const hour12 = hour % 12 === 0 ? 12 : hour % 12;
    return `${hour12}:${minutes} ${suffix}`;
  };

  const getAttendanceStatus = (record: DailyRow) => {
    const isToday = record.date === today;
    
    if (record.leaveStatus === "rejected") {
      return { label: "Leave Rejected", variant: "destructive" as const };
    }
    
    if (record.isLeaveOnly) {
      if (record.leaveSource === "auto") {
        return { label: "Auto Absent", variant: "secondary" as const, showBot: true };
      }
      return { label: "On Leave", variant: "secondary" as const };
    }
    
    if (isOnLeave(record.user?.id, record.date)) {
      return { label: "On Leave", variant: "secondary" as const };
    }
    
    if (record.check_out) {
      return { label: "Completed", variant: "success" as const };
    }
    
    if (isToday) {
      if (currentMinutes > latestCheckOutMinutes) {
        return { label: "Missed Checkout", variant: "destructive" as const };
      }
      return { label: "Active", variant: "warning" as const };
    }
    
    return { label: "Missed Checkout", variant: "destructive" as const };
  };

  const countLeaveDaysInMonth = (
    userId: string,
    status: "approved" | "rejected"
  ) => {
    let count = 0;
    leaves.forEach((leave) => {
      if (leave.status !== status || leave.user_id !== userId) return;
      const start = leave.start_date;
      const end = leave.end_date || leave.start_date;
      for (let d = new Date(start); ; d.setDate(d.getDate() + 1)) {
        const dateStr = d.toISOString().split("T")[0];
        if (dateStr >= monthEnd || dateStr > end) break;
        if (dateStr >= monthStart) count++;
      }
    });
    return count;
  };

  const filteredSummary = monthlySummary.filter((s) => {
    const matchesUser =
      selectedEmployeeId === "all" ? true : s.userId === selectedEmployeeId;
    const matchesRole =
      userRole !== "super_admin" ||
      roleFilter === "all" ||
      (s.role as UserRole | undefined) === roleFilter;
    return matchesUser && matchesRole;
  });
  const monthlyTotalPages = Math.max(1, Math.ceil(filteredSummary.length / monthlyPageSize));
  const monthlyCurrentPage = Math.min(monthlyPage, monthlyTotalPages);
  const monthlyStartIndex = (monthlyCurrentPage - 1) * monthlyPageSize;
  const paginatedSummary = filteredSummary.slice(monthlyStartIndex, monthlyStartIndex + monthlyPageSize);

  const roleSummary = monthlySummary.reduce<
    Record<
      string,
      {
        employees: number;
        avgAttendanceRate: number;
        totalHours: number;
      }
    >
  >((acc, item) => {
    const key = item.role;
    if (!acc[key]) {
      acc[key] = { employees: 0, avgAttendanceRate: 0, totalHours: 0 };
    }
    acc[key].employees += 1;
    acc[key].avgAttendanceRate += item.attendanceRate;
    acc[key].totalHours += item.totalHours;
    return acc;
  }, {});

  const selectedEmployeeSummary =
    selectedEmployeeId === "all"
      ? null
      : monthlySummary.find((m) => m.userId === selectedEmployeeId) || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold">Attendance</h1>
          <p className="text-muted-foreground">Track employee check-ins and work hours</p>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Users className="h-4 w-4" />
          {monthlySummary.length} employees tracked
        </div>
      </div>

      {userRole === "super_admin" && (
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-3">
          {Object.entries(roleSummary).map(([role, stats]) => {
            const label = ROLE_LABELS[role] || role;
            const avgRate =
              stats.employees > 0 ? Math.round((stats.avgAttendanceRate / stats.employees) * 10) / 10 : 0;
            const isActiveRole = roleFilter === role;

            const handleRoleClick = () => {
              if (isActiveRole) {
                updateFilters({ role: "all" });
              } else {
                updateFilters({ role, user_id: "all" });
              }
            };

            return (
              <button
                key={role}
                type="button"
                onClick={handleRoleClick}
                className="text-left"
              >
                <Card
                  className={`relative overflow-hidden border bg-card shadow-sm transition-all ${
                    isActiveRole ? "border-primary ring-1 ring-primary/40 scale-[1.01]" : "border-border"
                  }`}
                >
                  <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(59,130,246,0.08),transparent_55%),radial-gradient(circle_at_bottom_right,rgba(16,185,129,0.08),transparent_55%)]" />
                  <CardContent className="relative py-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {label}
                        </p>
                        <p className="mt-1 text-xl font-semibold">
                          {stats.employees} employee{stats.employees !== 1 ? "s" : ""}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {Math.round(stats.totalHours)} total hours logged this month
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="rounded-md bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                  {avgRate}% avg attendance
                </span>
                        <span className="text-[11px] text-muted-foreground">
                          {stats.employees > 0
                            ? isActiveRole
                              ? "Showing this role below"
                              : "Click to filter by role"
                            : "No activity yet"}
                        </span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </button>
            );
          })}
        </div>
      )}

      {selectedEmployeeSummary && (
        <Card className="border border-primary/30 bg-primary/5 shadow-sm">
          <CardContent className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                Selected Employee
              </p>
              <p className="text-lg font-bold">{selectedEmployeeSummary.name}</p>
              <p className="text-xs text-muted-foreground">
                {ROLE_LABELS[selectedEmployeeSummary.role] || selectedEmployeeSummary.role}
              </p>
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Days Present</p>
                <p className="font-semibold">{selectedEmployeeSummary.daysPresent}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Attendance</p>
                <p className="font-semibold">{selectedEmployeeSummary.attendanceRate}%</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Total Hours</p>
                <p className="font-semibold">{selectedEmployeeSummary.totalHours}h</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Avg Hours / Day</p>
                <p className="font-semibold">{selectedEmployeeSummary.avgHoursPerDay}h</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Tabs key={activeTab} defaultValue={activeTab}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <TabsList>
            <TabsTrigger value="daily" onClick={() => updateFilters({ tab: "daily" })}>
              <Clock className="mr-1.5 h-3.5 w-3.5" /> Daily Log
            </TabsTrigger>
            <TabsTrigger value="monthly" onClick={() => updateFilters({ tab: "monthly" })}>
              <CalendarDays className="mr-1.5 h-3.5 w-3.5" /> Monthly Summary
            </TabsTrigger>
          </TabsList>

          {userRole === "super_admin" && (
            <div className="flex flex-row items-center gap-2">
              <Select
                containerClassName="w-fit"
                className="w-auto"
                options={[
                  { value: "all", label: "All Roles" },
                  { value: "super_admin", label: "Super Admin" },
                  { value: "sales_agent", label: "Sales Agent" },
                  { value: "processor", label: "Processor" },
                ]}
                value={roleFilter}
                onChange={(e) =>
                  updateFilters({ role: e.target.value, daily_page: 1, monthly_page: 1 })
                }
              />
              <Select
                containerClassName="w-fit"
                className="w-auto"
                options={[
                  { value: "all", label: "All Employees" },
                  ...users.map((u) => ({ value: u.id, label: u.full_name })),
                ]}
                value={selectedEmployeeId}
                onChange={(e) => {
                  updateFilters({ user_id: e.target.value, daily_page: 1, monthly_page: 1 });
                }}
              />
              {(roleFilter !== "all" || selectedEmployeeId !== "all") && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    updateFilters({ role: "all", user_id: "all", daily_page: 1, monthly_page: 1 });
                  }}
                  className="shrink-0"
                >
                  <ListFilter className="mr-1.5 h-3.5 w-3.5" />
                  Show all
                </Button>
              )}
            </div>
          )}
        </div>

        <TabsContent value="daily">
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap sm:gap-4">
                <div className="flex items-center gap-2 sm:gap-3 sm:mr-4">
                  <label className="text-sm font-medium text-muted-foreground whitespace-nowrap">
                    Month
                  </label>
                  <MonthField
                    value={monthParam}
                    onChange={handleMonthChange}
                    className="h-10 w-[190px]"
                  />
                </div>
                
                {/* Date Range Filter - Single Field */}
                <Popover open={isDatePickerOpen} onOpenChange={setIsDatePickerOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className={cn(
                        "h-10 w-[280px] justify-start text-left font-normal",
                        !startDateFilter && !endDateFilter && "text-muted-foreground"
                      )}
                    >
                      <CalendarDays className="mr-2 h-4 w-4" />
                      {formatDateRange() || "Select date range"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-4" align="start">
                    <div className="space-y-3">
                      <div className="text-sm font-medium">Select Date Range</div>
                      <div className="space-y-2">
                        <DateField
                          label="From Date"
                          value={startDateFilter}
                          onChange={(value) => {
                            updateFilters({ start_date: value || undefined });
                          }}
                          className="h-10"
                        />
                        <DateField
                          label="To Date"
                          value={endDateFilter}
                          onChange={(value) => {
                            updateFilters({ end_date: value || undefined });
                          }}
                          min={startDateFilter}
                          className="h-10"
                        />
                      </div>
                      <div className="flex gap-2 pt-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            if (startDateFilter || endDateFilter) {
                              handleDateRangeChange(startDateFilter, endDateFilter);
                            }
                          }}
                          disabled={!startDateFilter && !endDateFilter}
                        >
                          Apply
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            clearDateFilters();
                            setIsDatePickerOpen(false);
                          }}
                        >
                          Clear
                        </Button>
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
                
                <div className="ml-auto flex flex-wrap items-center gap-3">
                  <CardTitle className="text-sm text-muted-foreground">
                    {filtered.length} record{filtered.length !== 1 ? "s" : ""}
                  </CardTitle>
                  <TableDataExport
                    filenameBase={`attendance-daily-${monthParam}`}
                    headers={[
                      "Sr#",
                      "Date",
                      "Day",
                      "Employee",
                      "Role",
                      "Status",
                      "Check In",
                      "Check Out",
                      "Shift Hours",
                      "Accumulated Hours",
                      "Late Status",
                    ]}
                    rows={filtered.map((record, index) => {
                      const leaveOnly = record.isLeaveOnly === true;
                      const status = getStatus(record);
                      const lateStatus = getLateStatus(record);
                      return [
                        String(index + 1),
                        formatDate(record.date),
                        getDayName(record.date),
                        record.user?.full_name || "N/A",
                        ROLE_LABELS[record.user?.role || ""] || "N/A",
                        status.label,
                        leaveOnly ? "-" : formatDateTime(record.check_in),
                        leaveOnly
                          ? "-"
                          : record.check_out
                            ? formatDateTime(record.check_out)
                            : "-",
                        leaveOnly
                          ? "0:00"
                          : calculateHours(record.check_in, record.check_out, record.date),
                        getAccumulatedFor(record.user?.id),
                        lateStatus.label,
                      ];
                    })}
                    disabled={filtered.length === 0}
                    className="shrink-0"
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="relative">
              <TableLoadingOverlay isLoading={isPending} />
              {accumulatedList.length > 0 && (
                <div className="mb-4 rounded-lg border bg-muted/30 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">Accumulated Shift Hours</p>
                      <p className="text-xs text-muted-foreground">
                        {accumulatedRangeLabel} · completed shifts only (check-in to check-out, PKT)
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xl font-bold">{formatHoursMinutes(accumulatedTotalMinutes)}</p>
                      <p className="text-xs text-muted-foreground">total for {accumulatedList.length} employee{accumulatedList.length !== 1 ? "s" : ""}</p>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {accumulatedList.map((e) => (
                      <button
                        key={e.userId}
                        type="button"
                        onClick={() =>
                          userRole === "super_admin" &&
                          updateFilters({ user_id: selectedEmployeeId === e.userId ? "all" : e.userId, daily_page: 1 })
                        }
                        className={cn(
                          "flex items-center justify-between rounded-md border bg-card px-3 py-2 text-left",
                          selectedEmployeeId === e.userId && "border-primary ring-1 ring-primary/40",
                        )}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{e.name}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {ROLE_LABELS[e.role] || e.role} · {e.days} day{e.days !== 1 ? "s" : ""}
                            {e.open > 0 ? ` · ${e.open} no checkout` : ""}
                          </p>
                        </div>
                        <span className="ml-2 shrink-0 text-sm font-bold">{formatHoursMinutes(e.minutes)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {filtered.length === 0 ? (
                <EmptyState title="No attendance records" description="Records will appear here" />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[60px]">Sr#</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Day</TableHead>
                      <TableHead>Employee</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Check In</TableHead>
                      <TableHead>Check Out</TableHead>
                      <TableHead>Shift Hours</TableHead>
                      <TableHead>Accumulated</TableHead>
                      <TableHead>Late Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedDailyRows.map((record, index) => {
                      const leaveOnly = record.isLeaveOnly === true;
                      const status = getStatus(record);
                      const lateStatus = getLateStatus(record);
                      const globalIndex = dailyStartIndex + index + 1;
                      
                      return (
                        <TableRow key={record.id}>
                          <TableCell className="font-medium">{globalIndex}</TableCell>
                          <TableCell className="whitespace-nowrap">{formatDate(record.date)}</TableCell>
                          <TableCell className="whitespace-nowrap">{getDayName(record.date)}</TableCell>
                          <TableCell className="font-medium">
                            {record.user?.full_name || "Unknown"}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary" className="whitespace-nowrap">
                              {ROLE_LABELS[record.user?.role || ""] || "N/A"}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant={status.variant}>{status.label}</Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {leaveOnly ? "-" : formatDateTime(record.check_in)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {leaveOnly
                              ? "-"
                              : record.check_out
                                ? formatDateTime(record.check_out)
                                : "-"}
                          </TableCell>
                          <TableCell>
                            {leaveOnly
                              ? "0:00"
                              : calculateHours(record.check_in, record.check_out, record.date)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap font-semibold">
                            {leaveOnly ? "-" : getAccumulatedFor(record.user?.id)}
                          </TableCell>
                          <TableCell>
                            <Badge variant={lateStatus.variant} className={lateStatus.showBot ? "gap-1" : ""}>
                              {lateStatus.showBot && <Bot className="h-3 w-3" />}
                              {lateStatus.label}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}

              <Pagination
                currentPage={dailyCurrentPage}
                totalPages={dailyTotalPages}
                onPageChange={(p) => updateFilters({ tab: "daily", daily_page: p })}
                totalItems={filtered.length}
                pageSize={dailyPageSize}
                pageParam="daily_page"
              />
              
              {/* Show accumulated hours summary when filtering by employee */}
              {selectedEmployeeId !== "all" && selectedEmployeeSummary && (
                <div className="mt-4 rounded-lg border bg-muted/50 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">
                        Monthly Total for {selectedEmployeeSummary.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Based on {selectedEmployeeSummary.daysPresent} days present
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-bold">
                        {selectedEmployeeSummary.totalHours}h
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Avg: {selectedEmployeeSummary.avgHoursPerDay}h/day
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="monthly">
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4" />
                  Monthly Attendance Summary
                </CardTitle>
                <TableDataExport
                  filenameBase={`attendance-monthly-${monthParam}`}
                  headers={[
                    "Employee",
                    "Role",
                    "Days Present",
                    "Days on Leave",
                    "Days Rejected",
                    "Working Days",
                    "Attendance %",
                    "Total Hours",
                    "Avg Hours/Day",
                  ]}
                  rows={filteredSummary.map((emp) => [
                    emp.name,
                    ROLE_LABELS[emp.role] || emp.role,
                    emp.daysPresent,
                    countLeaveDaysInMonth(emp.userId, "approved"),
                    countLeaveDaysInMonth(emp.userId, "rejected"),
                    emp.workingDays,
                    `${emp.attendanceRate}%`,
                    `${emp.totalHours}h`,
                    `${emp.avgHoursPerDay}h`,
                  ])}
                  disabled={filteredSummary.length === 0}
                  className="shrink-0"
                />
              </div>
            </CardHeader>
            <CardContent className="relative">
              <TableLoadingOverlay isLoading={isPending} />
              {filteredSummary.length === 0 ? (
                <EmptyState
                  title="No attendance data"
                  description="Employee attendance data will appear here"
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Days Present</TableHead>
                      <TableHead>Days on Leave</TableHead>
                      <TableHead>Days Rejected</TableHead>
                      <TableHead>Working Days</TableHead>
                      <TableHead>Attendance %</TableHead>
                      <TableHead>Total Hours</TableHead>
                      <TableHead>Avg Hours/Day</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedSummary.map((emp) => (
                      <TableRow key={emp.userId}>
                        <TableCell className="font-medium">{emp.name}</TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="whitespace-nowrap">{ROLE_LABELS[emp.role] || emp.role}</Badge>
                        </TableCell>
                        <TableCell>{emp.daysPresent}</TableCell>
                        <TableCell>
                          {countLeaveDaysInMonth(emp.userId, "approved")}
                        </TableCell>
                        <TableCell>
                          {countLeaveDaysInMonth(emp.userId, "rejected")}
                        </TableCell>
                        <TableCell>{emp.workingDays}</TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              emp.attendanceRate >= 80
                                ? "success"
                                : emp.attendanceRate >= 60
                                ? "warning"
                                : "destructive"
                            }
                          >
                            {emp.attendanceRate}%
                          </Badge>
                        </TableCell>
                        <TableCell>{emp.totalHours}h</TableCell>
                        <TableCell>{emp.avgHoursPerDay}h</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              <Pagination
                currentPage={monthlyCurrentPage}
                totalPages={monthlyTotalPages}
                onPageChange={(p) => updateFilters({ tab: "monthly", monthly_page: p })}
                totalItems={filteredSummary.length}
                pageSize={monthlyPageSize}
                pageParam="monthly_page"
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
