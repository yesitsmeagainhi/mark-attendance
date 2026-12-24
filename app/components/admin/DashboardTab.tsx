// "use client";

// import { useEffect, useState, useCallback } from "react";
// import type { DailyEmployee, BranchRow } from "./types";
// import AddEmployeeModal from "./AddEmployeeModal";

// type DailyResponse = {
//   date: string;
//   isHoliday: boolean;
//   holidayType: string | null;
//   employees: DailyEmployee[];
//   summary: { total: number; checkedIn: number; absent: number };
// };

// function isRealPhoto(key: string) {
//   return key && key !== "admin-marked" && key !== "admin/unpaid-holiday";
// }

// export default function DashboardTab() {
//   const today = new Date().toISOString().slice(0, 10);
//   const [selectedDate, setSelectedDate] = useState(today);
//   const [data, setData] = useState<DailyResponse | null>(null);
//   const [loading, setLoading] = useState(true);
//   const [actionInProgress, setActionInProgress] = useState<string | null>(null);
//   const [branches, setBranches] = useState<BranchRow[]>([]);
//   const [showAddModal, setShowAddModal] = useState(false);
//   const [viewPhoto, setViewPhoto] = useState<string | null>(null);

//   const fetchData = useCallback(() => {
//     fetch(`/api/admin/daily-attendance?date=${selectedDate}`)
//       .then((r) => (r.ok ? r.json() : null))
//       .then((d) => { if (d) setData(d); })
//       .catch(() => undefined)
//       .finally(() => setLoading(false));
//   }, [selectedDate]);

//   useEffect(() => {
//     fetch("/api/branches")
//       .then((r) => (r.ok ? r.json() : null))
//       .then((d) => { if (d?.branches) setBranches(d.branches); })
//       .catch(() => undefined);
//   }, []);

//   useEffect(() => {
//     setLoading(true);
//     fetchData();
//     if (selectedDate === today) {
//       const interval = setInterval(fetchData, 10000);
//       return () => clearInterval(interval);
//     }
//   }, [fetchData, selectedDate, today]);

//   async function markOne(employeeId: string, action: "present" | "absent" | "unpaid_holiday") {
//     setActionInProgress(`${employeeId}-${action}`);
//     await fetch("/api/admin/mark-attendance", {
//       method: "POST",
//       headers: { "Content-Type": "application/json" },
//       body: JSON.stringify({ employeeId, date: selectedDate, action }),
//     });
//     fetchData();
//     setActionInProgress(null);
//   }

//   async function undoMark(employeeId: string) {
//     setActionInProgress(`${employeeId}-undo`);
//     await fetch("/api/admin/undo-mark", {
//       method: "POST",
//       headers: { "Content-Type": "application/json" },
//       body: JSON.stringify({ employeeId, date: selectedDate }),
//     });
//     fetchData();
//     setActionInProgress(null);
//   }

//   async function markAll(action: "present" | "unpaid_holiday") {
//     setActionInProgress(`all-${action}`);
//     await fetch("/api/admin/mark-all", {
//       method: "POST",
//       headers: { "Content-Type": "application/json" },
//       body: JSON.stringify({ date: selectedDate, action }),
//     });
//     fetchData();
//     setActionInProgress(null);
//   }

//   function formatTime(ts: string) {
//     const d = new Date(ts.replace(" ", "T") + (ts.includes("Z") ? "" : "Z"));
//     return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
//   }

//   function statusBadge(status: string) {
//     const map: Record<string, { cls: string; label: string }> = {
//       present: { cls: "status", label: "Present" },
//       late: { cls: "status late", label: "Late" },
//       absent: { cls: "status absent", label: "Absent" },
//       unpaid_holiday: { cls: "badge-pending", label: "UH" },
//       not_marked: { cls: "badge-admin", label: "Not marked" },
//     };
//     const s = map[status] || { cls: "badge-admin", label: status };
//     return <span className={s.cls}>&#9679; {s.label}</span>;
//   }

//   const summary = data?.summary || { total: 0, checkedIn: 0, absent: 0 };

