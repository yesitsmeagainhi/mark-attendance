import { eq, and, sql } from "drizzle-orm";
import { getDb } from "../../../../db";
import { attendance, employees, leaveRequests } from "../../../../db/schema";
import { getAppIdentity } from "../../../authz";
import { getEffectiveRules } from "../../../../lib/rules";
import { calculateTotalDuration } from "../../../../lib/time-utils";
import { halfDayCutDates } from "../../../../lib/miss-punch-limit";
import { getHolidayCalendar } from "../../../../lib/holidays";
import { resolveWeekOffs, weekBounds, type DayKind } from "../../../../lib/week-off";
import { isLateHalfDay, unpaidLeaveDates } from "../../../../lib/pay-rules";

export async function GET(request: Request) {
  const identity = await getAppIdentity();
  if (!identity) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  const url = new URL(request.url);
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const month = url.searchParams.get("month") || defaultMonth;

  if (!/^\d{4}-\d{2}$/.test(month)) {
    return Response.json({ error: "Invalid month format. Use YYYY-MM." }, { status: 400 });
  }

  const [year, mon] = month.split("-").map(Number);
  const daysInMonth = new Date(year, mon, 0).getDate();
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${String(daysInMonth).padStart(2, "0")}`;
  const today = now.toISOString().slice(0, 10);
  // Week-offs rotate, so load whole Mon–Sun weeks around the month
  const range = weekBounds(monthStart, monthEnd);

  const db = getDb();

  // Get employee work schedule + flexibleHours
  const emp = db
    .select({ workStartTime: employees.workStartTime, workEndTime: employees.workEndTime, flexibleHours: employees.flexibleHours, paidHolidays: employees.paidHolidays })
    .from(employees)
    .where(eq(employees.id, identity.employeeId))
    .get();

  const isFlexible = emp?.flexibleHours ?? false;
  const empRules = getEffectiveRules(identity.employeeId);
  const halfDayMinutes = empRules.minimum_hours_for_half_day * 60;
  const fullDayMinutes = empRules.minimum_hours_for_full_day * 60;

  // Get attendance records for this month
  const records = db
    .select({
      punchType: attendance.punchType,
      serverTimestamp: attendance.serverTimestamp,
      source: attendance.source,
      photoKey: attendance.photoKey,
    })
    .from(attendance)
    .where(
      and(
        eq(attendance.employeeId, identity.employeeId),
        sql`date(${attendance.serverTimestamp}) >= ${range.start}`,
        sql`date(${attendance.serverTimestamp}) <= ${range.end}`,
      ),
    )
    .all();

  // Get approved leaves that overlap this month
  const leaves = db
    .select({
      fromDate: leaveRequests.fromDate,
      toDate: leaveRequests.toDate,
    })
    .from(leaveRequests)
    .where(
      and(
        eq(leaveRequests.employeeId, identity.employeeId),
        eq(leaveRequests.status, "approved"),
        sql`${leaveRequests.fromDate} <= ${range.end}`,
        sql`${leaveRequests.toDate} >= ${range.start}`,
      ),
    )
    .all();

  // Get holidays for this month
  const holidayCal = getHolidayCalendar(range.start, range.end);
  const empForHolidays = { id: identity.employeeId, paidHolidays: emp?.paidHolidays ?? true };

  // Group attendance by date, tracking all punches for multi-session duration
  type DayPunches = {
    punchIn?: string;
    punchOut?: string;
    isAdminUH?: boolean;
    allPunches: { punchType: string; serverTimestamp: string }[];
  };
  const byDate: Record<string, DayPunches> = {};
  for (const r of records) {
    const date = r.serverTimestamp.slice(0, 10);
    if (!byDate[date]) byDate[date] = { allPunches: [] };
    byDate[date].allPunches.push({ punchType: r.punchType, serverTimestamp: r.serverTimestamp });

    // Handle admin UH records
    if (r.photoKey === "admin/unpaid-holiday") {
      if (!byDate[date].punchIn) byDate[date].isAdminUH = true;
      continue;
    }

    if (r.punchType === "IN") {
      // Keep earliest IN, prefer non-admin (selfie) records
      if (!byDate[date].punchIn || r.source !== "admin") {
        if (!byDate[date].punchIn || r.serverTimestamp < byDate[date].punchIn!) {
          byDate[date].punchIn = r.serverTimestamp;
        }
        byDate[date].isAdminUH = false;
      }
    } else if (r.punchType === "OUT") {
      // Keep latest OUT
      if (!byDate[date].punchOut || r.serverTimestamp > byDate[date].punchOut!) {
        byDate[date].punchOut = r.serverTimestamp;
      }
    }
  }

  // Build leave date set
  const leaveDates = new Set<string>();
  for (const l of leaves) {
    const from = new Date(l.fromDate);
    const to = new Date(l.toDate);
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
      const ds = d.toISOString().slice(0, 10);
      if (ds >= range.start && ds <= range.end) leaveDates.add(ds);
    }
  }

  const { weekOff, extraPay, halfCut } = resolveWeekOffs(monthStart, monthEnd, (date): DayKind => {
    if (holidayCal.byDate.has(date)) return "holiday";
    if (leaveDates.has(date)) return "excused";
    const dayData = byDate[date];
    if (dayData?.punchIn && (dayData.punchOut || date === today)) return "worked";
    if (dayData?.isAdminUH) return "excused";
    return "off";
  }, today, isFlexible ? undefined : halfDayCutDates([identity.employeeId], range.start, range.end).get(identity.employeeId));

  // Build session info helper for flex employees
  type SessionInfo = { inTime: string; outTime: string | null; durationMinutes: number | null };
  function buildSessions(allPunches: { punchType: string; serverTimestamp: string }[]): SessionInfo[] {
    const sorted = [...allPunches].sort((a, b) => a.serverTimestamp.localeCompare(b.serverTimestamp));
    const sessions: SessionInfo[] = [];
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i].punchType === "IN") {
        const out = sorted[i + 1]?.punchType === "OUT" ? sorted[i + 1] : null;
        let dur: number | null = null;
        if (out) {
          const inD = new Date(sorted[i].serverTimestamp.replace(" ", "T") + (sorted[i].serverTimestamp.includes("Z") ? "" : "Z"));
          const outD = new Date(out.serverTimestamp.replace(" ", "T") + (out.serverTimestamp.includes("Z") ? "" : "Z"));
          dur = Math.max(0, Math.floor((outD.getTime() - inD.getTime()) / 60000));
        }
        sessions.push({ inTime: sorted[i].serverTimestamp, outTime: out?.serverTimestamp ?? null, durationMinutes: dur });
        if (out) i++;
      }
    }
    return sessions;
  }

  // Build day-by-day data
  const days: Array<{
    date: string;
    dayOfWeek: number;
    status: string;
    punchIn: string | null;
    punchOut: string | null;
    duration: number | null;
    sessions?: SessionInfo[];
    holidayName?: string;
    /** Half day because of coming in late (late_half_day_minutes rule) */
    lateHalfDay?: boolean;
    /** Half day because a miss punch over the monthly limit was denied */
    missPunchHalfDay?: boolean;
    /** Approved leave that the leave policy doesn't pay for */
    unpaidLeave?: boolean;
    /** Punched in but never out: the day isn't counted, but the punch-in is shown */
    missedPunchOut?: boolean;
    missedPunchIn?: boolean;
  }> = [];

  // Leave days the leave policy doesn't pay for (same as the payslip)
  const unpaidLeave = unpaidLeaveDates(identity.employeeId, monthStart, monthEnd, empRules, (d) => weekOff.has(d));

  let totalMinutesWorked = 0;
  let presentDays = 0;
  let absentDays = 0;
  let leaveDaysCount = 0;
  let uhDays = 0;
  let paidHolidayDays = 0;
  let halfDays = 0;
  let weekOffWorkedDays = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${month}-${String(d).padStart(2, "0")}`;
    const dateObj = new Date(year, mon - 1, d);
    const dayOfWeek = dateObj.getDay();
    const isFuture = dateStr > today;

    if (isFuture) {
      days.push({ date: dateStr, dayOfWeek, status: "future", punchIn: null, punchOut: null, duration: null });
      continue;
    }

    // Miss punch denied with a half-day cut, same as the salary (punches still shown)
    if (halfCut.has(dateStr)) {
      halfDays++;
      const cut = byDate[dateStr];
      const totalDur = calculateTotalDuration([...(cut?.allPunches ?? [])].sort((a, b) => a.serverTimestamp.localeCompare(b.serverTimestamp)));
      days.push({
        date: dateStr,
        dayOfWeek,
        status: "half",
        punchIn: cut?.punchIn ?? null,
        punchOut: cut?.punchOut ?? null,
        duration: totalDur > 0 ? totalDur : null,
        missPunchHalfDay: true,
        ...(cut?.punchIn && !cut.punchOut ? { missedPunchOut: true } : {}),
        ...(!cut?.punchIn && cut?.punchOut ? { missedPunchIn: true } : {}),
      });
      continue;
    }

    if (weekOff.has(dateStr)) {
      // A punch-in without punch-out can still become the week-off; show it anyway
      const wo = byDate[dateStr];
      const strayIn = wo?.punchIn && !wo.punchOut ? wo.punchIn : null;
      const strayOut = !wo?.punchIn && wo?.punchOut ? wo.punchOut : null;
      days.push({ date: dateStr, dayOfWeek, status: "week-off", punchIn: strayIn, punchOut: strayOut, duration: null, ...(strayIn ? { missedPunchOut: true } : {}), ...(strayOut ? { missedPunchIn: true } : {}) });
      continue;
    }

    if (extraPay.has(dateStr)) {
      // Worked every day of the week — this day earns extra pay
      const woData = byDate[dateStr];
      const sorted = [...woData.allPunches]
        .filter((p) => p.punchType === "IN" || p.punchType === "OUT")
        .sort((a, b) => a.serverTimestamp.localeCompare(b.serverTimestamp));
      const totalDur = calculateTotalDuration(sorted);
      const duration: number | null = totalDur > 0 ? totalDur : null;
      weekOffWorkedDays++;
      presentDays++;
      if (duration) totalMinutesWorked += totalDur;
      days.push({ date: dateStr, dayOfWeek, status: "extra-pay", punchIn: woData.punchIn ?? null, punchOut: woData.punchOut ?? null, duration, sessions: isFlexible ? buildSessions(woData.allPunches) : undefined });
      continue;
    }

    // A holiday inside a leave stays a holiday (it doesn't use up leave), as in the salary
    if (leaveDates.has(dateStr) && !holidayCal.byDate.has(dateStr)) {
      leaveDaysCount++;
      // Still a leave day, but never hide punches made on it
      const lv = byDate[dateStr];
      days.push({ date: dateStr, dayOfWeek, status: "leave", punchIn: lv?.punchIn ?? null, punchOut: lv?.punchOut ?? null, duration: null, ...(unpaidLeave.has(dateStr) ? { unpaidLeave: true } : {}) });
      continue;
    }

    const dayData = byDate[dateStr];

    // No punch at all — check for UH/holiday or mark absent
    if (!dayData?.punchIn) {
      const holiday = holidayCal.byDate.get(dateStr);
      if (holiday && (isFlexible || holidayCal.isPaidFor(holiday, empForHolidays))) {
        if (!isFlexible) paidHolidayDays++;
        days.push({ date: dateStr, dayOfWeek, status: "holiday", punchIn: null, punchOut: null, duration: null, holidayName: holiday.name });
        continue;
      }
      if (holiday || dayData?.isAdminUH) {
        uhDays++;
        days.push({ date: dateStr, dayOfWeek, status: "uh", punchIn: null, punchOut: null, duration: null, holidayName: holiday?.name });
        continue;
      }
      absentDays++;
      // Punch-out without punch-in stays visible, tagged as a missed punch-in
      days.push({ date: dateStr, dayOfWeek, status: "absent", punchIn: null, punchOut: dayData?.punchOut ?? null, duration: null, ...(dayData?.punchOut ? { missedPunchIn: true } : {}) });
      continue;
    }

    // If punch-out is missing on a past day, treat as absent
    if (!dayData.punchOut && dateStr < today) {
      absentDays++;
      days.push({ date: dateStr, dayOfWeek, status: "absent", punchIn: dayData.punchIn, punchOut: null, duration: null, missedPunchOut: true });
      continue;
    }

    // Calculate total duration across all IN/OUT pairs (multi-session)
    const sorted = [...dayData.allPunches]
      .filter((p) => p.punchType === "IN" || p.punchType === "OUT")
      .sort((a, b) => a.serverTimestamp.localeCompare(b.serverTimestamp));
    const totalDur = calculateTotalDuration(sorted);
    const duration: number | null = totalDur > 0 ? totalDur : null;

    // Three-tier check for past completed days (skip for flexible-hours employees)
    if (!isFlexible && dateStr < today && dayData.punchOut) {
      if (totalDur < halfDayMinutes) {
        // Short day — counts as absent
        absentDays++;
        days.push({ date: dateStr, dayOfWeek, status: "short", punchIn: dayData.punchIn, punchOut: dayData.punchOut, duration, sessions: isFlexible ? buildSessions(dayData.allPunches) : undefined });
        continue;
      }
      // Came in too late: a half day, same as the salary
      if (emp && isLateHalfDay(dayData.punchIn, emp.workStartTime, empRules)) {
        halfDays++;
        days.push({ date: dateStr, dayOfWeek, status: "half", punchIn: dayData.punchIn, punchOut: dayData.punchOut, duration, lateHalfDay: true, sessions: isFlexible ? buildSessions(dayData.allPunches) : undefined });
        continue;
      }
      if (totalDur < fullDayMinutes) {
        halfDays++;
        days.push({ date: dateStr, dayOfWeek, status: "half", punchIn: dayData.punchIn, punchOut: dayData.punchOut, duration, sessions: isFlexible ? buildSessions(dayData.allPunches) : undefined });
        continue;
      }
    }

    presentDays++;
    if (duration) totalMinutesWorked += totalDur;

    days.push({
      date: dateStr,
      dayOfWeek,
      status: "present",
      punchIn: dayData.punchIn,
      punchOut: dayData.punchOut || null,
      duration,
      sessions: isFlexible ? buildSessions(dayData.allPunches) : undefined,
    });
  }

  return Response.json({
    month,
    days,
    totalHoursWorked: Math.round((totalMinutesWorked / 60) * 10) / 10,
    presentDays,
    absentDays,
    halfDays,
    leaveDays: leaveDaysCount,
    unpaidLeaveDays: days.filter((d) => d.unpaidLeave).length,
    uhDays,
    paidHolidayDays,
    weekOffWorkedDays,
    isFlexible,
  });
}
