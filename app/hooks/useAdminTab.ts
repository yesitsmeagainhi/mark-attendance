import { useCallback, useSyncExternalStore } from "react";
import { ADMIN_TABS } from "../components/admin/admin-tabs";

const CHANGE = "attendly:admin-tab";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(CHANGE, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(CHANGE, onChange);
  };
}

function tabFromUrl() {
  const id = window.location.hash.slice(1);
  return ADMIN_TABS.some((t) => t.id === id) ? id : "dashboard";
}

/** Open admin tab, kept in the URL (/admin#staff) so refresh, back and bookmarks work. */
export function useAdminTab(): [string, (tab: string) => void] {
  const tab = useSyncExternalStore(subscribe, tabFromUrl, () => "dashboard");
  const setTab = useCallback((next: string) => {
    if (next === tabFromUrl()) return;
    window.history.pushState(null, "", `#${next}`);
    window.dispatchEvent(new Event(CHANGE));
    window.scrollTo({ top: 0 });
  }, []);
  return [tab, setTab];
}
