import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  buildDigestEmailContent,
  sendBlockerAlertIfEnabled,
  sendMailNow,
  startEmailScheduler,
  verifySmtpConnection,
} from './server/mailer.ts';
import {
  appendAuditLog,
  createSeedDatabase,
  createUserToken,
  defaultEmailSettings,
  encryptSecret,
  getNetworkInfo,
  hashPassword,
  loadDatabase,
  mutateDatabase,
  sanitizeEmailSettings,
  sanitizeUser,
  verifyPassword,
  verifyUserToken,
} from './server/store.ts';
import {
  getDefaultPermissionsForRole,
  hasPermission,
  PERMISSION_LEVEL_RANK,
  PERMISSION_MODULES,
  resolveUserPermissions,
  sanitizePermissionsInput,
} from './src/permissions.ts';
import type {
  AuthState,
  AvailabilityStatus,
  BootstrapPayload,
  DailyTask,
  ItProject,
  ManagerReviewStatus,
  OpsConfigOptions,
  OpsDatabase,
  PermissionLevel,
  PermissionModule,
  ProcessCriticality,
  ProjectHealth,
  ProjectPriority,
  ShiftType,
  Site,
  SiteAccessMode,
  SiteProcess,
  SmtpProviderPreset,
  StoredUserAccount,
  TaskAuditEvent,
  TaskCategory,
  TaskPriority,
  TaskStatus,
  TeamMember,
  TeamRole,
} from './src/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.argv.includes('--prod') || process.env.NODE_ENV === 'production';

const VALID_ROLES = new Set<TeamRole>(['Senior Manager IT', 'DM', 'AM', 'TL', 'Engineer']);
const VALID_CONFIG_GROUPS = new Set<keyof OpsConfigOptions>([
  'taskCategories',
  'shifts',
  'specializations',
  'processTiers',
]);
const VALID_TASK_STATUSES = new Set<TaskStatus>(['Pending', 'In Progress', 'Completed', 'Blocked']);
const VALID_PRIORITIES = new Set<TaskPriority>(['P1 Critical', 'P2 High', 'P3 Normal']);
const VALID_REVIEWS = new Set<ManagerReviewStatus>(['Pending Review', 'Reviewed', 'Escalated']);
const VALID_PROJ_HEALTH = new Set<ProjectHealth>(['On Track', 'At Risk', 'Blocked', 'Completed']);
const VALID_PROJ_PRIORITY = new Set<ProjectPriority>(['Critical', 'High', 'Standard']);
const VALID_AVAILABILITY = new Set<AvailabilityStatus>(['Available', 'On Leave']);
const VALID_PRESETS = new Set<SmtpProviderPreset>([
  'Custom SMTP',
  'Microsoft 365',
  'Gmail App Password',
  'Local Relay',
]);

interface AuthenticatedRequest extends Request {
  currentUser?: StoredUserAccount;
}

function cleanStr(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function isValidDateTime(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val);
}

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
}

function cleanEmailList(val: unknown): string[] {
  const rawList: string[] = Array.isArray(val)
    ? val.map((x) => cleanStr(x, 120))
    : typeof val === 'string'
    ? val.split(/[,;\n]/).map((x) => x.trim().slice(0, 120))
    : [];
  const unique = new Set<string>();
  for (const item of rawList) {
    if (item && isValidEmail(item)) {
      unique.add(item.toLowerCase());
    }
  }
  return Array.from(unique);
}

function cleanStringArray(val: unknown, maxItems = 25, maxLen = 80): string[] {
  const list = Array.isArray(val)
    ? val.map((x) => cleanStr(x, maxLen)).filter(Boolean)
    : typeof val === 'string'
    ? val
        .split(/[,;\n]/)
        .map((x) => x.trim().slice(0, maxLen))
        .filter(Boolean)
    : [];
  return Array.from(new Set(list)).slice(0, maxItems);
}

function getBearerToken(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return undefined;
  return auth.slice(7).trim();
}

function resolveSessionUser(db: OpsDatabase, req: Request): StoredUserAccount | null {
  const token = getBearerToken(req);
  const parsed = verifyUserToken(token);
  if (!parsed) return null;
  const user = db.users.find((u) => u.id === parsed.userId && u.active);
  return user || null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const db = loadDatabase();
  const user = resolveSessionUser(db, req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.currentUser = user;
  next();
}

function requireRoles(...allowed: TeamRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.currentUser || !allowed.includes(req.currentUser.role)) {
      res.status(403).json({ error: 'Insufficient role permissions for this action.' });
      return;
    }
    next();
  };
}

function requirePermission(mod: PermissionModule, minLevel: PermissionLevel) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.currentUser || !hasPermission(req.currentUser, mod, minLevel)) {
      res.status(403).json({
        error: `Permission denied: "${mod}" requires ${minLevel} access or higher.`,
      });
      return;
    }
    next();
  };
}

function canAccessSite(user: StoredUserAccount, siteId: string): boolean {
  if (user.role === 'Senior Manager IT' || user.siteAccessMode === 'ALL') return true;
  return user.assignedSiteIds.includes(siteId);
}

function csvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function makeTaskEvent(
  user: StoredUserAccount,
  action: string,
  note: string
): TaskAuditEvent {
  return {
    id: `ev-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    actorName: user.fullName,
    actorRole: user.role,
    action,
    note,
  };
}

function buildBootstrapPayload(db: OpsDatabase, currentUser: StoredUserAccount): BootstrapPayload {
  const scopedSites =
    currentUser.role === 'Senior Manager IT' || currentUser.siteAccessMode === 'ALL'
      ? db.sites
      : db.sites.filter((s) => currentUser.assignedSiteIds.includes(s.id));
  const allowedSiteSet = new Set(scopedSites.map((s) => s.id));

  const scopedTeam = db.team.filter((m) => allowedSiteSet.has(m.siteId));
  const scopedTasks = db.tasks.filter((t) => allowedSiteSet.has(t.siteId));
  const scopedProjects = db.projects.filter((p) =>
    p.siteIds.some((sid) => allowedSiteSet.has(sid))
  );
  const scopedAuditLogs = db.auditLogs.filter(
    (a) => !a.siteId || allowedSiteSet.has(a.siteId)
  );

  const canViewUsers = hasPermission(currentUser, 'users', 'read');
  const canViewEmail = hasPermission(currentUser, 'email', 'read');
  const canViewTasks = hasPermission(currentUser, 'tasks', 'read');
  const canViewProjects = hasPermission(currentUser, 'projects', 'read');
  const canViewReports = hasPermission(currentUser, 'reports', 'read');

  const maskedEmailSettings = {
    enabled: false,
    providerPreset: 'Custom SMTP' as const,
    smtpHost: '',
    smtpPort: 587,
    smtpSecure: false,
    smtpUser: '',
    hasSmtpPass: false,
    envSmtpActive: false,
    fromName: '',
    fromEmail: '',
    toRecipients: [],
    ccRecipients: [],
    autoDigestEnabled: false,
    scheduleTimes: [],
    includeDays: [],
    sendBlockerAlerts: false,
    includeMissingStandupList: false,
    includeProjectsSummary: false,
    subjectPrefix: '',
  };

  const auth: AuthState = {
    needsSetup: db.users.length === 0,
    isAuthenticated: true,
    currentUser: sanitizeUser(currentUser),
    envPasscodeActive: Boolean(process.env.ADMIN_PASSCODE?.trim()),
  };

  return {
    organizationName: db.organizationName,
    configOptions: db.configOptions,
    sites: scopedSites,
    team: scopedTeam,
    tasks: canViewTasks ? scopedTasks : [],
    projects: canViewProjects ? scopedProjects : [],
    users: canViewUsers ? db.users.map(sanitizeUser) : [],
    emailSettings: canViewEmail ? sanitizeEmailSettings(db.emailSettings) : maskedEmailSettings,
    emailLogs: canViewEmail ? db.emailLogs : [],
    auditLogs: canViewReports ? scopedAuditLogs : [],
    auth,
    network: getNetworkInfo(PORT),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/auth/status', (req, res) => {
    const db = loadDatabase();
    const user = resolveSessionUser(db, req);
    res.json({
      needsSetup: db.users.length === 0,
      isAuthenticated: Boolean(user),
      organizationName: db.organizationName,
      currentUser: user ? sanitizeUser(user) : null,
    });
  });

  app.post('/api/auth/setup', async (req, res) => {
    const fullName = cleanStr(req.body?.fullName, 80);
    const email = cleanStr(req.body?.email, 120).toLowerCase();
    const username = cleanStr(req.body?.username, 50).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const orgName = cleanStr(req.body?.organizationName, 120);

    if (!fullName || !isValidEmail(email) || !username || password.length < 6) {
      res.status(400).json({
        error: 'Full name, valid email, username, and password (min 6 chars) are required.',
      });
      return;
    }

    let createdUser: StoredUserAccount | null = null;
    await mutateDatabase((db) => {
      if (db.users.length > 0) return;
      if (orgName) db.organizationName = orgName;
      const { hash, salt } = hashPassword(password);
      const nowIso = new Date().toISOString();

      const smMember = db.team.find((m) => m.role === 'Senior Manager IT');
      if (smMember) {
        smMember.name = fullName;
      }

      createdUser = {
        id: `usr-${crypto.randomUUID().slice(0, 8)}`,
        username,
        email,
        fullName,
        role: 'Senior Manager IT',
        siteAccessMode: 'ALL',
        assignedSiteIds: db.sites.map((s) => s.id),
        linkedMemberId: smMember?.id || null,
        permissions: getDefaultPermissionsForRole('Senior Manager IT'),
        active: true,
        mustChangePassword: false,
        lastLoginAt: nowIso,
        createdAt: nowIso,
        passwordHash: hash,
        salt,
      };
      db.users.push(createdUser);

      if (!db.emailSettings.toRecipients.includes(email)) {
        db.emailSettings.toRecipients.push(email);
      }

      appendAuditLog(db, {
        actorUserId: createdUser.id,
        actorName: createdUser.fullName,
        actorRole: createdUser.role,
        action: 'ADMIN_INITIALIZED',
        entityType: 'UserAccess',
        entityRef: createdUser.username,
        summary: `Initialized Senior Manager IT account (${createdUser.email}).`,
      });
    });

    if (!createdUser) {
      res.status(409).json({ error: 'Initial admin account already exists. Please sign in.' });
      return;
    }

    const token = createUserToken(
      (createdUser as StoredUserAccount).id,
      (createdUser as StoredUserAccount).role
    );
    res.status(201).json({
      token,
      user: sanitizeUser(createdUser),
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    const identifier = cleanStr(req.body?.identifier, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!identifier || !password) {
      res.status(400).json({ error: 'Username/email and password are required.' });
      return;
    }

    const db = loadDatabase();
    const user = db.users.find(
      (u) => u.username.toLowerCase() === identifier || u.email.toLowerCase() === identifier
    );

    if (!user || !verifyPassword(password, user.passwordHash, user.salt)) {
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }

    if (!user.active) {
      res.status(403).json({ error: 'Your user account is disabled. Contact the Senior Manager IT.' });
      return;
    }

    await mutateDatabase((draft) => {
      const target = draft.users.find((u) => u.id === user.id);
      if (target) target.lastLoginAt = new Date().toISOString();
    });

    const token = createUserToken(user.id, user.role);
    res.json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res) => {
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const user = req.currentUser!;
    if (!verifyPassword(currentPassword, user.passwordHash, user.salt)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    await mutateDatabase((db) => {
      const target = db.users.find((u) => u.id === user.id);
      if (target) {
        target.passwordHash = hash;
        target.salt = salt;
        target.mustChangePassword = false;
      }
      appendAuditLog(db, {
        actorUserId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        action: 'PASSWORD_CHANGED',
        entityType: 'UserAccess',
        entityRef: user.username,
        summary: `${user.fullName} updated their account password.`,
      });
    });

    res.json({ ok: true });
  });

  app.get('/api/bootstrap', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    res.json(buildBootstrapPayload(db, req.currentUser!));
  });

  app.patch(
    '/api/org',
    requireAuth,
    requirePermission('settings', 'manage'),
    async (req: AuthenticatedRequest, res) => {
      const organizationName = cleanStr(req.body?.organizationName, 120);
      if (!organizationName) {
        res.status(400).json({ error: 'Organization name is required.' });
        return;
      }
      await mutateDatabase((db) => {
        db.organizationName = organizationName;
      });
      res.json({ organizationName });
    }
  );

  // User Access Console CRUD
  app.get(
    '/api/users',
    requireAuth,
    requirePermission('users', 'read'),
    (_req, res) => {
      const db = loadDatabase();
      res.json(db.users.map(sanitizeUser));
    }
  );

  app.post(
    '/api/users',
    requireAuth,
    requirePermission('users', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const username = cleanStr(req.body?.username, 50).toLowerCase();
      const email = cleanStr(req.body?.email, 120).toLowerCase();
      const fullName = cleanStr(req.body?.fullName, 80);
      const role = req.body?.role as TeamRole;
      const siteAccessMode: SiteAccessMode =
        req.body?.siteAccessMode === 'ALL' ? 'ALL' : 'SELECTED';
      const assignedSiteIds = Array.isArray(req.body?.assignedSiteIds)
        ? req.body.assignedSiteIds.map((x: unknown) => cleanStr(x, 60)).filter(Boolean)
        : [];
      const linkedMemberId = cleanStr(req.body?.linkedMemberId, 60) || null;
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const mustChangePassword = Boolean(req.body?.mustChangePassword);

      if (!username || !isValidEmail(email) || !fullName || !VALID_ROLES.has(role) || password.length < 6) {
        res.status(400).json({
          error: 'Valid username, email, full name, role, and password (min 6 chars) are required.',
        });
        return;
      }

      if (actor.role !== 'Senior Manager IT' && role === 'Senior Manager IT') {
        res.status(403).json({
          error: 'Only a Senior Manager IT can create another Senior Manager IT account.',
        });
        return;
      }

      if (siteAccessMode === 'SELECTED' && assignedSiteIds.length === 0 && role !== 'Senior Manager IT') {
        res.status(400).json({ error: 'Select at least one site for site-restricted users.' });
        return;
      }

      const permissions = sanitizePermissionsInput(req.body?.permissions, role);
      if (actor.role !== 'Senior Manager IT') {
        const actorPerms = resolveUserPermissions(actor);
        for (const mod of PERMISSION_MODULES) {
          if (PERMISSION_LEVEL_RANK[permissions[mod.key]] > PERMISSION_LEVEL_RANK[actorPerms[mod.key]]) {
            res.status(403).json({
              error: `You cannot grant "${mod.label}" access higher than your own permission level.`,
            });
            return;
          }
        }
      }

      let duplicate = false;
      const { hash, salt } = hashPassword(password);
      const nowIso = new Date().toISOString();
      const newUser: StoredUserAccount = {
        id: `usr-${crypto.randomUUID().slice(0, 8)}`,
        username,
        email,
        fullName,
        role,
        siteAccessMode: role === 'Senior Manager IT' ? 'ALL' : siteAccessMode,
        assignedSiteIds,
        linkedMemberId,
        permissions,
        active: true,
        mustChangePassword,
        lastLoginAt: null,
        createdAt: nowIso,
        passwordHash: hash,
        salt,
      };

      await mutateDatabase((db) => {
        if (
          db.users.some(
            (u) => u.username.toLowerCase() === username || u.email.toLowerCase() === email
          )
        ) {
          duplicate = true;
          return;
        }
        db.users.push(newUser);
        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'USER_CREATED',
          entityType: 'UserAccess',
          entityRef: newUser.username,
          summary: `Provisioned ${newUser.role} account for ${newUser.fullName} (${newUser.email}).`,
        });
      });

      if (duplicate) {
        res.status(409).json({ error: 'A user with this username or email already exists.' });
        return;
      }

      res.status(201).json(sanitizeUser(newUser));
    }
  );

  app.patch(
    '/api/users/:id',
    requireAuth,
    requirePermission('users', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const targetId = cleanStr(req.params.id, 60);
      let updated: StoredUserAccount | null = null;
      let errMsg: string | null = null;
      let errCode = 400;

      await mutateDatabase((db) => {
        const u = db.users.find((x) => x.id === targetId);
        if (!u) return;

        if (actor.role !== 'Senior Manager IT' && u.role === 'Senior Manager IT') {
          errCode = 403;
          errMsg = 'Only a Senior Manager IT can modify a Senior Manager IT account.';
          return;
        }

        if (req.body?.fullName !== undefined) {
          u.fullName = cleanStr(req.body.fullName, 80) || u.fullName;
        }
        if (req.body?.email !== undefined) {
          const nextEmail = cleanStr(req.body.email, 120).toLowerCase();
          if (!isValidEmail(nextEmail)) {
            errMsg = 'Invalid email format.';
            return;
          }
          if (db.users.some((other) => other.id !== targetId && other.email.toLowerCase() === nextEmail)) {
            errMsg = 'Email is already used by another user.';
            return;
          }
          u.email = nextEmail;
        }
        if (req.body?.role !== undefined && VALID_ROLES.has(req.body.role)) {
          if (u.id === actor.id && req.body.role !== u.role) {
            errCode = 403;
            errMsg = 'You cannot change your own role.';
            return;
          }
          if (actor.role !== 'Senior Manager IT' && req.body.role === 'Senior Manager IT') {
            errCode = 403;
            errMsg = 'Only a Senior Manager IT can assign the Senior Manager IT role.';
            return;
          }
          u.role = req.body.role;
        }
        if (req.body?.siteAccessMode !== undefined) {
          u.siteAccessMode = req.body.siteAccessMode === 'ALL' ? 'ALL' : 'SELECTED';
        }
        if (Array.isArray(req.body?.assignedSiteIds)) {
          u.assignedSiteIds = req.body.assignedSiteIds
            .map((x: unknown) => cleanStr(x, 60))
            .filter(Boolean);
        }
        if (req.body?.linkedMemberId !== undefined) {
          u.linkedMemberId = cleanStr(req.body.linkedMemberId, 60) || null;
        }
        if (req.body?.permissions !== undefined) {
          if (u.id === actor.id && actor.role !== 'Senior Manager IT') {
            errCode = 403;
            errMsg = 'You cannot modify your own action permissions.';
            return;
          }
          const nextPerms = sanitizePermissionsInput(req.body.permissions, u.role, u.permissions);
          if (actor.role !== 'Senior Manager IT') {
            const actorPerms = resolveUserPermissions(actor);
            for (const mod of PERMISSION_MODULES) {
              if (PERMISSION_LEVEL_RANK[nextPerms[mod.key]] > PERMISSION_LEVEL_RANK[actorPerms[mod.key]]) {
                errCode = 403;
                errMsg = `You cannot grant "${mod.label}" access higher than your own permission level.`;
                return;
              }
            }
          }
          u.permissions = nextPerms;
        } else {
          u.permissions = resolveUserPermissions(u);
        }
        if (typeof req.body?.active === 'boolean' && req.body.active !== u.active) {
          if (!hasPermission(actor, 'users', 'manage')) {
            errCode = 403;
            errMsg = 'Enable/Disable user status requires "users" manage permission.';
            return;
          }
          if (u.id === actor.id && !req.body.active) {
            errMsg = 'You cannot disable your own active session account.';
            return;
          }
          u.active = req.body.active;
        }
        if (typeof req.body?.newPassword === 'string' && req.body.newPassword.length > 0) {
          if (req.body.newPassword.length < 6) {
            errMsg = 'Password must be at least 6 characters.';
            return;
          }
          const { hash, salt } = hashPassword(req.body.newPassword);
          u.passwordHash = hash;
          u.salt = salt;
          u.mustChangePassword = Boolean(req.body.mustChangePassword);
        }
        updated = { ...u };
        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'USER_UPDATED',
          entityType: 'UserAccess',
          entityRef: u.username,
          summary: `Updated account & permissions for ${u.fullName} (${u.role}, ${u.active ? 'Active' : 'Disabled'}).`,
        });
      });

      if (errMsg) {
        res.status(errCode).json({ error: errMsg });
        return;
      }
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      res.json(sanitizeUser(updated));
    }
  );

  app.delete(
    '/api/users/:id',
    requireAuth,
    requirePermission('users', 'manage'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const targetId = cleanStr(req.params.id, 60);
      if (targetId === actor.id) {
        res.status(400).json({ error: 'You cannot delete your own active account.' });
        return;
      }
      let errMsg: string | null = null;
      await mutateDatabase((db) => {
        const removed = db.users.find((u) => u.id === targetId);
        if (removed && removed.role === 'Senior Manager IT' && actor.role !== 'Senior Manager IT') {
          errMsg = 'Only a Senior Manager IT can remove a Senior Manager IT account.';
          return;
        }
        db.users = db.users.filter((u) => u.id !== targetId);
        if (removed) {
          appendAuditLog(db, {
            actorUserId: actor.id,
            actorName: actor.fullName,
            actorRole: actor.role,
            action: 'USER_DELETED',
            entityType: 'UserAccess',
            entityRef: removed.username,
            summary: `Removed user account ${removed.fullName} (@${removed.username}).`,
          });
        }
      });
      if (errMsg) {
        res.status(403).json({ error: errMsg });
        return;
      }
      res.json({ ok: true });
    }
  );

  // Email Setup & Auto-Scheduler APIs
  app.get(
    '/api/email/settings',
    requireAuth,
    requirePermission('email', 'read'),
    (_req, res) => {
      const db = loadDatabase();
      res.json({
        settings: sanitizeEmailSettings(db.emailSettings),
        logs: db.emailLogs,
      });
    }
  );

  app.put(
    '/api/email/settings',
    requireAuth,
    requirePermission('email', 'manage'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const preset = VALID_PRESETS.has(req.body?.providerPreset)
        ? (req.body.providerPreset as SmtpProviderPreset)
        : 'Custom SMTP';
      const smtpHost = cleanStr(req.body?.smtpHost, 160);
      const smtpPort = Math.max(1, Math.min(65535, Number(req.body?.smtpPort) || 587));
      const smtpSecure = Boolean(req.body?.smtpSecure);
      const smtpUser = cleanStr(req.body?.smtpUser, 160);
      const newPass = typeof req.body?.smtpPass === 'string' ? req.body.smtpPass : '';
      const fromName = cleanStr(req.body?.fromName, 100) || 'OpsLedger IT Dispatch';
      const fromEmail = cleanStr(req.body?.fromEmail, 160);
      const toRecipients = cleanEmailList(req.body?.toRecipients);
      const ccRecipients = cleanEmailList(req.body?.ccRecipients);
      const scheduleTimes = Array.isArray(req.body?.scheduleTimes)
        ? req.body.scheduleTimes
            .map((t: unknown) => cleanStr(t, 5))
            .filter((t: string) => /^\d{2}:\d{2}$/.test(t))
            .slice(0, 6)
        : [];
      const includeDays = Array.isArray(req.body?.includeDays)
        ? req.body.includeDays
            .map((d: unknown) => Number(d))
            .filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6)
        : [1, 2, 3, 4, 5, 6];

      let savedPublic = sanitizeEmailSettings(loadDatabase().emailSettings);
      await mutateDatabase((db) => {
        const s = db.emailSettings;
        s.enabled = Boolean(req.body?.enabled);
        s.providerPreset = preset;
        s.smtpHost = smtpHost;
        s.smtpPort = smtpPort;
        s.smtpSecure = smtpSecure;
        s.smtpUser = smtpUser;
        if (newPass.trim().length > 0) {
          s.smtpPassEncrypted = encryptSecret(newPass);
        } else if (req.body?.clearSmtpPass === true) {
          s.smtpPassEncrypted = null;
        }
        s.fromName = fromName;
        s.fromEmail = fromEmail;
        s.toRecipients = toRecipients;
        s.ccRecipients = ccRecipients;
        s.autoDigestEnabled = Boolean(req.body?.autoDigestEnabled);
        s.scheduleTimes = scheduleTimes;
        s.includeDays = includeDays;
        s.sendBlockerAlerts = Boolean(req.body?.sendBlockerAlerts);
        s.includeMissingStandupList = Boolean(req.body?.includeMissingStandupList);
        s.includeProjectsSummary = Boolean(req.body?.includeProjectsSummary);
        s.subjectPrefix = cleanStr(req.body?.subjectPrefix, 40) || '[BPO IT Ops]';
        savedPublic = sanitizeEmailSettings(s);

        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'EMAIL_CONFIG_UPDATED',
          entityType: 'Email',
          entityRef: s.smtpHost || 'SMTP',
          summary: `Updated SMTP & Auto-Digest (${s.autoDigestEnabled ? `Auto at ${s.scheduleTimes.join(', ')}` : 'Manual only'}).`,
        });
      });

      res.json({ settings: savedPublic });
    }
  );

  app.post(
    '/api/email/verify',
    requireAuth,
    requirePermission('email', 'write'),
    async (_req, res) => {
      try {
        const result = await verifySmtpConnection();
        res.json(result);
      } catch (err) {
        res.status(400).json({
          ok: false,
          message: err instanceof Error ? err.message : 'SMTP verification failed.',
        });
      }
    }
  );

  app.post(
    '/api/email/test',
    requireAuth,
    requirePermission('email', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const toEmail = cleanStr(req.body?.toEmail, 120).toLowerCase();
      if (!isValidEmail(toEmail)) {
        res.status(400).json({ error: 'Valid test recipient email is required.' });
        return;
      }
      try {
        const db = loadDatabase();
        const log = await sendMailNow({
          trigger: 'Test',
          triggeredBy: `${req.currentUser!.fullName} (${req.currentUser!.role})`,
          toOverride: [toEmail],
          subject: `${db.emailSettings.subjectPrefix || '[BPO IT Ops]'} SMTP Test Verification`,
          text: `SMTP delivery test from ${db.organizationName} (OpsLedger IT) succeeded at ${new Date().toLocaleString()}.`,
          html: `<div style="font-family:Arial,sans-serif;color:#0f172a;"><h3>SMTP Test Successful</h3><p>Your local OpsLedger IT server for <strong>${db.organizationName}</strong> is ready to send automated daily digests and blocker alerts.</p></div>`,
        });
        res.json({ ok: true, log });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Test email delivery failed.',
        });
      }
    }
  );

  app.get(
    '/api/email/preview',
    requireAuth,
    requirePermission('email', 'read'),
    (req, res) => {
      const date = cleanStr(req.query.date, 10);
      const db = loadDatabase();
      const digest = buildDigestEmailContent(db, isValidDate(date) ? date : undefined);
      res.json(digest);
    }
  );

  app.post(
    '/api/email/send-digest',
    requireAuth,
    requirePermission('email', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const date = cleanStr(req.body?.date, 10);
      try {
        const db = loadDatabase();
        const digest = buildDigestEmailContent(db, isValidDate(date) ? date : undefined);
        const log = await sendMailNow({
          trigger: 'Manual',
          triggeredBy: `${req.currentUser!.fullName} (${req.currentUser!.role})`,
          subject: digest.subject,
          text: digest.text,
          html: digest.html,
        });
        res.json({ ok: true, log });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Failed to send digest email.',
        });
      }
    }
  );

  // Sites & Buildings CRUD
  app.post(
    '/api/sites',
    requireAuth,
    requirePermission('sites', 'manage'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const code = cleanStr(req.body?.code, 20).toUpperCase();
      const name = cleanStr(req.body?.name, 100);
      const city = cleanStr(req.body?.city, 60);
      const buildings = cleanStringArray(req.body?.buildings);
      const floors = cleanStr(req.body?.floors, 80) || `${buildings.length || 1} Building(s)`;
      const totalSeats = Math.max(1, Math.min(10000, Number(req.body?.totalSeats) || 100));
      const shiftWindow = cleanStr(req.body?.shiftWindow, 60) || '24x7 (3 Shifts)';
      const primaryLeadId = cleanStr(req.body?.primaryLeadId, 60);
      const ispSummary = cleanStr(req.body?.ispSummary, 160) || 'Dual ISP';
      const dialerPlatform = cleanStr(req.body?.dialerPlatform, 100) || 'Cloud Dialer';
      const siteHealthNote = cleanStr(req.body?.siteHealthNote, 300);

      if (!code || !name || !city) {
        res.status(400).json({ error: 'Site code, name, and city are required.' });
        return;
      }

      const site: Site = {
        id: `site-${crypto.randomUUID().slice(0, 8)}`,
        code,
        name,
        city,
        buildings: buildings.length > 0 ? buildings : ['Building 1'],
        floors,
        totalSeats,
        shiftWindow,
        primaryLeadId,
        ispSummary,
        dialerPlatform,
        siteHealthNote,
        processes: [],
      };

      await mutateDatabase((db) => {
        db.sites.push(site);
        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'SITE_CREATED',
          entityType: 'Site',
          entityRef: site.code,
          siteId: site.id,
          summary: `Added site ${site.code} (${site.name}) with ${site.buildings.length} building(s).`,
        });
      });
      res.status(201).json(site);
    }
  );

  app.patch(
    '/api/sites/:id',
    requireAuth,
    requirePermission('sites', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const siteId = cleanStr(req.params.id, 60);
      if (!canAccessSite(actor, siteId)) {
        res.status(403).json({ error: 'You do not have access to this site.' });
        return;
      }

      let updated: Site | null = null;
      await mutateDatabase((db) => {
        const target = db.sites.find((s) => s.id === siteId);
        if (!target) return;
        if (req.body?.code !== undefined) target.code = cleanStr(req.body.code, 20).toUpperCase() || target.code;
        if (req.body?.name !== undefined) target.name = cleanStr(req.body.name, 100) || target.name;
        if (req.body?.city !== undefined) target.city = cleanStr(req.body.city, 60) || target.city;
        if (req.body?.buildings !== undefined) {
          const parsedB = cleanStringArray(req.body.buildings);
          if (parsedB.length > 0) target.buildings = parsedB;
        }
        if (req.body?.floors !== undefined) target.floors = cleanStr(req.body.floors, 80);
        if (req.body?.totalSeats !== undefined) {
          target.totalSeats = Math.max(1, Math.min(10000, Number(req.body.totalSeats) || target.totalSeats));
        }
        if (req.body?.shiftWindow !== undefined) target.shiftWindow = cleanStr(req.body.shiftWindow, 60);
        if (req.body?.primaryLeadId !== undefined) target.primaryLeadId = cleanStr(req.body.primaryLeadId, 60);
        if (req.body?.ispSummary !== undefined) target.ispSummary = cleanStr(req.body.ispSummary, 160);
        if (req.body?.dialerPlatform !== undefined) target.dialerPlatform = cleanStr(req.body.dialerPlatform, 100);
        if (req.body?.siteHealthNote !== undefined) target.siteHealthNote = cleanStr(req.body.siteHealthNote, 300);
        updated = { ...target };

        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'SITE_UPDATED',
          entityType: 'Site',
          entityRef: target.code,
          siteId: target.id,
          summary: `Updated site ${target.code} (${target.buildings.length} buildings, ${target.totalSeats} seats).`,
        });
      });

      if (!updated) {
        res.status(404).json({ error: 'Site not found.' });
        return;
      }
      res.json(updated);
    }
  );

  app.delete(
    '/api/sites/:id',
    requireAuth,
    requirePermission('sites', 'manage'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const siteId = cleanStr(req.params.id, 60);
      if (!canAccessSite(actor, siteId)) {
        res.status(403).json({ error: 'You do not have access to this site.' });
        return;
      }
      let errorMsg: string | null = null;
      await mutateDatabase((db) => {
        if (db.sites.length <= 1) {
          errorMsg = 'At least one BPO site must remain configured.';
          return;
        }
        const inUseByTeam = db.team.some((m) => m.siteId === siteId && m.active);
        if (inUseByTeam) {
          errorMsg = 'Reassign active team members from this site before removing it.';
          return;
        }
        const removed = db.sites.find((s) => s.id === siteId);
        db.sites = db.sites.filter((s) => s.id !== siteId);
        if (removed) {
          appendAuditLog(db, {
            actorUserId: actor.id,
            actorName: actor.fullName,
            actorRole: actor.role,
            action: 'SITE_DELETED',
            entityType: 'Site',
            entityRef: removed.code,
            summary: `Removed site ${removed.code} (${removed.name}).`,
          });
        }
      });
      if (errorMsg) {
        res.status(400).json({ error: errorMsg });
        return;
      }
      res.json({ ok: true });
    }
  );

  // Buildings Add / Remove per Site
  app.post(
    '/api/sites/:id/buildings',
    requireAuth,
    requirePermission('sites', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const siteId = cleanStr(req.params.id, 60);
      if (!canAccessSite(actor, siteId)) {
        res.status(403).json({ error: 'Access denied to this site.' });
        return;
      }
      const buildingName = cleanStr(req.body?.name, 80);
      if (!buildingName) {
        res.status(400).json({ error: 'Building / tower name is required.' });
        return;
      }

      let updatedSite: Site | null = null;
      let errMsg = '';
      await mutateDatabase((db) => {
        const site = db.sites.find((s) => s.id === siteId);
        if (!site) {
          errMsg = 'Site not found.';
          return;
        }
        if (site.buildings.some((b) => b.toLowerCase() === buildingName.toLowerCase())) {
          errMsg = `Building "${buildingName}" already exists at ${site.code}.`;
          return;
        }
        site.buildings.push(buildingName);
        updatedSite = { ...site };
        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'BUILDING_ADDED',
          entityType: 'Site',
          entityRef: site.code,
          siteId: site.id,
          summary: `Added building "${buildingName}" to ${site.code}.`,
        });
      });

      if (errMsg) {
        res.status(updatedSite ? 400 : 404).json({ error: errMsg });
        return;
      }
      res.status(201).json(updatedSite);
    }
  );

  app.delete(
    '/api/sites/:id/buildings/:name',
    requireAuth,
    requirePermission('sites', 'manage'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const siteId = cleanStr(req.params.id, 60);
      const buildingName = cleanStr(req.params.name, 80);
      if (!canAccessSite(actor, siteId)) {
        res.status(403).json({ error: 'Access denied to this site.' });
        return;
      }

      let updatedSite: Site | null = null;
      let errMsg = '';
      await mutateDatabase((db) => {
        const site = db.sites.find((s) => s.id === siteId);
        if (!site) {
          errMsg = 'Site not found.';
          return;
        }
        if (site.buildings.length <= 1) {
          errMsg = 'Each site must retain at least one building.';
          return;
        }
        const before = site.buildings.length;
        site.buildings = site.buildings.filter((b) => b !== buildingName);
        if (site.buildings.length === before) {
          errMsg = 'Building not found.';
          return;
        }
        updatedSite = { ...site };
        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'BUILDING_REMOVED',
          entityType: 'Site',
          entityRef: site.code,
          siteId: site.id,
          summary: `Removed building "${buildingName}" from ${site.code}.`,
        });
      });

      if (errMsg) {
        res.status(400).json({ error: errMsg });
        return;
      }
      res.json(updatedSite);
    }
  );

  // Master Dropdown Options Add / Remove (Task Categories, Shifts, Specializations, Process Tiers)
  app.post(
    '/api/config-options',
    requireAuth,
    requirePermission('settings', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const group = req.body?.group as keyof OpsConfigOptions;
      const value = cleanStr(req.body?.value, 60);

      if (!VALID_CONFIG_GROUPS.has(group) || !value) {
        res.status(400).json({ error: 'Valid option category group and non-empty label are required.' });
        return;
      }

      let errMsg = '';
      let updated: OpsConfigOptions | null = null;
      await mutateDatabase((db) => {
        const list = db.configOptions[group];
        if (list.some((item) => item.toLowerCase() === value.toLowerCase())) {
          errMsg = `"${value}" already exists in ${group}.`;
          return;
        }
        if (list.length >= 30) {
          errMsg = 'Maximum of 30 options reached for this list.';
          return;
        }
        list.push(value);
        updated = { ...db.configOptions };
        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'CONFIG_OPTION_ADDED',
          entityType: 'Config',
          entityRef: group,
          summary: `Added option "${value}" to ${group}.`,
        });
      });

      if (errMsg) {
        res.status(400).json({ error: errMsg });
        return;
      }
      res.status(201).json(updated);
    }
  );

  app.delete(
    '/api/config-options/:group/:value',
    requireAuth,
    requirePermission('settings', 'manage'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const group = req.params.group as keyof OpsConfigOptions;
      const value = cleanStr(req.params.value, 60);

      if (!VALID_CONFIG_GROUPS.has(group) || !value) {
        res.status(400).json({ error: 'Invalid option group or value.' });
        return;
      }

      let errMsg = '';
      let updated: OpsConfigOptions | null = null;
      await mutateDatabase((db) => {
        const list = db.configOptions[group];
        if (list.length <= 1) {
          errMsg = 'At least one option must remain in this list.';
          return;
        }
        const nextList = list.filter((item) => item !== value);
        if (nextList.length === list.length) {
          errMsg = 'Option not found.';
          return;
        }
        db.configOptions[group] = nextList;
        updated = { ...db.configOptions };
        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'CONFIG_OPTION_REMOVED',
          entityType: 'Config',
          entityRef: group,
          summary: `Removed option "${value}" from ${group}.`,
        });
      });

      if (errMsg) {
        res.status(400).json({ error: errMsg });
        return;
      }
      res.json(updated);
    }
  );

  // Site Processes CRUD (add multiple processes per site/building)
  app.post(
    '/api/sites/:id/processes',
    requireAuth,
    requirePermission('processes', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const siteId = cleanStr(req.params.id, 60);
      if (!canAccessSite(actor, siteId)) {
        res.status(403).json({ error: 'Access denied to this site.' });
        return;
      }

      const dbSnap = loadDatabase();
      const name = cleanStr(req.body?.name, 100);
      const clientCode = cleanStr(req.body?.clientCode, 20).toUpperCase() || 'PROC';
      const building = cleanStr(req.body?.building, 80) || 'Main Building';
      const seats = Math.max(1, Math.min(5000, Number(req.body?.seats) || 50));
      const shiftWindow = cleanStr(req.body?.shiftWindow, 60) || '24x7 (3 Shifts)';
      const rawCrit = cleanStr(req.body?.criticality, 40);
      const criticality: ProcessCriticality = dbSnap.configOptions.processTiers.includes(rawCrit)
        ? rawCrit
        : dbSnap.configOptions.processTiers[0] || 'Tier 1';
      const leadMemberId = cleanStr(req.body?.leadMemberId, 60);

      if (!name) {
        res.status(400).json({ error: 'Process name is required.' });
        return;
      }

      let createdProc: SiteProcess | null = null;
      await mutateDatabase((db) => {
        const site = db.sites.find((s) => s.id === siteId);
        if (!site) return;
        if (building && !site.buildings.includes(building)) {
          site.buildings.push(building);
        }
        createdProc = {
          id: `proc-${crypto.randomUUID().slice(0, 8)}`,
          name,
          clientCode,
          building,
          seats,
          shiftWindow,
          criticality,
          leadMemberId,
        };
        site.processes.push(createdProc);

        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'PROCESS_ADDED',
          entityType: 'Process',
          entityRef: `${site.code}/${clientCode}`,
          siteId: site.id,
          summary: `Added process "${name}" (${seats} seats, ${building}) to ${site.code}.`,
        });
      });

      if (!createdProc) {
        res.status(404).json({ error: 'Site not found.' });
        return;
      }
      res.status(201).json(createdProc);
    }
  );

  app.patch(
    '/api/sites/:id/processes/:procId',
    requireAuth,
    requirePermission('processes', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const siteId = cleanStr(req.params.id, 60);
      const procId = cleanStr(req.params.procId, 60);
      if (!canAccessSite(actor, siteId)) {
        res.status(403).json({ error: 'Access denied to this site.' });
        return;
      }

      let updated: SiteProcess | null = null;
      await mutateDatabase((db) => {
        const site = db.sites.find((s) => s.id === siteId);
        if (!site) return;
        const proc = site.processes.find((p) => p.id === procId);
        if (!proc) return;
        if (req.body?.name !== undefined) proc.name = cleanStr(req.body.name, 100) || proc.name;
        if (req.body?.clientCode !== undefined) proc.clientCode = cleanStr(req.body.clientCode, 20).toUpperCase() || proc.clientCode;
        if (req.body?.building !== undefined) {
          const b = cleanStr(req.body.building, 80);
          if (b) {
            proc.building = b;
            if (!site.buildings.includes(b)) site.buildings.push(b);
          }
        }
        if (req.body?.seats !== undefined) proc.seats = Math.max(1, Math.min(5000, Number(req.body.seats) || proc.seats));
        if (req.body?.shiftWindow !== undefined) proc.shiftWindow = cleanStr(req.body.shiftWindow, 60);
        if (req.body?.criticality !== undefined) {
          const nextCrit = cleanStr(req.body.criticality, 40);
          if (db.configOptions.processTiers.includes(nextCrit)) {
            proc.criticality = nextCrit;
          }
        }
        if (req.body?.leadMemberId !== undefined) proc.leadMemberId = cleanStr(req.body.leadMemberId, 60);
        updated = { ...proc };

        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'PROCESS_UPDATED',
          entityType: 'Process',
          entityRef: `${site.code}/${proc.clientCode}`,
          siteId: site.id,
          summary: `Updated process "${proc.name}" (${proc.building}, ${proc.seats} seats).`,
        });
      });

      if (!updated) {
        res.status(404).json({ error: 'Process not found.' });
        return;
      }
      res.json(updated);
    }
  );

  app.delete(
    '/api/sites/:id/processes/:procId',
    requireAuth,
    requirePermission('processes', 'manage'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const siteId = cleanStr(req.params.id, 60);
      const procId = cleanStr(req.params.procId, 60);
      if (!canAccessSite(actor, siteId)) {
        res.status(403).json({ error: 'Access denied to this site.' });
        return;
      }
      await mutateDatabase((db) => {
        const site = db.sites.find((s) => s.id === siteId);
        if (!site) return;
        const removed = site.processes.find((p) => p.id === procId);
        site.processes = site.processes.filter((p) => p.id !== procId);
        if (removed) {
          appendAuditLog(db, {
            actorUserId: actor.id,
            actorName: actor.fullName,
            actorRole: actor.role,
            action: 'PROCESS_DELETED',
            entityType: 'Process',
            entityRef: `${site.code}/${removed.clientCode}`,
            siteId: site.id,
            summary: `Removed process "${removed.name}" from ${site.code}.`,
          });
        }
      });
      res.json({ ok: true });
    }
  );

  // Team Roster & Leave Management
  app.post(
    '/api/team',
    requireAuth,
    requirePermission('roster', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const dbCheck = loadDatabase();
      const empCode = cleanStr(req.body?.empCode, 30) || `IT-${Math.floor(2100 + Math.random() * 800)}`;
      const name = cleanStr(req.body?.name, 80);
      const role = req.body?.role as TeamRole;
      const reportsToId = cleanStr(req.body?.reportsToId, 60) || null;
      const siteId = cleanStr(req.body?.siteId, 60);
      const rawShift = cleanStr(req.body?.shift, 40);
      const shift: ShiftType = dbCheck.configOptions.shifts.includes(rawShift)
        ? rawShift
        : dbCheck.configOptions.shifts[0] || 'Morning';
      const specialization = cleanStr(req.body?.specialization, 100) || 'Desktop & Shift Support';
      const contactExt = cleanStr(req.body?.contactExt, 40) || 'ext. 4199';
      const availabilityStatus: AvailabilityStatus = VALID_AVAILABILITY.has(req.body?.availabilityStatus)
        ? req.body.availabilityStatus
        : 'Available';
      const leaveFrom = cleanStr(req.body?.leaveFrom, 10) || null;
      const leaveTo = cleanStr(req.body?.leaveTo, 10) || null;
      const leaveReason = cleanStr(req.body?.leaveReason, 200);
      const backupMemberId = cleanStr(req.body?.backupMemberId, 60) || null;

      if (!name || !VALID_ROLES.has(role) || !siteId) {
        res.status(400).json({ error: 'Valid name, role, and site are required.' });
        return;
      }

      if (!canAccessSite(actor, siteId)) {
        res.status(403).json({ error: 'Cannot add members to an unassigned site.' });
        return;
      }

      const member: TeamMember = {
        id: `tm-${crypto.randomUUID().slice(0, 8)}`,
        empCode,
        name,
        role,
        reportsToId,
        siteId,
        shift,
        specialization,
        contactExt,
        active: true,
        availabilityStatus,
        leaveFrom,
        leaveTo,
        leaveReason,
        backupMemberId,
      };

      await mutateDatabase((db) => {
        db.team.push(member);
        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'ROSTER_MEMBER_ADDED',
          entityType: 'TeamRoster',
          entityRef: member.empCode,
          siteId: member.siteId,
          summary: `Added ${member.name} (${member.role}) to roster at ${member.siteId}.`,
        });
      });
      res.status(201).json(member);
    }
  );

  app.patch(
    '/api/team/:id',
    requireAuth,
    requirePermission('roster', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const memberId = cleanStr(req.params.id, 60);
      const dbCheck = loadDatabase();
      const targetCheck = dbCheck.team.find((x) => x.id === memberId);
      if (targetCheck && !canAccessSite(actor, targetCheck.siteId)) {
        res.status(403).json({ error: 'Access denied to this site roster.' });
        return;
      }
      let updated: TeamMember | null = null;
      let affectedOpenTasks = 0;

      await mutateDatabase((db) => {
        const m = db.team.find((x) => x.id === memberId);
        if (!m) return;
        const prevAvailability = m.availabilityStatus;

        if (req.body?.empCode !== undefined) m.empCode = cleanStr(req.body.empCode, 30) || m.empCode;
        if (req.body?.name !== undefined) m.name = cleanStr(req.body.name, 80) || m.name;
        if (req.body?.role !== undefined && VALID_ROLES.has(req.body.role)) m.role = req.body.role;
        if (req.body?.reportsToId !== undefined) m.reportsToId = cleanStr(req.body.reportsToId, 60) || null;
        if (req.body?.siteId !== undefined) {
          const nextSite = cleanStr(req.body.siteId, 60);
          if (nextSite && canAccessSite(actor, nextSite)) m.siteId = nextSite;
        }
        if (req.body?.shift !== undefined) {
          const nextShift = cleanStr(req.body.shift, 40);
          if (db.configOptions.shifts.includes(nextShift)) m.shift = nextShift;
        }
        if (req.body?.specialization !== undefined) m.specialization = cleanStr(req.body.specialization, 100);
        if (req.body?.contactExt !== undefined) m.contactExt = cleanStr(req.body.contactExt, 40);
        if (typeof req.body?.active === 'boolean') m.active = req.body.active;

        if (req.body?.availabilityStatus !== undefined && VALID_AVAILABILITY.has(req.body.availabilityStatus)) {
          m.availabilityStatus = req.body.availabilityStatus;
        }
        if (req.body?.leaveFrom !== undefined) {
          m.leaveFrom = req.body.leaveFrom ? cleanStr(req.body.leaveFrom, 10) : null;
        }
        if (req.body?.leaveTo !== undefined) {
          m.leaveTo = req.body.leaveTo ? cleanStr(req.body.leaveTo, 10) : null;
        }
        if (req.body?.leaveReason !== undefined) {
          m.leaveReason = cleanStr(req.body.leaveReason, 200);
        }
        if (req.body?.backupMemberId !== undefined) {
          m.backupMemberId = cleanStr(req.body.backupMemberId, 60) || null;
        }

        if (m.availabilityStatus === 'Available') {
          m.leaveFrom = null;
          m.leaveTo = null;
          m.leaveReason = '';
        }

        affectedOpenTasks = db.tasks.filter(
          (t) => t.assigneeId === m.id && t.status !== 'Completed'
        ).length;

        if (prevAvailability !== m.availabilityStatus) {
          appendAuditLog(db, {
            actorUserId: actor.id,
            actorName: actor.fullName,
            actorRole: actor.role,
            action: 'ROSTER_LEAVE_UPDATED',
            entityType: 'TeamRoster',
            entityRef: m.empCode,
            siteId: m.siteId,
            summary:
              m.availabilityStatus === 'On Leave'
                ? `Marked ${m.name} On Leave (${m.leaveFrom || 'today'} to ${m.leaveTo || 'TBD'}, ${m.leaveReason || 'Leave'}). ${affectedOpenTasks} open task(s) need handover.`
                : `Marked ${m.name} Available on shift.`,
          });
        } else {
          appendAuditLog(db, {
            actorUserId: actor.id,
            actorName: actor.fullName,
            actorRole: actor.role,
            action: 'ROSTER_MEMBER_UPDATED',
            entityType: 'TeamRoster',
            entityRef: m.empCode,
            siteId: m.siteId,
            summary: `Updated roster profile for ${m.name} (${m.role}, ${m.shift} Shift).`,
          });
        }

        updated = { ...m };
      });

      if (!updated) {
        res.status(404).json({ error: 'Team member not found.' });
        return;
      }
      res.json({ member: updated, affectedOpenTasks });
    }
  );

  app.delete(
    '/api/team/:id',
    requireAuth,
    requirePermission('roster', 'manage'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const memberId = cleanStr(req.params.id, 60);
      const dbCheck = loadDatabase();
      const targetCheck = dbCheck.team.find((x) => x.id === memberId);
      if (targetCheck && !canAccessSite(actor, targetCheck.siteId)) {
        res.status(403).json({ error: 'Access denied to this site roster.' });
        return;
      }
      await mutateDatabase((db) => {
        const removed = db.team.find((x) => x.id === memberId);
        db.team = db.team.filter((x) => x.id !== memberId);
        if (removed) {
          appendAuditLog(db, {
            actorUserId: actor.id,
            actorName: actor.fullName,
            actorRole: actor.role,
            action: 'ROSTER_MEMBER_REMOVED',
            entityType: 'TeamRoster',
            entityRef: removed.empCode,
            siteId: removed.siteId,
            summary: `Removed ${removed.name} (${removed.role}) from active roster.`,
          });
        }
      });
      res.json({ ok: true });
    }
  );

  // Daily Tasks CRUD with On-Leave assignment guard + Reassignment + Immutable History
  app.post(
    '/api/tasks',
    requireAuth,
    requirePermission('tasks', 'write'),
    async (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const dbCheck = loadDatabase();
    const date = cleanStr(req.body?.date, 10);
    const etaRaw = cleanStr(req.body?.etaAt, 20);
    const etaAt = isValidDateTime(etaRaw) ? etaRaw : `${date}T19:00`;
    const siteId = cleanStr(req.body?.siteId, 60);
    const building = cleanStr(req.body?.building, 80);
    const processId = cleanStr(req.body?.processId, 60) || null;
    const shift = cleanStr(req.body?.shift, 40) as ShiftType;
    const category = cleanStr(req.body?.category, 60) as TaskCategory;
    const priority = (VALID_PRIORITIES.has(req.body?.priority) ? req.body.priority : 'P2 High') as TaskPriority;
    const title = cleanStr(req.body?.title, 200);
    const details = cleanStr(req.body?.details, 2000);
    const assigneeId = cleanStr(req.body?.assigneeId, 60) || user.linkedMemberId || '';
    const submittedById = user.linkedMemberId || assigneeId || user.id;
    const status = (VALID_TASK_STATUSES.has(req.body?.status) ? req.body.status : 'In Progress') as TaskStatus;
    const hoursSpent = Math.max(0, Math.min(24, Number(req.body?.hoursSpent) || 0));
    const blockerNote = cleanStr(req.body?.blockerNote, 600);
    const handoverNote = cleanStr(req.body?.handoverNote, 600);
    const ticketRef = cleanStr(req.body?.ticketRef, 40) || `OPS-${Math.floor(1000 + Math.random() * 8999)}`;

    if (
      !isValidDate(date) ||
      !siteId ||
      !dbCheck.configOptions.shifts.includes(shift) ||
      !dbCheck.configOptions.taskCategories.includes(category) ||
      !title ||
      !assigneeId
    ) {
      res.status(400).json({ error: 'Valid date, site, shift, category, assignee, and task summary are required.' });
      return;
    }

    if (!canAccessSite(user, siteId)) {
      res.status(403).json({ error: 'You cannot log tasks for a site outside your access scope.' });
      return;
    }

    const assigneeMember = dbCheck.team.find((m) => m.id === assigneeId);
    if (!assigneeMember) {
      res.status(400).json({ error: 'Selected assignee does not exist in team roster.' });
      return;
    }
    if (assigneeMember.availabilityStatus === 'On Leave' && status !== 'Completed') {
      res.status(400).json({
        error: `${assigneeMember.name} is currently On Leave (${assigneeMember.leaveFrom || 'today'} to ${assigneeMember.leaveTo || 'TBD'}). Assign this task to an Available engineer or backup.`,
      });
      return;
    }

    const siteObj = dbCheck.sites.find((s) => s.id === siteId);
    const procObj = processId ? siteObj?.processes.find((p) => p.id === processId) : null;
    const processName = procObj?.name || cleanStr(req.body?.processName, 100);
    const resolvedBuilding = building || procObj?.building || siteObj?.buildings[0] || '';

    const nowIso = new Date().toISOString();
    const task: DailyTask = {
      id: `task-${crypto.randomUUID().slice(0, 8)}`,
      ticketRef,
      date,
      etaAt,
      siteId,
      building: resolvedBuilding,
      processId: procObj?.id || null,
      processName,
      shift,
      category,
      priority,
      title,
      details,
      assigneeId,
      submittedById,
      status,
      hoursSpent,
      blockerNote,
      handoverNote,
      managerReview: 'Pending Review',
      managerComment: '',
      history: [
        makeTaskEvent(
          user,
          'Created Task',
          `Assigned to ${assigneeMember.name} (${status}, ETA ${etaAt.replace('T', ' ')}).`
        ),
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await mutateDatabase((db) => {
      db.tasks.unshift(task);
      appendAuditLog(db, {
        actorUserId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        action: 'TASK_CREATED',
        entityType: 'Task',
        entityRef: task.ticketRef,
        siteId: task.siteId,
        summary: `Logged ${task.ticketRef} "${task.title}" assigned to ${assigneeMember.name} (${task.status}, ETA ${task.etaAt.replace('T', ' ')}).`,
      });
    });

    void sendBlockerAlertIfEnabled(task, `${user.fullName} (${user.role})`);
    res.status(201).json(task);
  });

  app.patch(
    '/api/tasks/:id',
    requireAuth,
    requirePermission('tasks', 'write'),
    async (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const taskId = cleanStr(req.params.id, 60);
    const dbCheck = loadDatabase();
    const existing = dbCheck.tasks.find((x) => x.id === taskId);
    if (!existing) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    if (!canAccessSite(user, existing.siteId)) {
      res.status(403).json({ error: 'You do not have access to this site task.' });
      return;
    }

    const isManagerSignOffEdit =
      (req.body?.managerReview !== undefined && req.body.managerReview !== existing.managerReview) ||
      (req.body?.managerComment !== undefined && req.body.managerComment !== existing.managerComment);
    if (isManagerSignOffEdit && !hasPermission(user, 'tasks', 'manage')) {
      res.status(403).json({ error: 'Updating manager review or escalation requires "tasks" manage permission.' });
      return;
    }

    if (req.body?.assigneeId !== undefined && req.body.assigneeId !== existing.assigneeId) {
      const nextMember = dbCheck.team.find((m) => m.id === req.body.assigneeId);
      const nextStatus = VALID_TASK_STATUSES.has(req.body?.status) ? req.body.status : existing.status;
      if (nextMember?.availabilityStatus === 'On Leave' && nextStatus !== 'Completed') {
        res.status(400).json({
          error: `${nextMember.name} is currently On Leave. Please select an Available team member.`,
        });
        return;
      }
    }

    let updated: DailyTask | null = null;
    let becameCriticalOrBlocked = false;

    await mutateDatabase((db) => {
      const t = db.tasks.find((x) => x.id === taskId);
      if (!t) return;
      const prevStatus = t.status;
      const prevPriority = t.priority;
      const prevReview = t.managerReview;
      const prevAssignee = t.assigneeId;

      if (req.body?.ticketRef !== undefined) t.ticketRef = cleanStr(req.body.ticketRef, 40) || t.ticketRef;
      if (req.body?.date !== undefined && isValidDate(cleanStr(req.body.date, 10))) t.date = cleanStr(req.body.date, 10);
      if (req.body?.etaAt !== undefined && isValidDateTime(cleanStr(req.body.etaAt, 20))) {
        t.etaAt = cleanStr(req.body.etaAt, 20);
      }
      if (req.body?.siteId !== undefined) {
        const nextSite = cleanStr(req.body.siteId, 60);
        if (nextSite && canAccessSite(user, nextSite)) t.siteId = nextSite;
      }
      if (req.body?.building !== undefined) t.building = cleanStr(req.body.building, 80);
      if (req.body?.processId !== undefined) {
        t.processId = cleanStr(req.body.processId, 60) || null;
        const siteObj = db.sites.find((s) => s.id === t.siteId);
        const procObj = t.processId ? siteObj?.processes.find((p) => p.id === t.processId) : null;
        t.processName = procObj?.name || cleanStr(req.body?.processName, 100) || t.processName;
      }
      if (req.body?.shift !== undefined) {
        const nextShift = cleanStr(req.body.shift, 40);
        if (db.configOptions.shifts.includes(nextShift)) t.shift = nextShift;
      }
      if (req.body?.category !== undefined) {
        const nextCat = cleanStr(req.body.category, 60);
        if (db.configOptions.taskCategories.includes(nextCat)) t.category = nextCat;
      }
      if (req.body?.priority !== undefined && VALID_PRIORITIES.has(req.body.priority)) t.priority = req.body.priority;
      if (req.body?.title !== undefined) t.title = cleanStr(req.body.title, 200) || t.title;
      if (req.body?.details !== undefined) t.details = cleanStr(req.body.details, 2000);
      if (req.body?.assigneeId !== undefined) t.assigneeId = cleanStr(req.body.assigneeId, 60) || t.assigneeId;
      if (req.body?.status !== undefined && VALID_TASK_STATUSES.has(req.body.status)) t.status = req.body.status;
      if (req.body?.hoursSpent !== undefined) t.hoursSpent = Math.max(0, Math.min(24, Number(req.body.hoursSpent) || 0));
      if (req.body?.blockerNote !== undefined) t.blockerNote = cleanStr(req.body.blockerNote, 600);
      if (req.body?.handoverNote !== undefined) t.handoverNote = cleanStr(req.body.handoverNote, 600);
      if (req.body?.managerReview !== undefined && VALID_REVIEWS.has(req.body.managerReview)) {
        t.managerReview = req.body.managerReview;
      }
      if (req.body?.managerComment !== undefined) {
        t.managerComment = cleanStr(req.body.managerComment, 600);
      }

      const changes: string[] = [];
      if (t.status !== prevStatus) changes.push(`Status: ${prevStatus} → ${t.status}`);
      if (t.assigneeId !== prevAssignee) {
        const nextName = db.team.find((m) => m.id === t.assigneeId)?.name || t.assigneeId;
        changes.push(`Reassigned to ${nextName}`);
      }
      if (t.managerReview !== prevReview) changes.push(`Review: ${t.managerReview}`);
      if (changes.length === 0) changes.push('Updated task details / handover');

      const summaryNote = changes.join(' · ');
      t.history.unshift(makeTaskEvent(user, 'Updated Task', summaryNote));
      t.updatedAt = new Date().toISOString();

      appendAuditLog(db, {
        actorUserId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        action: t.managerReview !== prevReview ? `TASK_${t.managerReview.toUpperCase()}` : 'TASK_UPDATED',
        entityType: 'Task',
        entityRef: t.ticketRef,
        siteId: t.siteId,
        summary: `${t.ticketRef}: ${summaryNote}.`,
      });

      becameCriticalOrBlocked =
        (t.status === 'Blocked' && prevStatus !== 'Blocked') ||
        (t.priority === 'P1 Critical' && prevPriority !== 'P1 Critical');
      updated = { ...t };
    });

    if (updated && becameCriticalOrBlocked) {
      void sendBlockerAlertIfEnabled(updated, `${user.fullName} (${user.role})`);
    }
    res.json(updated);
  });

  // Dedicated 1-click Reassign Task route (blocks assigning to On-Leave staff, records immutable audit trail)
  app.post(
    '/api/tasks/:id/reassign',
    requireAuth,
    requirePermission('tasks', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const taskId = cleanStr(req.params.id, 60);
      const newAssigneeId = cleanStr(req.body?.newAssigneeId, 60);
      const reason = cleanStr(req.body?.reason, 300) || 'Leave / ETA handover reassignment';
      const newEtaAt = cleanStr(req.body?.etaAt, 20);

      if (!newAssigneeId) {
        res.status(400).json({ error: 'Select an available team member to reassign this task.' });
        return;
      }

      let errorMsg: string | null = null;
      let updated: DailyTask | null = null;

      await mutateDatabase((db) => {
        const task = db.tasks.find((t) => t.id === taskId);
        if (!task) {
          errorMsg = 'Task not found.';
          return;
        }
        if (!canAccessSite(actor, task.siteId)) {
          errorMsg = 'Access denied to this site task.';
          return;
        }

        const nextMember = db.team.find((m) => m.id === newAssigneeId && m.active);
        if (!nextMember) {
          errorMsg = 'Selected assignee is not active.';
          return;
        }
        if (nextMember.availabilityStatus === 'On Leave') {
          errorMsg = `${nextMember.name} is currently On Leave. Select an Available team member.`;
          return;
        }

        const prevMember = db.team.find((m) => m.id === task.assigneeId);
        task.assigneeId = nextMember.id;
        if (isValidDateTime(newEtaAt)) {
          task.etaAt = newEtaAt;
        }
        if (task.status === 'Pending') {
          task.status = 'In Progress';
        }
        const note = `${prevMember?.name || 'Previous owner'} → ${nextMember.name} (${reason})`;
        task.handoverNote = task.handoverNote
          ? `${task.handoverNote} | Reassigned: ${note}`
          : `Reassigned: ${note}`;
        task.history.unshift(makeTaskEvent(actor, 'Reassigned Task', note));
        task.updatedAt = new Date().toISOString();

        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'TASK_REASSIGNED',
          entityType: 'Task',
          entityRef: task.ticketRef,
          siteId: task.siteId,
          summary: `${task.ticketRef} reassigned: ${note}.`,
        });

        updated = { ...task };
      });

      if (errorMsg) {
        res.status(400).json({ error: errorMsg });
        return;
      }
      res.json(updated);
    }
  );

  app.delete(
    '/api/tasks/:id',
    requireAuth,
    requirePermission('tasks', 'manage'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const taskId = cleanStr(req.params.id, 60);
      await mutateDatabase((db) => {
        const removed = db.tasks.find((x) => x.id === taskId);
        db.tasks = db.tasks.filter((x) => x.id !== taskId);
        if (removed) {
          appendAuditLog(db, {
            actorUserId: actor.id,
            actorName: actor.fullName,
            actorRole: actor.role,
            action: 'TASK_DELETED',
            entityType: 'Task',
            entityRef: removed.ticketRef,
            siteId: removed.siteId,
            summary: `Deleted task ${removed.ticketRef} ("${removed.title}").`,
          });
        }
      });
      res.json({ ok: true });
    }
  );

  // IT Projects CRUD + Milestones + Updates
  app.post(
    '/api/projects',
    requireAuth,
    requirePermission('projects', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const title = cleanStr(req.body?.title, 160);
      const description = cleanStr(req.body?.description, 1200);
      const code = cleanStr(req.body?.code, 30) || `PRJ-${new Date().getFullYear()}-${Math.floor(10 + Math.random() * 89)}`;
      const siteIds = Array.isArray(req.body?.siteIds)
        ? req.body.siteIds.map((s: unknown) => cleanStr(s, 60)).filter(Boolean)
        : [];
      const ownerId = cleanStr(req.body?.ownerId, 60);
      const leadEngineerIds = Array.isArray(req.body?.leadEngineerIds)
        ? req.body.leadEngineerIds.map((s: unknown) => cleanStr(s, 60)).filter(Boolean)
        : [];
      const priority = (VALID_PROJ_PRIORITY.has(req.body?.priority) ? req.body.priority : 'High') as ProjectPriority;
      const health = (VALID_PROJ_HEALTH.has(req.body?.health) ? req.body.health : 'On Track') as ProjectHealth;
      const startDate = cleanStr(req.body?.startDate, 10);
      const targetDate = cleanStr(req.body?.targetDate, 10);
      const seatsImpacted = Math.max(0, Math.min(20000, Number(req.body?.seatsImpacted) || 0));
      const progressPercent = Math.max(0, Math.min(100, Number(req.body?.progressPercent) || 0));
      const riskSummary = cleanStr(req.body?.riskSummary, 600);

      if (!title || siteIds.length === 0 || !ownerId || !isValidDate(targetDate)) {
        res.status(400).json({ error: 'Project title, at least one site, owner, and target date are required.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const project: ItProject = {
        id: `proj-${crypto.randomUUID().slice(0, 8)}`,
        code,
        title,
        description,
        siteIds,
        ownerId,
        leadEngineerIds,
        priority,
        health,
        startDate: isValidDate(startDate) ? startDate : nowIso.slice(0, 10),
        targetDate,
        seatsImpacted,
        progressPercent,
        riskSummary,
        milestones: [],
        updates: [],
        updatedAt: nowIso,
      };

      await mutateDatabase((db) => {
        db.projects.unshift(project);
        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'PROJECT_CREATED',
          entityType: 'Project',
          entityRef: project.code,
          siteId: project.siteIds[0] || null,
          summary: `Created project ${project.code}: "${project.title}" (Target ${project.targetDate}).`,
        });
      });
      res.status(201).json(project);
    }
  );

  app.patch(
    '/api/projects/:id',
    requireAuth,
    requirePermission('projects', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const projId = cleanStr(req.params.id, 60);
      let updated: ItProject | null = null;
      await mutateDatabase((db) => {
        const p = db.projects.find((x) => x.id === projId);
        if (!p) return;
        if (req.body?.code !== undefined) p.code = cleanStr(req.body.code, 30) || p.code;
        if (req.body?.title !== undefined) p.title = cleanStr(req.body.title, 160) || p.title;
        if (req.body?.description !== undefined) p.description = cleanStr(req.body.description, 1200);
        if (Array.isArray(req.body?.siteIds) && req.body.siteIds.length > 0) {
          p.siteIds = req.body.siteIds.map((s: unknown) => cleanStr(s, 60)).filter(Boolean);
        }
        if (req.body?.ownerId !== undefined) p.ownerId = cleanStr(req.body.ownerId, 60) || p.ownerId;
        if (Array.isArray(req.body?.leadEngineerIds)) {
          p.leadEngineerIds = req.body.leadEngineerIds.map((s: unknown) => cleanStr(s, 60)).filter(Boolean);
        }
        if (req.body?.priority !== undefined && VALID_PROJ_PRIORITY.has(req.body.priority)) p.priority = req.body.priority;
        if (req.body?.health !== undefined && VALID_PROJ_HEALTH.has(req.body.health)) p.health = req.body.health;
        if (req.body?.targetDate !== undefined && isValidDate(cleanStr(req.body.targetDate, 10))) {
          p.targetDate = cleanStr(req.body.targetDate, 10);
        }
        if (req.body?.seatsImpacted !== undefined) {
          p.seatsImpacted = Math.max(0, Math.min(20000, Number(req.body.seatsImpacted) || 0));
        }
        if (req.body?.progressPercent !== undefined) {
          p.progressPercent = Math.max(0, Math.min(100, Number(req.body.progressPercent) || 0));
        }
        if (req.body?.riskSummary !== undefined) p.riskSummary = cleanStr(req.body.riskSummary, 600);
        p.updatedAt = new Date().toISOString();
        updated = { ...p };

        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'PROJECT_UPDATED',
          entityType: 'Project',
          entityRef: p.code,
          siteId: p.siteIds[0] || null,
          summary: `Updated ${p.code} (${p.health}, ${p.progressPercent}% complete).`,
        });
      });

      if (!updated) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      res.json(updated);
    }
  );

  app.delete(
    '/api/projects/:id',
    requireAuth,
    requirePermission('projects', 'manage'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const projId = cleanStr(req.params.id, 60);
      await mutateDatabase((db) => {
        const removed = db.projects.find((x) => x.id === projId);
        db.projects = db.projects.filter((x) => x.id !== projId);
        if (removed) {
          appendAuditLog(db, {
            actorUserId: actor.id,
            actorName: actor.fullName,
            actorRole: actor.role,
            action: 'PROJECT_DELETED',
            entityType: 'Project',
            entityRef: removed.code,
            summary: `Deleted project ${removed.code} ("${removed.title}").`,
          });
        }
      });
      res.json({ ok: true });
    }
  );

  app.post(
    '/api/projects/:id/milestones',
    requireAuth,
    requirePermission('projects', 'write'),
    async (req: AuthenticatedRequest, res) => {
    const actor = req.currentUser!;
    const projId = cleanStr(req.params.id, 60);
    const title = cleanStr(req.body?.title, 160);
    const ownerId = cleanStr(req.body?.ownerId, 60);
    const dueDate = cleanStr(req.body?.dueDate, 10);

    if (!title || !ownerId || !isValidDate(dueDate)) {
      res.status(400).json({ error: 'Milestone title, owner, and due date are required.' });
      return;
    }

    let updated: ItProject | null = null;
    await mutateDatabase((db) => {
      const p = db.projects.find((x) => x.id === projId);
      if (!p) return;
      p.milestones.push({
        id: `ms-${crypto.randomUUID().slice(0, 8)}`,
        title,
        ownerId,
        dueDate,
        completed: false,
      });
      if (p.milestones.length > 0) {
        const done = p.milestones.filter((m) => m.completed).length;
        p.progressPercent = Math.round((done / p.milestones.length) * 100);
      }
      p.updatedAt = new Date().toISOString();
      updated = { ...p };

      appendAuditLog(db, {
        actorUserId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        action: 'MILESTONE_ADDED',
        entityType: 'Project',
        entityRef: p.code,
        siteId: p.siteIds[0] || null,
        summary: `Added milestone "${title}" to ${p.code} (Due ${dueDate}).`,
      });
    });

    if (!updated) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json(updated);
  });

  app.patch(
    '/api/projects/:id/milestones/:milestoneId',
    requireAuth,
    requirePermission('projects', 'write'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const projId = cleanStr(req.params.id, 60);
      const msId = cleanStr(req.params.milestoneId, 60);
      let updated: ItProject | null = null;

      await mutateDatabase((db) => {
        const p = db.projects.find((x) => x.id === projId);
        if (!p) return;
        const ms = p.milestones.find((m) => m.id === msId);
        if (!ms) return;
        if (typeof req.body?.completed === 'boolean') {
          ms.completed = req.body.completed;
        }
        if (p.milestones.length > 0) {
          const done = p.milestones.filter((m) => m.completed).length;
          p.progressPercent = Math.round((done / p.milestones.length) * 100);
          if (done === p.milestones.length) {
            p.health = 'Completed';
          } else if (p.health === 'Completed') {
            p.health = 'On Track';
          }
        }
        p.updatedAt = new Date().toISOString();
        updated = { ...p };

        appendAuditLog(db, {
          actorUserId: actor.id,
          actorName: actor.fullName,
          actorRole: actor.role,
          action: 'MILESTONE_UPDATED',
          entityType: 'Project',
          entityRef: p.code,
          siteId: p.siteIds[0] || null,
          summary: `${ms.completed ? 'Completed' : 'Reopened'} milestone "${ms.title}" on ${p.code} (${p.progressPercent}%).`,
        });
      });

      if (!updated) {
        res.status(404).json({ error: 'Milestone not found.' });
        return;
      }
      res.json(updated);
    }
  );

  app.delete(
    '/api/projects/:id/milestones/:milestoneId',
    requireAuth,
    requirePermission('projects', 'manage'),
    async (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const projId = cleanStr(req.params.id, 60);
      const msId = cleanStr(req.params.milestoneId, 60);
      let updated: ItProject | null = null;

      await mutateDatabase((db) => {
        const p = db.projects.find((x) => x.id === projId);
        if (!p) return;
        const removed = p.milestones.find((m) => m.id === msId);
        p.milestones = p.milestones.filter((m) => m.id !== msId);
        if (p.milestones.length > 0) {
          const done = p.milestones.filter((m) => m.completed).length;
          p.progressPercent = Math.round((done / p.milestones.length) * 100);
        } else {
          p.progressPercent = 0;
        }
        p.updatedAt = new Date().toISOString();
        updated = { ...p };
        if (removed) {
          appendAuditLog(db, {
            actorUserId: actor.id,
            actorName: actor.fullName,
            actorRole: actor.role,
            action: 'MILESTONE_DELETED',
            entityType: 'Project',
            entityRef: p.code,
            siteId: p.siteIds[0] || null,
            summary: `Removed milestone "${removed.title}" from ${p.code}.`,
          });
        }
      });

      if (!updated) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      res.json(updated);
    }
  );

  app.post(
    '/api/projects/:id/updates',
    requireAuth,
    requirePermission('projects', 'write'),
    async (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const projId = cleanStr(req.params.id, 60);
    const authorId = cleanStr(req.body?.authorId, 60) || user.linkedMemberId || user.id;
    const summary = cleanStr(req.body?.summary, 800);
    const healthSnapshot = VALID_PROJ_HEALTH.has(req.body?.healthSnapshot)
      ? (req.body.healthSnapshot as ProjectHealth)
      : 'On Track';
    const date = isValidDate(cleanStr(req.body?.date, 10))
      ? cleanStr(req.body.date, 10)
      : new Date().toISOString().slice(0, 10);

    if (!summary) {
      res.status(400).json({ error: 'Progress update summary is required.' });
      return;
    }

    let updated: ItProject | null = null;
    await mutateDatabase((db) => {
      const p = db.projects.find((x) => x.id === projId);
      if (!p) return;
      p.updates.unshift({
        id: `pu-${crypto.randomUUID().slice(0, 8)}`,
        authorId,
        date,
        summary,
        healthSnapshot,
        createdAt: new Date().toISOString(),
      });
      p.health = healthSnapshot;
      if (healthSnapshot === 'Completed') {
        p.progressPercent = 100;
      }
      p.updatedAt = new Date().toISOString();
      updated = { ...p };

      appendAuditLog(db, {
        actorUserId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        action: 'PROJECT_PROGRESS_POSTED',
        entityType: 'Project',
        entityRef: p.code,
        siteId: p.siteIds[0] || null,
        summary: `Posted update on ${p.code} [${healthSnapshot}]: ${summary}`,
      });
    });

    if (!updated) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json(updated);
  });

  // Authenticated CSV & Backup Exports
  app.get(
    '/api/export/tasks.csv',
    requireAuth,
    requirePermission('tasks', 'read'),
    requirePermission('reports', 'write'),
    (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const db = loadDatabase();
    const dateFilter = cleanStr(req.query.date, 10);
    const siteFilter = cleanStr(req.query.siteId, 60);

    const rows = db.tasks.filter((t) => {
      if (!canAccessSite(user, t.siteId)) return false;
      if (dateFilter && t.date !== dateFilter) return false;
      if (siteFilter && siteFilter !== 'ALL' && t.siteId !== siteFilter) return false;
      return true;
    });

    const siteMap = new Map(db.sites.map((s) => [s.id, `${s.code} (${s.city})`]));
    const teamMap = new Map(db.team.map((m) => [m.id, `${m.name} [${m.role}]`]));

    const header = [
      'Date',
      'ETA',
      'Ticket Ref',
      'Site',
      'Building',
      'Process',
      'Shift',
      'Category',
      'Priority',
      'Assignee',
      'Status',
      'Hours',
      'Task Summary',
      'Blocker Note',
      'Handover Note',
      'Manager Review',
      'Manager Comment',
    ].join(',');

    const lines = rows.map((t) =>
      [
        csvCell(t.date),
        csvCell(t.etaAt),
        csvCell(t.ticketRef),
        csvCell(siteMap.get(t.siteId) || t.siteId),
        csvCell(t.building),
        csvCell(t.processName),
        csvCell(t.shift),
        csvCell(t.category),
        csvCell(t.priority),
        csvCell(teamMap.get(t.assigneeId) || t.assigneeId),
        csvCell(t.status),
        csvCell(t.hoursSpent),
        csvCell(t.title),
        csvCell(t.blockerNote),
        csvCell(t.handoverNote),
        csvCell(t.managerReview),
        csvCell(t.managerComment),
      ].join(',')
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bpo-it-daily-tasks.csv"');
    res.send([header, ...lines].join('\r\n'));
  });

  app.get(
    '/api/export/projects.csv',
    requireAuth,
    requirePermission('projects', 'read'),
    requirePermission('reports', 'write'),
    (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const db = loadDatabase();
    const siteMap = new Map(db.sites.map((s) => [s.id, s.code]));
    const teamMap = new Map(db.team.map((m) => [m.id, `${m.name} [${m.role}]`]));

    const scopedProjects = db.projects.filter((p) =>
      p.siteIds.some((sid) => canAccessSite(user, sid))
    );

    const header = [
      'Code',
      'Project Title',
      'Sites',
      'Owner',
      'Priority',
      'Health',
      'Progress %',
      'Seats Impacted',
      'Target Date',
      'Risk Summary',
    ].join(',');

    const lines = scopedProjects.map((p) =>
      [
        csvCell(p.code),
        csvCell(p.title),
        csvCell(p.siteIds.map((id) => siteMap.get(id) || id).join('; ')),
        csvCell(teamMap.get(p.ownerId) || p.ownerId),
        csvCell(p.priority),
        csvCell(p.health),
        csvCell(p.progressPercent),
        csvCell(p.seatsImpacted),
        csvCell(p.targetDate),
        csvCell(p.riskSummary),
      ].join(',')
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bpo-it-projects.csv"');
    res.send([header, ...lines].join('\r\n'));
  });

  app.get(
    '/api/export/audit.csv',
    requireAuth,
    requirePermission('reports', 'write'),
    (req: AuthenticatedRequest, res) => {
    const user = req.currentUser!;
    const db = loadDatabase();
    const siteMap = new Map(db.sites.map((s) => [s.id, s.code]));
    const scoped = db.auditLogs.filter((a) => !a.siteId || canAccessSite(user, a.siteId));

    const header = ['Timestamp', 'Actor', 'Role', 'Action', 'Entity Type', 'Ref', 'Site', 'Summary'].join(',');
    const lines = scoped.map((a) =>
      [
        csvCell(a.timestamp),
        csvCell(a.actorName),
        csvCell(a.actorRole),
        csvCell(a.action),
        csvCell(a.entityType),
        csvCell(a.entityRef),
        csvCell(a.siteId ? siteMap.get(a.siteId) || a.siteId : 'Global'),
        csvCell(a.summary),
      ].join(',')
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bpo-it-audit-trail.csv"');
    res.send([header, ...lines].join('\r\n'));
  });

  app.get(
    '/api/backup',
    requireAuth,
    requirePermission('reports', 'manage'),
    (req: AuthenticatedRequest, res) => {
      const actor = req.currentUser!;
      const db = loadDatabase();
      const safeExport = {
        exportedAt: new Date().toISOString(),
        organizationName: db.organizationName,
        configOptions: db.configOptions,
        sites: db.sites,
        team: db.team,
        tasks: db.tasks,
        projects: db.projects,
        users: hasPermission(actor, 'users', 'read') ? db.users.map(sanitizeUser) : [],
        emailSettings: hasPermission(actor, 'email', 'read')
          ? sanitizeEmailSettings(db.emailSettings)
          : undefined,
        auditLogs: db.auditLogs,
      };
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="opsledger-backup-${new Date().toISOString().slice(0, 10)}.json"`
      );
      res.send(JSON.stringify(safeExport, null, 2));
    }
  );

  app.post(
    '/api/reset-demo',
    requireAuth,
    requirePermission('settings', 'manage'),
    async (req: AuthenticatedRequest, res) => {
      const fresh = createSeedDatabase();
      await mutateDatabase((db) => {
        db.organizationName = fresh.organizationName;
        db.configOptions = fresh.configOptions;
        db.sites = fresh.sites;
        db.team = fresh.team;
        db.tasks = fresh.tasks;
        db.projects = fresh.projects;
        db.auditLogs = fresh.auditLogs;
      });
      const updatedDb = loadDatabase();
      const currentUser = updatedDb.users.find((u) => u.id === req.currentUser!.id) || req.currentUser!;
      res.json(buildBootstrapPayload(updatedDb, currentUser));
    }
  );

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  startEmailScheduler();

  app.listen(PORT, '0.0.0.0', () => {
    const net = getNetworkInfo(PORT);
    console.log(`OpsLedger IT running at http://localhost:${PORT} (LAN: ${net.urls.join(', ')})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start OpsLedger IT server:', err);
  process.exit(1);
});
