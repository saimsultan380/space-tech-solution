"use client";

import { useEffect, useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/loading";
import { Clock, LogIn, CheckCircle2, AlertTriangle } from "@/components/ui/icons";
import { getTodayAttendance, getAttendanceSettings } from "@/lib/queries/analytics";
import { checkIn } from "@/lib/actions/attendance";
import type { UserRole } from "@/lib/types";

interface AttendanceReminderGuardProps {
  userId?: string;
  role: UserRole;
}

const DISMISS_STORAGE_KEY = "crm-checkin-popup-dismissed";

export function AttendanceReminderGuard({ userId, role }: AttendanceReminderGuardProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [checkedInSuccess, setCheckedInSuccess] = useState(false);
  const [isPending, startTransition] = useTransition();

  const isEmployee = role === "sales_agent" || role === "processor";

  const { data: todayAttendance, isFetched } = useQuery({
    queryKey: ["today-attendance", userId],
    queryFn: () => getTodayAttendance(userId),
    enabled: Boolean(isEmployee && userId),
    staleTime: 30_000,
  });

  const { data: settings } = useQuery({
    queryKey: ["attendance-settings"],
    queryFn: getAttendanceSettings,
    enabled: Boolean(isEmployee && userId),
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (!isEmployee || !userId || !isFetched) return;
    if (todayAttendance) {
      setOpen(false);
      return;
    }

    try {
      const dismissedAt = window.sessionStorage.getItem(DISMISS_STORAGE_KEY);
      if (dismissedAt === "1") return;
    } catch {
      // ignore storage errors
    }

    // Show check-in reminder popup 5.5 seconds after opening the dashboard
    const timer = setTimeout(() => {
      setOpen(true);
    }, 5500);

    return () => clearTimeout(timer);
  }, [isEmployee, userId, isFetched, todayAttendance]);

  const handleDismiss = () => {
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, "1");
    } catch {
      // ignore storage errors
    }
    setOpen(false);
  };

  const handleCheckInNow = () => {
    setError("");
    startTransition(async () => {
      const res = await checkIn();
      if (!res.ok) {
        setError(res.error || "Unable to check in right now.");
        return;
      }
      setCheckedInSuccess(true);
      await queryClient.invalidateQueries({ queryKey: ["today-attendance"] });
      router.refresh();
      setTimeout(() => {
        setOpen(false);
      }, 900);
    });
  };

  if (!isEmployee || !open) return null;

  return (
    <Dialog open={open} onClose={handleDismiss} className="max-w-md">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Clock className="h-5 w-5" />
          </div>
          <span>Mark Today&apos;s Attendance</span>
        </DialogTitle>
      </DialogHeader>

      <div className="mt-3 space-y-3 text-sm">
        <p className="text-muted-foreground">
          You haven&apos;t checked in for today&apos;s shift yet. Please check in now so your
          attendance and on-time status are recorded properly.
        </p>

        {settings && (
          <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            Shift timing: <strong className="text-foreground">{settings.shift_start_12h} – {settings.shift_end_12h} (PKT)</strong>
            {" · "}Late after: <strong className="text-foreground">{settings.late_after_12h}</strong>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {checkedInSuccess && (
          <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-600">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Checked in successfully!</span>
          </div>
        )}
      </div>

      <DialogFooter className="mt-5">
        <Button type="button" variant="outline" onClick={handleDismiss} disabled={isPending}>
          Remind Me Later
        </Button>
        <Button type="button" onClick={handleCheckInNow} disabled={isPending || checkedInSuccess}>
          {isPending ? (
            <Spinner />
          ) : (
            <>
              <LogIn className="mr-2 h-4 w-4" />
              Check In Now
            </>
          )}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
