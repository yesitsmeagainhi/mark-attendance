"use client";

import { useEffect, useState, useRef } from "react";
import type { EmployeeRow, BranchRow, DepartmentRow } from "./types";
import AddEmployeeModal from "./AddEmployeeModal";
import { downloadSimpleXlsx } from "../../../lib/simple-xlsx";
import EmployeeRulesModal from "./EmployeeRulesModal";
import StaffDetailModal from "./StaffDetailModal";
import StaffDatewiseModal from "./StaffDatewiseModal";
import EditEmployeeModal from "./EditEmployeeModal";
import Icon from "./icons";
import SegmentedFilter from "./SegmentedFilter";

export default function StaffTab() {
  const [employeeList, setEmployeeList] = useState<EmployeeRow[]>([]);
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingSalary, setEditingSalary] = useState<string | null>(null);
  const [salaryValue, setSalaryValue] = useState("");
  const [rulesEmployee, setRulesEmployee] = useState<{ id: string; name: string } | null>(null);
  const [menuEmployee, setMenuEmployee] = useState<{ emp: EmployeeRow; x: number; y: number } | null>(null);
  const [detailEmployee, setDetailEmployee] = useState<EmployeeRow | null>(null);
  const [datewiseEmployee, setDatewiseEmployee] = useState<{ id: string; name: string } | null>(null);
  const [editEmployee, setEditEmployee] = useState<EmployeeRow | null>(null);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [deptFilter, setDeptFilter] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);

  function fetchEmployees() {
    fetch("/api/employees")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data?.employees) setEmployeeList(data.employees); })
      .catch(() => undefined);
  }

  function fetchBranches() {
    fetch("/api/branches")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data?.branches) setBranches(data.branches); })
      .catch(() => undefined);
  }

  function fetchDepartments() {
    fetch("/api/departments")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data?.departments) setDepartments(data.departments); })
      .catch(() => undefined);
  }

  useEffect(() => {
    fetchEmployees(); fetchBranches(); fetchDepartments();
    const id = setInterval(() => { fetchEmployees(); fetchBranches(); fetchDepartments(); }, 30000);
    return () => clearInterval(id);
  }, []);

  // Close popup on outside click
  useEffect(() => {
    if (!menuEmployee) return;
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuEmployee(null);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [menuEmployee]);

  async function toggleActive(emp: EmployeeRow) {
    await fetch("/api/employees", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: emp.id, active: !emp.active }),
    });
    setMenuEmployee(null);
    fetchEmployees();
  }

  async function deleteEmployee(emp: EmployeeRow) {
    if (!confirm(`Are you sure you want to permanently delete ${emp.name}? This will remove all their attendance records, leave requests, and other data. This action cannot be undone.`)) return;
    const res = await fetch("/api/employees", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: emp.id }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      alert(data?.error || "Failed to delete employee.");
    }
    setMenuEmployee(null);
    fetchEmployees();
  }

  async function saveSalary(empId: string) {
    const salary = parseInt(salaryValue, 10) || 0;
    await fetch("/api/employees", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: empId, monthlySalary: salary }),
    });
    setEditingSalary(null);
    fetchEmployees();
  }

  function exportEmployees() {
    if (employeeList.length === 0) return;
    const headers = ["ID", "Name", "Email", "Mobile Number", "Job Role", "Department", "Company", "Work Start", "Work End", "Office", "Monthly Salary", "Status", "Added On"];
    function formatTime12(time: string) {
  if (!time) return "";

  const [hours, minutes] = time.split(":");
  const date = new Date();
  date.setHours(Number(hours), Number(minutes), 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}
    const rows = [...employeeList]
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
      .map((emp) => [
        emp.id,
        emp.name,
        emp.email,
        emp.mobileNumber || "",
        emp.jobRole || "",
        emp.department || "",
        emp.companyName || "",
        formatTime12(emp.workStartTime),
        formatTime12(emp.workEndTime),
        emp.office || "",
        String(emp.monthlySalary || 0),
        emp.active ? "Active" : "Inactive",
        new Date(emp.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
      ]);
    void downloadSimpleXlsx(`employees_${new Date().toISOString().slice(0, 10)}.xlsx`, "Employees", headers, rows);
  }

  const deptNames = [...new Set(employeeList.map((e) => e.department).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const activeCount = employeeList.filter((e) => e.active).length;
  const visible = employeeList.filter((emp) => {
    if (statusFilter !== "all" && emp.active !== (statusFilter === "active")) return false;
    if (deptFilter && emp.department !== deptFilter) return false;
    const q = search.trim().toLowerCase();
    return !q || `${emp.name} ${emp.id} ${emp.email} ${emp.mobileNumber || ""} ${emp.companyName || ""}`.toLowerCase().includes(q);
  });

  // Add / edit open as full pages in place of the employee list
  if (showAddModal) {
    return (
      <AddEmployeeModal
        open
        onClose={() => setShowAddModal(false)}
        onCreated={fetchEmployees}
        branches={branches}
        departments={departments}
      />
    );
  }
  if (editEmployee) {
    return (
      <EditEmployeeModal
        employee={editEmployee}
        branches={branches}
        departments={departments}
        onClose={() => setEditEmployee(null)}
        onUpdated={fetchEmployees}
      />
    );
  }

  return (
    <>
      <section className="table-card">
        <div className="table-tools">
          <div><h2>Registered employees</h2><p>Showing {visible.length} of {employeeList.length}</p></div>
          <div className="attendance-filters">
            <button className="secondary" onClick={exportEmployees} disabled={employeeList.length === 0}>Export</button>
            <button className="secondary" onClick={() => setShowBulkModal(true)}>Import</button>
            <button className="primary" onClick={() => setShowAddModal(true)}>+ Add employee</button>
          </div>
        </div>
        <div className="ap-filter-row">
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, ID, email or mobile" aria-label="Search employees" />
          <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} aria-label="Filter by department">
            <option value="">All departments</option>
            {deptNames.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <SegmentedFilter
            label="Filter by status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: "all", label: "All", count: employeeList.length },
              { value: "active", label: "Active", count: activeCount },
              { value: "inactive", label: "Inactive", count: employeeList.length - activeCount },
            ]}
          />
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Employee</th><th>Contact</th><th>Role</th><th>Work hours</th><th>Office</th><th>Salary</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {visible.map((emp) => {
                const initials = emp.name.split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
                const color = ["#7c3aed", "#2563eb", "#059669", "#db2777", "#ea580c"][emp.id.charCodeAt(emp.id.length - 1) % 5];
                return (
                  <tr key={emp.id}>
                    <td><div className="cell-flex"><span className="person" style={{ background: color }}>{initials}</span><span><b>{emp.name}</b>{emp.flexibleHours && <span style={{ fontSize: 12, background: "#ede9fe", color: "#7c3aed", padding: "1px 6px", borderRadius: 6, marginLeft: 6, fontWeight: 600 }}>Flex</span>}<small>{emp.id}</small></span></div></td>
                    <td>{emp.email}<small>{emp.mobileNumber || "\u2014"}</small></td>
                    <td>{emp.jobRole || "\u2014"}<small>{[emp.department, emp.companyName].filter(Boolean).join(" \u00B7 ")}</small></td>
                    <td>{emp.workStartTime && emp.workEndTime ? `${emp.workStartTime} \u2013 ${emp.workEndTime}` : "\u2014"}</td>
                    <td>{emp.office}</td>
                    <td>
                      {editingSalary === emp.id ? (
                        <input
                          className="salary-input"
                          type="number"
                          value={salaryValue}
                          onChange={(e) => setSalaryValue(e.target.value)}
                          onBlur={() => saveSalary(emp.id)}
                          onKeyDown={(e) => { if (e.key === "Enter") saveSalary(emp.id); if (e.key === "Escape") setEditingSalary(null); }}
                          autoFocus
                        />
                      ) : (
                        <span
                          style={{ cursor: "pointer", borderBottom: "1px dashed #c9cbd4" }}
                          onClick={() => { setEditingSalary(emp.id); setSalaryValue(String(emp.monthlySalary || 0)); }}
                          title="Click to edit salary"
                        >
                          {emp.monthlySalary > 0 ? `\u20B9${emp.monthlySalary.toLocaleString("en-IN")}` : "\u2014"}
                        </span>
                      )}
                    </td>
                    <td><span className={`status ${emp.active ? "" : "absent"}`}>&#9679; {emp.active ? "Active" : "Inactive"}</span><small>Added {new Date(emp.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</small></td>
                    <td>
                      <div className="review-actions">
                      <button className="btn-action btn-undo" onClick={() => setRulesEmployee({ id: emp.id, name: emp.name })}>Rules</button>
                      <button
                        className="btn-action btn-undo"
                        aria-label={`More actions for ${emp.name}`}
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setMenuEmployee({ emp, x: rect.right, y: rect.bottom + 4 });
                        }}
                      >
                        <Icon name="more" size={18} />
                      </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {visible.length === 0 && <tr><td colSpan={8} className="ap-empty">{employeeList.length === 0 ? "No employees registered yet." : "No employees match these filters."}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {rulesEmployee && (
        <EmployeeRulesModal
          open={true}
          employeeId={rulesEmployee.id}
          employeeName={rulesEmployee.name}
          onClose={() => setRulesEmployee(null)}
        />
      )}

      {/* Actions dropdown menu */}
      {menuEmployee && (() => {
        const isMobile = typeof window !== "undefined" && window.innerWidth < 640;
        const menuW = 220, menuH = 280;
        const vw = typeof window !== "undefined" ? window.innerWidth : 1000;
        const vh = typeof window !== "undefined" ? window.innerHeight : 800;
        const left = Math.min(menuEmployee.x - menuW, vw - menuW - 8);
        const top = menuEmployee.y + menuH > vh ? Math.max(8, menuEmployee.y - menuH - 40) : menuEmployee.y;

        const menuItemStyle = (color?: string): React.CSSProperties => ({
          display: "flex", alignItems: "center", gap: 10, width: "100%",
          padding: isMobile ? "14px 18px" : "10px 14px",
          background: "none", border: "none", textAlign: "left",
          fontSize: 15, fontWeight: 500, cursor: "pointer",
          color: color || "#374151", borderRadius: 6,
        });

        const items: { icon: string; label: string; color?: string; onClick: () => void }[] = [
          { icon: "\uD83D\uDCC5", label: "Datewise Status", onClick: () => { setDatewiseEmployee({ id: menuEmployee.emp.id, name: menuEmployee.emp.name }); setMenuEmployee(null); } },
          { icon: "\uD83D\uDC64", label: "View Details", onClick: () => { setDetailEmployee(menuEmployee.emp); setMenuEmployee(null); } },
          { icon: "\u270F\uFE0F", label: "Edit Employee", onClick: () => { setEditEmployee(menuEmployee.emp); setMenuEmployee(null); } },
          { icon: menuEmployee.emp.active ? "\u23F8" : "\u25B6", label: menuEmployee.emp.active ? "Deactivate" : "Activate", color: menuEmployee.emp.active ? "#a86400" : "#168052", onClick: () => toggleActive(menuEmployee.emp) },
          { icon: "\uD83D\uDDD1", label: "Delete", color: "#c73333", onClick: () => deleteEmployee(menuEmployee.emp) },
        ];

        return (
          <>
            {/* Backdrop */}
            <div
              style={{
                position: "fixed", inset: 0,
                background: isMobile ? "rgba(0,0,0,.4)" : "transparent",
                zIndex: 999,
              }}
              onClick={() => setMenuEmployee(null)}
            />
            <div
              ref={menuRef}
              style={isMobile ? {
                position: "fixed", left: 0, right: 0, bottom: 0,
                background: "#fff", borderRadius: "16px 16px 0 0",
                boxShadow: "0 -4px 30px rgba(0,0,0,.15)",
                zIndex: 1000, overflow: "hidden",
                paddingBottom: "env(safe-area-inset-bottom, 16px)",
              } : {
                position: "fixed", left, top,
                background: "#fff", borderRadius: 10,
                boxShadow: "0 4px 24px rgba(0,0,0,.12), 0 0 0 1px rgba(0,0,0,.05)",
                zIndex: 1000, minWidth: 200, padding: 4,
              }}
            >
              {/* Mobile handle + name header */}
              {isMobile && (
                <>
                  <div style={{ display: "flex", justifyContent: "center", padding: "10px 0 4px" }}>
                    <div style={{ width: 36, height: 4, borderRadius: 2, background: "#d1d5db" }} />
                  </div>
                  <div style={{ padding: "6px 18px 12px", borderBottom: "1px solid #f0f0f0" }}>
                    <b style={{ fontSize: 17 }}>{menuEmployee.emp.name}</b>
                    <div style={{ fontSize: 14, color: "#8990a0" }}>{menuEmployee.emp.id}</div>
                  </div>
                </>
              )}
              {/* Desktop: compact name header */}
              {!isMobile && (
                <div style={{ padding: "8px 14px 6px", borderBottom: "1px solid #f0f0f0", marginBottom: 4 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#111" }}>{menuEmployee.emp.name}</div>
                  <div style={{ fontSize: 13, color: "#9ca3af" }}>{menuEmployee.emp.id}</div>
                </div>
              )}
              {items.map((item, idx) => (
                <button
                  key={idx}
                  style={menuItemStyle(item.color)}
                  onMouseEnter={(e) => (e.currentTarget.style.background = item.color === "#c73333" ? "#fef2f2" : "#f5f5f5")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                  onClick={item.onClick}
                >
                  <span style={{ fontSize: 17, width: 20, textAlign: "center" }}>{item.icon}</span>
                  {item.label}
                </button>
              ))}
            </div>
          </>
        );
      })()}

      {/* Datewise status modal */}
      {datewiseEmployee && (
        <StaffDatewiseModal
          employeeId={datewiseEmployee.id}
          employeeName={datewiseEmployee.name}
          onClose={() => setDatewiseEmployee(null)}
        />
      )}

      {/* Employee detail modal */}
      {detailEmployee && (
        <StaffDetailModal
          employee={detailEmployee}
          onClose={() => setDetailEmployee(null)}
        />
      )}

      {/* Bulk import modal */}
      {showBulkModal && (
        <BulkImportModal
          onClose={() => setShowBulkModal(false)}
          onImported={fetchEmployees}
        />
      )}
    </>
  );
}

/* ── Bulk Import Modal (Excel) ────────────────────────── */

const TEMPLATE_HEADERS = ["name", "email", "password", "jobRole", "department", "mobileNumber", "workStartTime", "workEndTime", "office", "monthlySalary", "companyName"] as const;

function downloadTemplate() {
  const example = ["John Doe", "john@company.com", "pass1234", "Counsellor", "HR", "9876543210", "09:00", "18:00", "Bhayandar Office", 25000, "ASM Vikas Pvt Ltd"];
  void downloadSimpleXlsx("employee_template.xlsx", "Employees", [...TEMPLATE_HEADERS], [example]);
}

type ImportError = { row: number; field: string; message: string };
type ImportResult = { created: { id: string; name: string; email: string }[]; errors: ImportError[] };

function BulkImportModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const [fileName, setFileName] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setError("");
    setResult(null);
    setSelectedFile(file);

    // Excel only; the file is read on the server when importing
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setError("Please upload an Excel (.xlsx) file. Download the Excel template if you need one.");
      setSelectedFile(null);
    }
  }

  async function handleImport() {
    setImporting(true);
    setError("");
    try {
      if (!selectedFile) return;
      const formData = new FormData();
      formData.append("file", selectedFile);
      const res = await fetch("/api/employees/bulk", { method: "POST", body: formData });
      const data = await res.json() as ImportResult & { error?: string };
      if (data.error) {
        setError(data.error);
      } else {
        setResult(data);
        if (data.created.length > 0) onImported();
      }
    } catch {
      setError("Could not connect to server.");
    } finally {
      setImporting(false);
    }
  }

  const canImport = !!selectedFile;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 700 }}>
        <div className="modal-header">
          <h2>Import employees</h2>
          <button className="modal-close" onClick={onClose}>&times;</button>
        </div>
        <div className="modal-form" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {!result && (
            <>
              <p style={{ margin: 0, fontSize: 15, color: "#6b7280" }}>
                Upload an Excel (<b>.xlsx</b>) file with employee details. Required columns: <b>name</b>, <b>email</b>, <b>password</b>. Optional: jobRole, department, mobileNumber, workStartTime, workEndTime, office, monthlySalary, companyName.
              </p>
              <button type="button" className="secondary" onClick={downloadTemplate} style={{ alignSelf: "flex-start", fontSize: 15 }}>
                Download Excel template
              </button>
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 15, fontWeight: 600 }}>Choose Excel file (.xlsx)</span>
                <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={handleFile} />
              </label>

              {/* Selected file */}
              {fileName && selectedFile && (
                <p style={{ margin: 0, fontSize: 15 }}>
                  Selected: <b>{fileName}</b>
                </p>
              )}

              {error && <p className="form-message">{error}</p>}
              <button
                className="primary"
                onClick={handleImport}
                disabled={importing || !canImport}
                style={{ fontSize: 16 }}
              >
                {importing ? "Importing..." : "Import from Excel"}
              </button>
            </>
          )}

          {result && (
            <>
              {result.created.length > 0 && (
                <div style={{ padding: 16, background: "#f0fdf4", borderRadius: 8, border: "1px solid #bbf7d0" }}>
                  <b style={{ color: "#166534" }}>{result.created.length} employee{result.created.length !== 1 ? "s" : ""} imported successfully</b>
                  <ul style={{ margin: "8px 0 0", paddingLeft: 20, fontSize: 15 }}>
                    {result.created.map((c) => (
                      <li key={c.id}>{c.name} ({c.id}) &mdash; {c.email}</li>
                    ))}
                  </ul>
                </div>
              )}
              {result.errors.length > 0 && (
                <div style={{ padding: 16, background: "#fef2f2", borderRadius: 8, border: "1px solid #fecaca" }}>
                  <b style={{ color: "#991b1b" }}>{result.errors.length} error{result.errors.length !== 1 ? "s" : ""}</b>
                  <ul style={{ margin: "8px 0 0", paddingLeft: 20, fontSize: 15 }}>
                    {result.errors.map((err, i) => (
                      <li key={i} style={{ color: "#991b1b" }}>Row {err.row}: {err.message}</li>
                    ))}
                  </ul>
                </div>
              )}
              <button className="primary" onClick={onClose} style={{ fontSize: 16 }}>Close</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
