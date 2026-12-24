import type { IconName } from "./icons";

export type AdminTab = { id: string; label: string; short?: string; menu?: string; icon: IconName; hint: string };

/** Admin menu, grouped by the job being done. `short` is used on the phone tab bar, `menu` in the sidebar. */
export const ADMIN_TAB_GROUPS: { title: string; tabs: AdminTab[] }[] = [
  {
    title: "Today",
    tabs: [
      { id: "dashboard", label: "Home", icon: "dashboard", hint: "Who is in, who is late and what needs your attention" },
      { id: "requests", label: "Miss Punch Requests", short: "Requests", menu: "Miss Punch", icon: "requests", hint: "Approve or reject corrections to punch times" },
      { id: "leaves", label: "Leaves", icon: "leaves", hint: "Approve, reject or cancel leave" },
    ],
  },
  {
    title: "People and pay",
    tabs: [
      { id: "staff", label: "Staff", icon: "staff", hint: "Employee profiles, salaries and individual rules" },
      { id: "reports", label: "Reports", icon: "reports", hint: "Monthly attendance, salary and payslips" },
      { id: "holidays", label: "Holidays", icon: "holidays", hint: "Holiday list and who is paid for it" },
    ],
  },
  {
    title: "Company",
    tabs: [
      { id: "rules", label: "Rules", icon: "rules", hint: "Shifts and the rules used to work out salary" },
      { id: "history", label: "History", icon: "history", hint: "Every action taken by admins and employees" },
      { id: "settings", label: "Settings", icon: "settings", hint: "Company profile, branches, departments and backups" },
    ],
  },
];

export const ADMIN_TABS = ADMIN_TAB_GROUPS.flatMap((g) => g.tabs);
export const PHONE_TAB_IDS = ["dashboard", "requests", "staff", "reports"];
