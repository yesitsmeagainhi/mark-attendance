"use client";

import { useEffect, useState } from "react";
import { formatTimeIST, formatDuration } from "../../../lib/time-utils";

function isRealPhoto(key: string | null) {
  return key && key !== "admin-marked" && key !== "admin/unpaid-holiday" && !key.startsWith("miss-punch/");
}

type SessionInfo = {
  inTime: string;
  outTime: string | null;
  durationMinutes: number | null;
};

type HistoryRecord = {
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
  missedPunchIn?: boolean;
  /** Half day because a miss punch over the monthly limit was denied */
  missPunchHalfDay?: boolean;
};

type HistoryData = {
  records: HistoryRecord[];
  totalDays: number;
  presentDays: number;
  lateDays: number;
  halfDays: number;
  uhDays: number;
  paidHolidayDays?: number;
  absentDays: number;
  leaveDays: number;
  weekOffWorkedDays: number;
  isFlexible?: boolean;
};

type DayData = {
  date: string;
  dayOfWeek: number;
  status: string;
  punchIn: string | null;
  punchOut: string | null;
  duration: number | null;
  sessions?: SessionInfo[];
  holidayName?: string;
  missedPunchOut?: boolean;
  missedPunchIn?: boolean;
  /** Half day because a miss punch over the monthly limit was denied */
  missPunchHalfDay?: boolean;
  /** Approved leave that isn't paid under the leave policy */
  unpaidLeave?: boolean;
};

type TimesheetData = {
  month: string;
  days: DayData[];
  totalHoursWorked: number;
  presentDays: number;
  halfDays: number;
  lateDays: number;
  absentDays: number;
  leaveDays: number;
  uhDays: number;
  paidHolidayDays?: number;
  weekOffWorkedDays: number;
  isFlexible?: boolean;
};

