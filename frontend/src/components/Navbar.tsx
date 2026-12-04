import { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Check,
  Eye,
  LogIn,
  LogOut,
  Menu,
  Radio,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppView } from '../types';
import { formatRelativeTime } from '../utils/format';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenLogin: () => void;
  hasDemoData?: boolean;
}

const NAV_ITEMS: {
  id: AppView;
  label: string;
  icon: typeof Activity;
}[] = [
  { id: 'overview', label: 'Command Overview', icon: Radio },
  { id: 'citizen', label: 'Citizen Portal', icon: Users },
  { id: 'admin', label: 'Admin / Official', icon: ShieldAlert },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

export function Navbar({
  activeView,
  onNavigate,
  onOpenLogin,
  hasDemoData = false,
}: NavbarProps) {
  const { user, logout, notifications, unreadCount, markNotificationRead } =
    useAuth();
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-cyan-500/20 bg-[#060a13]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onNavigate('overview')}
          className="flex items-center gap-2.5 text-left group"
        >
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-500/15 text-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.25)]">
            <Eye className="h-5 w-5" />
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#060a13]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-lg font-bold tracking-tight text-white">
                Civic<span className="text-cyan-400">Eye</span>
              </span>
              {hasDemoData && (
                <span className="hidden sm:inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                  DEMO MODE
                </span>
              )}
            </div>
            <p className="hidden text-[10px] font-mono uppercase tracking-widest text-slate-400 sm:block">
              Smart City Command
            </p>
          </div>
        </button>

        {/* Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-1 rounded-xl border border-slate-800/90 bg-slate-900/60 p-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35 shadow-[0_0_16px_rgba(6,182,212,0.18)]'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-white border border-transparent'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2.5">
          {/* Notifications Bell */}
          {user && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200 transition"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-cyan-500/30 bg-[#0b1222]/95 shadow-2xl backdrop-blur-xl">
                  <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                      Notifications
                    </span>
                    <span className="font-mono text-[11px] text-cyan-300">
                      {unreadCount} unread
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/70">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-slate-400">
                        No notifications yet
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`flex items-start justify-between gap-2 px-4 py-3 text-xs ${
                            n.is_read ? 'opacity-60' : 'bg-cyan-500/5'
                          }`}
                        >
                          <div>
                            <p className="text-slate-200 leading-snug">
                              {n.message}
                            </p>
                            <p className="mt-1 font-mono text-[10px] text-slate-500">
                              {formatRelativeTime(n.created_at)}
                            </p>
                          </div>
                          {!n.is_read && (
                            <button
                              type="button"
                              onClick={() => void markNotificationRead(n.id)}
                              className="shrink-0 rounded-md border border-cyan-500/30 bg-cyan-500/15 p-1 text-cyan-300 hover:bg-cyan-500/25"
                              title="Mark as read"
                            >
                              <Check className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Auth Button */}
          {user ? (
            <div className="flex items-center gap-2">
              <div className="hidden sm:flex flex-col items-end">
                <span className="text-xs font-semibold text-white">
                  {user.full_name}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={logout}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-rose-500/40 hover:text-rose-200 transition"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenLogin}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 hover:brightness-110 transition"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </button>
          )}

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/80 text-slate-300 lg:hidden"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? (
              <X className="h-4 w-4" />
            ) : (
              <Menu className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Nav Drawer */}
      {mobileMenuOpen && (
        <div className="border-t border-slate-800 bg-[#060a13]/95 px-4 py-3 lg:hidden">
          <div className="grid gap-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                      : 'text-slate-300 hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