//   return (
//     <>
//       {/* Date picker + action buttons */}
//       <div className="date-picker-row">
//         <input
//           type="date"
//           value={selectedDate}
//           max={today}
//           onChange={(e) => setSelectedDate(e.target.value)}
//         />
//         <div className="bulk-actions">
//           <button
//             className="btn-action btn-present"
//             style={{ padding: "10px 18px", fontSize: 15 }}
//             disabled={!!actionInProgress}
//             onClick={() => markAll("present")}
//           >
//             Mark All Present
//           </button>
//           <button
//             className="btn-action btn-uh"
//             style={{ padding: "10px 18px", fontSize: 15 }}
//             disabled={!!actionInProgress}
//             onClick={() => markAll("unpaid_holiday")}
//           >
//             Unpaid Holiday
//           </button>
//           <button
//             className="primary add-emp-btn"
//             onClick={() => setShowAddModal(true)}
//           >
//             + Staff
//           </button>
//         </div>
//       </div>

//       {data?.isHoliday && (
//         <div className="tip" style={{ marginBottom: 18 }}>
//           <span>&#9888;</span>
//           <p><b>Unpaid Holiday</b><br />This date has been marked as an unpaid holiday for all employees.</p>
//         </div>
//       )}

//       {/* Summary cards */}
//       <section className="metrics metrics-3">
//         <article><span className="metric-icon purple">&#9673;</span><div><small>Total Staff</small><strong>{summary.total}</strong></div></article>
//         <article><span className="metric-icon green">&#10003;</span><div><small>Checked In</small><strong>{summary.checkedIn}</strong></div></article>
//         <article><span className="metric-icon red">&times;</span><div><small>Marked Absent</small><strong>{summary.absent}</strong></div></article>
//       </section>

//       {/* Daily attendance table */}
//       <section className="table-card" style={{ marginTop: 22 }}>
//         <div className="table-tools">
//           <div>
//             <h2>Daily Attendance</h2>
//             <p>{selectedDate === today ? "Live records" : selectedDate} &middot; {data?.employees.length || 0} employees</p>
//           </div>
//         </div>
//         <div className="table-wrap">
//           <table className="admin-table">
//             <thead>
//               <tr>
//                 <th>Employee</th>
//                 <th>Photo In</th>
//                 <th>Photo Out</th>
//                 <th>Punch In</th>
//                 <th>Punch Out</th>
//                 <th>Status</th>
//                 <th>Actions</th>
//               </tr>
//             </thead>
//             <tbody>
//               {loading && !data ? (
//                 <tr><td colSpan={9} style={{ textAlign: "center", color: "#8990a0", padding: 30 }}>Loading...</td></tr>
//               ) : data?.employees.map((emp) => {
//                 const initials = emp.name.split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
//                 const color = ["#7c3aed", "#2563eb", "#059669", "#db2777", "#ea580c"][emp.id.charCodeAt(emp.id.length - 1) % 5];
//                 const isAdminMarked = emp.source === "admin";

//                 return (
//                   <tr key={emp.id}>
//                     <td>
//                       <span className="person" style={{ background: color }}>{initials}</span>
//                       <span><b>{emp.name}</b><small>{emp.id}</small></span>
//                     </td>
//                     <td>
//                       {emp.punchIn && isRealPhoto(emp.punchIn.photoKey) ? (
//                         <img
//                           className="table-thumb"
//                           src={`/api/attendance/photo?key=${encodeURIComponent(emp.punchIn.photoKey)}`}
//                           alt="In"
//                           onClick={() => setViewPhoto(`/api/attendance/photo?key=${encodeURIComponent(emp.punchIn!.photoKey)}`)}
//                         />
//                       ) : (
//                         <span style={{ color: "#c9cbd4" }}>{"\u2014"}</span>
//                       )}
//                     </td>
//                     <td>
//                       {emp.punchOut && isRealPhoto(emp.punchOut.photoKey) ? (
//                         <img
//                           className="table-thumb"
//                           src={`/api/attendance/photo?key=${encodeURIComponent(emp.punchOut.photoKey)}`}
//                           alt="Out"
//                           onClick={() => setViewPhoto(`/api/attendance/photo?key=${encodeURIComponent(emp.punchOut!.photoKey)}`)}
//                         />
//                       ) : (
//                         <span style={{ color: "#c9cbd4" }}>{"\u2014"}</span>
//                       )}
//                     </td>
//                     <td>{emp.punchIn ? formatTime(emp.punchIn.time) : "\u2014"}</td>
//                     <td>{emp.punchOut ? formatTime(emp.punchOut.time) : "\u2014"}</td>
//                     <td>{statusBadge(emp.status)}</td>
//                     <td>
//                       <div className="review-actions" style={{ gap: 4 }}>
//                         <button className="btn-action btn-present" disabled={!!actionInProgress} onClick={() => markOne(emp.id, "present")} title="Mark Present">P</button>
//                         <button className="btn-action btn-absent" disabled={!!actionInProgress} onClick={() => markOne(emp.id, "absent")} title="Mark Absent">A</button>
//                         <button className="btn-action btn-uh" disabled={!!actionInProgress} onClick={() => markOne(emp.id, "unpaid_holiday")} title="Unpaid Holiday">UH</button>
//                         {isAdminMarked && (
//                           <button className="btn-action btn-undo" disabled={!!actionInProgress} onClick={() => undoMark(emp.id)} title="Undo">&#8617;</button>
//                         )}
//                       </div>
//                     </td>
//                   </tr>
//                 );
//               })}
//               {data && data.employees.length === 0 && (
//                 <tr><td colSpan={9} style={{ textAlign: "center", color: "#8990a0", padding: 30 }}>No employees registered.</td></tr>
//               )}
//             </tbody>
//           </table>
//         </div>
//       </section>

