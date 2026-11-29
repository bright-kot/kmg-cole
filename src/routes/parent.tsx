import { createFileRoute, Outlet } from "@tanstack/react-router";
import { LayoutDashboard } from "lucide-react";
import { AppShell, type NavItem } from "@/components/app-shell";
import { requireRole } from "@/lib/session";

// Auth lives in browser storage, so this area renders on the client only.
export const Route = createFileRoute("/parent")({
  ssr: false,
  beforeLoad: () => requireRole("parent"),
  component: ParentLayout,
});

const NAV: NavItem[] = [{ to: "/parent", label: "Accueil", icon: LayoutDashboard, exact: true }];

function ParentLayout() {
  const { school } = Route.useRouteContext();
  return (
    <AppShell school={school} nav={NAV}>
      <Outlet />
    </AppShell>
  );
}
