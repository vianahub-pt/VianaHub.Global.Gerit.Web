"use client";

import { useRouter } from "next/navigation";
import { LogOut, Settings, UserCircle2 } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "@/platform/auth";
import { useToast } from "@/shared/feedback/use-toast";

interface UserProfileMenuProps {
  openMenuLabel: string;
  fallbackName: string;
  fallbackEmail: string;
  profileLabel: string;
  profileDescription: string;
  preferencesLabel: string;
  signOutLabel: string;
}

function getInitials(name: string) {
  const parts = name
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return "VI";
  }

  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

export function UserProfileMenu({
  openMenuLabel,
  fallbackName,
  fallbackEmail,
  profileLabel,
  profileDescription,
  preferencesLabel,
  signOutLabel,
}: UserProfileMenuProps) {
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const { session, signOutAndRedirect } = useAuth();
  const { toast } = useToast();

  const displayName = session?.userName ?? session?.name ?? fallbackName;
  const displayEmail = session?.email ?? fallbackEmail;
  const initials = useMemo(() => getInitials(displayName), [displayName]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen]);

  const handleToggleMenu = useCallback(() => {
    setIsOpen((current) => !current);
  }, []);

  const handleProfileClick = useCallback(() => {
    setIsOpen(false);
    toast({
      title: profileLabel,
      description: profileDescription,
    });
  }, [profileDescription, profileLabel, toast]);

  const handlePreferencesClick = useCallback(() => {
    setIsOpen(false);
    router.push("/preferences");
  }, [router]);

  const handleSignOutClick = useCallback(() => {
    setIsOpen(false);
    signOutAndRedirect();
  }, [signOutAndRedirect]);

  return (
    <div data-testid="user-profile-menu-root" className="relative" ref={menuRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggleMenu}
        className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sidebar text-sm font-bold text-sidebar-foreground ring-1 ring-sidebar-border transition-transform hover:scale-[1.03]"
        aria-expanded={isOpen}
        aria-label={openMenuLabel}
      >
        {initials}
      </button>

      {isOpen ? (
        <div className="gerit-animate-enter absolute right-0 top-12 z-30 w-[19rem] overflow-hidden rounded-[1.75rem] border border-border bg-card shadow-xl dark:border-border dark:bg-card dark:shadow-2xl">
          <div className="flex justify-end px-4 pt-4">
            <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-brand text-xs font-bold text-brand-foreground">
              {initials}
            </div>
          </div>

          <div className="border-b border-border px-6 pb-6 pt-3 text-center dark:border-border">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-brand text-gerit-profile-avatar font-semibold text-brand-foreground">
              {initials}
            </div>
            <p data-testid="user-profile-name" className="mt-4 text-gerit-profile-name font-semibold leading-none text-foreground dark:text-foreground">
              {displayName}
            </p>
            <p data-testid="user-profile-email" className="mt-3 text-sm text-muted-foreground dark:text-muted-foreground">
              {displayEmail}
            </p>
          </div>

          <nav className="px-4 py-2" aria-label={openMenuLabel}>
            <button
              type="button"
              data-profile-action="profile"
              onClick={handleProfileClick}
              className="flex w-full items-center gap-3 px-2 py-4 text-left text-gerit-profile-menu-item text-muted-foreground transition-colors hover:text-foreground dark:text-muted-foreground dark:hover:text-foreground"
            >
              <UserCircle2
                className="h-5 w-5 text-muted-foreground dark:text-muted-foreground"
                aria-hidden="true"
              />
              <span>{profileLabel}</span>
            </button>

            <button
              type="button"
              data-profile-action="preferences"
              onClick={handlePreferencesClick}
              className="flex w-full items-center gap-3 border-t border-border px-2 py-4 text-left text-gerit-profile-menu-item text-muted-foreground transition-colors hover:text-foreground dark:border-border dark:text-muted-foreground dark:hover:text-foreground"
            >
              <Settings
                className="h-5 w-5 text-muted-foreground dark:text-muted-foreground"
                aria-hidden="true"
              />
              <span>{preferencesLabel}</span>
            </button>

            <button
              type="button"
              data-profile-action="signout"
              onClick={handleSignOutClick}
              className="flex w-full items-center gap-3 border-t border-border px-2 py-4 text-left text-gerit-profile-menu-item text-muted-foreground transition-colors hover:text-foreground dark:border-border dark:text-muted-foreground dark:hover:text-foreground"
            >
              <LogOut
                className="h-5 w-5 text-muted-foreground dark:text-muted-foreground"
                aria-hidden="true"
              />
              <span>{signOutLabel}</span>
            </button>
          </nav>
        </div>
      ) : null}
    </div>
  );
}
