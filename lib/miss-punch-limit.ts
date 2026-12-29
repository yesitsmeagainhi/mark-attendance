/**
 * Monthly miss-punch limit (rule `miss_punch_monthly_limit`).
 *
 * Requests are counted per employee and calendar month of the missed date, by
 * distinct date: IN + OUT for one day count once. Every request counts, whatever
 * its status. Dates are numbered in the order they were first requested, so a
 * request keeps its number when others are reviewed.
 */
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb } from "../db";
import { missPunchRequests } from "../db/schema";

type CountedRequest = { id: string; employeeId: string; date: string; createdAt: string };

/** Request id → its place in the month: 1 = first missed day requested, 2 = second, … */
export function missPunchMonthCounts(requests: CountedRequest[]): Map<string, number> {
  const ordered = [...requests].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.date.localeCompare(b.date));
  const datesByMonth = new Map<string, string[]>();
  const counts = new Map<string, number>();
  for (const r of ordered) {
    const key = `${r.employeeId}|${r.date.slice(0, 7)}`;
    const dates = datesByMonth.get(key) ?? [];
    if (!dates.includes(r.date)) dates.push(r.date);
    datesByMonth.set(key, dates);
    counts.set(r.id, dates.indexOf(r.date) + 1);
  }
  return counts;
}

/** 0 = no limit */
export function isOverMissPunchLimit(count: number, limit: number): boolean {
  return limit > 0 && count > limit;
}

/** Place in the month of one saved request. */
export function missPunchMonthCount(request: CountedRequest): number {
  const month = request.date.slice(0, 7);
  const rows = getDb()
    .select({ id: missPunchRequests.id, employeeId: missPunchRequests.employeeId, date: missPunchRequests.date, createdAt: missPunchRequests.createdAt })
    .from(missPunchRequests)
    .where(and(
      eq(missPunchRequests.employeeId, request.employeeId),
      gte(missPunchRequests.date, `${month}-01`),
      lte(missPunchRequests.date, `${month}-31`),
    ))
    .all();
  return missPunchMonthCounts(rows).get(request.id) ?? 0;
}

/** Dates (per employee) an admin denied with a half-day cut. */
export function halfDayCutDates(employeeIds: string[], from: string, to: string): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  if (employeeIds.length === 0) return result;
  const rows = getDb()
    .select({ employeeId: missPunchRequests.employeeId, date: missPunchRequests.date })
    .from(missPunchRequests)
    .where(and(
      inArray(missPunchRequests.employeeId, employeeIds),
      eq(missPunchRequests.halfDayCut, true),
      eq(missPunchRequests.status, "rejected"),
      gte(missPunchRequests.date, from),
      lte(missPunchRequests.date, to),
    ))
    .all();
  for (const r of rows) {
    if (!result.has(r.employeeId)) result.set(r.employeeId, new Set());
    result.get(r.employeeId)!.add(r.date);
  }
  return result;
}
