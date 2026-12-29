import { eq, and, sql, desc } from "drizzle-orm";
import { getDb } from "../../../../db";
import { attendance, employees, leaveRequests } from "../../../../db/schema";
import { getAppIdentity } from "../../../authz";
import { getEffectiveRules } from "../../../../lib/rules";
import { calculateTotalDuration } from "../../../../lib/time-utils";
import { halfDayCutDates } from "../../../../lib/miss-punch-limit";
import { getHolidayCalendar } from "../../../../lib/holidays";
import { resolveWeekOffs, weekBounds, type DayKind } from "../../../../lib/week-off";
import { isLateHalfDay, istMinutesOfDay, unpaidLeaveDates } from "../../../../lib/pay-rules";

export async function GET(request: Request) {
  const identity = await getAppIdentity();
  if (!identity) {
    return Response.json({ error: "Not authenticated." }, { status: 401 });
  }

  const url = new URL(request.url);
  const monthParam = url.searchParams.get("month"); // e.g. "2026-07"

  // Determine date range
  let firstDay: string;
  let lastDay: string;
  let iterDates: string[];

  if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
    const [yearStr, monStr] = monthParam.split("-");
    const yr = parseInt(yearStr, 10);
    const mn = parseInt(monStr, 10);
    firstDay = `${monthParam}-01`;
    const lastDate = new Date(yr, mn, 0).getDate();
    lastDay = `${monthParam}-${String(lastDate).padStart(2, "0")}`;

    // Build list of dates in this month (newest first), include Sundays
    const today = new Date().toISOString().slice(0, 10);
    iterDates = [];
    for (let d = lastDate; d >= 1; d--) {
      const dateStr = `${monthParam}-${String(d).padStart(2, "0")}`;
      if (dateStr > today) continue;
      iterDates.push(dateStr);
    }
  } else {
    // Fallback: last N days
    const days = Math.min(90, Math.max(7, parseInt(url.searchParams.get("days") || "30", 10) || 30));
    const today = new Date().toISOString().slice(0, 10);
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);
    firstDay = cutoffDate.toISOString().slice(0, 10);
    lastDay = today;

    iterDates = [];
    for (let i = 0; i < days; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().slice(0, 10);
      if (dateStr > today) continue;
      iterDates.push(dateStr);
    }
  }

  // Week-offs rotate, so load whole Mon–Sun weeks around the requested range
  const range = weekBounds(firstDay, lastDay);

  const db = getDb();

  // Get employee's work start time for grace calculation
  const emp = db
    .select({ workStartTime: employees.workStartTime, flexibleHours: employees.flexibleHours, paidHolidays: employees.paidHolidays })
    .from(employees)
    .where(eq(employees.id, identity.employeeId))
    .get();

  const workStartTime = emp?.workStartTime || "09:00";
  const [startH, startM] = workStartTime.split(":").map(Number);
  const startMinutes = startH * 60 + startM;
  const empRules = getEffectiveRules(identity.employeeId);
  const graceDeadline = startMinutes + empRules.grace_period;
  const isFlexible = emp?.flexibleHours ?? false;

  // Get attendance records for the date range
  const records = db
    .select({
      punchType: attendance.punchType,
      serverTimestamp: attendance.serverTimestamp,
      office: attendance.office,
      photoKey: attendance.photoKey,
      source: attendance.source,
    })
    .from(attendance)
    .where(
      and(
        eq(attendance.employeeId, identity.employeeId),
        sql`date(${attendance.serverTimestamp}) >= ${range.start}`,
        sql`date(${attendance.serverTimestamp}) <= ${range.end}`,
      ),
    )
    .orderBy(desc(attendance.serverTimestamp))
    .all();

  // Get approved leaves in the same period
  const leaves = db
    .select({
      fromDate: leaveRequests.fromDate,
      toDate: leaveRequests.toDate,
      leaveType: leaveRequests.leaveType,
    })
    .from(leaveRequests)
    .where(
      and(
        eq(leaveRequests.employeeId, identity.employeeId),
        eq(leaveRequests.status, "approved"),
        sql`${leaveRequests.toDate} >= ${range.start}`,
        sql`${leaveRequests.fromDate} <= ${range.end}`,
      ),
    )
    .all();

  // Get holidays in the same period
  const holidayCal = getHolidayCalendar(range.start, range.end);
  const empForHolidays = { id: identity.employeeId, paidHolidays: emp?.paidHolidays ?? true };

  // Group records by date (store all punches for multi-session support)
  type DayPunches = { punchIn?: string; punchOut?: string; office?: string; photoKeyIn?: string; photoKeyOut?: string; isAdminUH?: boolean; allPunches: { punchType: string; serverTimestamp: string }[] };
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
      if (!byDate[date].punchIn) {
        byDate[date].punchIn = r.serverTimestamp;
        byDate[date].office = r.office;
        byDate[date].photoKeyIn = r.photoKey;
        byDate[date].isAdminUH = false;
      } else if (r.serverTimestamp < byDate[date].punchIn!) {
        // Keep earliest IN
        byDate[date].punchIn = r.serverTimestamp;
        byDate[date].office = r.office;
        byDate[date].photoKeyIn = r.photoKey;
      }
    }
    if (r.punchType === "OUT") {
      // Keep latest OUT
      if (!byDate[date].punchOut || r.serverTimestamp > byDate[date].punchOut!) {
        byDate[date].punchOut = r.serverTimestamp;
        byDate[date].photoKeyOut = r.photoKey;
      }
    }
  }

  // Build leave date set
  const leaveDates = new Set<string>();
  for (const l of leaves) {
    const from = new Date(l.fromDate);
    const to = new Date(l.toDate);
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
      leaveDates.add(d.toISOString().slice(0, 10));
    }
  }

  // Build daily records
  const today = new Date().toISOString().slice(0, 10);

  const { weekOff, extraPay, halfCut } = resolveWeekOffs(firstDay, lastDay, (date): DayKind => {
    if (holidayCal.byDate.has(date)) return "holiday";
    if (leaveDates.has(date)) return "excused";
    const dayData = byDate[date];
    if (dayData?.punchIn && (dayData.punchOut || date === today)) return "worked";
    if (dayData?.isAdminUH) return "excused";
    return "off";
  }, today, isFlexible ? undefined : halfDayCutDates([identity.employeeId], range.start, range.end).get(identity.employeeId));
  // Leave days the leave policy doesn't pay for (same as the payslip)
  const unpaidLeave = unpaidLeaveDates(identity.employeeId, firstDay, lastDay, empRules,
    (d) => (d >= firstDay && d <= lastDay ? weekOff.has(d) : undefined));
  const halfDayMinutes = empRules.minimum_hours_for_half_day * 60;
  const fullDayMinutes = empRules.minimum_hours_for_full_day * 60;
  type SessionInfo = { inTime: string; outTime: string | null; durationMinutes: number | null };
  const result: Array<{
    date: string;
    punchInTime: string | null;
    punchOutTime: string | null;
    duration: number | null;
    status: string;
    lateByMinutes: number | null;
    office: string | null;
    photoKeyIn: string | null;
    photoKeyOut: string | null;
    sessions?: SessionInfo[];
    holidayName?: string;
    missedPunchOut?: boolean;
    /** Punch-out with no punch-in (forgot to punch in; miss-punch not approved yet) */
    missedPunchIn?: boolean;
    /** Half day because of coming in late (late_half_day_minutes rule) */
    lateHalfDay?: boolean;
    /** Half day because a miss punch over the monthly limit was denied */
    missPunchHalfDay?: boolean;
    /** Approved leave that the leave policy doesn't pay for */
    unpaidLeave?: boolean;
  }> = [];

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

  let presentDays = 0;
  let lateDays = 0;
  let halfDays = 0;
  let uhDays = 0;
  let paidHolidayDays = 0;
  let weekOffWorkedDays = 0;

  for (const dateStr of iterDates) {
    const dayData = byDate[dateStr];
    // A holiday inside a leave stays a holiday (it doesn't use up leave), as in the salary
    const isLeave = leaveDates.has(dateStr) && !holidayCal.byDate.has(dateStr);

    // Miss punch denied with a half-day cut, same as the salary (punches still shown)
    if (halfCut.has(dateStr)) {
      halfDays++;
      const totalDur = calculateTotalDuration([...(dayData?.allPunches ?? [])].sort((a, b) => a.serverTimestamp.localeCompare(b.serverTimestamp)));
      result.push({
        date: dateStr,
        punchInTime: dayData?.punchIn ?? null,
        punchOutTime: dayData?.punchOut ?? null,
        duration: totalDur > 0 ? totalDur : null,
        status: "Half Day",
        lateByMinutes: null,
        missPunchHalfDay: true,
        office: dayData?.office || null,
        photoKeyIn: dayData?.photoKeyIn || null,
        photoKeyOut: dayData?.photoKeyOut || null,
        ...(dayData?.punchIn && !dayData.punchOut ? { missedPunchOut: true } : {}),
        ...(!dayData?.punchIn && dayData?.punchOut ? { missedPunchIn: true } : {}),
      });
      continue;
    }

    if (weekOff.has(dateStr)) {
      // A punch-in without punch-out can still become the week-off; show it anyway
      const strayIn = dayData?.punchIn && !dayData.punchOut;
      // ...and so can a punch-out without punch-in
      const strayOut = !dayData?.punchIn && dayData?.punchOut;
      result.push({ date: dateStr, punchInTime: strayIn ? dayData.punchIn! : null, punchOutTime: strayOut ? dayData.punchOut! : null, duration: null, status: "Week Off", lateByMinutes: null, office: strayIn || strayOut ? dayData.office || null : null, photoKeyIn: strayIn ? dayData.photoKeyIn || null : null, photoKeyOut: strayOut ? dayData.photoKeyOut || null : null, ...(strayIn ? { missedPunchOut: true } : {}), ...(strayOut ? { missedPunchIn: true } : {}) });
      continue;
    }

    if (extraPay.has(dateStr)) {
      // Worked every day of the week — Extra Pay (counts as present)
      const sorted = [...dayData.allPunches].sort((a, b) => a.serverTimestamp.localeCompare(b.serverTimestamp));
      const totalDur = calculateTotalDuration(sorted);
      const duration: number | null = totalDur > 0 ? totalDur : null;
      weekOffWorkedDays++;
      presentDays++;
      const sessions = isFlexible ? buildSessions(dayData.allPunches) : undefined;
      result.push({ date: dateStr, punchInTime: dayData.punchIn ?? null, punchOutTime: dayData.punchOut ?? null, duration, status: "Overtime", lateByMinutes: null, office: dayData.office || null, photoKeyIn: dayData.photoKeyIn || null, photoKeyOut: dayData.photoKeyOut || null, sessions });
      continue;
    }

    if (isLeave) {
      // Still a leave day, but never hide punches made on it
      const unpaid = unpaidLeave.has(dateStr);
      result.push({ date: dateStr, punchInTime: dayData?.punchIn ?? null, punchOutTime: dayData?.punchOut ?? null, duration: null, status: unpaid ? "Unpaid Leave" : "Leave", lateByMinutes: null, office: dayData?.office || null, photoKeyIn: dayData?.photoKeyIn || null, photoKeyOut: dayData?.photoKeyOut || null, ...(unpaid ? { unpaidLeave: true } : {}) });
      continue;
    }

    // No punch — check for UH/holiday or mark absent
    if (!dayData?.punchIn) {
      const holiday = holidayCal.byDate.get(dateStr);
      if (holiday && (isFlexible || holidayCal.isPaidFor(holiday, empForHolidays))) {
        // Hourly (flex) employees are paid by hours, so it's just a day off for them
        if (!isFlexible) paidHolidayDays++;
        result.push({ date: dateStr, punchInTime: null, punchOutTime: null, duration: null, status: isFlexible ? "Holiday" : "Paid Holiday", lateByMinutes: null, office: null, photoKeyIn: null, photoKeyOut: null, holidayName: holiday.name });
        continue;
      }
      if (holiday || dayData?.isAdminUH) {
        uhDays++;
        result.push({ date: dateStr, punchInTime: null, punchOutTime: null, duration: null, status: "UH", lateByMinutes: null, office: null, photoKeyIn: null, photoKeyOut: null, holidayName: holiday?.name });
        continue;
      }
      // Punched out but never in (forgot to punch in): keep the punch-out visible and
      // tag it, so the employee can request the missing punch-in
      if (dayData?.punchOut) {
        result.push({ date: dateStr, punchInTime: null, punchOutTime: dayData.punchOut, duration: null, status: "Absent", lateByMinutes: null, office: dayData.office || null, photoKeyIn: null, photoKeyOut: dayData.photoKeyOut || null, missedPunchIn: true });
        continue;
      }
      // Only mark absent for past days, not today
      if (dateStr < today) {
        result.push({ date: dateStr, punchInTime: null, punchOutTime: null, duration: null, status: "Absent", lateByMinutes: null, office: null, photoKeyIn: null, photoKeyOut: null });
      }
      continue;
    }

    // If punch-out is missing on a past day, treat as absent (incomplete record)
    // For today, treat as present (still working)
    if (!dayData.punchOut && dateStr < today) {
      result.push({ date: dateStr, punchInTime: dayData.punchIn, punchOutTime: null, duration: null, status: "Absent", lateByMinutes: null, office: dayData.office || null, photoKeyIn: dayData.photoKeyIn || null, photoKeyOut: null, missedPunchOut: true });
      continue;
    }

    // Calculate total duration across all IN/OUT pairs
    const sorted = [...dayData.allPunches].sort((a, b) => a.serverTimestamp.localeCompare(b.serverTimestamp));
    const totalDur = calculateTotalDuration(sorted);
    const duration: number | null = totalDur > 0 ? totalDur : null;

    // Three-tier check: short-day / half-day / present (for past completed days)
    // Skip for flexible-hours employees
    if (!isFlexible && dateStr < today) {
      if (totalDur < halfDayMinutes) {
        result.push({ date: dateStr, punchInTime: dayData.punchIn, punchOutTime: dayData.punchOut || null, duration, status: "Short Day", lateByMinutes: null, office: dayData.office || null, photoKeyIn: dayData.photoKeyIn || null, photoKeyOut: dayData.photoKeyOut || null, sessions: isFlexible ? buildSessions(dayData.allPunches) : undefined });
        continue;
      }
      // Came in too late: a half day (instead of a late mark), same as the salary
      if (isLateHalfDay(dayData.punchIn, workStartTime, empRules)) {
        halfDays++;
        result.push({ date: dateStr, punchInTime: dayData.punchIn, punchOutTime: dayData.punchOut || null, duration, status: "Half Day", lateByMinutes: istMinutesOfDay(dayData.punchIn) - startMinutes, lateHalfDay: true, office: dayData.office || null, photoKeyIn: dayData.photoKeyIn || null, photoKeyOut: dayData.photoKeyOut || null, sessions: isFlexible ? buildSessions(dayData.allPunches) : undefined });
        continue;
      }
      if (totalDur < fullDayMinutes) {
        halfDays++;
        result.push({ date: dateStr, punchInTime: dayData.punchIn, punchOutTime: dayData.punchOut || null, duration, status: "Half Day", lateByMinutes: null, office: dayData.office || null, photoKeyIn: dayData.photoKeyIn || null, photoKeyOut: dayData.photoKeyOut || null, sessions: isFlexible ? buildSessions(dayData.allPunches) : undefined });
        continue;
      }
    }

    const inDate = new Date(dayData.punchIn.replace(" ", "T") + (dayData.punchIn.includes("Z") ? "" : "Z"));
    const inIST = new Date(inDate.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
    const punchMinutes = inIST.getHours() * 60 + inIST.getMinutes();

    let status = "On time";
    let lateByMinutes: number | null = null;
    if (!isFlexible && punchMinutes > graceDeadline) {
      status = "Late";
      lateByMinutes = punchMinutes - startMinutes;
      lateDays++;
    }
    presentDays++;

    result.push({
      date: dateStr,
      punchInTime: dayData.punchIn,
      punchOutTime: dayData.punchOut || null,
      duration,
      status,
      lateByMinutes,
      office: dayData.office || null,
      photoKeyIn: dayData.photoKeyIn || null,
      photoKeyOut: dayData.photoKeyOut || null,
      sessions: isFlexible ? buildSessions(dayData.allPunches) : undefined,
    });
  }

  return Response.json({
    records: result,
    totalDays: result.length,
    presentDays,
    lateDays,
    halfDays,
    uhDays,
    paidHolidayDays,
    weekOffWorkedDays,
    absentDays: result.filter((r) => r.status === "Absent" || r.status === "Short Day").length,
    leaveDays: result.filter((r) => r.status === "Leave" || r.status === "Unpaid Leave").length,
    unpaidLeaveDays: result.filter((r) => r.status === "Unpaid Leave").length,
    isFlexible,
  });
}
