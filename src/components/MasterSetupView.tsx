import { useMemo, useState } from 'react';
import {
  Building2,
  Clock,
  Edit2,
  Layers,
  Mail,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api.ts';
import {
  getDefaultPermissionsForRole,
  hasPermission,
  resolveUserPermissions,
} from '../permissions.ts';
import { PermissionMatrixEditor, summarizePermissions } from './PermissionMatrixEditor.tsx';
import type { NavTab } from './Sidebar.tsx';
import type {
  EmailSettingsPublic,
  OpsConfigOptions,
  Site,
  SiteAccessMode,
  SiteProcess,
  SmtpProviderPreset,
  TeamMember,
  TeamRole,
  UserAccount,
  UserPermissions,
} from '../types.ts';

interface MasterSetupViewProps {
  organizationName: string;
  sites: Site[];
  team: TeamMember[];
  users: UserAccount[];
  emailSettings: EmailSettingsPublic;
  configOptions: OpsConfigOptions;
  currentUser: UserAccount;
  onUpdateOrgName: (name: string) => Promise<void>;
  onCreateSite: (payload: Omit<Site, 'id' | 'processes'>) => Promise<void>;
  onDeleteSite: (id: string) => Promise<void>;
  onAddBuilding: (siteId: string, name: string) => Promise<void>;
  onRemoveBuilding: (siteId: string, buildingName: string) => Promise<void>;
  onCreateProcess: (siteId: string, payload: Omit<SiteProcess, 'id'>) => Promise<void>;
  onDeleteProcess: (siteId: string, procId: string) => Promise<void>;
  onCreateMember: (payload: Omit<TeamMember, 'id' | 'active'>) => Promise<void>;
  onDeleteMember: (id: string) => Promise<void>;
  onAddConfigOption: (group: keyof OpsConfigOptions, value: string) => Promise<void>;
  onRemoveConfigOption: (group: keyof OpsConfigOptions, value: string) => Promise<void>;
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
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  onNavigate: (tab: NavTab) => void;
}

type SetupSection = 'ALL' | 'SITES' | 'PROCESSES' | 'ROSTER' | 'OPTIONS' | 'USERS' | 'EMAIL';

const OPTION_GROUPS: {
  key: keyof OpsConfigOptions;
  label: string;
  placeholder: string;
}[] = [
  {
    key: 'taskCategories',
    label: 'Task Categories',
    placeholder: 'e.g., Cloud / Citrix, Firewall Change',
  },
  {
    key: 'shifts',
    label: 'Shift Windows',
    placeholder: 'e.g., US EST Night, UK Overlap',
  },
  {
    key: 'specializations',
    label: 'Team Specializations',
    placeholder: 'e.g., Genesys Cloud Voice, Firewall L3',
  },
  {
    key: 'processTiers',
    label: 'Process Criticality Tiers',
    placeholder: 'e.g., Tier 0 (24x7 Platinum)',
  },
];

export function MasterSetupView({
  organizationName,
  sites,
  team,
  users,
  emailSettings,
  configOptions,
  currentUser,
  onUpdateOrgName,
  onCreateSite,
  onDeleteSite,
  onAddBuilding,
  onRemoveBuilding,
  onCreateProcess,
  onDeleteProcess,
  onCreateMember,
  onDeleteMember,
  onAddConfigOption,
  onRemoveConfigOption,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onRefresh,
  onNotify,
  onNavigate,
}: MasterSetupViewProps) {
  const isSeniorManager = currentUser.role === 'Senior Manager IT';
  const actorPermissions = useMemo(() => resolveUserPermissions(currentUser), [currentUser]);

  const canReadEmail = hasPermission(currentUser, 'email', 'read');
  const canManageEmail = hasPermission(currentUser, 'email', 'manage');
  const canReadUsers = hasPermission(currentUser, 'users', 'read');
  const canWriteUsers = hasPermission(currentUser, 'users', 'write');
  const canManageUsers = hasPermission(currentUser, 'users', 'manage');
  const canReadSites = hasPermission(currentUser, 'sites', 'read');
  const canWriteSites = hasPermission(currentUser, 'sites', 'write');
  const canManageSites = hasPermission(currentUser, 'sites', 'manage');
  const canReadProcesses = hasPermission(currentUser, 'processes', 'read');
  const canWriteProcesses = hasPermission(currentUser, 'processes', 'write');
  const canManageProcesses = hasPermission(currentUser, 'processes', 'manage');
  const canReadRoster = hasPermission(currentUser, 'roster', 'read');
  const canWriteRoster = hasPermission(currentUser, 'roster', 'write');
  const canManageRoster = hasPermission(currentUser, 'roster', 'manage');
  const canReadOptions = hasPermission(currentUser, 'settings', 'read');
  const canWriteOptions = hasPermission(currentUser, 'settings', 'write');
  const canManageOptions = hasPermission(currentUser, 'settings', 'manage');

  const [section, setSection] = useState<SetupSection>('ALL');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Org name
  const [orgDraft, setOrgDraft] = useState(organizationName);

  // Quick Add Site (pure GUI building chips)
  const [siteCode, setSiteCode] = useState('');
  const [siteName, setSiteName] = useState('');
  const [siteCity, setSiteCity] = useState('');
  const [newSiteBuildings, setNewSiteBuildings] = useState<string[]>(['Tower 1', 'Tower 2']);
  const [newSiteBuildingInput, setNewSiteBuildingInput] = useState('');
  const [siteSeats, setSiteSeats] = useState('300');

  // Per-site building add input
  const [buildingInputs, setBuildingInputs] = useState<Record<string, string>>({});

  // Quick Add Process
  const [procSiteId, setProcSiteId] = useState(sites[0]?.id || '');
  const [procCode, setProcCode] = useState('');
  const [procName, setProcName] = useState('');
  const [procBuilding, setProcBuilding] = useState(sites[0]?.buildings[0] || '');
  const [procTier, setProcTier] = useState(configOptions.processTiers[0] || 'Tier 1');
  const [procSeats, setProcSeats] = useState('80');
  const [procLeadId, setProcLeadId] = useState(team.find((m) => m.active)?.id || '');

  // Quick Add Team Member
  const [memEmpCode, setMemEmpCode] = useState('');
  const [memName, setMemName] = useState('');
  const [memRole, setMemRole] = useState<TeamRole>('Engineer');
  const [memSiteId, setMemSiteId] = useState(sites[0]?.id || '');
  const [memShift, setMemShift] = useState(configOptions.shifts[0] || 'Morning');
  const [memSpec, setMemSpec] = useState(
    configOptions.specializations[0] || 'Desktop & VDI Support'
  );

  // Quick Add User Login & Permissions
  const [userFullName, setUserFullName] = useState('');
  const [userUsername, setUserUsername] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userRole, setUserRole] = useState<TeamRole>('Engineer');
  const [userSiteMode, setUserSiteMode] = useState<SiteAccessMode>('SELECTED');
  const [userSiteIds, setUserSiteIds] = useState<string[]>(sites[0] ? [sites[0].id] : []);
  const [userPassword, setUserPassword] = useState('');
  const [userPermissions, setUserPermissions] = useState<UserPermissions>(() =>
    getDefaultPermissionsForRole('Engineer')
  );
  const [showQuickPerms, setShowQuickPerms] = useState(false);
  const [editingPermsUser, setEditingPermsUser] = useState<UserAccount | null>(null);
  const [editingPermsDraft, setEditingPermsDraft] = useState<UserPermissions | null>(null);

  // Inline Email Configuration State
  const [emailEnabled, setEmailEnabled] = useState(emailSettings.enabled);
  const [emailPreset, setEmailPreset] = useState<SmtpProviderPreset>(
    emailSettings.providerPreset
  );
  const [smtpHost, setSmtpHost] = useState(emailSettings.smtpHost);
  const [smtpPort, setSmtpPort] = useState(String(emailSettings.smtpPort || 587));
  const [smtpSecure, setSmtpSecure] = useState(emailSettings.smtpSecure);
  const [smtpUser, setSmtpUser] = useState(emailSettings.smtpUser);
  const [smtpPass, setSmtpPass] = useState('');
  const [fromName, setFromName] = useState(emailSettings.fromName);
  const [fromEmail, setFromEmail] = useState(emailSettings.fromEmail);
  const [toList, setToList] = useState<string[]>(emailSettings.toRecipients);
  const [ccList, setCcList] = useState<string[]>(emailSettings.ccRecipients);
  const [newToEmail, setNewToEmail] = useState('');
  const [newCcEmail, setNewCcEmail] = useState('');
  const [autoDigestEnabled, setAutoDigestEnabled] = useState(emailSettings.autoDigestEnabled);
  const [scheduleTimes, setScheduleTimes] = useState<string[]>(
    emailSettings.scheduleTimes.length > 0 ? emailSettings.scheduleTimes : ['09:30', '18:30']
  );
  const [newTimeSlot, setNewTimeSlot] = useState('22:30');

  // Option inputs per group
  const [optionInputs, setOptionInputs] = useState<Record<keyof OpsConfigOptions, string>>({
    taskCategories: '',
    shifts: '',
    specializations: '',
    processTiers: '',
  });

  const selectedProcSite = useMemo(
    () => sites.find((s) => s.id === procSiteId) || sites[0],
    [sites, procSiteId]
  );

  const memberMap = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);
  const siteMap = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites]);

  const handleAddOption = async (group: keyof OpsConfigOptions) => {
    const val = (optionInputs[group] || '').trim();
    if (!val) return;
    setBusyKey(`opt-${group}`);
    try {
      await onAddConfigOption(group, val);
      setOptionInputs((prev) => ({ ...prev, [group]: '' }));
    } finally {
      setBusyKey(null);
    }
  };

  const handleQuickCreateSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteCode.trim() || !siteName.trim() || !siteCity.trim()) return;
    setBusyKey('create-site');
    try {
      await onCreateSite({
        code: siteCode.trim().toUpperCase(),
        name: siteName.trim(),
        city: siteCity.trim(),
        buildings: newSiteBuildings.length > 0 ? newSiteBuildings : ['Building 1'],
        floors: `${newSiteBuildings.length || 1} Building(s)`,
        totalSeats: Math.max(1, Number(siteSeats) || 100),
        shiftWindow: '24x7 (3 Shifts)',
        primaryLeadId: team.find((m) => m.active)?.id || '',
        ispSummary: 'Dual ILL 1Gbps',
        dialerPlatform: 'Genesys Cloud CX',
        siteHealthNote: '',
      });
      setSiteCode('');
      setSiteName('');
      setSiteCity('');
      setNewSiteBuildings(['Tower 1', 'Tower 2']);
    } finally {
      setBusyKey(null);
    }
  };

  const handleQuickAddBuilding = async (siteId: string) => {
    const name = (buildingInputs[siteId] || '').trim();
    if (!name) return;
    setBusyKey(`bldg-${siteId}`);
    try {
      await onAddBuilding(siteId, name);
      setBuildingInputs((prev) => ({ ...prev, [siteId]: '' }));
    } finally {
      setBusyKey(null);
    }
  };

  const handleQuickCreateProcess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProcSite || !procName.trim()) return;
    setBusyKey('create-proc');
    try {
      await onCreateProcess(selectedProcSite.id, {
        name: procName.trim(),
        clientCode: procCode.trim().toUpperCase() || 'PROC',
        building: procBuilding || selectedProcSite.buildings[0] || 'Building 1',
        seats: Math.max(1, Number(procSeats) || 50),
        shiftWindow: '24x7 (3 Shifts)',
        criticality: procTier || configOptions.processTiers[0] || 'Tier 1',
        leadMemberId: procLeadId || team.find((m) => m.active)?.id || '',
      });
      setProcCode('');
      setProcName('');
    } finally {
      setBusyKey(null);
    }
  };

  const handleQuickCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memName.trim() || !memSiteId) return;
    setBusyKey('create-member');
    try {
      await onCreateMember({
        empCode: memEmpCode.trim() || `IT-${Math.floor(2050 + Math.random() * 899)}`,
        name: memName.trim(),
        role: memRole,
        reportsToId: team.find((m) => m.role === 'TL' && m.active)?.id || null,
        siteId: memSiteId,
        shift: memShift || configOptions.shifts[0] || 'Morning',
        specialization: memSpec || configOptions.specializations[0] || 'Desktop & VDI Support',
        contactExt: 'ext. 4100',
        availabilityStatus: 'Available',
        leaveFrom: null,
        leaveTo: null,
        leaveReason: '',
        backupMemberId: null,
      });
      setMemEmpCode('');
      setMemName('');
    } finally {
      setBusyKey(null);
    }
  };

  const handleQuickCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userFullName.trim() || !userUsername.trim() || !userEmail.trim() || userPassword.length < 6) {
      onNotify('Enter full name, username, valid email, and password (min 6 chars).', 'err');
      return;
    }
    setBusyKey('create-user');
    try {
      await onCreateUser({
        fullName: userFullName.trim(),
        username: userUsername.trim(),
        email: userEmail.trim(),
        role: userRole,
        siteAccessMode: userRole === 'Senior Manager IT' ? 'ALL' : userSiteMode,
        assignedSiteIds: userSiteMode === 'SELECTED' ? userSiteIds : [],
        linkedMemberId: null,
        permissions: userPermissions,
        password: userPassword,
        mustChangePassword: true,
      });
      setUserFullName('');
      setUserUsername('');
      setUserEmail('');
      setUserPassword('');
      setUserPermissions(getDefaultPermissionsForRole(userRole));
      setShowQuickPerms(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create user.', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const applyEmailPreset = (preset: SmtpProviderPreset) => {
    setEmailPreset(preset);
    if (preset === 'Microsoft 365') {
      setSmtpHost('smtp.office365.com');
      setSmtpPort('587');
      setSmtpSecure(false);
    } else if (preset === 'Gmail App Password') {
      setSmtpHost('smtp.gmail.com');
      setSmtpPort('465');
      setSmtpSecure(true);
    } else if (preset === 'Local Relay') {
      setSmtpHost('127.0.0.1');
      setSmtpPort('25');
      setSmtpSecure(false);
    }
  };

  const handleSaveEmailGui = async (clearPass = false) => {
    setBusyKey('save-email');
    try {
      await api.saveEmailSettings({
        enabled: emailEnabled,
        providerPreset: emailPreset,
        smtpHost: smtpHost.trim(),
        smtpPort: Number(smtpPort) || 587,
        smtpSecure,
        smtpUser: smtpUser.trim(),
        ...(clearPass ? { clearSmtpPass: true } : smtpPass.trim() ? { smtpPass: smtpPass.trim() } : {}),
        fromName: fromName.trim(),
        fromEmail: fromEmail.trim(),
        toRecipients: toList,
        ccRecipients: ccList,
        autoDigestEnabled,
        scheduleTimes,
        includeDays: emailSettings.includeDays,
        sendBlockerAlerts: emailSettings.sendBlockerAlerts,
        includeMissingStandupList: emailSettings.includeMissingStandupList,
        includeProjectsSummary: emailSettings.includeProjectsSummary,
        subjectPrefix: emailSettings.subjectPrefix,
      });
      setSmtpPass('');
      await onRefresh();
      onNotify(clearPass ? 'Saved SMTP password cleared.' : 'Email & auto-schedule settings saved.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save email settings.', 'err');
    } finally {
      setBusyKey(null);
    }
  };

  const sectionPermitted = (target: SetupSection): boolean => {
    switch (target) {
      case 'EMAIL':
        return canReadEmail;
      case 'USERS':
        return canReadUsers;
      case 'SITES':
        return canReadSites;
      case 'PROCESSES':
        return canReadProcesses;
      case 'ROSTER':
        return canReadRoster;
      case 'OPTIONS':
        return canReadOptions;
      default:
        return true;
    }
  };

  const showSection = (target: SetupSection) =>
    sectionPermitted(target) && (section === 'ALL' || section === target);

  return (
    <div className="space-y-6">
      {/* Top Header & Section Filter */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-blue-600" />
              <span>Master Setup & GUI Options Console</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Point-and-click GUI to add, configure, or remove Sites, Buildings, Client Processes,
              Team Roster, User Logins & Permissions, Email SMTP, and Dropdown Options.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={orgDraft}
              onChange={(e) => setOrgDraft(e.target.value)}
              disabled={!canManageOptions}
              aria-label="Organization name"
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 w-56"
            />
            {canManageOptions && (
              <button
                type="button"
                disabled={busyKey === 'org' || !orgDraft.trim()}
                onClick={async () => {
                  setBusyKey('org');
                  try {
                    await onUpdateOrgName(orgDraft.trim());
                  } finally {
                    setBusyKey(null);
                  }
                }}
                className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                Save Org Name
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'ALL', label: 'All GUI Controls' },
              ...(canReadEmail
                ? [{ id: 'EMAIL' as SetupSection, label: `Email Setup (${emailEnabled ? 'On' : 'Off'})` }]
                : []),
              ...(canReadUsers
                ? [{ id: 'USERS' as SetupSection, label: `Users & Permissions (${users.length})` }]
                : []),
              ...(canReadSites
                ? [{ id: 'SITES' as SetupSection, label: `Sites & Buildings (${sites.length})` }]
                : []),
              ...(canReadProcesses
                ? [
                    {
                      id: 'PROCESSES' as SetupSection,
                      label: `Processes (${sites.reduce((a, s) => a + s.processes.length, 0)})`,
                    },
                  ]
                : []),
              ...(canReadRoster
                ? [
                    {
                      id: 'ROSTER' as SetupSection,
                      label: `Team Roster (${team.filter((m) => m.active).length})`,
                    },
                  ]
                : []),
              ...(canReadOptions
                ? [{ id: 'OPTIONS' as SetupSection, label: 'Dropdown Options' }]
                : []),
            ] as { id: SetupSection; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                section === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1. Email Configuration & Recipients GUI */}
      {showSection('EMAIL') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Mail className="w-4 h-4 text-blue-600" />
                <span>Email SMTP & Auto-Digest Configuration</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Configure relay server, recipients, and daily auto-send times right here, or open
                the full console for live previews & delivery logs.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('email')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 whitespace-nowrap"
            >
              Open Full Email Console & Logs
            </button>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageEmail}
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>Enable Email Dispatch</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageEmail}
                    checked={autoDigestEnabled}
                    onChange={(e) => setAutoDigestEnabled(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>Enable Auto-Schedule</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  ['Microsoft 365', 'Gmail App Password', 'Local Relay', 'Custom SMTP'] as const
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={!canManageEmail}
                    onClick={() => applyEmailPreset(preset)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                      emailPreset === preset
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  SMTP Host
                </label>
                <input
                  type="text"
                  disabled={!canManageEmail}
                  value={smtpHost}
                  onChange={(e) => setSmtpHost(e.target.value)}
                  placeholder="smtp.office365.com"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Port
                </label>
                <input
                  type="number"
                  disabled={!canManageEmail}
                  value={smtpPort}
                  onChange={(e) => setSmtpPort(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  SMTP Username
                </label>
                <input
                  type="text"
                  disabled={!canManageEmail}
                  value={smtpUser}
                  onChange={(e) => setSmtpUser(e.target.value)}
                  placeholder="it-alerts@company.com"
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-3">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    SMTP Password
                  </label>
                  {canManageEmail && emailSettings.hasSmtpPass && !emailSettings.envSmtpActive && (
                    <button
                      type="button"
                      onClick={() => handleSaveEmailGui(true)}
                      className="text-xs text-red-700 dark:text-red-400 hover:underline"
                    >
                      Clear Saved
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  disabled={!canManageEmail}
                  value={smtpPass}
                  onChange={(e) => setSmtpPass(e.target.value)}
                  placeholder={emailSettings.hasSmtpPass ? 'Saved (blank to keep)' : 'Enter password'}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  From Email
                </label>
                <input
                  type="email"
                  disabled={!canManageEmail}
                  value={fromEmail}
                  onChange={(e) => setFromEmail(e.target.value)}
                  placeholder="ops@company.com"
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* To Recipients */}
              <div className="space-y-2 p-3 rounded-lg bg-slate-50/70 dark:bg-slate-950/30 border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  To Recipients ({toList.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {toList.map((email) => (
                    <span
                      key={email}
                      className="inline-flex items-center gap-1.5 px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
                    >
                      <span>{email}</span>
                      {canManageEmail && (
                        <button
                          type="button"
                          onClick={() => setToList((prev) => prev.filter((x) => x !== email))}
                          className="text-slate-400 hover:text-red-600"
                          aria-label={`Remove ${email}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {canManageEmail && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="email"
                      value={newToEmail}
                      onChange={(e) => setNewToEmail(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const clean = newToEmail.trim().toLowerCase();
                          if (clean.includes('@') && !toList.includes(clean)) {
                            setToList((prev) => [...prev, clean]);
                            setNewToEmail('');
                          }
                        }
                      }}
                      placeholder="Add To email..."
                      className="flex-1 px-2.5 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = newToEmail.trim().toLowerCase();
                        if (clean.includes('@') && !toList.includes(clean)) {
                          setToList((prev) => [...prev, clean]);
                          setNewToEmail('');
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add</span>
                    </button>
                  </div>
                )}
              </div>

              {/* CC Recipients & Time Slots */}
              <div className="space-y-2 p-3 rounded-lg bg-slate-50/70 dark:bg-slate-950/30 border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  CC Recipients ({ccList.length}) & Daily Send Times
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ccList.map((email) => (
                    <span
                      key={email}
                      className="inline-flex items-center gap-1.5 px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
                    >
                      <span>{email}</span>
                      {canManageEmail && (
                        <button
                          type="button"
                          onClick={() => setCcList((prev) => prev.filter((x) => x !== email))}
                          className="text-slate-400 hover:text-red-600"
                          aria-label={`Remove CC ${email}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {canManageEmail && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="email"
                      value={newCcEmail}
                      onChange={(e) => setNewCcEmail(e.target.value)}
                      placeholder="Add CC email..."
                      className="flex-1 min-w-[140px] px-2.5 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = newCcEmail.trim().toLowerCase();
                        if (clean.includes('@') && !ccList.includes(clean)) {
                          setCcList((prev) => [...prev, clean]);
                          setNewCcEmail('');
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add CC</span>
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  {scheduleTimes.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
                    >
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>{t}</span>
                      {canManageEmail && (
                        <button
                          type="button"
                          onClick={() => setScheduleTimes((prev) => prev.filter((x) => x !== t))}
                          className="text-slate-400 hover:text-red-600"
                          aria-label={`Remove slot ${t}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                  {canManageEmail && (
                    <span className="inline-flex items-center gap-1">
                      <input
                        type="time"
                        value={newTimeSlot}
                        onChange={(e) => setNewTimeSlot(e.target.value)}
                        className="px-2 py-0.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (/^\d{2}:\d{2}$/.test(newTimeSlot) && !scheduleTimes.includes(newTimeSlot)) {
                            setScheduleTimes((prev) => [...prev, newTimeSlot].sort());
                          }
                        }}
                        className="px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                      >
                        + Time
                      </button>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {canManageEmail && (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyKey === 'save-email'}
                  onClick={() => handleSaveEmailGui(false)}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
                >
                  {busyKey === 'save-email' ? 'Saving...' : 'Save Email Settings'}
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 2. Users Add / Remove GUI */}
      {showSection('USERS') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                <span>User Accounts Add / Remove ({users.length})</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Create or remove logins for DM, AM, TL, and Engineers with site-level access scope.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('users')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 whitespace-nowrap"
            >
              Open Full User Access Console
            </button>
          </div>

          {canWriteUsers && (
            <form
              onSubmit={handleQuickCreateUser}
              className="p-4 bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={userFullName}
                    onChange={(e) => setUserFullName(e.target.value)}
                    placeholder="e.g., Rohit Sharma"
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Username *
                  </label>
                  <input
                    type="text"
                    required
                    value={userUsername}
                    onChange={(e) => setUserUsername(e.target.value)}
                    placeholder="rsharma"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Work Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={userEmail}
                    onChange={(e) => setUserEmail(e.target.value)}
                    placeholder="rohit@company.com"
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Role
                  </label>
                  <select
                    value={userRole}
                    onChange={(e) => {
                      const next = e.target.value as TeamRole;
                      setUserRole(next);
                      setUserPermissions(getDefaultPermissionsForRole(next));
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    <option value="DM">DM</option>
                    <option value="AM">AM</option>
                    <option value="TL">TL</option>
                    <option value="Engineer">Engineer</option>
                    {isSeniorManager && <option value="Senior Manager IT">Senior Manager IT</option>}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Password (min 6) *
                  </label>
                  <input
                    type="password"
                    required
                    value={userPassword}
                    onChange={(e) => setUserPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {userRole !== 'Senior Manager IT' && (
                    <>
                      <span className="text-slate-600 dark:text-slate-400 font-medium">
                        Site Access:
                      </span>
                      <button
                        type="button"
                        onClick={() => setUserSiteMode('ALL')}
                        className={`px-2.5 py-1 rounded-md border ${
                          userSiteMode === 'ALL'
                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        All Sites
                      </button>
                      <button
                        type="button"
                        onClick={() => setUserSiteMode('SELECTED')}
                        className={`px-2.5 py-1 rounded-md border ${
                          userSiteMode === 'SELECTED'
                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Selected Sites
                      </button>
                      {userSiteMode === 'SELECTED' &&
                        sites.map((s) => {
                          const checked = userSiteIds.includes(s.id);
                          return (
                            <label
                              key={s.id}
                              className="inline-flex items-center gap-1.5 px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer text-slate-700 dark:text-slate-200"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setUserSiteIds((prev) =>
                                    prev.includes(s.id)
                                      ? prev.filter((x) => x !== s.id)
                                      : [...prev, s.id]
                                  )
                                }
                                className="rounded border-slate-300 text-blue-600"
                              />
                              <span className="font-mono">{s.code}</span>
                            </label>
                          );
                        })}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowQuickPerms((v) => !v)}
                    className="px-2.5 py-1 rounded-md border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 font-medium"
                  >
                    {showQuickPerms ? 'Hide Read/Write/Manage Rules' : 'Configure Read/Write/Manage Rights'}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={busyKey === 'create-user'}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add User Account</span>
                </button>
              </div>

              {showQuickPerms && (
                <PermissionMatrixEditor
                  role={userRole}
                  value={userPermissions}
                  onChange={setUserPermissions}
                  actorPermissions={actorPermissions}
                  actorIsSeniorManager={isSeniorManager}
                  compact
                />
              )}
            </form>
          )}

          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-72 overflow-y-auto">
            {users.map((u) => {
              const resolvedPerms = resolveUserPermissions(u);
              const permSummary = summarizePermissions(resolvedPerms);
              const canEditPerms =
                canWriteUsers &&
                u.role !== 'Senior Manager IT' &&
                (isSeniorManager || u.id !== currentUser.id);
              const canDelete =
                canManageUsers &&
                u.id !== currentUser.id &&
                (isSeniorManager || u.role !== 'Senior Manager IT');

              return (
                <div key={u.id} className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {u.fullName}{' '}
                      <span className="font-mono text-slate-500">@{u.username}</span>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 truncate">
                      {u.role} · {u.email} ·{' '}
                      {u.siteAccessMode === 'ALL'
                        ? 'All Sites'
                        : u.assignedSiteIds.map((id) => siteMap.get(id)?.code || id).join(', ')}{' '}
                      ·{' '}
                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                        {u.role === 'Senior Manager IT' ? 'Full Manage' : permSummary.highlights}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {canEditPerms && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPermsUser(u);
                          setEditingPermsDraft(resolvedPerms);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>Permissions</span>
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => onDeleteUser(u.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Sites & Buildings Add / Remove */}
      {showSection('SITES') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600" />
                <span>Sites & Buildings Add / Remove</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Add new BPO campuses or click to add/remove individual buildings per site (e.g.,
                Noida Tower 1–4, GGN Building A/B).
              </p>
            </div>
          </div>

          {canManageSites && (
            <form
              onSubmit={handleQuickCreateSite}
              className="p-4 bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Site Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={siteCode}
                    onChange={(e) => setSiteCode(e.target.value)}
                    placeholder="BLR-01"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Site Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={siteName}
                    onChange={(e) => setSiteName(e.target.value)}
                    placeholder="Bengaluru Whitefield Hub"
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    City *
                  </label>
                  <input
                    type="text"
                    required
                    value={siteCity}
                    onChange={(e) => setSiteCity(e.target.value)}
                    placeholder="Bengaluru"
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Seats
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={siteSeats}
                    onChange={(e) => setSiteSeats(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={busyKey === 'create-site'}
                    className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Site</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-600 dark:text-slate-400 font-medium mr-1">
                  Buildings for new site:
                </span>
                {newSiteBuildings.map((b) => (
                  <span
                    key={b}
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
                  >
                    <span>{b}</span>
                    {newSiteBuildings.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setNewSiteBuildings((prev) => prev.filter((x) => x !== b))
                        }
                        className="text-slate-400 hover:text-red-600"
                        aria-label={`Remove ${b}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
                <span className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    value={newSiteBuildingInput}
                    onChange={(e) => setNewSiteBuildingInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const clean = newSiteBuildingInput.trim();
                        if (clean && !newSiteBuildings.includes(clean)) {
                          setNewSiteBuildings((prev) => [...prev, clean]);
                          setNewSiteBuildingInput('');
                        }
                      }
                    }}
                    placeholder="Tower 3..."
                    className="px-2 py-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 w-28"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = newSiteBuildingInput.trim();
                      if (clean && !newSiteBuildings.includes(clean)) {
                        setNewSiteBuildings((prev) => [...prev, clean]);
                        setNewSiteBuildingInput('');
                      }
                    }}
                    className="px-2 py-0.5 font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    + Building
                  </button>
                </span>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {sites.map((site) => (
              <div key={site.id} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <span className="font-mono text-xs text-blue-700 dark:text-blue-400 mr-2">
                        {site.code}
                      </span>
                      {site.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {site.city} · <span className="font-mono tabular-nums">{site.totalSeats}</span>{' '}
                      seats · <span className="font-mono tabular-nums">{site.processes.length}</span>{' '}
                      processes
                    </div>
                  </div>
                  {canManageSites && (
                    <button
                      type="button"
                      disabled={sites.length <= 1}
                      onClick={() => onDeleteSite(site.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/60 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-40 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove Site</span>
                    </button>
                  )}
                </div>

                {/* Buildings Add / Remove for this site */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
                    Buildings:
                  </span>
                  {site.buildings.map((bldg) => (
                    <div
                      key={bldg}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
                    >
                      <span>{bldg}</span>
                      {canManageSites && site.buildings.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onRemoveBuilding(site.id, bldg)}
                          className="text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                          aria-label={`Remove building ${bldg}`}
                          title="Remove building"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                  {canWriteSites && (
                    <div className="inline-flex items-center gap-1.5">
                      <input
                        type="text"
                        value={buildingInputs[site.id] || ''}
                        onChange={(e) =>
                          setBuildingInputs((prev) => ({ ...prev, [site.id]: e.target.value }))
                        }
                        placeholder="New building / tower..."
                        className="px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 w-40"
                      />
                      <button
                        type="button"
                        disabled={busyKey === `bldg-${site.id}` || !(buildingInputs[site.id] || '').trim()}
                        onClick={() => handleQuickAddBuilding(site.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Building</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. Site Processes Add / Remove */}
      {showSection('PROCESSES') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600" />
              <span>Site Client Processes Add / Remove</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Map multiple processes to specific sites, buildings, and criticality tiers.
            </p>
          </div>

          {canWriteProcesses && (
            <form
              onSubmit={handleQuickCreateProcess}
              className="p-4 bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
            >
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Site
                </label>
                <select
                  value={selectedProcSite?.id || ''}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setProcSiteId(nextId);
                    const nextSite = sites.find((s) => s.id === nextId);
                    setProcBuilding(nextSite?.buildings[0] || '');
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.city}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Code
                </label>
                <input
                  type="text"
                  value={procCode}
                  onChange={(e) => setProcCode(e.target.value)}
                  placeholder="FIN-01"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Process Name *
                </label>
                <input
                  type="text"
                  required
                  value={procName}
                  onChange={(e) => setProcName(e.target.value)}
                  placeholder="UK Retail Banking Voice"
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Building
                </label>
                <select
                  value={procBuilding}
                  onChange={(e) => setProcBuilding(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {(selectedProcSite?.buildings || []).map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Tier
                </label>
                <select
                  value={procTier}
                  onChange={(e) => setProcTier(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {configOptions.processTiers.map((tier) => (
                    <option key={tier} value={tier}>
                      {tier}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Seats
                </label>
                <input
                  type="number"
                  min="1"
                  value={procSeats}
                  onChange={(e) => setProcSeats(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-1">
                <button
                  type="submit"
                  disabled={busyKey === 'create-proc' || !procName.trim()}
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
              <div className="sm:col-span-4">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  IT Support Lead
                </label>
                <select
                  value={procLeadId}
                  onChange={(e) => setProcLeadId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {team
                    .filter((m) => m.active)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.role})
                      </option>
                    ))}
                </select>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-slate-950/30">
                  <th className="py-2 px-4 font-medium">Site</th>
                  <th className="py-2 px-4 font-medium">Code · Process Name</th>
                  <th className="py-2 px-4 font-medium">Building</th>
                  <th className="py-2 px-4 font-medium">Tier</th>
                  <th className="py-2 px-4 font-medium text-right">Seats</th>
                  <th className="py-2 px-4 font-medium">IT Lead</th>
                  {canManageProcesses && <th className="py-2 px-4 font-medium text-right">Remove</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {sites.flatMap((site) =>
                  site.processes.map((proc) => {
                    const lead = memberMap.get(proc.leadMemberId);
                    return (
                      <tr key={proc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {site.code}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          <span className="font-mono text-slate-500 mr-1.5">{proc.clientCode}</span>
                          {proc.name}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {proc.building}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {proc.criticality}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {proc.seats}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {lead ? lead.name : 'Unassigned'}
                        </td>
                        {canManageProcesses && (
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onDeleteProcess(site.id, proc.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 5. Team Roster Add / Remove */}
      {showSection('ROSTER') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              <span>Team Roster Add / Remove</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Quickly add or remove DM, AM, TL, and IT Engineers across BPO sites.
            </p>
          </div>

          {canWriteRoster && (
            <form
              onSubmit={handleQuickCreateMember}
              className="p-4 bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
            >
              <div className="sm:col-span-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Emp ID
                </label>
                <input
                  type="text"
                  value={memEmpCode}
                  onChange={(e) => setMemEmpCode(e.target.value)}
                  placeholder="IT-2090"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={memName}
                  onChange={(e) => setMemName(e.target.value)}
                  placeholder="e.g., Arjun Verma"
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Role
                </label>
                <select
                  value={memRole}
                  onChange={(e) => setMemRole(e.target.value as TeamRole)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="DM">DM</option>
                  <option value="AM">AM</option>
                  <option value="TL">TL</option>
                  <option value="Engineer">Engineer</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Site
                </label>
                <select
                  value={memSiteId}
                  onChange={(e) => setMemSiteId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Shift
                </label>
                <select
                  value={memShift}
                  onChange={(e) => setMemShift(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {configOptions.shifts.map((sh) => (
                    <option key={sh} value={sh}>
                      {sh}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Specialization
                </label>
                <select
                  value={memSpec}
                  onChange={(e) => setMemSpec(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {configOptions.specializations.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-1">
                <button
                  type="submit"
                  disabled={busyKey === 'create-member' || !memName.trim()}
                  className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2 px-4 font-medium">Emp ID</th>
                  <th className="py-2 px-4 font-medium">Name</th>
                  <th className="py-2 px-4 font-medium">Role</th>
                  <th className="py-2 px-4 font-medium">Site · Shift</th>
                  <th className="py-2 px-4 font-medium">Specialization</th>
                  <th className="py-2 px-4 font-medium">Status</th>
                  {canManageRoster && <th className="py-2 px-4 font-medium text-right">Remove</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {team
                  .filter((m) => m.active)
                  .map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-4 font-mono text-slate-500 whitespace-nowrap">
                        {m.empCode}
                      </td>
                      <td className="py-2 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {m.name}
                      </td>
                      <td className="py-2 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {m.role}
                      </td>
                      <td className="py-2 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {siteMap.get(m.siteId)?.code || m.siteId} · {m.shift}
                      </td>
                      <td className="py-2 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {m.specialization}
                      </td>
                      <td className="py-2 px-4 whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            m.availabilityStatus === 'On Leave'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {m.availabilityStatus}
                        </span>
                      </td>
                      {canManageRoster && (
                        <td className="py-2 px-4 text-right whitespace-nowrap">
                          {m.role !== 'Senior Manager IT' && (
                            <button
                              type="button"
                              onClick={() => onDeleteMember(m.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 6. Customizable Master Dropdown Options */}
      {showSection('OPTIONS') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Custom Dropdown Options Add / Remove
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Customize task categories, shift windows, team specializations, and process
              criticality tiers shown across all forms and filters.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {OPTION_GROUPS.map((grp) => {
              const list = configOptions[grp.key] || [];
              return (
                <div
                  key={grp.key}
                  className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/30"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {grp.label}
                    </h4>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {list.length} options
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {list.map((opt) => (
                      <div
                        key={opt}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
                      >
                        <span>{opt}</span>
                        {canManageOptions && list.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onRemoveConfigOption(grp.key, opt)}
                            className="text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                            aria-label={`Remove ${opt}`}
                            title="Remove option"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {canWriteOptions && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={optionInputs[grp.key] || ''}
                        onChange={(e) =>
                          setOptionInputs((prev) => ({ ...prev, [grp.key]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddOption(grp.key);
                          }
                        }}
                        placeholder={grp.placeholder}
                        className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        disabled={
                          busyKey === `opt-${grp.key}` || !(optionInputs[grp.key] || '').trim()
                        }
                        onClick={() => handleAddOption(grp.key)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 disabled:opacity-40 rounded-md whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Modal to Edit a User's Action Permissions inline from Master Setup */}
      {editingPermsUser && editingPermsDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => {
              setEditingPermsUser(null);
              setEditingPermsDraft(null);
            }}
          />
          <div className="relative z-10 w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Permissions · {editingPermsUser.fullName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  @{editingPermsUser.username} · {editingPermsUser.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingPermsUser(null);
                  setEditingPermsDraft(null);
                }}
                className="p-1.5 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              <PermissionMatrixEditor
                role={editingPermsUser.role}
                value={editingPermsDraft}
                onChange={setEditingPermsDraft}
                actorPermissions={actorPermissions}
                actorIsSeniorManager={isSeniorManager}
              />

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingPermsUser(null);
                    setEditingPermsDraft(null);
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyKey === 'save-user-perms'}
                  onClick={async () => {
                    setBusyKey('save-user-perms');
                    try {
                      await onUpdateUser(editingPermsUser.id, { permissions: editingPermsDraft });
                      setEditingPermsUser(null);
                      setEditingPermsDraft(null);
                    } catch (err) {
                      onNotify(
                        err instanceof Error ? err.message : 'Failed to save permissions.',
                        'err'
                      );
                    } finally {
                      setBusyKey(null);
                    }
                  }}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
                >
                  {busyKey === 'save-user-perms' ? 'Saving...' : 'Save Permissions'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