const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default function HistoryTab({ onRequestMissPunch }: { onRequestMissPunch?: (date: string, punchType: "IN" | "OUT" | "BOTH") => void } = {}) {
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");

  // Shared month state for both views
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  const monthStr = `${year}-${String(month).padStart(2, "0")}`;
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth() + 1;

  // List view state
  const [data, setData] = useState<HistoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewPhoto, setViewPhoto] = useState<string | null>(null);

  // Grid view state
  const [tsData, setTsData] = useState<TimesheetData | null>(null);
  const [tsLoading, setTsLoading] = useState(false);

  function fetchHistory(silent = false) {
    if (!silent) setLoading(true);
    fetch(`/api/attendance/history?month=${monthStr}`)
      .then((r) => r.ok ? r.json() : null)
      .then((d) => { if (d) setData(d); })
      .catch(() => undefined)
      .finally(() => { if (!silent) setLoading(false); });
  }

  function fetchTimesheet(silent = false) {
    if (!silent) setTsLoading(true);
    fetch(`/api/attendance/timesheet?month=${monthStr}`)
      .then((r) => r.ok ? r.json() : null)
      .then((d) => { if (d) setTsData(d); })
      .catch(() => undefined)
      .finally(() => { if (!silent) setTsLoading(false); });
  }

  // Fetch list data by month
  useEffect(() => {
    if (viewMode !== "list") return;
    fetchHistory();
    const id = setInterval(() => fetchHistory(true), 30000);
    return () => clearInterval(id);
  }, [monthStr, viewMode]);

  // Fetch grid data
  useEffect(() => {
    if (viewMode !== "grid") return;
    fetchTimesheet();
    const id = setInterval(() => fetchTimesheet(true), 30000);
    return () => clearInterval(id);
  }, [monthStr, viewMode]);

  function prevMonth() {
    if (month === 1) { setYear(year - 1); setMonth(12); }
    else setMonth(month - 1);
  }

  function nextMonth() {
    if (isCurrentMonth) return;
    if (month === 12) { setYear(year + 1); setMonth(1); }
    else setMonth(month + 1);
  }

  const statusClass = (s: string) => {
    if (s === "On time") return "on-time";
    if (s === "Late") return "late";
    if (s === "Absent" || s === "Short Day") return "absent";
    if (s === "Half Day") return "late";
    if (s === "Paid Holiday") return "on-time";
    if (s === "Leave" || s === "UH" || s === "Holiday") return "grace";
    if (s === "Unpaid Leave") return "absent";
    if (s === "Overtime") return "overtime";
    if (s === "Week Off") return "grace";
    return "";
  };

  // Build calendar grid
  const firstDay = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const startOffset = firstDay === 0 ? 6 : firstDay - 1;

  const calendarCells: Array<DayData | null> = [];
  for (let i = 0; i < startOffset; i++) calendarCells.push(null);
  if (tsData) {
    for (const day of tsData.days) calendarCells.push(day);
  } else {
    for (let d = 1; d <= daysInMonth; d++) {
      calendarCells.push({ date: `${monthStr}-${String(d).padStart(2, "0")}`, dayOfWeek: 0, status: "future", punchIn: null, punchOut: null, duration: null });
    }
  }
  while (calendarCells.length % 7 !== 0) calendarCells.push(null);

  // View toggle buttons
  const toggleBar = (
    <div style={{ display: "flex", gap: 4, background: "#f3f4f8", borderRadius: 10, padding: 3, marginBottom: 18 }}>
      <button
        onClick={() => setViewMode("list")}
        style={{
          flex: 1, border: 0, borderRadius: 8, padding: "8px 14px",
          fontSize: 15, fontWeight: 600, cursor: "pointer",
          background: viewMode === "list" ? "#fff" : "transparent",
          color: viewMode === "list" ? "var(--purple)" : "var(--muted)",
          boxShadow: viewMode === "list" ? "0 1px 4px rgba(0,0,0,.08)" : "none",
        }}
      >
        List View
      </button>
      <button
        onClick={() => setViewMode("grid")}
        style={{
          flex: 1, border: 0, borderRadius: 8, padding: "8px 14px",
          fontSize: 15, fontWeight: 600, cursor: "pointer",
          background: viewMode === "grid" ? "#fff" : "transparent",
          color: viewMode === "grid" ? "var(--purple)" : "var(--muted)",
          boxShadow: viewMode === "grid" ? "0 1px 4px rgba(0,0,0,.08)" : "none",
        }}
      >
        Calendar View
      </button>
    </div>
  );

  // Month navigation bar (shared by both views)
  const monthNav = (
    <div className="month-nav">
      <button onClick={prevMonth}>&larr;</button>
      <span>{monthNames[month - 1]} {year}</span>
      <button onClick={nextMonth} disabled={isCurrentMonth}>&rarr;</button>
    </div>
  );

  // ── Grid View ──
  if (viewMode === "grid") {
    return (
      <>
        {toggleBar}

        <div className="timesheet-header">
          <h3>Monthly Attendance</h3>
          {monthNav}
        </div>

        {tsLoading && !tsData ? (
          <div className="table-card" style={{ padding: 48, textAlign: "center" }}>Loading calendar...</div>
        ) : (
          <div style={{ opacity: tsLoading ? 0.45 : 1, pointerEvents: tsLoading ? "none" : "auto", transition: "opacity .2s ease" }}>
            <div className="calendar-grid">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div key={d} className="calendar-header">{d}</div>
              ))}
              {calendarCells.map((cell, i) => {
                if (!cell) return <div key={`empty-${i}`} className="calendar-day empty"></div>;
                const dayNum = parseInt(cell.date.slice(-2), 10);
                const hasFlexSessions = tsData?.isFlexible && cell.sessions && cell.sessions.length > 1;
                const renderPunchTimes = () => (
                  <>
                    <div className="day-times">
                      {formatTimeIST(cell.punchIn!)}
                      {cell.punchOut ? ` - ${formatTimeIST(cell.punchOut)}` : ""}
                    </div>
                    {hasFlexSessions && (
                      <div className="day-times" style={{ fontSize: 9, color: "#7c3aed", fontWeight: 600, marginTop: 1 }}>
                        {cell.sessions!.length} sessions{cell.duration !== null ? ` \u00B7 ${formatDuration(cell.duration)}` : ""}
                      </div>
                    )}
                  </>
                );
                return (
                  <div key={cell.date} className={`calendar-day ${cell.status}`}>
                    <div className="day-num">{dayNum}</div>
                    {(cell.status === "present" || cell.status === "half" || cell.status === "short") && cell.punchIn && !cell.missedPunchOut && renderPunchTimes()}
                    {cell.missPunchHalfDay && <div className="day-times" title="Miss punch request over the monthly limit was rejected, so this day counts as a half day">Half day</div>}
                    {cell.status === "extra-pay" && cell.punchIn && (
                      <>
                        <div className="day-times">
                          <span style={{ color: "#6d45e5", fontWeight: 700 }}>OT</span>{" "}
                          {formatTimeIST(cell.punchIn)}
                          {cell.punchOut ? ` - ${formatTimeIST(cell.punchOut)}` : ""}
                        </div>
                        {hasFlexSessions && (
                          <div className="day-times" style={{ fontSize: 9, color: "#7c3aed", fontWeight: 600, marginTop: 1 }}>
                            {cell.sessions!.length} sessions
                          </div>
                        )}
                      </>
                    )}
                    {cell.status === "week-off" && <div className="day-times">Week Off</div>}
                    {cell.missedPunchOut && cell.punchIn && (
                      <div className="day-times" style={{ color: "#be185d" }} title={cell.missPunchHalfDay ? "Punched in but no punch-out" : "Punched in but no punch-out, so this day is not counted"}>
                        In {formatTimeIST(cell.punchIn)}<br />No punch-out
                      </div>
                    )}
                    {cell.missedPunchIn && cell.punchOut && (
                      <div className="day-times" style={{ color: "#be185d" }} title={cell.missPunchHalfDay ? "Punched out but no punch-in" : "Punched out but no punch-in, so this day is not counted until a miss punch-in is approved"}>
                        No punch-in<br />Out {formatTimeIST(cell.punchOut)}
                      </div>
                    )}
                    {cell.status === "leave" && (
                      <div className="day-times" style={cell.unpaidLeave ? { color: "#c73333" } : undefined} title={cell.unpaidLeave ? "Approved leave, but not paid under the leave policy: deducted from salary" : undefined}>
                        {cell.unpaidLeave ? <>Leave<br />Unpaid</> : "Leave"}
                      </div>
                    )}
                    {cell.status === "leave" && cell.punchIn && renderPunchTimes()}
                    {cell.status === "holiday" && <div className="day-times" title={cell.holidayName}>{cell.holidayName || "Holiday"}{!tsData?.isFlexible && <><br />Paid</>}</div>}
                    {cell.status === "uh" && <div className="day-times">UH</div>}
                    {cell.status === "absent" && !cell.missedPunchIn && <div className="day-times">Absent</div>}
                  </div>
                );
              })}
            </div>

            {tsData && (
              <section className="timesheet-summary">
                <article className="emp-status-card">
                  <div className="emp-status-header"><b>Hours Worked</b></div>
                  <div className="emp-status-detail"><strong>{tsData.totalHoursWorked}h</strong></div>
                </article>
                <article className="emp-status-card">
                  <div className="emp-status-header"><b>Present</b></div>
                  <div className="emp-status-detail"><strong>{tsData.presentDays}</strong><span className="pending-text">days</span></div>
                </article>
                {/* {(tsData.halfDays ?? 0) > 0 && (
                  <article className="emp-status-card">
                    <div className="emp-status-header"><b>Half Day</b></div>
                    <div className="emp-status-detail"><strong>{tsData.halfDays}</strong><span className="pending-text">days</span></div>
                  </article>
                )} */}
                <article className="emp-status-card">
                  <div className="emp-status-header"><b>Half Days</b></div>
                  <div className="emp-status-detail"><strong>{tsData.halfDays}</strong><span className="pending-text">days</span></div>
                </article>
                <article className="emp-status-card">
                  <div className="emp-status-header"><b>Absent</b></div>
                  <div className="emp-status-detail"><strong>{tsData.absentDays}</strong><span className="pending-text">days</span></div>
                </article>
                <article className="emp-status-card">
                  <div className="emp-status-header"><b>Leave</b></div>
                  <div className="emp-status-detail"><strong>{tsData.leaveDays}</strong><span className="pending-text">days</span></div>
                </article>
                {(tsData.paidHolidayDays ?? 0) > 0 && (
                  <article className="emp-status-card">
                    <div className="emp-status-header"><b>Paid Holiday</b></div>
                    <div className="emp-status-detail"><strong>{tsData.paidHolidayDays}</strong><span className="pending-text">days</span></div>
                  </article>
                )}
                {tsData.uhDays > 0 && (
                  <article className="emp-status-card">
                    <div className="emp-status-header"><b>UH</b></div>
                    <div className="emp-status-detail"><strong>{tsData.uhDays}</strong><span className="pending-text">days</span></div>
                  </article>
                )}
                {(tsData.weekOffWorkedDays ?? 0) > 0 && (
                  <article className="emp-status-card">
                    <div className="emp-status-header"><b>Overtime</b></div>
                    <div className="emp-status-detail"><strong>{tsData.weekOffWorkedDays}</strong><span className="pending-text">days</span></div>
                  </article>
                )}
              </section>
            )}
          </div>
        )}
      </>
    );
  }

  // ── List View ──
  const initialListLoad = loading && !data;
  if (initialListLoad) return <>{toggleBar}<div className="table-card" style={{ padding: 48, textAlign: "center" }}>Loading history...</div></>;
  if (!data) return <>{toggleBar}<div className="table-card" style={{ padding: 48, textAlign: "center" }}>Could not load history.</div></>;

  return (
    <>
      {toggleBar}

      <div style={{ opacity: loading ? 0.45 : 1, pointerEvents: loading ? "none" : "auto", transition: "opacity .2s ease" }}>
        <section className="metrics">
          <article><span className="metric-icon green">&#10003;</span><div><small>Present</small><strong>{data.presentDays}</strong><em>days</em></div></article>
          <article><span className="metric-icon amber">&#9719;</span><div><small>Late</small><strong>{data.lateDays}</strong><em>days</em></div></article>
          <article><span className="metric-icon amber">&#189;</span><div><small>Half Day</small><strong>{data.halfDays}</strong><em>days</em></div></article>
          <article><span className="metric-icon red">&times;</span><div><small>Absent</small><strong>{data.absentDays}</strong><em>days</em></div></article>
          <article><span className="metric-icon purple">&#9673;</span><div><small>Leave</small><strong>{data.leaveDays}</strong><em>days</em></div></article>
          {(data.paidHolidayDays ?? 0) > 0 && (
            <article><span className="metric-icon green">&#9733;</span><div><small>Paid Holiday</small><strong>{data.paidHolidayDays}</strong><em>days</em></div></article>
          )}
          {(data.uhDays ?? 0) > 0 && (
            <article><span className="metric-icon amber">&#9632;</span><div><small>UH</small><strong>{data.uhDays}</strong><em>days</em></div></article>
          )}
          {(data.weekOffWorkedDays ?? 0) > 0 && (
            <article><span className="metric-icon purple">&#9201;</span><div><small>Overtime</small><strong>{data.weekOffWorkedDays}</strong><em>days</em></div></article>
          )}
        </section>

        <section className="table-card">
          <div className="table-tools">
            <div>
              <h2>Attendance History</h2>
              <p>{monthNames[month - 1]} {year} &mdash; {data.records.length} records</p>
            </div>
            {monthNav}
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Punch In</th>
                  <th>Punch Out</th>
                  <th>Duration</th>
                  <th>Photo In</th>
                  <th>Photo Out</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.records.map((r) => {
                  const isFlex = data.isFlexible && r.sessions && r.sessions.length > 1;
                  return (
                    <tr key={r.date}>
                      <td><b>{new Date(r.date).toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" })}</b></td>
                      <td>{r.punchInTime ? formatTimeIST(r.punchInTime) : "\u2014"}</td>
                      <td>{r.punchOutTime ? formatTimeIST(r.punchOutTime) : (data.isFlexible && r.sessions?.some(s => !s.outTime) ? <span style={{ color: "#2563eb", fontWeight: 600 }}>ongoing</span> : "\u2014")}</td>
                      <td>
                        {r.duration !== null ? formatDuration(r.duration) : "\u2014"}
                        {isFlex && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 4 }}>
                            {r.sessions!.map((s, i) => (
                              <div key={i} style={{ fontSize: 11, color: "#667085", lineHeight: 1.3, whiteSpace: "nowrap" }}>
                                <span style={{ color: "#7c3aed", fontWeight: 700 }}>#{i + 1}</span>{" "}
                                {formatTimeIST(s.inTime)}{"\u2192"}{s.outTime ? formatTimeIST(s.outTime) : <span style={{ color: "#2563eb" }}>now</span>}
                                {s.durationMinutes !== null && <span style={{ color: "#6d45e5", fontWeight: 600 }}> ({formatDuration(s.durationMinutes)})</span>}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>
                        {isRealPhoto(r.photoKeyIn) ? (
                          <img
                            className="table-thumb"
                            src={`/api/attendance/photo?key=${encodeURIComponent(r.photoKeyIn!)}`}
                            alt="In"
                            style={{ cursor: "pointer" }}
                            onClick={() => setViewPhoto(`/api/attendance/photo?key=${encodeURIComponent(r.photoKeyIn!)}`)}
                          />
                        ) : (
                          <span style={{ color: "#c9cbd4" }}>{"\u2014"}</span>
                        )}
                      </td>
                      <td>
                        {isRealPhoto(r.photoKeyOut) ? (
                          <img
                            className="table-thumb"
                            src={`/api/attendance/photo?key=${encodeURIComponent(r.photoKeyOut!)}`}
                            alt="Out"
                            style={{ cursor: "pointer" }}
                            onClick={() => setViewPhoto(`/api/attendance/photo?key=${encodeURIComponent(r.photoKeyOut!)}`)}
                          />
                        ) : (
                          <span style={{ color: "#c9cbd4" }}>{"\u2014"}</span>
                        )}
                      </td>
                      <td>
                        <span className={`grace-badge ${statusClass(r.status)}`}>{r.status}</span>
                        {r.missPunchHalfDay && (
                          <small style={{ display: "block", color: "#a86400", fontSize: 13, marginTop: 2 }}>Miss punch over monthly limit</small>
                        )}
                        {r.missedPunchOut && (
                          <small style={{ display: "block", color: "#be185d", fontSize: 13, marginTop: 2 }}>Missed punch-out</small>
                        )}
                        {r.missedPunchIn && (
                          <small style={{ display: "block", color: "#be185d", fontSize: 13, marginTop: 2 }}>Missed punch-in</small>
                        )}
                        {onRequestMissPunch && (r.missedPunchOut || r.missedPunchIn || (r.status === "Absent" && !r.punchInTime)) && (
                          <button
                            type="button"
                            onClick={() => onRequestMissPunch(r.date, r.missedPunchOut ? "OUT" : r.missedPunchIn ? "IN" : "BOTH")}
                            style={{ display: "block", marginTop: 6, border: "1px solid #fdba74", background: "#fff7ed", color: "#c2410c", borderRadius: 8, padding: "4px 10px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
                          >
                            Request miss-punch
                          </button>
                        )}
                        {r.holidayName && (
                          <small style={{ display: "block", color: "#667085", fontSize: 13, marginTop: 2 }}>{r.holidayName}</small>
                        )}
                        {r.lateByMinutes !== null && r.lateByMinutes > 0 && (
                          <small style={{ display: "block", color: "#e67e22", fontSize: 13, marginTop: 2 }}>
                            by {r.lateByMinutes >= 60
                              ? `${Math.floor(r.lateByMinutes / 60)}h ${r.lateByMinutes % 60}m`
                              : `${r.lateByMinutes} mins`}
                          </small>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {data.records.length === 0 && (
                  <tr><td colSpan={7} style={{ textAlign: "center", color: "#8990a0", padding: 30 }}>No attendance records found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {viewPhoto && (
        <div className="photo-overlay" onClick={() => setViewPhoto(null)}>
          <img src={viewPhoto} alt="Attendance selfie" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </>
  );
}
