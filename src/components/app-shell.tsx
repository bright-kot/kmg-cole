import { Link, useNavigate } from "@tanstack/react-router";
import { CloudOff, LogOut, RefreshCw, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useSync } from "@/hooks/use-sync";
import { flush } from "@/lib/offline";
import { ROLE_LABEL, type SchoolCtx } from "@/lib/school-context";
import { signOut } from "@/lib/session";
import { cn } from "@/lib/utils";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

function SyncBadge() {
  const s = useSync();
  const n = s.pending.length;
  if (s.online && n === 0 && !s.lastError) return null;
  return (
    <button
      type="button"
      onClick={() => void flush()}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold",
        s.online ? "bg-warning/15 text-foreground" : "bg-destructive/15 text-destructive",
      )}
      title={s.lastError ?? undefined}
    >
      {s.online ? (
        <RefreshCw className={cn("size-3.5", s.syncing && "animate-spin")} />
      ) : (
        <CloudOff className="size-3.5" />
      )}
      {s.online ? (n ? `${n} à envoyer` : "Erreur sync") : n ? `Hors ligne · ${n}` : "Hors ligne"}
    </button>
  );
}

export function AppShell({
  school,
  nav,
  children,
}: {
  school: SchoolCtx;
  nav: NavItem[];
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const s = useSync();
  return (
    <div className="min-h-screen bg-background pb-20 md:pb-0">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 py-2">
          <div className="min-w-0">
            <div className="truncate font-display text-base font-extrabold text-primary">
              {school.schoolName}
            </div>
            <div className="truncate text-xs text-muted-foreground">
              {ROLE_LABEL[school.role]}
              {school.fullName ? ` · ${school.fullName}` : ""}
              {school.yearLabel ? ` · ${school.yearLabel}` : ""}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <SyncBadge />
            <button
              type="button"
              aria-label="Se déconnecter"
              className="rounded-md p-2 text-muted-foreground hover:bg-accent"
              onClick={async () => {
                if (
                  s.pending.length &&
                  !confirm(
                    `${s.pending.length} saisie(s) pas encore envoyée(s). Elles resteront sur ce téléphone. Se déconnecter ?`,
                  )
                )
                  return;
                await signOut();
                void navigate({ to: "/", search: { role: school.role } });
              }}
            >
              <LogOut className="size-5" />
            </button>
          </div>
        </div>
        {nav.length > 1 ? (
          <nav className="mx-auto hidden max-w-5xl gap-1 px-4 pb-2 md:flex">
            {nav.map((i) => (
              <Link
                key={i.to}
                to={i.to}
                activeOptions={{ exact: !!i.exact }}
                className="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-accent"
                activeProps={{ className: "bg-primary/10 text-primary" }}
              >
                {i.label}
              </Link>
            ))}
          </nav>
        ) : null}
      </header>
      <main className="mx-auto max-w-5xl px-4 py-4">{children}</main>
      {nav.length > 1 ? (
        <nav
          className="fixed inset-x-0 bottom-0 z-20 grid border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
          style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}
        >
          {nav.map((i) => (
            <Link
              key={i.to}
              to={i.to}
              activeOptions={{ exact: !!i.exact }}
              className="flex min-w-0 flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground"
              activeProps={{ className: "text-primary" }}
            >
              <i.icon className="size-5" />
              <span className="max-w-full truncate">{i.label}</span>
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
