import {
  ClipboardList,
  FileSpreadsheet,
  FolderKanban,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { hasPermission } from '../permissions.ts';
import type { UserAccount } from '../types.ts';

export type NavTab =
  | 'overview'
  | 'daily'
  | 'projects'
  | 'team'
  | 'audit'
  | 'setup'
  | 'users'
  | 'email'
  | 'reports';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  organizationName: string;
  currentUser: UserAccount;
  onOpenChangePassword: () => void;
  onLogout: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  blockedCount: number;
  todayCount: number;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  organizationName,
  currentUser,
  onOpenChangePassword,
  onLogout,
  darkMode,
  onToggleDarkMode,
  mobileOpen,
  onCloseMobile,
  blockedCount,
  todayCount,
}: SidebarProps) {
  const canSeeTasks = hasPermission(currentUser, 'tasks', 'read');
  const canSeeProjects = hasPermission(currentUser, 'projects', 'read');
  const canSeeTeamSites =
    hasPermission(currentUser, 'sites', 'read') ||
    hasPermission(currentUser, 'processes', 'read') ||
    hasPermission(currentUser, 'roster', 'read');
  const canSeeSetup = hasPermission(currentUser, 'settings', 'read');
  const canSeeUsers = hasPermission(currentUser, 'users', 'read');
  const canSeeEmail = hasPermission(currentUser, 'email', 'read');
  const canSeeReports = hasPermission(currentUser, 'reports', 'read');

  const navItems: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Command Overview', icon: LayoutDashboard },
    ...(canSeeTasks ? [{ id: 'daily' as NavTab, label: 'Daily Task Updates', icon: ClipboardList }] : []),
    ...(canSeeProjects ? [{ id: 'projects' as NavTab, label: 'IT Projects', icon: FolderKanban }] : []),
    ...(canSeeTeamSites ? [{ id: 'team' as NavTab, label: 'Sites & Team Roster', icon: Users }] : []),
    ...(canSeeReports ? [{ id: 'audit' as NavTab, label: 'Audit Trail', icon: History }] : []),
    ...(canSeeSetup ? [{ id: 'setup' as NavTab, label: 'Master Setup & Options', icon: SlidersHorizontal }] : []),
    ...(canSeeUsers ? [{ id: 'users' as NavTab, label: 'User Access Console', icon: ShieldCheck }] : []),
    ...(canSeeEmail ? [{ id: 'email' as NavTab, label: 'Email & Auto-Digest', icon: Mail }] : []),
    ...(canSeeReports ? [{ id: 'reports' as NavTab, label: 'Reports & Host Link', icon: FileSpreadsheet }] : []),
  ];

  const content = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 w-[260px] select-none">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
            OpsLedger IT
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {organizationName}
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'daily' && todayCount > 0 && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isActive ? 'text-slate-300 dark:text-blue-100' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {todayCount}
                </span>
              )}
              {item.id === 'overview' && blockedCount > 0 && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isActive ? 'text-red-200' : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {blockedCount}!
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Signed-In User & Controls */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
            {currentUser.fullName}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {currentUser.role} · @{currentUser.username}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={onOpenChangePassword}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            title="Change Password"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Password</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-400 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            title="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 no-print">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-slate-950/50" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
