import { createFileRoute, Outlet } from "@tanstack/react-router";
import { ClipboardList, GraduationCap, LayoutDashboard, School, Users, Wallet } from "lucide-react";
import { AppShell, type NavItem } from "@/components/app-shell";
import { requireRole } from "@/lib/session";

// Auth lives in browser storage, so this area renders on the client only.
export const Route = createFileRoute("/direction")({
  ssr: false,
  beforeLoad: () => requireRole("direction"),
  component: DirectionLayout,
});

const NAV: NavItem[] = [
  { to: "/direction", label: "Accueil", icon: LayoutDashboard, exact: true },
  { to: "/direction/classes", label: "Classes", icon: School },
  { to: "/direction/eleves", label: "Élèves", icon: GraduationCap },
  { to: "/direction/notes", label: "Notes", icon: ClipboardList },
  { to: "/direction/paiements", label: "Paiements", icon: Wallet },
  { to: "/direction/comptes", label: "Comptes", icon: Users },
];

function DirectionLayout() {
  const { school } = Route.useRouteContext();
  return (
    <AppShell school={school} nav={NAV}>
      <Outlet />
    </AppShell>
  );
}
