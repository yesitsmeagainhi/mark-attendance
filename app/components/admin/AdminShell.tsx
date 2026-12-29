"use client";

import { useCallback, useEffect, useState } from "react";
import "./admin-panel.css";
import Icon from "./icons";
import { ADMIN_TABS } from "./admin-tabs";
import { AdminPhoneNav, AdminSidebarNav } from "./AdminTabNavigation";
import DashboardTab from "./DashboardTab";
import StaffTab from "./StaffTab";
import RequestsTab from "./RequestsTab";
import LeavesTab from "./LeavesTab";
import HolidaysTab from "./HolidaysTab";
import ReportsTab from "./ReportsTab";
import HistoryTab from "./HistoryTab";
import RulesTab from "./RulesTab";
import SettingsTab from "./SettingsTab";

type Company = { name: string; address: string };

async function countPending(url: string): Promise<number | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { requests?: { status: string }[] };
    return (data.requests || []).filter((r) => r.status === "pending").length;
  } catch {
    return null;
  }
}

/** Frame around every admin tab: company identity, menu, page title and account. */
export default function AdminShell({
  displayName, activeTab, onTabChange, unreadCount, onOpenNotifications, onSignOut, children,
}: {
  displayName: string;
  activeTab: string;
  onTabChange: (tab: string) => void;
  unreadCount: number;
  onOpenNotifications: () => void;
  onSignOut: () => void;
  /** Toast notifications */
  children?: React.ReactNode;
}) {
  const [company, setCompany] = useState<Company | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});

  const refreshCounts = useCallback(async () => {
    const [requests, leaves] = await Promise.all([countPending("/api/miss-punch"), countPending("/api/leave")]);
    // Keep the last known number if a request failed
    setCounts((prev) => ({ requests: requests ?? prev.requests ?? 0, leaves: leaves ?? prev.leaves ?? 0 }));
  }, []);

  useEffect(() => {
    const first = setTimeout(refreshCounts, 0);
    const id = setInterval(refreshCounts, 30000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [refreshCounts]);

  useEffect(() => {
    fetch("/api/admin/company")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Company | null) => { if (d) setCompany({ name: d.name, address: d.address }); })
      .catch(() => undefined);
  }, []);

  const tab = ADMIN_TABS.find((t) => t.id === activeTab) ?? ADMIN_TABS[0];
  const companyName = company?.name || "";
  const monogram = companyName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  return (
    <main className="admin-shell">
      <aside className="ap-sidebar">
        <button type="button" className="ap-company" onClick={() => onTabChange("settings")} title="Open company profile">
          <span className="ap-monogram">{monogram || "A"}</span>
          <span className="ap-company-text">
            <b>{companyName || (company ? "Add company name" : "ASM Vikas")}</b>
            <small>{company?.address.replace(/\s*\n\s*/g, ", ") || "Admin panel"}</small>
          </span>
        </button>
        <AdminSidebarNav activeTab={activeTab} onTabChange={onTabChange} counts={counts} />
        <div className="ap-sidebar-foot"><span className="ap-foot-mark">A</span>ASM Vikas</div>
      </aside>

      <div className="ap-main">
        <header className="ap-topbar">
          <span className="ap-monogram ap-topbar-mark">{monogram || "A"}</span>
          <div className="ap-title">
            <small>{companyName || "ASM Vikas"}</small>
            <h1>{tab.label}</h1>
            <p>{tab.hint}</p>
          </div>
          <div className="ap-account">
            <button type="button" className="ap-bell" onClick={onOpenNotifications} aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} new` : "Notifications"}>
              <Icon name="bell" size={22} />
              {unreadCount > 0 && <span className="notif-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>}
            </button>
            <a href="/employee" className="ap-link">My Attendance</a>
            <span className="ap-user">
              <span className="avatar">{displayName.slice(0, 2).toUpperCase()}</span>
              <span><b>{displayName}</b><small>Administrator</small></span>
            </span>
            <button type="button" className="ap-signout" onClick={onSignOut} title="Sign out" aria-label="Sign out"><Icon name="signout" /></button>
          </div>
        </header>

        <div className="ap-content">
          {activeTab === "dashboard" && <DashboardTab counts={counts} onNavigate={onTabChange} />}
          {activeTab === "staff" && <StaffTab />}
          {activeTab === "requests" && <RequestsTab onReviewed={refreshCounts} />}
          {activeTab === "leaves" && <LeavesTab onReviewed={refreshCounts} />}
          {activeTab === "holidays" && <HolidaysTab />}
          {activeTab === "reports" && <ReportsTab />}
          {activeTab === "history" && <HistoryTab onNavigate={onTabChange} />}
          {activeTab === "rules" && <RulesTab />}
          {activeTab === "settings" && <SettingsTab onSignOut={onSignOut} onCompanySaved={setCompany} />}
        </div>
      </div>

      <AdminPhoneNav activeTab={activeTab} onTabChange={onTabChange} counts={counts} onSignOut={onSignOut} />
      {children}
    </main>
  );
}
