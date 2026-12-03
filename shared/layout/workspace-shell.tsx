"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Menu, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useId } from "react";
import type { ReactNode } from "react";
import { UserProfileMenu } from "@/domains/workspace/user-profile-menu";
import { useAuth } from "@/platform/auth";
import { useTranslation } from "@/platform/i18n";
import { GeritLogo } from "@/shared/ui/gerit-logo";
import { DashboardShellProvider, useDashboardShell } from "@/shared/layout";
import { HubNav } from "@/shared/layout/hub-nav";
import { HubMenu } from "@/shared/layout/hub-menu";
import { HubBody } from "@/shared/layout/hub-body";
import { SidebarProvider } from "@/components/ui/sidebar";
import { useWorkspaceMenuConfig } from "@/domains/workspace/workspace-menu-config";

function WorkspaceShellFrame({ children, headerControls }: { children: ReactNode; headerControls?: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isHydrating, session } = useAuth();
  const { state, toggleSidebar } = useDashboardShell();
  const { t } = useTranslation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [hoveredSection, setHoveredSection] = useState<string | null>(null);
  const [pinnedSection, setPinnedSection] = useState<string | null>(null);
  const [sectionIconTop, setSectionIconTop] = useState<number>(0);
  const menuSections = useWorkspaceMenuConfig();
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  const mobileMenuCloseRef = useRef<HTMLButtonElement>(null);
  const mobileMenuPathnameRef = useRef(pathname);
  const generatedId = useId();

  const tenantName = session?.tenantName?.trim() ?? "";
  const copy = useMemo(
    () => ({
      brand: t("workspace.brand"),
      openUserMenu: t("workspace.openUserMenu"),
      profileLabel: t("workspace.profileLabel"),
      profileDescription: t("workspace.profileDescription"),
      preferencesLabel: t("workspace.preferencesLabel"),
      signOutLabel: t("workspace.signOutLabel"),
      fallbackName: t("workspace.fallbackName"),
      fallbackEmail: t("workspace.fallbackEmail"),
      openDashboard: t("workspace.openDashboard"),
      mobileMenuTitle: t("workspace.mobileMenuTitle"),
      toggleSidebar: t("workspace.toggleSidebar"),
    }),
    [t],
  );

  useEffect(() => {
    if (!isHydrating && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isAuthenticated, isHydrating, router]);

  useEffect(() => {
    if (mobileMenuOpen && pathname !== mobileMenuPathnameRef.current) {
      setMobileMenuOpen(false);
    }
  }, [mobileMenuOpen, pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const desktopViewport = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => {
      if (desktopViewport.matches) setMobileMenuOpen(false);
    };
    closeOnDesktop();
    desktopViewport.addEventListener("change", closeOnDesktop);
    return () => desktopViewport.removeEventListener("change", closeOnDesktop);
  }, [mobileMenuOpen]);

  const handleMobileMenuOpenChange = useCallback((open: boolean) => {
    if (open) mobileMenuPathnameRef.current = pathname;
    setMobileMenuOpen(open);
  }, [pathname]);

  // Close floating panel when clicking outside the sidebar
  useEffect(() => {
    if (!hoveredSection) return;
    const handleClickOutside = (event: MouseEvent) => {
      const sidebar = document.getElementById(`desktop-sidebar-${generatedId}`);
      if (sidebar && !sidebar.contains(event.target as Node)) {
        setHoveredSection(null);
        setPinnedSection(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [hoveredSection, generatedId]);

  useEffect(() => {
    if (!hoveredSection) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setHoveredSection(null);
      setPinnedSection(null);
      const trigger = document.querySelector<HTMLButtonElement>(`[data-sidebar-section-trigger="${hoveredSection}"]`);
      if (trigger) {
        trigger.dataset.skipFlyoutFocus = "true";
        trigger.focus({ preventScroll: true });
        requestAnimationFrame(() => delete trigger.dataset.skipFlyoutFocus);
      }
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [hoveredSection]);

  if (isHydrating || !isAuthenticated) {
    return <div className="h-screen bg-background" aria-hidden="true" />;
  }

  return (
    <DialogPrimitive.Root open={mobileMenuOpen} onOpenChange={handleMobileMenuOpenChange}>
    <SidebarProvider open={!state.sidebarCollapsed} onOpenChange={(open) => { if (open !== !state.sidebarCollapsed) toggleSidebar(); }}>
      <div
        id={`workspace-shell-${generatedId}`}
        data-testid="workspace-shell-root"
        className="gerit-shell flex h-[100dvh] w-full min-w-0 flex-col overflow-hidden bg-background text-foreground dark:bg-background dark:text-foreground"
        data-collapsed={state.sidebarCollapsed}
        data-pinned-section={pinnedSection ?? undefined}
        data-hovered-section={hoveredSection ?? undefined}
      >
        <HubNav
        left={
          <>
            <DialogPrimitive.Trigger asChild>
              <button
                ref={hamburgerRef}
                id={`hamburger-menu-${generatedId}`}
                type="button"
                data-testid="hamburger-menu"
                className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-md text-sidebar-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                aria-label="Abrir menu"
              >
                <Menu className="h-5 w-5" />
              </button>
            </DialogPrimitive.Trigger>
            <Link
              href="/"
              className="flex items-center justify-center rounded-lg px-2 py-1 transition-colors hover:bg-sidebar-accent"
              aria-label={copy.openDashboard}
            >
              <GeritLogo
                variant="horizontal"
                theme="dark"
                alt={copy.brand}
                width={142}
                height={36}
                className="h-8 w-auto"
                priority
              />
            </Link>
          </>
        }
        logo={tenantName ? (
          <>
            <span className="mx-2 text-sidebar-muted-foreground" aria-hidden="true">|</span>
            <p className="truncate text-base font-bold text-sidebar-foreground">
              {tenantName}
            </p>
          </>
        ) : undefined}
        right={
          <>
            {headerControls}
            <UserProfileMenu
              openMenuLabel={copy.openUserMenu}
              fallbackName={copy.fallbackName}
              fallbackEmail={copy.fallbackEmail}
              profileLabel={copy.profileLabel}
              profileDescription={copy.profileDescription}
              preferencesLabel={copy.preferencesLabel}
              signOutLabel={copy.signOutLabel}
            />
          </>
        }
      />

      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          data-testid="mobile-menu-backdrop"
          className="fixed inset-0 z-50 bg-scrim/50 lg:hidden"
          onClick={() => handleMobileMenuOpenChange(false)}
        />
        <DialogPrimitive.Content
          id="mobile-menu"
          data-testid="mobile-menu"
          className="fixed inset-y-0 left-0 z-50 w-64 bg-sidebar text-sidebar-foreground shadow-xl animate-slide-in-left lg:hidden"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            mobileMenuCloseRef.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            const trigger = hamburgerRef.current;
            if (
              pathname !== mobileMenuPathnameRef.current ||
              !trigger ||
              trigger.disabled ||
              trigger.getClientRects().length === 0
            ) {
              event.preventDefault();
            }
          }}
        >
          <DialogPrimitive.Title className="sr-only">{copy.mobileMenuTitle}</DialogPrimitive.Title>
          <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-4">
            <GeritLogo variant="horizontal" theme="dark" width={120} height={30} />
            <DialogPrimitive.Close asChild>
              <button
                ref={mobileMenuCloseRef}
                id={`close-mobile-menu-${generatedId}`}
                type="button"
                data-testid="close-mobile-menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md text-sidebar-foreground/80 hover:text-sidebar-foreground"
                aria-label="Fechar menu"
              >
                <X className="h-5 w-5" />
              </button>
            </DialogPrimitive.Close>
          </div>
          <HubMenu
            sections={menuSections}
            collapsed={false}
            onToggleCollapse={toggleSidebar}
          />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>

      <div
        className="flex min-h-0 w-full min-w-0 flex-1 overflow-hidden"
        aria-hidden={mobileMenuOpen ? true : undefined}
      >
        <aside
          id={`desktop-sidebar-${generatedId}`}
          data-testid="desktop-sidebar"
          className="gerit-sidebar relative hidden h-full shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex flex-col overflow-visible"
          onMouseLeave={(event) => {
            if (!pinnedSection && !event.currentTarget.querySelector(":focus-visible")) {
              setHoveredSection(null);
            }
          }}
        >
          <HubMenu
            sections={menuSections}
            collapsed={state.sidebarCollapsed}
            onToggleCollapse={toggleSidebar}
            hoveredSection={hoveredSection ?? undefined}
            onSectionHover={(key, top) => {
              setHoveredSection(key);
              if (top !== undefined) setSectionIconTop(top);
            }}
            onSectionClick={(key, top) => {
              setHoveredSection(key);
              setPinnedSection(key);
              if (top !== undefined) setSectionIconTop(top);
            }}
          />

          <button
            id={`toggle-sidebar-${generatedId}`}
            type="button"
            data-testid="toggle-sidebar"
            onClick={() => {
              setHoveredSection(null);
              setPinnedSection(null);
              toggleSidebar();
            }}
            className="absolute right-[-1.05rem] bottom-0 z-10 flex h-12 w-6 -translate-y-1/2 items-center justify-center rounded-r-md border border-l-0 border-sidebar-border bg-sidebar text-sidebar-foreground/80 transition-colors hover:text-sidebar-foreground"
            aria-label={copy.toggleSidebar}
            aria-expanded={!state.sidebarCollapsed}
          >
            {state.sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {state.sidebarCollapsed && hoveredSection && (
            <div
              id={`workspace-sidebar-panel-${hoveredSection}`}
              data-testid="workspace-sidebar-flyout"
              className="absolute left-full z-50 w-64 overflow-y-auto rounded-r-md border border-sidebar-border bg-sidebar-submenu text-sidebar-foreground shadow-xl"
              style={{ top: sectionIconTop }}
            >
              <HubMenu
                sections={menuSections.filter((s) => s.key === hoveredSection)}
                collapsed={false}
                onToggleCollapse={toggleSidebar}
                floating
              />
            </div>
          )}
        </aside>

        <HubBody>{children}</HubBody>
      </div>
      </div>
    </SidebarProvider>
    </DialogPrimitive.Root>
  );
}

export function WorkspaceShell({ children, headerControls }: { children: ReactNode; headerControls?: ReactNode }) {
  return (
    <DashboardShellProvider>
      <WorkspaceShellFrame headerControls={headerControls}>{children}</WorkspaceShellFrame>
    </DashboardShellProvider>
  );
}