//       {/* Photo lightbox */}
//       {viewPhoto && (
//         <div className="photo-overlay" onClick={() => setViewPhoto(null)}>
//           <img src={viewPhoto} alt="Attendance selfie" onClick={(e) => e.stopPropagation()} />
//         </div>
//       )}

//       <AddEmployeeModal
//         open={showAddModal}
//         onClose={() => setShowAddModal(false)}
//         onCreated={fetchData}
//         branches={branches}
//       />
//     </>
//   );
// }


"use client";

import { useEffect, useState, useCallback } from "react";
import type { DailyEmployee, DailyPunch, BranchRow, DepartmentRow } from "./types";
import AddEmployeeModal from "./AddEmployeeModal";
import JournalsSection from "./JournalsSection";
import OtpRequestsSection from "./OtpRequestsSection";
import Icon from "./icons";

type DailyResponse = {
  date: string;
  isHoliday: boolean;
  holidayType: string | null;
  holidayName?: string | null;
  employees: DailyEmployee[];
  summary: { total: number; checkedIn: number; absent: number };
  /** ENABLE_PUNCH_REMOVAL=true in the server's .env */
  punchRemovalEnabled?: boolean;
};

function isRealPhoto(key: string) {
  return key && key !== "admin-marked" && key !== "admin/unpaid-holiday" && !key.startsWith("miss-punch/");
}

function getIndiaDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

async function getApiError(response: Response) {
  const payload = await response.json().catch(() => null);
  return payload?.error || payload?.message || "The attendance request failed.";
}

