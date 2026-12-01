import type {
  BootstrapPayload,
  DailyTask,
  EmailLogEntry,
  EmailSettingsPublic,
  ItProject,
  OpsConfigOptions,
  ProjectHealth,
  Site,
  SiteAccessMode,
  SiteProcess,
  SmtpProviderPreset,
  TeamMember,
  TeamRole,
  UserAccount,
} from './types.ts';

const TOKEN_STORAGE_KEY = 'opsledger_session_token';

function readStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

let sessionBearerToken: string | null = readStoredToken();

export function setSessionToken(token: string | null): void {
  sessionBearerToken = token;
  if (typeof window !== 'undefined') {
    try {
      if (token) {
        window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
      } else {
        window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
}

export function getSessionToken(): string | null {
  return sessionBearerToken;
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (sessionBearerToken) {
    headers.set('Authorization', `Bearer ${sessionBearerToken}`);
  }
  const res = await fetch(url, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/api/auth/login') && !url.startsWith('/api/auth/setup')) {
      setSessionToken(null);
    }
    throw new Error(typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export async function downloadAuthenticatedFile(url: string, fallbackFilename: string): Promise<void> {
  const headers = new Headers();
  if (sessionBearerToken) {
    headers.set('Authorization', `Bearer ${sessionBearerToken}`);
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fallbackFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export const api = {
  authStatus: () =>
    apiFetch<{
      needsSetup: boolean;
      isAuthenticated: boolean;
      organizationName: string;
      currentUser: UserAccount | null;
    }>('/api/auth/status'),

  setupAdmin: async (payload: {
    fullName: string;
    email: string;
    username: string;
    password: string;
    organizationName?: string;
  }) => {
    const res = await apiFetch<{ token: string; user: UserAccount }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setSessionToken(res.token);
    return res;
  },

  login: async (identifier: string, password: string) => {
    const res = await apiFetch<{ token: string; user: UserAccount }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    setSessionToken(res.token);
    return res;
  },

  logout: () => {
    setSessionToken(null);
  },

  changePassword: (currentPassword: string, newPassword: string) =>
    apiFetch<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  bootstrap: () => apiFetch<BootstrapPayload>('/api/bootstrap'),

  updateOrg: (organizationName: string) =>
    apiFetch<{ organizationName: string }>('/api/org', {
      method: 'PATCH',
      body: JSON.stringify({ organizationName }),
    }),

  // User Access Console
  listUsers: () => apiFetch<UserAccount[]>('/api/users'),

  createUser: (payload: {
    username: string;
    email: string;
    fullName: string;
    role: TeamRole;
    siteAccessMode: SiteAccessMode;
    assignedSiteIds: string[];
    linkedMemberId: string | null;
    password: string;
    mustChangePassword?: boolean;
  }) =>
    apiFetch<UserAccount>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (
    id: string,
    payload: Partial<UserAccount> & { newPassword?: string }
  ) =>
    apiFetch<UserAccount>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteUser: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Email Setup & Auto-Scheduler
  getEmailSettings: () =>
    apiFetch<{ settings: EmailSettingsPublic; logs: EmailLogEntry[] }>('/api/email/settings'),

  saveEmailSettings: (payload: {
    enabled: boolean;
    providerPreset: SmtpProviderPreset;
    smtpHost: string;
    smtpPort: number;
    smtpSecure: boolean;
    smtpUser: string;
    smtpPass?: string;
    clearSmtpPass?: boolean;
    fromName: string;
    fromEmail: string;
    toRecipients: string[];
    ccRecipients: string[];
    autoDigestEnabled: boolean;
    scheduleTimes: string[];
    includeDays: number[];
    sendBlockerAlerts: boolean;
    includeMissingStandupList: boolean;
    includeProjectsSummary: boolean;
    subjectPrefix: string;
  }) =>
    apiFetch<{ settings: EmailSettingsPublic }>('/api/email/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  verifySmtp: () =>
    apiFetch<{ ok: boolean; message: string }>('/api/email/verify', {
      method: 'POST',
    }),

  sendTestEmail: (toEmail: string) =>
    apiFetch<{ ok: boolean; log: EmailLogEntry }>('/api/email/test', {
      method: 'POST',
      body: JSON.stringify({ toEmail }),
    }),

  previewDigestEmail: (date?: string) =>
    apiFetch<{ subject: string; text: string; html: string }>(
      `/api/email/preview${date ? `?date=${encodeURIComponent(date)}` : ''}`
    ),

  sendDigestNow: (date?: string) =>
    apiFetch<{ ok: boolean; log: EmailLogEntry }>('/api/email/send-digest', {
      method: 'POST',
      body: JSON.stringify({ date }),
    }),

  // Sites, Buildings & Processes
  createSite: (payload: Omit<Site, 'id' | 'processes'>) =>
    apiFetch<Site>('/api/sites', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSite: (id: string, payload: Partial<Site>) =>
    apiFetch<Site>(`/api/sites/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteSite: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/sites/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  addBuilding: (siteId: string, name: string) =>
    apiFetch<Site>(`/api/sites/${encodeURIComponent(siteId)}/buildings`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  removeBuilding: (siteId: string, buildingName: string) =>
    apiFetch<Site>(
      `/api/sites/${encodeURIComponent(siteId)}/buildings/${encodeURIComponent(buildingName)}`,
      {
        method: 'DELETE',
      }
    ),

  createProcess: (siteId: string, payload: Omit<SiteProcess, 'id'>) =>
    apiFetch<SiteProcess>(`/api/sites/${encodeURIComponent(siteId)}/processes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProcess: (siteId: string, procId: string, payload: Partial<SiteProcess>) =>
    apiFetch<SiteProcess>(
      `/api/sites/${encodeURIComponent(siteId)}/processes/${encodeURIComponent(procId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  deleteProcess: (siteId: string, procId: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/sites/${encodeURIComponent(siteId)}/processes/${encodeURIComponent(procId)}`,
      {
        method: 'DELETE',
      }
    ),

  // Master Dropdown Options (Categories, Shifts, Specializations, Process Tiers)
  addConfigOption: (group: keyof OpsConfigOptions, value: string) =>
    apiFetch<OpsConfigOptions>('/api/config-options', {
      method: 'POST',
      body: JSON.stringify({ group, value }),
    }),

  removeConfigOption: (group: keyof OpsConfigOptions, value: string) =>
    apiFetch<OpsConfigOptions>(
      `/api/config-options/${encodeURIComponent(group)}/${encodeURIComponent(value)}`,
      {
        method: 'DELETE',
      }
    ),

  // Team Roster & Leave
  createMember: (payload: Omit<TeamMember, 'id' | 'active'>) =>
    apiFetch<TeamMember>('/api/team', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMember: (id: string, payload: Partial<TeamMember>) =>
    apiFetch<{ member: TeamMember; affectedOpenTasks: number }>(
      `/api/team/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  deleteMember: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/team/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Tasks & Reassignment
  createTask: (
    payload: Omit<
      DailyTask,
      'id' | 'managerReview' | 'managerComment' | 'history' | 'createdAt' | 'updatedAt'
    >
  ) =>
    apiFetch<DailyTask>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTask: (id: string, payload: Partial<DailyTask>) =>
    apiFetch<DailyTask>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  reassignTask: (
    id: string,
    payload: { newAssigneeId: string; reason: string; etaAt?: string }
  ) =>
    apiFetch<DailyTask>(`/api/tasks/${encodeURIComponent(id)}/reassign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteTask: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Projects
  createProject: (
    payload: Omit<ItProject, 'id' | 'milestones' | 'updates' | 'updatedAt'>
  ) =>
    apiFetch<ItProject>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProject: (id: string, payload: Partial<ItProject>) =>
    apiFetch<ItProject>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteProject: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  addMilestone: (
    projectId: string,
    payload: { title: string; ownerId: string; dueDate: string }
  ) =>
    apiFetch<ItProject>(`/api/projects/${encodeURIComponent(projectId)}/milestones`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleMilestone: (projectId: string, milestoneId: string, completed: boolean) =>
    apiFetch<ItProject>(
      `/api/projects/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(
        milestoneId
      )}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ completed }),
      }
    ),

  deleteMilestone: (projectId: string, milestoneId: string) =>
    apiFetch<ItProject>(
      `/api/projects/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(
        milestoneId
      )}`,
      {
        method: 'DELETE',
      }
    ),

  addProjectUpdate: (
    projectId: string,
    payload: {
      authorId: string;
      summary: string;
      healthSnapshot: ProjectHealth;
      date: string;
    }
  ) =>
    apiFetch<ItProject>(`/api/projects/${encodeURIComponent(projectId)}/updates`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetDemo: () =>
    apiFetch<BootstrapPayload>('/api/reset-demo', {
      method: 'POST',
    }),
};
