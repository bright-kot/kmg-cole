import { createFileRoute, Outlet } from "@tanstack/react-router";
import { LayoutDashboard } from "lucide-react";
import { AppShell, type NavItem } from "@/components/app-shell";
import { requireRole } from "@/lib/session";

// Auth lives in browser storage, so this area renders on the client only.
export const Route = createFileRoute("/enseignant")({
  ssr: false,
  beforeLoad: () => requireRole("enseignant"),
  component: EnseignantLayout,
});

const NAV: NavItem[] = [
  { to: "/enseignant", label: "Accueil", icon: LayoutDashboard, exact: true },
];

function EnseignantLayout() {
  const { school } = Route.useRouteContext();
  return (
    <AppShell school={school} nav={NAV}>
      <Outlet />
    </AppShell>
  );
}
