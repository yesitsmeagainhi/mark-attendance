"use client";

import { useEffect, useState } from "react";
import type { LeaveRow } from "./types";
import SegmentedFilter from "./SegmentedFilter";

const leaveTypeLabels: Record<string, string> = {
  sick: "Sick Leave",
  casual: "Casual Leave",
  earned: "Earned Leave",
};

export default function LeavesTab({ onReviewed }: { onReviewed?: () => void }) {
  const [requests, setRequests] = useState<LeaveRow[]>([]);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  function fetchRequests() {
    fetch("/api/leave")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data?.requests) setRequests(data.requests); })
      .catch(() => undefined);
  }

  useEffect(() => {
    fetchRequests();
    const id = setInterval(fetchRequests, 30000);
    return () => clearInterval(id);
  }, []);

  async function handleReview(requestId: string, action: "approved" | "rejected" | "cancelled") {
    if (action === "cancelled" && !confirm("Cancel this approved leave? Those days will count as normal working days again (absent if not punched).")) return;
    setReviewingId(requestId);
    try {
      const res = await fetch("/api/leave/review", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, action }),
      });
      if (res.ok) { fetchRequests(); onReviewed?.(); }
    } catch { /* ignore */ }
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
          <h2>Leave Requests {pending > 0 && <span className="badge-pending" style={{ marginLeft: 8 }}>{pending} pending</span>}</h2>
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
            aria-label="Search leave requests"
          />
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Employee</th><th>Type</th><th>From</th><th>To</th><th>Reason</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id}>
                <td><b>{r.employeeName}</b><br /><small>{r.employeeId}</small></td>
                <td>{leaveTypeLabels[r.leaveType] || r.leaveType}</td>
                <td>{new Date(r.fromDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}</td>
                <td>{new Date(r.toDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}</td>
                <td style={{ maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis" }}>{r.reason}</td>
                <td>
                  <span className={`badge-${r.status}`}>{r.status.charAt(0).toUpperCase() + r.status.slice(1)}</span>
                  {r.adminNote && <small style={{ display: "block", color: "#8990a0", marginTop: 2 }}>{r.adminNote}</small>}
                </td>
                <td>
                  {r.status === "pending" ? (
                    <div className="review-actions">
                      <button className="btn-approve" disabled={reviewingId === r.id} onClick={() => handleReview(r.id, "approved")}>Approve</button>
                      <button className="btn-reject" disabled={reviewingId === r.id} onClick={() => handleReview(r.id, "rejected")}>Reject</button>
                    </div>
                  ) : r.status === "approved" ? (
                    <button className="btn-reject" style={{ fontSize: 13 }} disabled={reviewingId === r.id} onClick={() => handleReview(r.id, "cancelled")} title="Cancel this approved leave">Cancel leave</button>
                  ) : "\u2014"}
                </td>
              </tr>
            ))}
            {visible.length === 0 && <tr><td colSpan={7} style={{ textAlign: "center", color: "#8990a0", padding: 30 }}>{requests.length === 0 ? "No leave requests." : "No requests match these filters."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
