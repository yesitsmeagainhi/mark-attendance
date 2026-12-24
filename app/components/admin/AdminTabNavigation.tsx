"use client";

import { useState } from "react";
import Icon from "./icons";
import { ADMIN_TAB_GROUPS, ADMIN_TABS, PHONE_TAB_IDS, type AdminTab } from "./admin-tabs";

type NavProps = {
  activeTab: string;
  onTabChange: (tab: string) => void;
  /** Items waiting for a decision, by tab id */
  counts: Record<string, number>;
};

function Count({ value }: { value?: number }) {
  if (!value) return null;
  return <span className="ap-count" aria-label={`${value} pending`}>{value > 99 ? "99+" : value}</span>;
}

/** Desktop: grouped menu in the left sidebar. */
export function AdminSidebarNav({ activeTab, onTabChange, counts }: NavProps) {
  return (
    <nav className="ap-nav" aria-label="Admin menu">
      {ADMIN_TAB_GROUPS.map((group) => (
        <div key={group.title} className="ap-nav-group">
          <span className="ap-nav-title">{group.title}</span>
          {group.tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={activeTab === tab.id ? "active" : ""}
              aria-current={activeTab === tab.id ? "page" : undefined}
              onClick={() => onTabChange(tab.id)}
            >
              <Icon name={tab.icon} />
              <span>{tab.menu || tab.label}</span>
              <Count value={counts[tab.id]} />
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}

/** Phone: four main tabs plus "More", fixed to the bottom of the screen. */
export function AdminPhoneNav({ activeTab, onTabChange, counts, onSignOut }: NavProps & { onSignOut: () => void }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const barTabs = PHONE_TAB_IDS.map((id) => ADMIN_TABS.find((t) => t.id === id)).filter((t): t is AdminTab => !!t);
  const moreTabs = ADMIN_TABS.filter((t) => !PHONE_TAB_IDS.includes(t.id));
  const moreCount = moreTabs.reduce((sum, t) => sum + (counts[t.id] || 0), 0);

  function open(id: string) {
    setMoreOpen(false);
    onTabChange(id);
  }

  return (
    <>
      <nav className="ap-phone-nav" aria-label="Admin menu">
        {barTabs.map((tab) => (
          <button key={tab.id} type="button" className={activeTab === tab.id ? "active" : ""} aria-current={activeTab === tab.id ? "page" : undefined} onClick={() => open(tab.id)}>
            <Icon name={tab.icon} size={22} />
            <span>{tab.short || tab.label}</span>
            <Count value={counts[tab.id]} />
          </button>
        ))}
        <button type="button" className={moreTabs.some((t) => t.id === activeTab) ? "active" : ""} aria-expanded={moreOpen} onClick={() => setMoreOpen((v) => !v)}>
          <Icon name="more" size={22} />
          <span>More</span>
          <Count value={moreCount} />
        </button>
      </nav>

      {moreOpen && (
        <>
          <div className="ap-sheet-overlay" onClick={() => setMoreOpen(false)} />
          <div className="ap-sheet">
            {moreTabs.map((tab) => (
              <button key={tab.id} type="button" className={activeTab === tab.id ? "active" : ""} onClick={() => open(tab.id)}>
                <Icon name={tab.icon} />
                <span>{tab.label}</span>
                <Count value={counts[tab.id]} />
              </button>
            ))}
            <a href="/employee"><Icon name="punch" /><span>My Attendance</span></a>
            <button type="button" onClick={onSignOut}><Icon name="signout" /><span>Sign out</span></button>
          </div>
        </>
      )}
    </>
  );
}
