import { LogOut, Menu, X } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { cn } from "../lib/cn";
import { useAuth } from "./auth";
import { getNavItemsForRole } from "./navConfig";

export function AppLayout() {
  const { profile, signOut } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!profile) return null;

  const navItems = getNavItemsForRole(profile.role);

  const renderLinks = (onSelect?: () => void) => (
    <nav aria-label="Main navigation" className="space-y-1">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            onClick={onSelect}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-amber-100 text-amber-950"
                  : "text-stone-700 hover:bg-stone-100 hover:text-stone-950",
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-stone-200 bg-white px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" />
            ) : (
              <Menu className="h-5 w-5" />
            )}
          </button>
          <span className="text-base font-semibold text-stone-900">
            Kairali Foods
          </span>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
        >
          <LogOut className="h-3.5 w-3.5" />
          Logout
        </button>
      </header>

      {/* Mobile drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-64 max-w-[80vw] flex-col justify-between bg-white p-4 shadow-xl">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                <div>
                  <p className="text-sm font-semibold text-stone-900">
                    Kairali Foods ERP
                  </p>
                  <p className="text-xs text-stone-500 capitalize">
                    {profile.employeeName} · {profile.role}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded p-1 text-stone-500 hover:bg-stone-100"
                  aria-label="Close navigation menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {renderLinks(() => setMobileMenuOpen(false))}
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-md border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </button>
          </aside>
        </div>
      ) : null}

      <div className="mx-auto flex max-w-7xl">
        {/* Desktop sidebar */}
        <aside className="hidden min-h-screen w-64 shrink-0 flex-col justify-between border-r border-stone-200 bg-white p-4 lg:flex">
          <div className="space-y-6">
            <div className="border-b border-stone-200 pb-3">
              <h1 className="text-base font-bold text-stone-900">
                Kairali Foods ERP
              </h1>
              <p className="mt-0.5 text-xs text-stone-500">
                Fresh foods operations
              </p>
            </div>
            {renderLinks()}
          </div>

          <div className="space-y-3 border-t border-stone-200 pt-4">
            <div className="rounded-md bg-stone-50 px-3 py-2">
              <p className="truncate text-sm font-medium text-stone-900">
                {profile.employeeName}
              </p>
              <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 capitalize">
                {profile.role}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </button>
          </div>
        </aside>

        {/* Main workspace */}
        <main className="min-w-0 flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
