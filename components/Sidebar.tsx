"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Footprints,
  History,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  X,
} from "lucide-react";

import { supabase } from "@/lib/supabase";

// =====================================================
// MENU CONFIGURATION
// =====================================================

const menus = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
  },
  {
    href: "/recommendation",
    label: "Rekomendasi",
    icon: Sparkles,
  },
  {
    href: "/tracking",
    label: "Tracking Lari",
    icon: History,
  },
];

const COLLAPSE_KEY = "runwise-sidebar-collapsed";

// =====================================================
// MAIN COMPONENT
// =====================================================

export default function Sidebar() {
  const pathname = usePathname();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  // Restore sidebar preference.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(COLLAPSE_KEY);

      setCollapsed(saved === "true");
    } catch {
      // Storage may be unavailable.
    }
  }, []);

  // Close mobile drawer after navigation.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Lock body scroll while mobile drawer is open.
  useEffect(() => {
    if (!mobileOpen) return;

    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    }

    window.addEventListener("keydown", handleEscape);

    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", handleEscape);
    };
  }, [mobileOpen]);

  // ===================================================
  // COLLAPSE SIDEBAR
  // ===================================================

  function toggleCollapse() {
    setCollapsed((previous) => {
      const next = !previous;

      try {
        window.localStorage.setItem(COLLAPSE_KEY, String(next));
      } catch {
        // Ignore unavailable storage.
      }

      return next;
    });
  }

  // ===================================================
  // LOGOUT
  // ===================================================

  async function logout() {
    if (loggingOut) return;

    setLoggingOut(true);
    setLogoutError("");

    try {
      const { error } = await supabase.auth.signOut({
        scope: "local",
      });

      if (error) {
        throw error;
      }

      setMobileOpen(false);

      // Full navigation clears client-side page state
      // and avoids stale authenticated UI.
      window.location.replace("/login");
    } catch (error) {
      console.error("Logout failed:", error);

      setLogoutError(
        error instanceof Error
          ? error.message
          : "Gagal keluar. Silakan coba lagi.",
      );

      setLoggingOut(false);
    }
  }

  // ===================================================
  // MENU LINK RENDERER
  // ===================================================

  function renderMenu(
    menu: (typeof menus)[number],
    compact = false,
    onNavigate?: () => void,
  ) {
    const Icon = menu.icon;

    const active =
      pathname === menu.href || pathname.startsWith(`${menu.href}/`);

    return (
      <Link
        key={menu.href}
        href={menu.href}
        title={compact ? menu.label : undefined}
        aria-current={active ? "page" : undefined}
        onClick={onNavigate}
        className={`group relative flex h-12 items-center rounded-xl text-sm font-medium transition-colors ${
          compact ? "justify-center px-2" : "gap-3 px-4"
        } ${
          active
            ? "bg-emerald-50 font-semibold text-emerald-700"
            : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
        }`}
      >
        <Icon size={19} className="shrink-0" />

        {!compact && <span className="truncate">{menu.label}</span>}

        {active && !compact && (
          <span className="ml-auto h-1.5 w-1.5 rounded-full bg-emerald-500" />
        )}
      </Link>
    );
  }

  // ===================================================
  // RENDER
  // ===================================================

  return (
    <>
      {/* ==========================================
          DESKTOP SIDEBAR
      ========================================== */}
      <aside
        className={`hidden shrink-0 border-r border-slate-200 bg-white transition-[width] duration-300 ease-in-out lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col ${
          collapsed ? "w-20" : "w-64"
        }`}
      >
        {/* Brand */}
        <div
          className={`flex h-20 shrink-0 items-center border-b border-slate-100 ${
            collapsed ? "justify-center px-3" : "justify-between px-5"
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <Footprints size={22} />
            </div>

            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-base font-bold tracking-tight text-slate-900">
                  RunWise
                </p>

                <p className="truncate text-[11px] text-slate-400">
                  Training Insight
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Collapse button */}
        <div className={`px-3 pt-4 ${collapsed ? "text-center" : ""}`}>
          <button
            type="button"
            onClick={toggleCollapse}
            title={collapsed ? "Perluas sidebar" : "Minimize sidebar"}
            aria-label={collapsed ? "Perluas sidebar" : "Minimize sidebar"}
            aria-expanded={!collapsed}
            className={`flex h-10 items-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 ${
              collapsed
                ? "w-full justify-center"
                : "w-full justify-between px-3"
            }`}
          >
            {collapsed ? (
              <PanelLeftOpen size={19} />
            ) : (
              <>
                <span className="text-xs font-medium">Minimize Sidebar</span>

                <PanelLeftClose size={19} />
              </>
            )}
          </button>
        </div>

        {/* Navigation */}
        <nav
          aria-label="Navigasi utama"
          className="mt-5 flex-1 space-y-1.5 overflow-y-auto px-3"
        >
          {!collapsed && (
            <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.15em] text-slate-400">
              Menu Utama
            </p>
          )}

          {menus.map((menu) => renderMenu(menu, collapsed))}
        </nav>

        {/* Footer */}
        <div className="shrink-0 border-t border-slate-100 p-3">
          {logoutError && (
            <div
              role="alert"
              className={`mb-2 rounded-xl bg-red-50 p-3 text-xs text-red-600 ${
                collapsed ? "px-2" : ""
              }`}
              title={logoutError}
            >
              {collapsed ? (
                <AlertCircle size={17} className="mx-auto" />
              ) : (
                logoutError
              )}
            </div>
          )}

          <button
            type="button"
            disabled={loggingOut}
            onClick={logout}
            title={collapsed ? "Keluar dari akun" : undefined}
            className={`flex h-12 w-full items-center rounded-xl text-sm font-medium text-slate-500 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-wait disabled:opacity-60 ${
              collapsed ? "justify-center" : "gap-3 px-4"
            }`}
          >
            {loggingOut ? (
              <Loader2 size={19} className="shrink-0 animate-spin" />
            ) : (
              <LogOut size={19} className="shrink-0" />
            )}

            {!collapsed && (
              <span>{loggingOut ? "Sedang keluar..." : "Keluar"}</span>
            )}
          </button>

          {!collapsed && (
            <p className="mt-3 text-center text-[10px] text-slate-400">
              RunWise · Training Insight
            </p>
          )}
        </div>
      </aside>

      {/* ==========================================
          MOBILE HEADER
      ========================================== */}
      <header className="fixed inset-x-0 top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <Footprints size={20} />
          </div>

          <div>
            <p className="text-sm font-bold text-slate-900">RunWise</p>

            <p className="text-[10px] text-slate-400">Training Insight</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Buka menu navigasi"
          aria-expanded={mobileOpen}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50"
        >
          <Menu size={21} />
        </button>
      </header>

      {/* ==========================================
          MOBILE BOTTOM NAVIGATION
      ========================================== */}
      <nav
        aria-label="Navigasi bawah"
        className="fixed inset-x-3 bottom-3 z-30 flex items-center justify-around gap-1 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-lg shadow-slate-900/10 backdrop-blur lg:hidden"
        style={{
          bottom: "max(0.75rem, env(safe-area-inset-bottom))",
        }}
      >
        {menus.map((menu) => {
          const Icon = menu.icon;

          const active =
            pathname === menu.href || pathname.startsWith(`${menu.href}/`);

          return (
            <Link
              key={menu.href}
              href={menu.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2.5 text-center transition ${
                active
                  ? "bg-emerald-50 text-emerald-700"
                  : "text-slate-400 hover:bg-slate-50 hover:text-slate-700"
              }`}
            >
              <Icon size={19} />

              <span className="text-[10px] font-semibold leading-tight">
                {menu.label}
              </span>
            </Link>
          );
        })}
      </nav>

      {/* ==========================================
          MOBILE DRAWER
      ========================================== */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          {/* Backdrop */}
          <button
            type="button"
            aria-label="Tutup menu"
            onClick={() => setMobileOpen(false)}
            className="absolute inset-0 bg-slate-950/50"
          />

          {/* Drawer */}
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Menu RunWise"
            className="absolute inset-y-0 right-0 flex w-[min(85vw,320px)] flex-col bg-white shadow-2xl"
          >
            {/* Drawer header */}
            <div className="flex h-20 items-center justify-between border-b border-slate-100 px-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <Footprints size={22} />
                </div>

                <div>
                  <p className="font-bold text-slate-900">RunWise</p>

                  <p className="text-xs text-slate-400">Training Insight</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Tutup menu"
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
              >
                <X size={21} />
              </button>
            </div>

            {/* Drawer navigation */}
            <nav
              aria-label="Menu navigasi mobile"
              className="flex-1 space-y-2 overflow-y-auto p-4"
            >
              <p className="mb-4 px-3 text-[10px] font-bold uppercase tracking-[0.15em] text-slate-400">
                Menu Utama
              </p>

              {menus.map((menu) =>
                renderMenu(menu, false, () => setMobileOpen(false)),
              )}
            </nav>

            {/* Drawer logout */}
            <div
              className="border-t border-slate-100 p-4"
              style={{
                paddingBottom: "max(1rem, env(safe-area-inset-bottom))",
              }}
            >
              {logoutError && (
                <div
                  role="alert"
                  className="mb-3 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-xs text-red-600"
                >
                  <AlertCircle size={16} className="shrink-0" />
                  {logoutError}
                </div>
              )}

              <button
                type="button"
                onClick={logout}
                disabled={loggingOut}
                className="flex h-12 w-full items-center justify-center gap-3 rounded-xl bg-red-50 text-sm font-semibold text-red-600 transition hover:bg-red-100 disabled:opacity-60"
              >
                {loggingOut ? (
                  <Loader2 size={19} className="animate-spin" />
                ) : (
                  <LogOut size={19} />
                )}

                {loggingOut ? "Sedang keluar..." : "Keluar dari Akun"}
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
