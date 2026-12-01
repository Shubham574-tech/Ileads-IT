export type TeamRole = 'Senior Manager IT' | 'DM' | 'AM' | 'TL' | 'Engineer';

export type ShiftType = string;

export type TaskCategory = string;

export type TaskStatus = 'Pending' | 'In Progress' | 'Completed' | 'Blocked';

export type TaskPriority = 'P1 Critical' | 'P2 High' | 'P3 Normal';

export type ManagerReviewStatus = 'Pending Review' | 'Reviewed' | 'Escalated';

export type ProjectHealth = 'On Track' | 'At Risk' | 'Blocked' | 'Completed';

export type ProjectPriority = 'Critical' | 'High' | 'Standard';

export type AvailabilityStatus = 'Available' | 'On Leave';

export type ProcessCriticality = string;

export interface OpsConfigOptions {
  taskCategories: string[];
  shifts: string[];
  specializations: string[];
  processTiers: string[];
}

export interface SiteProcess {
  id: string;
  name: string;
  clientCode: string;
  building: string;
  seats: number;
  shiftWindow: string;
  criticality: ProcessCriticality;
  leadMemberId: string;
}

export interface Site {
  id: string;
  code: string;
  name: string;
  city: string;
  buildings: string[];
  floors: string;
  totalSeats: number;
  shiftWindow: string;
  primaryLeadId: string;
  ispSummary: string;
  dialerPlatform: string;
  siteHealthNote: string;
  processes: SiteProcess[];
}

export interface TeamMember {
  id: string;
  empCode: string;
  name: string;
  role: TeamRole;
  reportsToId: string | null;
  siteId: string;
  shift: ShiftType;
  specialization: string;
  contactExt: string;
  active: boolean;
  availabilityStatus: AvailabilityStatus;
  leaveFrom: string | null;
  leaveTo: string | null;
  leaveReason: string;
  backupMemberId: string | null;
}

export interface TaskAuditEvent {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: TeamRole;
  action: string;
  note: string;
}

export interface DailyTask {
  id: string;
  ticketRef: string;
  date: string; // YYYY-MM-DD
  etaAt: string; // YYYY-MM-DDTHH:mm
  siteId: string;
  building: string;
  processId: string | null;
  processName: string;
  shift: ShiftType;
  category: TaskCategory;
  priority: TaskPriority;
  title: string;
  details: string;
  assigneeId: string;
  submittedById: string;
  status: TaskStatus;
  hoursSpent: number;
  blockerNote: string;
  handoverNote: string;
  managerReview: ManagerReviewStatus;
  managerComment: string;
  history: TaskAuditEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMilestone {
  id: string;
  title: string;
  ownerId: string;
  dueDate: string;
  completed: boolean;
}

export interface ProjectUpdateEntry {
  id: string;
  authorId: string;
  date: string;
  summary: string;
  healthSnapshot: ProjectHealth;
  createdAt: string;
}

export interface ItProject {
  id: string;
  code: string;
  title: string;
  description: string;
  siteIds: string[];
  ownerId: string;
  leadEngineerIds: string[];
  priority: ProjectPriority;
  health: ProjectHealth;
  startDate: string;
  targetDate: string;
  seatsImpacted: number;
  progressPercent: number;
  riskSummary: string;
  milestones: ProjectMilestone[];
  updates: ProjectUpdateEntry[];
  updatedAt: string;
}

export type SiteAccessMode = 'ALL' | 'SELECTED';

export type PermissionLevel = 'none' | 'read' | 'write' | 'manage';

export type PermissionModule =
  | 'tasks'
  | 'projects'
  | 'sites'
  | 'processes'
  | 'roster'
  | 'users'
  | 'email'
  | 'settings'
  | 'reports';

export type UserPermissions = Record<PermissionModule, PermissionLevel>;

export interface UserAccount {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: TeamRole;
  siteAccessMode: SiteAccessMode;
  assignedSiteIds: string[];
  linkedMemberId: string | null;
  permissions: UserPermissions;
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface StoredUserAccount extends UserAccount {
  passwordHash: string;
  salt: string;
}

export type SmtpProviderPreset =
  | 'Custom SMTP'
  | 'Microsoft 365'
  | 'Gmail App Password'
  | 'Local Relay';

export interface EmailSettingsPublic {
  enabled: boolean;
  providerPreset: SmtpProviderPreset;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  hasSmtpPass: boolean;
  envSmtpActive: boolean;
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
}

export interface StoredEmailSettings {
  enabled: boolean;
  providerPreset: SmtpProviderPreset;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPassEncrypted: string | null;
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
  lastAutoSentDateSlots: string[];
}

export interface EmailLogEntry {
  id: string;
  timestamp: string;
  trigger: 'Manual' | 'Scheduled' | 'Blocker Alert' | 'Test';
  subject: string;
  recipients: string[];
  status: 'Sent' | 'Failed';
  message: string;
  triggeredBy: string;
}

export type AuditEntityType =
  | 'Task'
  | 'Project'
  | 'Site'
  | 'Process'
  | 'TeamRoster'
  | 'UserAccess'
  | 'Email'
  | 'Config';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorUserId: string;
  actorName: string;
  actorRole: TeamRole;
  action: string;
  entityType: AuditEntityType;
  entityRef: string;
  siteId: string | null;
  summary: string;
}

export interface AuthState {
  needsSetup: boolean;
  isAuthenticated: boolean;
  currentUser: UserAccount | null;
  envPasscodeActive: boolean;
}

export interface NetworkInfo {
  port: number;
  hostname: string;
  urls: string[];
}

export interface OpsDatabase {
  version: number;
  organizationName: string;
  configOptions: OpsConfigOptions;
  adminAuth: {
    passcodeHash: string | null;
    salt: string | null;
    updatedAt: string | null;
  };
  users: StoredUserAccount[];
  emailSettings: StoredEmailSettings;
  emailLogs: EmailLogEntry[];
  auditLogs: AuditLogEntry[];
  sites: Site[];
  team: TeamMember[];
  tasks: DailyTask[];
  projects: ItProject[];
}

export interface BootstrapPayload {
  organizationName: string;
  configOptions: OpsConfigOptions;
  sites: Site[];
  team: TeamMember[];
  tasks: DailyTask[];
  projects: ItProject[];
  users: UserAccount[];
  emailSettings: EmailSettingsPublic;
  emailLogs: EmailLogEntry[];
  auditLogs: AuditLogEntry[];
  auth: AuthState;
  network: NetworkInfo;
}