export default function DashboardTab({ counts, onNavigate }: {
  /** Requests waiting for a decision, by tab id */
  counts: Record<string, number>;
  onNavigate: (tab: string) => void;
}) {
  const today = getIndiaDate();
  const [selectedDate, setSelectedDate] = useState(today);
  const [data, setData] = useState<DailyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [viewPhoto, setViewPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [confirmAction, setConfirmAction] = useState<{ label: string; detail: string; onConfirm: () => void } | null>(null);
  const [punchesFor, setPunchesFor] = useState<string | null>(null);
  const [removingPunch, setRemovingPunch] = useState<string | null>(null);
  const fetchData = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const response = await fetch(
        `/api/admin/daily-attendance?date=${encodeURIComponent(selectedDate)}`,
        { cache: "no-store" },
      );
      if (response.status === 401 || response.status === 403) {
        window.location.href = "/login?mode=admin";
        return;
      }
      if (!response.ok) throw new Error(await getApiError(response));
      setData(await response.json());
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load daily attendance.");
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    fetch("/api/branches")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.branches) setBranches(d.branches); })
      .catch(() => undefined);
    fetch("/api/departments")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.departments) setDepartments(d.departments); })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    setData(null);
    fetchData();
    if (selectedDate === today) {
      const interval = setInterval(() => fetchData(true), 10000);
      return () => clearInterval(interval);
    }
  }, [fetchData, selectedDate, today]);

  async function runAction(key: string, url: string, body: Record<string, string>) {
    setActionInProgress(key);
    setError(null);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.status === 401 || response.status === 403) {
        window.location.href = "/login?mode=admin";
        return;
      }
      if (!response.ok) throw new Error(await getApiError(response));
      await fetchData(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to update attendance.");
    } finally {
      setActionInProgress(null);
    }
  }

  function confirmMarkOne(employeeId: string, employeeName: string, action: "present" | "absent" | "unpaid_holiday") {
    const actionLabels = { present: "Present", absent: "Absent", unpaid_holiday: "Unpaid Holiday" };
    setConfirmAction({
      label: `Mark ${actionLabels[action]}`,
      detail: `Mark ${employeeName} as ${actionLabels[action]} for ${selectedDate}?`,
      onConfirm: async () => {
        setConfirmAction(null);
        await runAction(`${employeeId}-${action}`, "/api/admin/mark-attendance", {
          employeeId,
          date: selectedDate,
          action,
        });
      },
    });
  }

  function confirmUndoMark(employeeId: string, employeeName: string) {
    setConfirmAction({
      label: "Undo Mark",
      detail: `Undo attendance mark for ${employeeName} on ${selectedDate}?`,
      onConfirm: async () => {
        setConfirmAction(null);
        await runAction(`${employeeId}-undo`, "/api/admin/undo-mark", {
          employeeId,
          date: selectedDate,
        });
      },
    });
  }

  async function removePunch(employeeName: string, punch: DailyPunch) {
    const label = punch.type === "IN" ? "punch in" : "punch out";
    if (!confirm(`Remove ${employeeName}'s ${label} at ${formatTime(punch.time)} on ${selectedDate}?\n\nPayroll and reports update immediately. The removal is recorded in History.`)) return;
    setRemovingPunch(punch.id);
    setError(null);
    try {
      const response = await fetch("/api/admin/punches", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: punch.id }),
      });
      if (!response.ok) throw new Error(await getApiError(response));
      await fetchData(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to remove punch.");
    } finally {
      setRemovingPunch(null);
    }
  }

  function confirmMarkAll(action: "present" | "unpaid_holiday") {
    const label = action === "present" ? "Mark All Present" : "Mark All Unpaid Holiday";
    setConfirmAction({
      label,
      detail: `${label} for all unmarked employees on ${selectedDate}?`,
      onConfirm: async () => {
        setConfirmAction(null);
        await runAction(`all-${action}`, "/api/admin/mark-all", {
          date: selectedDate,
          action,
        });
      },
    });
  }

  function formatTime(ts: string) {
    const d = new Date(ts.replace(" ", "T") + (ts.includes("Z") ? "" : "Z"));
    return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  }

  function formatDuration(minutes: number | null) {
    if (minutes === null) return "\u2014";
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h}h ${m}m`;
  }

  function statusBadge(status: string) {
    const map: Record<string, { cls: string; label: string }> = {
      present: { cls: "status", label: "Present" },
      late: { cls: "status late", label: "Late" },
      absent: { cls: "status absent", label: "Absent" },
      unpaid_holiday: { cls: "badge-pending", label: "UH" },
      paid_holiday: { cls: "badge-admin", label: "Paid holiday" },
      on_leave: { cls: "badge-pending", label: "On leave" },
      not_marked: { cls: "badge-admin", label: "Not marked" },
    };
    const s = map[status] || { cls: "badge-admin", label: status };
    return <span className={s.cls}>&#9679; {s.label}</span>;
  }

  const summary = data?.summary || { total: 0, checkedIn: 0, absent: 0 };
  const allEmps = data?.employees || [];
  const countOf = (status: string) => allEmps.filter((e) => e.status === status).length;
  const checkedIn = countOf("present") + countOf("late");
  const attendancePct = summary.total > 0 ? Math.round((checkedIn / summary.total) * 100) : 0;
  const isToday = selectedDate === today;

  // One tile per status: shows the count and filters the table below
  const tiles = [
    { label: "On time", filter: "present", tone: "green" },
    { label: "Late", filter: "late", tone: "amber" },
    { label: "Absent", filter: "absent", tone: "red" },
    { label: "Not marked", filter: "not_marked", tone: "grey" },
    { label: "On leave", filter: "on_leave", tone: "blue" },
    { label: "Unpaid holiday", filter: "unpaid_holiday", tone: "amber" },
    { label: "Paid holiday", filter: "paid_holiday", tone: "grey" },
  ]
    .map((t) => ({ ...t, value: countOf(t.filter) }))
    // Leave and holidays only take up space on days that have them
    .filter((t, i) => i < 4 || t.value > 0 || statusFilter === t.filter);

  const visibleEmployees = allEmps.filter((employee) => {
    const matchesSearch = `${employee.name} ${employee.id}`.toLowerCase().includes(search.trim().toLowerCase());
    const matchesStatus = statusFilter === "all" || employee.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  function shiftDate(days: number) {
    const d = new Date(`${selectedDate}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    const next = d.toISOString().slice(0, 10);
    if (next <= today) setSelectedDate(next);
  }

  function renderPunch(label: string, punch: DailyEmployee["punchIn"], ongoing = false) {
    if (!punch) return ongoing ? <span className="ap-ongoing">Ongoing</span> : <span className="ap-none">{"\u2014"}</span>;
    const photo = isRealPhoto(punch.photoKey) ? `/api/attendance/photo?key=${encodeURIComponent(punch.photoKey)}` : null;
    return (
      <div className="ap-punch">
        {photo && (
          <button type="button" className="ap-photo" onClick={() => setViewPhoto(photo)} aria-label={`View ${label} photo`}>
            <img src={photo} alt="" />
          </button>
        )}
        <span>
          <b>{formatTime(punch.time)}</b>
          <small>
            {punch.office}
            {punch.latitude && punch.longitude && (
              <>
                {punch.office && " \u00B7 "}
                <a href={`https://www.google.com/maps?q=${punch.latitude},${punch.longitude}`} target="_blank" rel="noopener noreferrer" title={`${punch.latitude}, ${punch.longitude}`}>Map</a>
              </>
            )}
          </small>
        </span>
      </div>
    );
  }

  // Adding staff opens as its own page in place of the dashboard
  if (showAddModal) {
    return (
      <AddEmployeeModal
        open
        onClose={() => setShowAddModal(false)}
        onCreated={fetchData}
        branches={branches}
        departments={departments}
      />
    );
  }

  return (
    <>
      {/* Login codes expire, so they come first */}
      <OtpRequestsSection />

      {(!!counts.requests || !!counts.leaves) && (
        <div className="ap-attention">
          {!!counts.requests && (
            <button type="button" onClick={() => onNavigate("requests")}>
              <b>{counts.requests}</b><span>miss punch request{counts.requests === 1 ? "" : "s"} waiting</span><em>Review</em>
            </button>
          )}
          {!!counts.leaves && (
            <button type="button" onClick={() => onNavigate("leaves")}>
              <b>{counts.leaves}</b><span>leave request{counts.leaves === 1 ? "" : "s"} waiting</span><em>Review</em>
            </button>
          )}
        </div>
      )}

      <div className="ap-toolbar">
        <div className="ap-date">
          <button type="button" onClick={() => shiftDate(-1)} aria-label="Previous day"><Icon name="left" size={18} /></button>
          <input type="date" value={selectedDate} max={today} onChange={(e) => { if (e.target.value) setSelectedDate(e.target.value); }} aria-label="Attendance date" />
          <button type="button" onClick={() => shiftDate(1)} disabled={isToday} aria-label="Next day"><Icon name="right" size={18} /></button>
        </div>
        {!isToday && <button type="button" className="secondary" onClick={() => setSelectedDate(today)}>Today</button>}
        <div className="ap-toolbar-actions">
          <button type="button" className="btn-action btn-present" disabled={!!actionInProgress} onClick={() => confirmMarkAll("present")}>Mark all present</button>
          <button type="button" className="btn-action btn-uh" disabled={!!actionInProgress} onClick={() => confirmMarkAll("unpaid_holiday")}>Mark all unpaid holiday</button>
          <button type="button" className="primary" onClick={() => setShowAddModal(true)}>+ Add staff</button>
        </div>
      </div>

      {error && (
        <div className="ap-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => fetchData()}>Try again</button>
        </div>
      )}

      {data?.isHoliday && (
        <div className="ap-notice">
          <b>{data.holidayName || "Holiday"} &middot; {data.holidayType === "paid_holiday" ? "Paid" : "Unpaid"}</b>
          <span>{countOf("paid_holiday")} paid, {countOf("unpaid_holiday")} unpaid. Manage it from the Holidays tab.</span>
        </div>
      )}

      {/* Attendance summary; each status filters the table */}
      <section className="ap-summary" aria-label="Attendance summary">
        <div className="ap-rate">
          <small>{isToday ? "Attendance today" : "Attendance"}</small>
          <strong>{data ? `${attendancePct}%` : "\u2014"}</strong>
          <span>{checkedIn} of {summary.total} staff checked in</span>
          <div className="ap-rate-bar" aria-hidden="true">
            {tiles.filter((t) => t.value > 0).map((t) => <i key={t.filter} className={`tone-${t.tone}`} style={{ flexGrow: t.value }} />)}
          </div>
        </div>
        <div className="ap-tiles">
          {tiles.map((t) => (
            <button
              key={t.filter}
              type="button"
              className={`tone-${t.tone}`}
              aria-pressed={statusFilter === t.filter}
              onClick={() => setStatusFilter(statusFilter === t.filter ? "all" : t.filter)}
            >
              <strong>{data ? t.value : "\u2014"}</strong>
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Daily attendance table */}
      <section className="table-card">
        <div className="table-tools">
          <div>
            <h2>Daily attendance</h2>
            <p>{isToday ? "Live, updates every 10 seconds" : selectedDate} &middot; showing {visibleEmployees.length} of {allEmps.length}</p>
          </div>
          <div className="attendance-filters">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search employee or ID"
              aria-label="Search employee or ID"
            />
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by attendance status">
              <option value="all">All statuses</option>
              <option value="present">Present</option>
              <option value="late">Late</option>
              <option value="absent">Absent</option>
              <option value="on_leave">On leave</option>
              <option value="paid_holiday">Paid holiday</option>
              <option value="unpaid_holiday">Unpaid holiday</option>
              <option value="not_marked">Not marked</option>
            </select>
          </div>
        </div>
        <div className="table-wrap">
          <table className="ap-daily">
            <thead>
              <tr><th>Employee</th><th>Punch in</th><th>Punch out</th><th>Duration</th><th>Status</th><th>Mark as</th></tr>
            </thead>
            <tbody>
              {loading && !data ? (
                <tr><td colSpan={6} className="ap-empty">Loading...</td></tr>
              ) : visibleEmployees.map((emp) => {
                const initials = emp.name.split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
                const color = ["#7c3aed", "#2563eb", "#059669", "#db2777", "#ea580c"][emp.id.charCodeAt(emp.id.length - 1) % 5];
                const isFlex = emp.flexibleHours && emp.sessions && emp.sessions.length > 0;
                return (
                  <tr key={emp.id}>
                    <td className="ap-person">
                      <div className="cell-flex">
                        <span className="person" style={{ background: color }}>{initials}</span>
                        <span><b>{emp.name}</b><small>{emp.id}{emp.flexibleHours && " \u00B7 Flex"}</small></span>
                      </div>
                    </td>
                    <td data-label="Punch in">{renderPunch("punch in", emp.punchIn)}</td>
                    <td data-label="Punch out">{renderPunch("punch out", emp.punchOut, isFlex && emp.sessions.some((s) => !s.outTime))}</td>
                    <td data-label="Duration">
                      <div>
                        <b>{formatDuration(emp.durationMinutes)}</b>
                        {isFlex && emp.sessions.length > 1 && emp.sessions.map((s, i) => (
                          <small key={i} className="ap-session">
                            {i + 1}. {formatTime(s.inTime)} {"\u2013"} {s.outTime ? formatTime(s.outTime) : "now"}
                            {s.durationMinutes !== null && ` (${formatDuration(s.durationMinutes)})`}
                          </small>
                        ))}
                      </div>
                    </td>
                    <td data-label="Status">
                      <div>
                        {statusBadge(emp.status)}
                        {emp.status === "absent" && emp.punchIn && !emp.punchOut && <small className="ap-missed">Missed punch-out</small>}
                      </div>
                    </td>
                    <td className="ap-mark">
                      <div className="review-actions">
                        <button type="button" className="btn-action btn-present" disabled={!!actionInProgress} onClick={() => confirmMarkOne(emp.id, emp.name, "present")}>Present</button>
                        <button type="button" className="btn-action btn-absent" disabled={!!actionInProgress} onClick={() => confirmMarkOne(emp.id, emp.name, "absent")}>Absent</button>
                        <button type="button" className="btn-action btn-uh" disabled={!!actionInProgress} onClick={() => confirmMarkOne(emp.id, emp.name, "unpaid_holiday")} title="Unpaid holiday">UH</button>
                        {emp.source === "admin" && (
                          <button type="button" className="btn-action btn-undo" disabled={!!actionInProgress} onClick={() => confirmUndoMark(emp.id, emp.name)}>Undo</button>
                        )}
                        {data?.punchRemovalEnabled && emp.punches?.length > 0 && (
                          <button type="button" className="btn-action btn-undo" disabled={!!actionInProgress} onClick={() => setPunchesFor(emp.id)} title="View or remove individual punches">Punches</button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {data && visibleEmployees.length === 0 && (
                <tr><td colSpan={6} className="ap-empty">
                  {data.employees.length === 0 ? "No employees registered." : "No employees match these filters."}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <JournalsSection />

      {/* Individual punches of one employee for the selected date */}
      {(() => {
        const emp = punchesFor && data?.punchRemovalEnabled ? data.employees.find((e) => e.id === punchesFor) : null;
        if (!emp) return null;
        const sourceLabel: Record<string, string> = { selfie: "Selfie", admin: "Marked by admin", "miss-punch": "Miss-punch request" };
        return (
          <div className="modal-overlay" onClick={() => setPunchesFor(null)}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h2>{emp.name} &middot; {selectedDate}</h2>
                <button className="modal-close" onClick={() => setPunchesFor(null)}>&times;</button>
              </div>
              <div style={{ padding: "0 20px 20px" }}>
                <p style={{ color: "#667085", marginTop: 0 }}>Remove a punch that was recorded by mistake. Payroll and reports update immediately.</p>
                {emp.punches.length === 0 && <p style={{ color: "#8990a0" }}>No punches left for this day.</p>}
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {emp.punches.map((p) => (
                    <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 12, border: "1px solid #e7e9ee", borderRadius: 10, padding: "8px 12px" }}>
                      {isRealPhoto(p.photoKey) ? (
                        <img
                          className="table-thumb"
                          src={`/api/attendance/photo?key=${encodeURIComponent(p.photoKey)}`}
                          alt={p.type}
                          style={{ cursor: "pointer" }}
                          onClick={() => setViewPhoto(`/api/attendance/photo?key=${encodeURIComponent(p.photoKey)}`)}
                        />
                      ) : <span className="table-thumb" style={{ display: "inline-block", background: "#f3f4f8" }} />}
                      <span style={{ flex: 1 }}>
                        <b style={{ color: p.type === "IN" ? "#168052" : "#c73333" }}>{p.type === "IN" ? "Punch In" : "Punch Out"}</b> &middot; {formatTime(p.time)}
                        <small style={{ display: "block", color: "#667085" }}>{sourceLabel[p.source] || p.source}{p.office ? ` · ${p.office}` : ""}</small>
                      </span>
                      <button className="btn-reject" style={{ fontSize: 14 }} disabled={removingPunch !== null} onClick={() => removePunch(emp.name, p)}>
                        {removingPunch === p.id ? "Removing..." : "Remove"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Photo lightbox */}
      {viewPhoto && (
        <div className="photo-overlay" onClick={() => setViewPhoto(null)}>
          <img src={viewPhoto} alt="Attendance selfie" onClick={(e) => e.stopPropagation()} />
        </div>
      )}

      {/* Confirmation modal */}
      {confirmAction && (
        <div className="modal-overlay" onClick={() => setConfirmAction(null)}>
          <div className="modal-card" style={{ maxWidth: 380, textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>&#9888;</div>
            <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>{confirmAction.label}</h2>
            <p style={{ margin: "0 0 22px", color: "var(--muted)", fontSize: 16, lineHeight: 1.5 }}>{confirmAction.detail}</p>
            <div style={{ display: "flex", gap: 10 }}>
              <button
                className="secondary"
                style={{ flex: 1 }}
                onClick={() => setConfirmAction(null)}
              >
                Cancel
              </button>
              <button
                className="primary"
                style={{ flex: 1 }}
                onClick={confirmAction.onConfirm}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}