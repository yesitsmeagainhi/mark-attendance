"use client";

import { useEffect, useState } from "react";
import type { MissPunchRow } from "./types";
import SegmentedFilter from "./SegmentedFilter";

function formatTo12Hour(timeStr: string): string {
  if (!timeStr) return "\u2014";
  const [hoursStr, minutesStr] = timeStr.trim().split(":");
  const hours = parseInt(hoursStr, 10);
  if (isNaN(hours)) return timeStr;
  const ampm = hours >= 12 ? "PM" : "AM";
  const h12 = (hours % 12 || 12).toString().padStart(2, "0");
  return `${h12}:${minutesStr} ${ampm}`;
}

// createdAt is saved in UTC as "YYYY-MM-DD HH:MM:SS"
function formatSubmittedAt(createdAt: string): string {
  const submitted = new Date(`${createdAt.replace(" ", "T")}Z`);
  if (isNaN(submitted.getTime())) return createdAt || "\u2014";
  return submitted.toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: true,
    timeZone: "Asia/Kolkata",
  }).replace(/\b(am|pm)\b/, (m) => m.toUpperCase());
}

export default function RequestsTab({ onReviewed }: { onReviewed?: () => void }) {
  const [requests, setRequests] = useState<MissPunchRow[]>([]);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [error, setError] = useState("");

  function fetchRequests() {
    fetch("/api/miss-punch")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data?.requests) setRequests(data.requests); })
      .catch(() => undefined);
  }

  useEffect(() => {
    fetchRequests();
    const id = setInterval(fetchRequests, 30000);
    return () => clearInterval(id);
  }, []);

  async function handleReview(requestId: string, action: "approved" | "rejected" | "remove_half_day", halfDayCut = false) {
    setReviewingId(requestId);
    setError("");
    try {
      const res = await fetch("/api/miss-punch/review", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, action, halfDayCut }),
      });
      if (res.ok) { fetchRequests(); onReviewed?.(); }
      else setError(((await res.json().catch(() => ({}))) as { error?: string }).error || "Could not save the decision.");
    } catch { setError("Could not connect to server."); }
    setReviewingId(null);
  }

  const countOf = (status: string) => requests.filter((r) => r.status === status).length;
  const pending = countOf("pending");
  const visible = requests
    .filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      const q = search.trim().toLowerCase();
      return !q || `${r.employeeName} ${r.employeeId}`.toLowerCase().includes(q);
    })
    // Waiting for a decision first; the rest stay newest first
    .sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending"));

  return (
    <section className="table-card">
      <div className="table-tools">
        <div>
          <h2>Miss Punch Requests {pending > 0 && <span className="badge-pending" style={{ marginLeft: 8 }}>{pending} pending</span>}</h2>
          <p>{requests.length} total</p>
        </div>
        <div className="attendance-filters">
          <SegmentedFilter
            label="Filter by status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: "all", label: "All", count: requests.length },
              { value: "pending", label: "Pending", count: pending },
              { value: "approved", label: "Approved", count: countOf("approved") },
              { value: "rejected", label: "Rejected", count: countOf("rejected") },
            ]}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee or ID"
            aria-label="Search requests"
          />
        </div>
      </div>
      {error && <p className="form-message" role="alert" style={{ margin: "0 20px 14px" }}>{error}</p>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Employee</th><th>Date</th><th>Type</th><th>Time</th><th>Reason</th><th>Submitted on</th><th>This month</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id}>
                <td><b>{r.employeeName}</b><br /><small>{r.employeeId}</small></td>
                <td>{new Date(r.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}</td>
                <td>{r.punchType}</td>
                <td>{formatTo12Hour(r.requestedTime)}</td>
                <td style={{ maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis" }}>{r.reason}</td>
                <td style={{ whiteSpace: "nowrap" }}>{formatSubmittedAt(r.createdAt)}</td>
                <td style={{ whiteSpace: "nowrap" }} title="Missed days requested in that month, in the order they were sent. IN and OUT for the same date count once.">
                  {r.monthLimit > 0 ? `${r.monthCount} of ${r.monthLimit}` : r.monthCount}
                  {r.overLimit && <><br /><span className="badge-rejected">Over limit</span></>}
                </td>
                <td><span className={`badge-${r.status}`}>{r.status.charAt(0).toUpperCase() + r.status.slice(1)}</span>{r.halfDayCut && <><br /><small>Half day cut</small></>}</td>
                <td>
                  {r.status === "pending" ? (
                    <div className="review-actions">
                      <button className="btn-approve" disabled={reviewingId === r.id} onClick={() => handleReview(r.id, "approved")}>Approve</button>
                      <button className="btn-reject" disabled={reviewingId === r.id} onClick={() => handleReview(r.id, "rejected")}>Reject</button>
                      {r.canCutHalfDay && (
                        <button className="btn-reject" disabled={reviewingId === r.id} title="Reject and pay this day as a half day" onClick={() => handleReview(r.id, "rejected", true)}>Reject + half day</button>
                      )}
                    </div>
                  ) : r.halfDayCut ? (
                    <button className="btn-action" disabled={reviewingId === r.id} title="Keep the request rejected but remove the half-day cut" onClick={() => handleReview(r.id, "remove_half_day")}>Remove half-day cut</button>
                  ) : "\u2014"}
                </td>
              </tr>
            ))}
            {visible.length === 0 && <tr><td colSpan={9} style={{ textAlign: "center", color: "#8990a0", padding: 30 }}>{requests.length === 0 ? "No miss punch requests." : "No requests match these filters."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
