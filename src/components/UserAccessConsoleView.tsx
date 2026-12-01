import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit2,
  KeyRound,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  getDefaultPermissionsForRole,
  hasPermission,
  resolveUserPermissions,
} from '../permissions.ts';
import { PermissionMatrixEditor, summarizePermissions } from './PermissionMatrixEditor.tsx';
import type {
  Site,
  SiteAccessMode,
  TeamMember,
  TeamRole,
  UserAccount,
  UserPermissions,
} from '../types.ts';

interface UserAccessConsoleViewProps {
  users: UserAccount[];
  sites: Site[];
  team: TeamMember[];
  currentUser: UserAccount;
  onCreateUser: (payload: {
    username: string;
    email: string;
    fullName: string;
    role: TeamRole;
    siteAccessMode: SiteAccessMode;
    assignedSiteIds: string[];
    linkedMemberId: string | null;
    permissions?: UserPermissions;
    password: string;
    mustChangePassword?: boolean;
  }) => Promise<void>;
  onUpdateUser: (
    id: string,
    payload: Partial<UserAccount> & { newPassword?: string }
  ) => Promise<void>;
  onDeleteUser: (id: string) => Promise<void>;
}

export function UserAccessConsoleView({
  users,
  sites,
  team,
  currentUser,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
}: UserAccessConsoleViewProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | TeamRole>('ALL');
  const [showModal, setShowModal] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [rosterPrefill, setRosterPrefill] = useState<TeamMember | null>(null);

  const isSeniorManager = currentUser.role === 'Senior Manager IT';
  const canWriteUsers = hasPermission(currentUser, 'users', 'write');
  const canManageUsers = hasPermission(currentUser, 'users', 'manage');
  const actorPermissions = useMemo(() => resolveUserPermissions(currentUser), [currentUser]);
  const siteMap = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites]);

  const linkedMemberIds = useMemo(
    () => new Set(users.map((u) => u.linkedMemberId).filter(Boolean) as string[]),
    [users]
  );

  const unprovisionedRoster = useMemo(
    () => team.filter((m) => m.active && !linkedMemberIds.has(m.id)),
    [team, linkedMemberIds]
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (q) {
        const hay = `${u.fullName} ${u.username} ${u.email} ${u.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, roleFilter, search]);

  const activeCount = users.filter((u) => u.active).length;

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total User Logins
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {users.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {activeCount} active · {users.length - activeCount} disabled
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Leadership Accounts
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {users.filter((u) => u.role !== 'Engineer').length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Sr. Mgr, DM, AM & TL logins
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Engineer Accounts
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {users.filter((u) => u.role === 'Engineer').length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Site-scoped daily shift loggers
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Roster Without Login
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {unprovisionedRoster.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Staff ready for 1-click onboarding
          </div>
        </div>
      </div>

      {/* Role-Based Access Matrix */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Role & Per-User Action Permission Policy
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Each user can be customized with None, Read (View), Write (Add/Edit), or Manage (Add/Edit/Remove) per module
          </span>
        </div>
        <div className="mt-3 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs text-slate-600 dark:text-slate-300">
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">Senior Manager IT</div>
            <p className="mt-1 text-slate-500 dark:text-slate-400">
              Full Add / Edit / Remove permissions across all sites, users, email SMTP, processes, roster, and sign-offs.
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">DM (Deputy Manager)</div>
            <p className="mt-1 text-slate-500 dark:text-slate-400">
              Defaults to multi-site ops management; customize per-user rights to add/remove sites, users, or SMTP settings.
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">AM / TL</div>
            <p className="mt-1 text-slate-500 dark:text-slate-400">
              Site-scoped shift oversight, task logging, roster leave updates, and optional delegated admin permissions.
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-900 dark:text-slate-100">Engineer</div>
            <p className="mt-1 text-slate-500 dark:text-slate-400">
              Assigned site visibility, daily task updates, and project progress; can be granted Read or Write overrides as needed.
            </p>
          </div>
        </div>
      </section>

      {/* Main User Directory Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search user, email, or role..."
                className="pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 w-64"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'ALL' | TeamRole)}
              className="px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">All Roles</option>
              <option value="Senior Manager IT">Senior Manager IT</option>
              <option value="DM">DM</option>
              <option value="AM">AM</option>
              <option value="TL">TL</option>
              <option value="Engineer">Engineer</option>
            </select>
          </div>

          {canWriteUsers && (
            <button
              type="button"
              onClick={() => {
                setEditingUser(null);
                setRosterPrefill(null);
                setShowModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add User Account</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                <th className="py-2.5 px-5">User</th>
                <th className="py-2.5 px-4">Role</th>
                <th className="py-2.5 px-4">Site Scope</th>
                <th className="py-2.5 px-4">Action Permissions</th>
                <th className="py-2.5 px-4">Account Status</th>
                <th className="py-2.5 px-4">Last Sign-In</th>
                <th className="py-2.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filteredUsers.map((u) => {
                const siteScopeText =
                  u.role === 'Senior Manager IT' || u.siteAccessMode === 'ALL'
                    ? 'All BPO Sites'
                    : u.assignedSiteIds
                        .map((id) => siteMap.get(id)?.code || id)
                        .join(', ') || 'No sites';
                const resolvedPerms = resolveUserPermissions(u);
                const permSummary = summarizePermissions(resolvedPerms);
                const canEditTarget =
                  canWriteUsers && (isSeniorManager || u.role !== 'Senior Manager IT');
                const canDeleteOrToggleTarget =
                  canManageUsers &&
                  u.id !== currentUser.id &&
                  (isSeniorManager || u.role !== 'Senior Manager IT');

                return (
                  <tr
                    key={u.id}
                    className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                      !u.active ? 'opacity-60' : ''
                    }`}
                  >
                    <td className="py-3 px-5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {u.fullName}
                        {u.id === currentUser.id && (
                          <span className="ml-2 text-xs font-mono text-blue-700 dark:text-blue-400">
                            (You)
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        @{u.username} · {u.email}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {u.role}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {siteScopeText}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {u.role === 'Senior Manager IT' ? 'Full Access (All Modules)' : permSummary.highlights}
                      </div>
                      {u.role !== 'Senior Manager IT' && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          Sites: {resolvedPerms.sites} · Users: {resolvedPerms.users} · Email:{' '}
                          {resolvedPerms.email}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {u.active ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Active</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Disabled</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {u.lastLoginAt
                        ? new Date(u.lastLoginAt).toLocaleString()
                        : 'Never signed in'}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {canEditTarget || canDeleteOrToggleTarget ? (
                        <div className="inline-flex items-center gap-2">
                          {canEditTarget && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUser(u);
                                setRosterPrefill(null);
                                setShowModal(true);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>Edit & Permissions</span>
                            </button>
                          )}
                          {canDeleteOrToggleTarget && (
                            <>
                              <button
                                type="button"
                                onClick={() => onUpdateUser(u.id, { active: !u.active })}
                                className="px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                {u.active ? 'Disable' : 'Enable'}
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteUser(u.id)}
                                className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                                aria-label={`Delete user ${u.fullName}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Read-only</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* One-Click Provisioning from Team Roster */}
      {canWriteUsers && unprovisionedRoster.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Quick-Create Logins for Team Roster ({unprovisionedRoster.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Click any DM, AM, TL, or Engineer below to pre-fill their user account with their assigned site, role, and action permissions
            </p>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {unprovisionedRoster.map((m) => {
              const site = siteMap.get(m.siteId);
              return (
                <div
                  key={m.id}
                  className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {m.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{m.empCode}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{m.role}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{site ? `${site.code} (${site.city})` : m.siteId}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{m.shift} Shift</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingUser(null);
                      setRosterPrefill(m);
                      setShowModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-900 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/30 whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Create Login</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {showModal && (
        <UserAccountModal
          editingUser={editingUser}
          rosterPrefill={rosterPrefill}
          currentUser={currentUser}
          actorPermissions={actorPermissions}
          sites={sites}
          team={team}
          onClose={() => {
            setShowModal(false);
            setEditingUser(null);
            setRosterPrefill(null);
          }}
          onSaveCreate={onCreateUser}
          onSaveUpdate={onUpdateUser}
        />
      )}
    </div>
  );
}

function UserAccountModal({
  editingUser,
  rosterPrefill,
  currentUser,
  actorPermissions,
  sites,
  team,
  onClose,
  onSaveCreate,
  onSaveUpdate,
}: {
  editingUser: UserAccount | null;
  rosterPrefill: TeamMember | null;
  currentUser: UserAccount;
  actorPermissions: UserPermissions;
  sites: Site[];
  team: TeamMember[];
  onClose: () => void;
  onSaveCreate: UserAccessConsoleViewProps['onCreateUser'];
  onSaveUpdate: UserAccessConsoleViewProps['onUpdateUser'];
}) {
  const isSeniorManager = currentUser.role === 'Senior Manager IT';
  const isEditingSelfNonAdmin = Boolean(
    editingUser && editingUser.id === currentUser.id && !isSeniorManager
  );

  const suggestedUsername = rosterPrefill
    ? rosterPrefill.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14)
    : '';
  const suggestedEmail = rosterPrefill
    ? `${rosterPrefill.name.toLowerCase().replace(/\s+/g, '.')}@company.com`
    : '';

  const initialRole: TeamRole = editingUser?.role || rosterPrefill?.role || 'Engineer';

  const [fullName, setFullName] = useState(
    editingUser?.fullName || rosterPrefill?.name || ''
  );
  const [username, setUsername] = useState(editingUser?.username || suggestedUsername);
  const [email, setEmail] = useState(editingUser?.email || suggestedEmail);
  const [role, setRole] = useState<TeamRole>(initialRole);
  const [permissions, setPermissions] = useState<UserPermissions>(() =>
    editingUser
      ? resolveUserPermissions(editingUser)
      : getDefaultPermissionsForRole(initialRole)
  );
  const [siteAccessMode, setSiteAccessMode] = useState<SiteAccessMode>(
    editingUser?.siteAccessMode ||
      (rosterPrefill?.role === 'DM' || rosterPrefill?.role === 'Senior Manager IT'
        ? 'ALL'
        : 'SELECTED')
  );
  const [assignedSiteIds, setAssignedSiteIds] = useState<string[]>(
    editingUser?.assignedSiteIds ||
      (rosterPrefill ? [rosterPrefill.siteId] : sites[0] ? [sites[0].id] : [])
  );
  const [linkedMemberId, setLinkedMemberId] = useState<string>(
    editingUser?.linkedMemberId || rosterPrefill?.id || ''
  );
  const [password, setPassword] = useState('');
  const [mustChangePassword, setMustChangePassword] = useState(
    editingUser?.mustChangePassword ?? true
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleRoleChange = (nextRole: TeamRole) => {
    setRole(nextRole);
    if (!editingUser || nextRole === 'Senior Manager IT') {
      setPermissions(getDefaultPermissionsForRole(nextRole));
    }
  };

  const toggleSite = (id: string) => {
    setAssignedSiteIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!editingUser && password.length < 6) {
      setError('Initial password must be at least 6 characters.');
      return;
    }
    if (editingUser && password.length > 0 && password.length < 6) {
      setError('Reset password must be at least 6 characters.');
      return;
    }
    setSaving(true);
    try {
      if (editingUser) {
        await onSaveUpdate(editingUser.id, {
          fullName: fullName.trim(),
          email: email.trim(),
          ...(isEditingSelfNonAdmin ? {} : { role, permissions }),
          siteAccessMode: role === 'Senior Manager IT' ? 'ALL' : siteAccessMode,
          assignedSiteIds,
          linkedMemberId: linkedMemberId || null,
          ...(password.length > 0 ? { newPassword: password, mustChangePassword } : {}),
        });
      } else {
        await onSaveCreate({
          username: username.trim(),
          email: email.trim(),
          fullName: fullName.trim(),
          role,
          siteAccessMode: role === 'Senior Manager IT' ? 'ALL' : siteAccessMode,
          assignedSiteIds,
          linkedMemberId: linkedMemberId || null,
          permissions,
          password,
          mustChangePassword,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save user account.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-slate-950/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-600" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingUser ? `Edit User & Permissions: ${editingUser.fullName}` : 'Add User & Configure Permissions'}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Username *
              </label>
              <input
                type="text"
                required
                disabled={Boolean(editingUser)}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Work Email *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Access Role *
              </label>
              <select
                value={role}
                disabled={isEditingSelfNonAdmin}
                onChange={(e) => handleRoleChange(e.target.value as TeamRole)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
              >
                {isSeniorManager && <option value="Senior Manager IT">Senior Manager IT</option>}
                <option value="DM">DM</option>
                <option value="AM">AM</option>
                <option value="TL">TL</option>
                <option value="Engineer">Engineer</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Link to Team Roster Profile
            </label>
            <select
              value={linkedMemberId}
              onChange={(e) => setLinkedMemberId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="">Not linked to a roster row</option>
              {team.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.role} · {sites.find((s) => s.id === m.siteId)?.code})
                </option>
              ))}
            </select>
          </div>

          {role !== 'Senior Manager IT' && (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Site Access Scope
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSiteAccessMode('ALL')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                    siteAccessMode === 'ALL'
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  All Sites
                </button>
                <button
                  type="button"
                  onClick={() => setSiteAccessMode('SELECTED')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                    siteAccessMode === 'SELECTED'
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Specific Assigned Sites
                </button>
              </div>

              {siteAccessMode === 'SELECTED' && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {sites.map((s) => {
                    const checked = assignedSiteIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        className={`flex items-center gap-2 px-3 py-2 text-xs border rounded-lg cursor-pointer ${
                          checked
                            ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 text-slate-900 dark:text-slate-100'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSite(s.id)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span className="truncate">
                          {s.code} · {s.city}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <PermissionMatrixEditor
            role={role}
            value={permissions}
            onChange={setPermissions}
            actorPermissions={actorPermissions}
            actorIsSeniorManager={isSeniorManager}
            disabled={isEditingSelfNonAdmin}
          />

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              {editingUser
                ? 'Reset Password (leave blank to keep current password)'
                : 'Initial Password (min 6 chars) *'}
            </label>
            <input
              type="password"
              required={!editingUser}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={editingUser ? '••••••••' : 'Enter temporary password'}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
            >
              {saving ? 'Saving...' : editingUser ? 'Save User & Permissions' : 'Create User'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
