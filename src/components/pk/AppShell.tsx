import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface AppShellProps {
  /** The <Sidebar>, shown from 1024px. */
  sidebar?: ReactNode;
  /** Phone <TopBar>; hides itself from 1024px. */
  topBar?: ReactNode;
  /** Desktop <TopBarDesktop>; hides itself below 1024px. */
  desktopTopBar?: ReactNode;
  /** The <BottomNav>; hides itself from 1024px. Leave out on focused flows like checkout. */
  bottomNav?: ReactNode;
  children: ReactNode;
}

/**
 * The frame every signed-in page sits in. One layout tree for all widths
 * (phone: top bar, content, bottom nav; desktop: sidebar plus content), so
 * page state is never mounted twice.
 */
export function AppShell({ sidebar, topBar, desktopTopBar, bottomNav, children }: AppShellProps) {
  return (
    <div className="pk-shell">
      <div className="pk-shell-frame">
        {sidebar}
        <div className="pk-shell-main flex flex-col">
          {topBar}
          {desktopTopBar}
          <main className="flex-1">{children}</main>
          {bottomNav}
        </div>
      </div>
    </div>
  );
}

/**
 * Feed-style pages: a 600px column, with a 320px right rail from 1280px.
 * Without a rail, use `wide` for content up to the full content width.
 */
export function ShellColumns({ children, rail, wide, className }: { children: ReactNode; rail?: ReactNode; wide?: boolean; className?: string }) {
  return (
    <div className={cn("pk-shell-columns max-lg:p-0", className)}>
      <div className={wide ? "pk-shell-wide" : "pk-shell-feed"}>{children}</div>
      {rail && <aside className="pk-shell-rail">{rail}</aside>}
    </div>
  );
}

/** Standard page padding: 16 on phones, 20 on tablets, 24 on desktop. */
export function PagePad({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("pk-shell-pad", className)}>{children}</div>;
}
