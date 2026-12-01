import type { PermissionLevel, PermissionModule, TeamRole, UserPermissions } from './types.ts';

export const PERMISSION_LEVEL_RANK: Record<PermissionLevel, number> = {
  none: 0,
  read: 1,
  write: 2,
  manage: 3,
};

export const PERMISSION_LEVEL_OPTIONS: {
  value: PermissionLevel;
  shortLabel: string;
  label: string;
}[] = [
  { value: 'none', shortLabel: 'None', label: 'No Access' },
  { value: 'read', shortLabel: 'Read', label: 'View Only (Read)' },
  { value: 'write', shortLabel: 'Write', label: 'Add & Edit (Write)' },
  { value: 'manage', shortLabel: 'Manage', label: 'Add / Edit / Remove' },
];

export const PERMISSION_MODULES: {
  key: PermissionModule;
  label: string;
  readDesc: string;
  writeDesc: string;
  manageDesc: string;
}[] = [
  {
    key: 'sites',
    label: 'Sites & Buildings',
    readDesc: 'View sites & buildings',
    writeDesc: 'Edit sites & add buildings',
    manageDesc: 'Add & remove sites/buildings',
  },
  {
    key: 'processes',
    label: 'Client Processes',
    readDesc: 'View processes',
    writeDesc: 'Add & edit processes',
    manageDesc: 'Add, edit & remove processes',
  },
  {
    key: 'users',
    label: 'User Accounts',
    readDesc: 'View user directory',
    writeDesc: 'Add & edit user permissions',
    manageDesc: 'Add, edit & remove users',
  },
  {
    key: 'email',
    label: 'Email & Auto-Digest',
    readDesc: 'View SMTP & delivery logs',
    writeDesc: 'Send manual digest & test',
    manageDesc: 'Edit SMTP, To/CC & schedule',
  },
  {
    key: 'tasks',
    label: 'Daily Tasks & Handover',
    readDesc: 'View shift task updates',
    writeDesc: 'Log, edit & reassign tasks',
    manageDesc: 'Sign-off, escalate & delete',
  },
  {
    key: 'projects',
    label: 'IT Projects & Milestones',
    readDesc: 'View projects & updates',
    writeDesc: 'Create, edit & post updates',
    manageDesc: 'Delete projects & milestones',
  },
  {
    key: 'roster',
    label: 'Team Roster & Leave',
    readDesc: 'View roster & leave',
    writeDesc: 'Add/edit staff & mark leave',
    manageDesc: 'Add, edit & remove members',
  },
  {
    key: 'settings',
    label: 'Master Setup & Options',
    readDesc: 'View dropdown options',
    writeDesc: 'Add custom dropdown options',
    manageDesc: 'Remove options, rename org',
  },
  {
    key: 'reports',
    label: 'Audit Trail, CSV & Backup',
    readDesc: 'View audit trail & host URL',
    writeDesc: 'Export CSV reports',
    manageDesc: 'Download full JSON backups',
  },
];

const ALL_MANAGE: UserPermissions = {
  tasks: 'manage',
  projects: 'manage',
  sites: 'manage',
  processes: 'manage',
  roster: 'manage',
  users: 'manage',
  email: 'manage',
  settings: 'manage',
  reports: 'manage',
};

export function getDefaultPermissionsForRole(role: TeamRole): UserPermissions {
  switch (role) {
    case 'Senior Manager IT':
      return { ...ALL_MANAGE };
    case 'DM':
      return {
        tasks: 'manage',
        projects: 'write',
        sites: 'write',
        processes: 'manage',
        roster: 'manage',
        users: 'read',
        email: 'write',
        settings: 'manage',
        reports: 'manage',
      };
    case 'AM':
      return {
        tasks: 'write',
        projects: 'write',
        sites: 'read',
        processes: 'write',
        roster: 'write',
        users: 'none',
        email: 'none',
        settings: 'none',
        reports: 'write',
      };
    case 'TL':
      return {
        tasks: 'write',
        projects: 'write',
        sites: 'read',
        processes: 'read',
        roster: 'write',
        users: 'none',
        email: 'none',
        settings: 'none',
        reports: 'write',
      };
    case 'Engineer':
    default:
      return {
        tasks: 'write',
        projects: 'write',
        sites: 'read',
        processes: 'read',
        roster: 'read',
        users: 'none',
        email: 'none',
        settings: 'none',
        reports: 'read',
      };
  }
}

export function getPresetPermissions(
  preset: 'read_only' | 'ops_write' | 'site_manager' | 'full_admin'
): UserPermissions {
  switch (preset) {
    case 'read_only':
      return {
        tasks: 'read',
        projects: 'read',
        sites: 'read',
        processes: 'read',
        roster: 'read',
        users: 'none',
        email: 'none',
        settings: 'none',
        reports: 'read',
      };
    case 'ops_write':
      return {
        tasks: 'write',
        projects: 'write',
        sites: 'read',
        processes: 'write',
        roster: 'write',
        users: 'none',
        email: 'none',
        settings: 'none',
        reports: 'write',
      };
    case 'site_manager':
      return {
        tasks: 'manage',
        projects: 'manage',
        sites: 'manage',
        processes: 'manage',
        roster: 'manage',
        users: 'read',
        email: 'write',
        settings: 'write',
        reports: 'write',
      };
    case 'full_admin':
      return { ...ALL_MANAGE };
  }
}

function isValidLevel(val: unknown): val is PermissionLevel {
  return val === 'none' || val === 'read' || val === 'write' || val === 'manage';
}

export function resolveUserPermissions(
  user: { role: TeamRole; permissions?: Partial<UserPermissions> | null } | null | undefined
): UserPermissions {
  if (!user) {
    return getDefaultPermissionsForRole('Engineer');
  }
  if (user.role === 'Senior Manager IT') {
    return { ...ALL_MANAGE };
  }
  const base = getDefaultPermissionsForRole(user.role);
  const raw = user.permissions;
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  const resolved: UserPermissions = { ...base };
  for (const mod of PERMISSION_MODULES) {
    const candidate = raw[mod.key];
    if (isValidLevel(candidate)) {
      resolved[mod.key] = candidate;
    }
  }
  return resolved;
}

export function sanitizePermissionsInput(
  raw: unknown,
  role: TeamRole,
  fallback?: Partial<UserPermissions> | null
): UserPermissions {
  if (role === 'Senior Manager IT') {
    return { ...ALL_MANAGE };
  }
  const base = resolveUserPermissions({ role, permissions: fallback });
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  const input = raw as Record<string, unknown>;
  const out: UserPermissions = { ...base };
  for (const mod of PERMISSION_MODULES) {
    const candidate = input[mod.key];
    if (isValidLevel(candidate)) {
      out[mod.key] = candidate;
    }
  }
  return out;
}

export function hasPermission(
  user: { role: TeamRole; permissions?: Partial<UserPermissions> | null } | null | undefined,
  mod: PermissionModule,
  minLevel: PermissionLevel
): boolean {
  if (!user) return false;
  if (user.role === 'Senior Manager IT') return true;
  const resolved = resolveUserPermissions(user);
  return PERMISSION_LEVEL_RANK[resolved[mod]] >= PERMISSION_LEVEL_RANK[minLevel];
}
