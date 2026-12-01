import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  AuditEntityType,
  AuditLogEntry,
  DailyTask,
  EmailSettingsPublic,
  ItProject,
  NetworkInfo,
  OpsConfigOptions,
  OpsDatabase,
  Site,
  StoredEmailSettings,
  StoredUserAccount,
  TeamMember,
  TeamRole,
  UserAccount,
} from '../src/types.ts';
import { resolveUserPermissions } from '../src/permissions.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'bpo-ops-db.json');
const VAULT_KEY_PATH = path.join(DATA_DIR, '.vault.key');

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

let writeQueue: Promise<void> = Promise.resolve();

function localDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function localEtaOffset(hoursFromNow: number): string {
  const d = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hh}:${mm}`;
}

export function defaultEmailSettings(): StoredEmailSettings {
  return {
    enabled: false,
    providerPreset: 'Custom SMTP',
    smtpHost: process.env.SMTP_HOST?.trim() || '',
    smtpPort: Number(process.env.SMTP_PORT) || 587,
    smtpSecure: process.env.SMTP_SECURE === 'true',
    smtpUser: process.env.SMTP_USER?.trim() || '',
    smtpPassEncrypted: null,
    fromName: 'OpsLedger IT Dispatch',
    fromEmail: process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim() || '',
    toRecipients: [],
    ccRecipients: [],
    autoDigestEnabled: false,
    scheduleTimes: ['09:30', '18:30'],
    includeDays: [1, 2, 3, 4, 5, 6],
    sendBlockerAlerts: true,
    includeMissingStandupList: true,
    includeProjectsSummary: true,
    subjectPrefix: '[BPO IT Ops]',
    lastAutoSentDateSlots: [],
  };
}

export function defaultConfigOptions(): OpsConfigOptions {
  return {
    taskCategories: [
      'Desktop / VDI',
      'Network / ISP',
      'Dialer / VoIP',
      'AD / Access',
      'Hardware / Assets',
      'Security / Patching',
      'Client Onboarding',
    ],
    shifts: ['Morning', 'Afternoon', 'Night', 'General'],
    specializations: [
      'Desktop & VDI Support',
      'Network & ISP Links',
      'Avaya / Genesys Dialer',
      'Active Directory & IAM',
      'Asset & Patching',
      'NOC Monitoring & L1 Support',
    ],
    processTiers: ['Tier 1', 'Tier 2', 'Standard'],
  };
}

export function createSeedDatabase(): OpsDatabase {
  const today = localDateOffset(0);
  const yesterday = localDateOffset(-1);
  const tomorrow = localDateOffset(1);
  const nowIso = new Date().toISOString();

  const sites: Site[] = [
    {
      id: 'site-ggn',
      code: 'GGN-01',
      name: 'Gurugram Flagship Hub',
      city: 'Gurugram',
      buildings: ['Building A (Udyog Vihar)', 'Building B (Cyber Annex)'],
      floors: 'Floors 2, 3 & 4',
      totalSeats: 640,
      shiftWindow: '24x7 (3 Shifts)',
      primaryLeadId: 'tm-dm-1',
      ispSummary: 'Dual MPLS + Tata 1Gbps + Airtel 1Gbps',
      dialerPlatform: 'Genesys Cloud CX',
      siteHealthNote:
        'Primary voice trunk nominal; Floor 4 switch stack scheduled for maintenance Saturday.',
      processes: [
        {
          id: 'proc-ggn-1',
          name: 'US Telecom Retention Voice',
          clientCode: 'TEL-US',
          building: 'Building A (Udyog Vihar)',
          seats: 240,
          shiftWindow: '18:30 – 04:30 IST',
          criticality: 'Tier 1',
          leadMemberId: 'tm-eng-1',
        },
        {
          id: 'proc-ggn-2',
          name: 'UK Retail Banking Fraud Desk',
          clientCode: 'BNK-UK',
          building: 'Building A (Udyog Vihar)',
          seats: 180,
          shiftWindow: '13:30 – 22:30 IST',
          criticality: 'Tier 1',
          leadMemberId: 'tm-eng-2',
        },
        {
          id: 'proc-ggn-3',
          name: 'Global E-Commerce Trust & Safety',
          clientCode: 'ECOM-GL',
          building: 'Building B (Cyber Annex)',
          seats: 220,
          shiftWindow: '24x7 (3 Shifts)',
          criticality: 'Tier 2',
          leadMemberId: 'tm-eng-4',
        },
      ],
    },
    {
      id: 'site-noi',
      code: 'NOI-02',
      name: 'Noida Sector 62 Center',
      city: 'Noida',
      buildings: ['Tower 1', 'Tower 2', 'Tower 3', 'Tower 4'],
      floors: '4 Buildings (Towers 1–4)',
      totalSeats: 480,
      shiftWindow: '24x7 (3 Shifts)',
      primaryLeadId: 'tm-am-1',
      ispSummary: 'Airtel ILL 1Gbps + Jio Fiber 500Mbps',
      dialerPlatform: 'Avaya Aura + Aspect',
      siteHealthNote: 'New 150-seat healthcare ramp readiness check active in Tower 2.',
      processes: [
        {
          id: 'proc-noi-1',
          name: 'US Healthcare Revenue Cycle',
          clientCode: 'HCR-US',
          building: 'Tower 2',
          seats: 150,
          shiftWindow: '19:00 – 04:00 IST',
          criticality: 'Tier 1',
          leadMemberId: 'tm-eng-5',
        },
        {
          id: 'proc-noi-2',
          name: 'Domestic Fintech Collections',
          clientCode: 'FIN-IN',
          building: 'Tower 1',
          seats: 140,
          shiftWindow: '08:00 – 20:00 IST',
          criticality: 'Tier 2',
          leadMemberId: 'tm-eng-6',
        },
        {
          id: 'proc-noi-3',
          name: 'Insurance Claims Backoffice',
          clientCode: 'INS-NA',
          building: 'Tower 3',
          seats: 110,
          shiftWindow: '24x7 (3 Shifts)',
          criticality: 'Tier 2',
          leadMemberId: 'tm-eng-7',
        },
        {
          id: 'proc-noi-4',
          name: 'Travel & Hospitality Support',
          clientCode: 'TRV-EU',
          building: 'Tower 4',
          seats: 80,
          shiftWindow: '12:00 – 23:00 IST',
          criticality: 'Standard',
          leadMemberId: 'tm-am-1',
        },
      ],
    },
    {
      id: 'site-blr',
      code: 'BLR-03',
      name: 'Bengaluru E-City Campus',
      city: 'Bengaluru',
      buildings: ['Wing A', 'Wing B'],
      floors: 'Wing A & Wing B',
      totalSeats: 420,
      shiftWindow: '24x7 (3 Shifts)',
      primaryLeadId: 'tm-tl-1',
      ispSummary: 'ACT Enterprise 1Gbps + Tata ILL 500Mbps',
      dialerPlatform: 'Genesys Cloud CX',
      siteHealthNote: 'VDI gateway latency spike observed at 09:30 IST; monitoring packet loss.',
      processes: [
        {
          id: 'proc-blr-1',
          name: 'Enterprise SaaS Tier-2 Tech Support',
          clientCode: 'SAAS-T2',
          building: 'Wing A',
          seats: 240,
          shiftWindow: '24x7 (3 Shifts)',
          criticality: 'Tier 1',
          leadMemberId: 'tm-eng-8',
        },
        {
          id: 'proc-blr-2',
          name: 'APAC Cloud Billing Operations',
          clientCode: 'CLD-AP',
          building: 'Wing B',
          seats: 180,
          shiftWindow: '06:30 – 15:30 IST',
          criticality: 'Tier 2',
          leadMemberId: 'tm-eng-9',
        },
      ],
    },
    {
      id: 'site-pun',
      code: 'PUN-04',
      name: 'Pune Hinjewadi Annex',
      city: 'Pune',
      buildings: ['Block C (Floor 5)'],
      floors: 'Floor 5',
      totalSeats: 260,
      shiftWindow: '06:00 – 02:30 IST',
      primaryLeadId: 'tm-eng-10',
      ispSummary: 'Tata ILL 500Mbps + Airtel Backup 300Mbps',
      dialerPlatform: 'Five9 Cloud Dialer',
      siteHealthNote: 'Batch 2 Windows 11 desktop imaging in progress across Bays C & D.',
      processes: [
        {
          id: 'proc-pun-1',
          name: 'US Auto Insurance Policy Desk',
          clientCode: 'AUT-US',
          building: 'Block C (Floor 5)',
          seats: 160,
          shiftWindow: '17:30 – 02:30 IST',
          criticality: 'Tier 1',
          leadMemberId: 'tm-eng-10',
        },
        {
          id: 'proc-pun-2',
          name: 'Logistics Dispatch Coordination',
          clientCode: 'LOG-IN',
          building: 'Block C (Floor 5)',
          seats: 100,
          shiftWindow: '06:00 – 18:00 IST',
          criticality: 'Standard',
          leadMemberId: 'tm-eng-11',
        },
      ],
    },
  ];

  const team: TeamMember[] = [
    {
      id: 'tm-sm-1',
      empCode: 'IT-1001',
      name: 'Rajesh Verma',
      role: 'Senior Manager IT',
      reportsToId: null,
      siteId: 'site-ggn',
      shift: 'General',
      specialization: 'Multi-Site IT Ops & Governance',
      contactExt: 'ext. 4001',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-dm-1',
    },
    {
      id: 'tm-dm-1',
      empCode: 'IT-1002',
      name: 'Ananya Deshmukh',
      role: 'DM',
      reportsToId: 'tm-sm-1',
      siteId: 'site-ggn',
      shift: 'General',
      specialization: 'Infra Delivery & Vendor SLA',
      contactExt: 'ext. 4010',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-am-1',
    },
    {
      id: 'tm-am-1',
      empCode: 'IT-1003',
      name: 'Vikramaditya Nair',
      role: 'AM',
      reportsToId: 'tm-dm-1',
      siteId: 'site-noi',
      shift: 'Morning',
      specialization: 'Network, Dialer & Client Ramps',
      contactExt: 'ext. 4020',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-tl-1',
    },
    {
      id: 'tm-tl-1',
      empCode: 'IT-1004',
      name: 'Siddharth Kulkarni',
      role: 'TL',
      reportsToId: 'tm-am-1',
      siteId: 'site-blr',
      shift: 'Afternoon',
      specialization: 'L2 Shift Operations & Escalations',
      contactExt: 'ext. 4035',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-am-1',
    },
    {
      id: 'tm-eng-1',
      empCode: 'IT-2011',
      name: 'Rohan Malhotra',
      role: 'Engineer',
      reportsToId: 'tm-tl-1',
      siteId: 'site-ggn',
      shift: 'Morning',
      specialization: 'Network & Firewall L2',
      contactExt: 'ext. 4101',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-eng-2',
    },
    {
      id: 'tm-eng-2',
      empCode: 'IT-2012',
      name: 'Priya Sharma',
      role: 'Engineer',
      reportsToId: 'tm-tl-1',
      siteId: 'site-ggn',
      shift: 'Afternoon',
      specialization: 'VoIP & Genesys Dialer',
      contactExt: 'ext. 4102',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-eng-1',
    },
    {
      id: 'tm-eng-3',
      empCode: 'IT-2013',
      name: 'Karthik Iyer',
      role: 'Engineer',
      reportsToId: 'tm-tl-1',
      siteId: 'site-ggn',
      shift: 'Night',
      specialization: 'Desktop & VDI Support',
      contactExt: 'ext. 4103',
      active: true,
      availabilityStatus: 'On Leave',
      leaveFrom: today,
      leaveTo: tomorrow,
      leaveReason: 'Planned Medical Leave',
      backupMemberId: 'tm-eng-4',
    },
    {
      id: 'tm-eng-4',
      empCode: 'IT-2014',
      name: 'Neha Bansal',
      role: 'Engineer',
      reportsToId: 'tm-tl-1',
      siteId: 'site-ggn',
      shift: 'Morning',
      specialization: 'AD / IAM & Security Patching',
      contactExt: 'ext. 4104',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-eng-1',
    },
    {
      id: 'tm-eng-5',
      empCode: 'IT-2015',
      name: 'Amitabh Tiwari',
      role: 'Engineer',
      reportsToId: 'tm-tl-1',
      siteId: 'site-noi',
      shift: 'Morning',
      specialization: 'SysAdmin & Asset Provisioning',
      contactExt: 'ext. 4201',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-eng-6',
    },
    {
      id: 'tm-eng-6',
      empCode: 'IT-2016',
      name: 'Meera Joshi',
      role: 'Engineer',
      reportsToId: 'tm-tl-1',
      siteId: 'site-noi',
      shift: 'Afternoon',
      specialization: 'Avaya Dialer & Headsets',
      contactExt: 'ext. 4202',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-eng-5',
    },
    {
      id: 'tm-eng-7',
      empCode: 'IT-2017',
      name: 'Deepak Yadav',
      role: 'Engineer',
      reportsToId: 'tm-tl-1',
      siteId: 'site-noi',
      shift: 'Night',
      specialization: 'Desktop L1 / Floor Support',
      contactExt: 'ext. 4203',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-eng-5',
    },
    {
      id: 'tm-eng-8',
      empCode: 'IT-2018',
      name: 'Harsha Gowda',
      role: 'Engineer',
      reportsToId: 'tm-tl-1',
      siteId: 'site-blr',
      shift: 'Morning',
      specialization: 'Citrix VDI & Thin Clients',
      contactExt: 'ext. 4301',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-eng-9',
    },
    {
      id: 'tm-eng-9',
      empCode: 'IT-2019',
      name: 'Arvind Menon',
      role: 'Engineer',
      reportsToId: 'tm-tl-1',
      siteId: 'site-blr',
      shift: 'Afternoon',
      specialization: 'Network & SD-WAN L2',
      contactExt: 'ext. 4302',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-eng-8',
    },
    {
      id: 'tm-eng-10',
      empCode: 'IT-2020',
      name: 'Sneha Patil',
      role: 'Engineer',
      reportsToId: 'tm-tl-1',
      siteId: 'site-pun',
      shift: 'Morning',
      specialization: 'Desktop Imaging & Endpoint Lead',
      contactExt: 'ext. 4401',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-eng-11',
    },
    {
      id: 'tm-eng-11',
      empCode: 'IT-2021',
      name: 'Pratik Kulkarni',
      role: 'Engineer',
      reportsToId: 'tm-tl-1',
      siteId: 'site-pun',
      shift: 'Afternoon',
      specialization: 'Five9 Dialer & Desktop L1',
      contactExt: 'ext. 4402',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-eng-10',
    },
    {
      id: 'tm-eng-12',
      empCode: 'IT-2022',
      name: 'Farhan Sheikh',
      role: 'Engineer',
      reportsToId: 'tm-tl-1',
      siteId: 'site-blr',
      shift: 'Night',
      specialization: 'NOC Monitoring & L1 Support',
      contactExt: 'ext. 4303',
      active: true,
      availabilityStatus: 'Available',
      leaveFrom: null,
      leaveTo: null,
      leaveReason: '',
      backupMemberId: 'tm-eng-8',
    },
  ];

  const tasks: DailyTask[] = [
    {
      id: 'task-101',
      ticketRef: 'INC-4821',
      date: today,
      etaAt: localEtaOffset(1),
      siteId: 'site-blr',
      building: 'Wing A',
      processId: 'proc-blr-1',
      processName: 'Enterprise SaaS Tier-2 Tech Support',
      shift: 'Morning',
      category: 'Desktop / VDI',
      priority: 'P1 Critical',
      title: 'Citrix VDI gateway latency spike on Wing A 42 seats',
      details:
        'Agents reporting 4-second freeze on CRM screen pops during 09:30 login wave. Packet capture shared with Citrix NetScaler vendor.',
      assigneeId: 'tm-eng-8',
      submittedById: 'tm-eng-8',
      status: 'Blocked',
      hoursSpent: 3.5,
      blockerNote:
        'Waiting on ISP ACT Enterprise BGP route flap RCA and NetScaler firmware hotfix window.',
      handoverNote:
        'Afternoon shift to monitor Wing A ThinClient pool 02 and shift urgent voice agents to Wing B spare bays.',
      managerReview: 'Escalated',
      managerComment: 'Escalate to ACT NOC head if latency stays >45ms past 14:00 IST.',
      history: [
        {
          id: 'ev-1',
          timestamp: nowIso,
          actorName: 'Harsha Gowda',
          actorRole: 'Engineer',
          action: 'Logged P1 Incident',
          note: 'Flagged Blocked waiting on ACT BGP RCA.',
        },
        {
          id: 'ev-2',
          timestamp: nowIso,
          actorName: 'Rajesh Verma',
          actorRole: 'Senior Manager IT',
          action: 'Escalated',
          note: 'Marked Escalated for ACT NOC vendor call.',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task-111',
      ticketRef: 'REQ-7740',
      date: today,
      etaAt: localEtaOffset(1.5),
      siteId: 'site-ggn',
      building: 'Building B (Cyber Annex)',
      processId: 'proc-ggn-3',
      processName: 'Global E-Commerce Trust & Safety',
      shift: 'Night',
      category: 'Desktop / VDI',
      priority: 'P1 Critical',
      title: 'Replace 12 frozen thin-client Citrix profiles before Night shift login',
      details:
        'Assigned earlier before Karthik applied for Planned Medical Leave today. ETA approaching.',
      assigneeId: 'tm-eng-3',
      submittedById: 'tm-tl-1',
      status: 'Pending',
      hoursSpent: 0,
      blockerNote: 'Assignee Karthik Iyer is On Leave today — needs reassignment before shift start.',
      handoverNote: 'Backup Neha Bansal or Priya Sharma can complete profile reset.',
      managerReview: 'Pending Review',
      managerComment: '',
      history: [
        {
          id: 'ev-3',
          timestamp: nowIso,
          actorName: 'Siddharth Kulkarni',
          actorRole: 'TL',
          action: 'Created Task',
          note: 'Assigned to Karthik Iyer for Building B Trust & Safety process.',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task-102',
      ticketRef: 'CHG-1190',
      date: today,
      etaAt: localEtaOffset(4),
      siteId: 'site-noi',
      building: 'Tower 2',
      processId: 'proc-noi-1',
      processName: 'US Healthcare Revenue Cycle',
      shift: 'Morning',
      category: 'Client Onboarding',
      priority: 'P2 High',
      title: 'Pre-stage 60 dual-monitor workstations for US Healthcare Ramp',
      details:
        'VLAN 140 port tagging verified across Tower 2 Bay A and B. USB ports locked via Intune compliance policy.',
      assigneeId: 'tm-eng-5',
      submittedById: 'tm-am-1',
      status: 'Completed',
      hoursSpent: 6.0,
      blockerNote: '',
      handoverNote:
        'All 60 endpoints tested with client VPN; ready for QA UAT sign-off tomorrow.',
      managerReview: 'Reviewed',
      managerComment: 'Good pace. Ensure headset inventory count matches 60 spare units.',
      history: [
        {
          id: 'ev-4',
          timestamp: nowIso,
          actorName: 'Vikramaditya Nair',
          actorRole: 'AM',
          action: 'Logged Completed',
          note: '60 Tower 2 workstations staged & verified.',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task-103',
      ticketRef: 'INC-4819',
      date: today,
      etaAt: localEtaOffset(3),
      siteId: 'site-ggn',
      building: 'Building A (Udyog Vihar)',
      processId: 'proc-ggn-1',
      processName: 'US Telecom Retention Voice',
      shift: 'Morning',
      category: 'Network / ISP',
      priority: 'P2 High',
      title: 'Primary Tata ILL circuit BGP flap check & SD-WAN failover test',
      details:
        'Automated failover shifted voice traffic to Airtel 1Gbps link with zero dropped calls during 08:15 micro-flap.',
      assigneeId: 'tm-eng-1',
      submittedById: 'tm-eng-1',
      status: 'Completed',
      hoursSpent: 2.5,
      blockerNote: '',
      handoverNote: 'Tata link stable since 08:40; SNMP alert threshold adjusted.',
      managerReview: 'Reviewed',
      managerComment: '',
      history: [
        {
          id: 'ev-5',
          timestamp: nowIso,
          actorName: 'Rohan Malhotra',
          actorRole: 'Engineer',
          action: 'Completed',
          note: 'Zero dropped calls verified across Building A voice bays.',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task-104',
      ticketRef: 'SEC-904',
      date: today,
      etaAt: localEtaOffset(2),
      siteId: 'site-ggn',
      building: 'Building A (Udyog Vihar)',
      processId: 'proc-ggn-2',
      processName: 'UK Retail Banking Fraud Desk',
      shift: 'Morning',
      category: 'Security / Patching',
      priority: 'P2 High',
      title: 'CrowdStrike & monthly Windows cumulative patch verification (Floor 3)',
      details:
        '192 endpoints verified compliant; 8 offline systems flagged for afternoon shift wake-on-LAN.',
      assigneeId: 'tm-eng-4',
      submittedById: 'tm-eng-4',
      status: 'In Progress',
      hoursSpent: 4.0,
      blockerNote: '',
      handoverNote:
        'List of 8 seat numbers pinned for Afternoon team to patch during break window.',
      managerReview: 'Pending Review',
      managerComment: '',
      history: [
        {
          id: 'ev-6',
          timestamp: nowIso,
          actorName: 'Neha Bansal',
          actorRole: 'Engineer',
          action: 'In Progress',
          note: '192/200 endpoints verified compliant.',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task-105',
      ticketRef: 'REQ-7712',
      date: today,
      etaAt: localEtaOffset(5),
      siteId: 'site-noi',
      building: 'Tower 1',
      processId: 'proc-noi-2',
      processName: 'Domestic Fintech Collections',
      shift: 'Afternoon',
      category: 'Dialer / VoIP',
      priority: 'P2 High',
      title: 'Avaya Aura softphone registration audit for 45 new hires',
      details:
        'Provisioned SIP extensions 6100-6144 and validated Plantronics QD audio profiles.',
      assigneeId: 'tm-eng-6',
      submittedById: 'tm-eng-6',
      status: 'In Progress',
      hoursSpent: 3.0,
      blockerNote: '',
      handoverNote:
        '32 of 45 extensions tested live; remaining 13 pending HR batch ID confirmation.',
      managerReview: 'Pending Review',
      managerComment: '',
      history: [
        {
          id: 'ev-7',
          timestamp: nowIso,
          actorName: 'Meera Joshi',
          actorRole: 'Engineer',
          action: 'In Progress',
          note: '32/45 extensions live in Tower 1.',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task-106',
      ticketRef: 'CHG-1194',
      date: today,
      etaAt: localEtaOffset(6),
      siteId: 'site-pun',
      building: 'Block C (Floor 5)',
      processId: 'proc-pun-1',
      processName: 'US Auto Insurance Policy Desk',
      shift: 'Morning',
      category: 'Hardware / Assets',
      priority: 'P3 Normal',
      title: 'Windows 11 24H2 image deployment — Pune Bays C & D (28 units)',
      details:
        'PXE boot imaging completed for 28 Dell OptiPlex micro towers; BitLocker recovery keys escrowed to AD.',
      assigneeId: 'tm-eng-10',
      submittedById: 'tm-eng-10',
      status: 'Completed',
      hoursSpent: 5.5,
      blockerNote: '',
      handoverNote: 'Bay E (20 units) scheduled for tomorrow morning shift.',
      managerReview: 'Reviewed',
      managerComment: '',
      history: [
        {
          id: 'ev-8',
          timestamp: nowIso,
          actorName: 'Sneha Patil',
          actorRole: 'Engineer',
          action: 'Completed',
          note: '28 units imaged & escrowed.',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task-107',
      ticketRef: 'OPS-310',
      date: today,
      etaAt: localEtaOffset(4),
      siteId: 'site-ggn',
      building: 'Building A (Udyog Vihar)',
      processId: 'proc-ggn-2',
      processName: 'UK Retail Banking Fraud Desk',
      shift: 'General',
      category: 'Client Onboarding',
      priority: 'P2 High',
      title: 'ISO 27001 physical & clean-desk IT compliance walkthrough',
      details:
        'Reviewed Floor 2–4 badge reader logs, camera retention (90 days), and server room biometric audit with DM & Facilities.',
      assigneeId: 'tm-dm-1',
      submittedById: 'tm-dm-1',
      status: 'Completed',
      hoursSpent: 3.0,
      blockerNote: '',
      handoverNote: '1 biometric door sensor on Floor 3 MDF needs vendor recalibration on Friday.',
      managerReview: 'Reviewed',
      managerComment: 'Share audit checklist PDF before 18:00.',
      history: [
        {
          id: 'ev-9',
          timestamp: nowIso,
          actorName: 'Ananya Deshmukh',
          actorRole: 'DM',
          action: 'Completed',
          note: 'Walkthrough done with Facilities.',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task-108',
      ticketRef: 'INC-4825',
      date: today,
      etaAt: localEtaOffset(-1), // Overdue ETA sample
      siteId: 'site-blr',
      building: 'Wing A',
      processId: 'proc-blr-1',
      processName: 'Enterprise SaaS Tier-2 Tech Support',
      shift: 'Afternoon',
      category: 'Network / ISP',
      priority: 'P1 Critical',
      title: 'Coordinate Wing A switch port diagnostics & shift handover',
      details:
        'Reviewing uplink SFP transceiver CRC errors on Distribution Switch 2 with Arvind.',
      assigneeId: 'tm-tl-1',
      submittedById: 'tm-tl-1',
      status: 'In Progress',
      hoursSpent: 2.0,
      blockerNote: 'Spare 10G SFP+ module requested from Gurugram buffer stock.',
      handoverNote:
        'Night shift to execute 15-min port swap at 02:00 IST low-volume window.',
      managerReview: 'Pending Review',
      managerComment: '',
      history: [
        {
          id: 'ev-10',
          timestamp: nowIso,
          actorName: 'Siddharth Kulkarni',
          actorRole: 'TL',
          action: 'Logged Update',
          note: 'Awaiting 10G SFP+ spare dispatch.',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task-109',
      ticketRef: 'INC-4808',
      date: yesterday,
      etaAt: `${yesterday}T21:00`,
      siteId: 'site-ggn',
      building: 'Building A (Udyog Vihar)',
      processId: 'proc-ggn-1',
      processName: 'US Telecom Retention Voice',
      shift: 'Afternoon',
      category: 'Dialer / VoIP',
      priority: 'P2 High',
      title: 'Genesys WebRTC audio jitter investigation on Floor 2',
      details:
        'Updated QoS DSCP markings on Floor 2 PoE switches; MOS score restored from 3.4 to 4.3.',
      assigneeId: 'tm-eng-2',
      submittedById: 'tm-eng-2',
      status: 'Completed',
      hoursSpent: 4.5,
      blockerNote: '',
      handoverNote: 'Closed after 4-hour clean call sampling.',
      managerReview: 'Reviewed',
      managerComment: '',
      history: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'task-110',
      ticketRef: 'REQ-7690',
      date: yesterday,
      etaAt: `${yesterday}T05:00`,
      siteId: 'site-noi',
      building: 'Tower 3',
      processId: 'proc-noi-3',
      processName: 'Insurance Claims Backoffice',
      shift: 'Night',
      category: 'AD / Access',
      priority: 'P3 Normal',
      title: 'Nightly dormant AD account & VPN token revocation batch',
      details:
        'Disabled 19 separated agent accounts per HR attrition feed; reclaimed 19 M365 & Genesys seats.',
      assigneeId: 'tm-eng-7',
      submittedById: 'tm-eng-7',
      status: 'Completed',
      hoursSpent: 2.0,
      blockerNote: '',
      handoverNote: 'Reclaimed license count updated in asset register.',
      managerReview: 'Reviewed',
      managerComment: '',
      history: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const projects: ItProject[] = [
    {
      id: 'proj-1',
      code: 'PRJ-2026-01',
      title: 'Noida 150-Seat Healthcare Client Ramp (Tower 2)',
      description:
        'End-to-end IT infrastructure readiness: isolated VLAN segmentation, 150 dual-monitor endpoints, Avaya SIP trunks, and HIPAA clean-room compliance.',
      siteIds: ['site-noi'],
      ownerId: 'tm-am-1',
      leadEngineerIds: ['tm-eng-5', 'tm-eng-6'],
      priority: 'Critical',
      health: 'On Track',
      startDate: localDateOffset(-18),
      targetDate: localDateOffset(9),
      seatsImpacted: 150,
      progressPercent: 75,
      riskSummary:
        'Headset shipment batch #2 clearing customs; 25 spare units temporarily borrowed from Gurugram.',
      milestones: [
        {
          id: 'ms-1',
          title: 'Dedicated Client VLAN & Firewall ACLs',
          ownerId: 'tm-am-1',
          dueDate: localDateOffset(-10),
          completed: true,
        },
        {
          id: 'ms-2',
          title: 'Structured Cabling & PoE Switch Stacking',
          ownerId: 'tm-eng-5',
          dueDate: localDateOffset(-5),
          completed: true,
        },
        {
          id: 'ms-3',
          title: '150 Workstation Imaging & Intune Lock',
          ownerId: 'tm-eng-5',
          dueDate: localDateOffset(-1),
          completed: true,
        },
        {
          id: 'ms-4',
          title: 'Client UAT, Pen-Test Sign-off & Go-Live',
          ownerId: 'tm-eng-6',
          dueDate: localDateOffset(9),
          completed: false,
        },
      ],
      updates: [
        {
          id: 'pu-1',
          authorId: 'tm-am-1',
          date: today,
          summary:
            '60 Tower 2 Bay A/B workstations passed client VPN throughput and Avaya SIP audio tests.',
          healthSnapshot: 'On Track',
          createdAt: nowIso,
        },
        {
          id: 'pu-2',
          authorId: 'tm-dm-1',
          date: yesterday,
          summary:
            'Approved transfer of 25 Jabra headsets from GGN buffer to cover Phase 1 training batch.',
          healthSnapshot: 'On Track',
          createdAt: nowIso,
        },
      ],
      updatedAt: nowIso,
    },
    {
      id: 'proj-2',
      code: 'PRJ-2026-02',
      title: 'Multi-Site SD-WAN & Dual-ISP Failover Hardening',
      description:
        'Upgrade edge appliances across Gurugram, Noida, and Bengaluru for sub-second voice trunk failover during ISP brownouts.',
      siteIds: ['site-ggn', 'site-noi', 'site-blr'],
      ownerId: 'tm-dm-1',
      leadEngineerIds: ['tm-eng-1', 'tm-eng-9'],
      priority: 'Critical',
      health: 'At Risk',
      startDate: localDateOffset(-25),
      targetDate: localDateOffset(14),
      seatsImpacted: 1540,
      progressPercent: 60,
      riskSummary:
        'Bengaluru ACT Enterprise BGP peering showing intermittent packet loss; vendor escalation ticket open.',
      milestones: [
        {
          id: 'ms-5',
          title: 'Gurugram SD-WAN Cutover & Failover Drill',
          ownerId: 'tm-eng-1',
          dueDate: localDateOffset(-12),
          completed: true,
        },
        {
          id: 'ms-6',
          title: 'Noida Secondary Fiber BGP Peer Setup',
          ownerId: 'tm-am-1',
          dueDate: localDateOffset(-4),
          completed: true,
        },
        {
          id: 'ms-7',
          title: 'Bengaluru Wing A/B Edge Appliance Swap',
          ownerId: 'tm-eng-9',
          dueDate: localDateOffset(4),
          completed: false,
        },
        {
          id: 'ms-8',
          title: 'Cross-Site Automated Failover Audit Report',
          ownerId: 'tm-dm-1',
          dueDate: localDateOffset(14),
          completed: false,
        },
      ],
      updates: [
        {
          id: 'pu-3',
          authorId: 'tm-eng-1',
          date: today,
          summary:
            'Gurugram failover verified with 0 dropped calls during morning Tata micro-flap.',
          healthSnapshot: 'At Risk',
          createdAt: nowIso,
        },
      ],
      updatedAt: nowIso,
    },
    {
      id: 'proj-3',
      code: 'PRJ-2026-03',
      title: 'Zero-Trust NAC & BitLocker Escrow Rollout',
      description:
        'Enforce 802.1X port authentication and BitLocker key escrow across all 4 BPO delivery centers ahead of Q1 ISO 27001 surveillance audit.',
      siteIds: ['site-ggn', 'site-noi', 'site-blr', 'site-pun'],
      ownerId: 'tm-tl-1',
      leadEngineerIds: ['tm-eng-4', 'tm-eng-10'],
      priority: 'High',
      health: 'On Track',
      startDate: localDateOffset(-30),
      targetDate: localDateOffset(20),
      seatsImpacted: 1800,
      progressPercent: 50,
      riskSummary:
        'Legacy thin clients in Bengaluru Wing A require RADIUS bypass exceptions documented.',
      milestones: [
        {
          id: 'ms-9',
          title: 'RADIUS Policy & AD Group Mapping',
          ownerId: 'tm-eng-4',
          dueDate: localDateOffset(-15),
          completed: true,
        },
        {
          id: 'ms-10',
          title: 'Gurugram & Pune BitLocker Key Escrow',
          ownerId: 'tm-eng-10',
          dueDate: localDateOffset(-2),
          completed: true,
        },
        {
          id: 'ms-11',
          title: 'Noida & Bengaluru Switch 802.1X Enforcement',
          ownerId: 'tm-tl-1',
          dueDate: localDateOffset(10),
          completed: false,
        },
        {
          id: 'ms-12',
          title: 'Audit Evidence Pack Sign-Off',
          ownerId: 'tm-dm-1',
          dueDate: localDateOffset(20),
          completed: false,
        },
      ],
      updates: [
        {
          id: 'pu-4',
          authorId: 'tm-eng-4',
          date: today,
          summary:
            '192 Floor 3 Gurugram systems confirmed compliant; remaining 8 scheduled for afternoon shift.',
          healthSnapshot: 'On Track',
          createdAt: nowIso,
        },
      ],
      updatedAt: nowIso,
    },
    {
      id: 'proj-4',
      code: 'PRJ-2026-04',
      title: 'Pune Windows 11 24H2 Endpoint Refresh (Batch 2)',
      description:
        'Replace aging Win10 workstations across Pune Floor 5 Bays C, D, and E with standardized Win11 24H2 images and dual-display mounts.',
      siteIds: ['site-pun'],
      ownerId: 'tm-eng-10',
      leadEngineerIds: ['tm-eng-10', 'tm-eng-11'],
      priority: 'Standard',
      health: 'On Track',
      startDate: localDateOffset(-10),
      targetDate: localDateOffset(6),
      seatsImpacted: 120,
      progressPercent: 75,
      riskSummary: 'No critical blockers; Bay E window aligned with weekend non-production hours.',
      milestones: [
        {
          id: 'ms-13',
          title: 'Golden Image & Five9 Plugin Packaging',
          ownerId: 'tm-eng-10',
          dueDate: localDateOffset(-7),
          completed: true,
        },
        {
          id: 'ms-14',
          title: 'Bay C (45 Seats) Cutover',
          ownerId: 'tm-eng-11',
          dueDate: localDateOffset(-3),
          completed: true,
        },
        {
          id: 'ms-15',
          title: 'Bay D (45 Seats) Cutover',
          ownerId: 'tm-eng-10',
          dueDate: today,
          completed: true,
        },
        {
          id: 'ms-16',
          title: 'Bay E (30 Seats) & Old Asset Decommission',
          ownerId: 'tm-eng-11',
          dueDate: localDateOffset(6),
          completed: false,
        },
      ],
      updates: [
        {
          id: 'pu-5',
          authorId: 'tm-eng-10',
          date: today,
          summary: 'Bay D imaging wrapped ahead of 14:00 target; all BitLocker keys verified in AD.',
          healthSnapshot: 'On Track',
          createdAt: nowIso,
        },
      ],
      updatedAt: nowIso,
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud-1',
      timestamp: nowIso,
      actorUserId: 'system',
      actorName: 'Rajesh Verma',
      actorRole: 'Senior Manager IT',
      action: 'TASK_ESCALATED',
      entityType: 'Task',
      entityRef: 'INC-4821',
      siteId: 'site-blr',
      summary: 'Escalated BLR-03 Wing A Citrix VDI latency incident for ACT NOC vendor bridge.',
    },
    {
      id: 'aud-2',
      timestamp: nowIso,
      actorUserId: 'system',
      actorName: 'Siddharth Kulkarni',
      actorRole: 'TL',
      action: 'ROSTER_LEAVE_UPDATED',
      entityType: 'TeamRoster',
      entityRef: 'IT-2013',
      siteId: 'site-ggn',
      summary: 'Marked Karthik Iyer On Leave (Planned Medical Leave); pending task REQ-7740 flagged for handover.',
    },
  ];

  return {
    version: 4,
    organizationName: 'BPO Enterprise IT Operations',
    configOptions: defaultConfigOptions(),
    adminAuth: {
      passcodeHash: null,
      salt: null,
      updatedAt: null,
    },
    users: [],
    emailSettings: defaultEmailSettings(),
    emailLogs: [],
    auditLogs,
    sites,
    team,
    tasks,
    projects,
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getVaultKey(): Buffer {
  const envKey = process.env.EMAIL_ENCRYPTION_KEY?.trim();
  if (envKey && envKey.length >= 16) {
    return crypto.createHash('sha256').update(envKey).digest();
  }
  ensureDataDir();
  if (fs.existsSync(VAULT_KEY_PATH)) {
    const hex = fs.readFileSync(VAULT_KEY_PATH, 'utf-8').trim();
    if (/^[0-9a-f]{64}$/i.test(hex)) {
      return Buffer.from(hex, 'hex');
    }
  }
  const fresh = crypto.randomBytes(32);
  fs.writeFileSync(VAULT_KEY_PATH, fresh.toString('hex'), { encoding: 'utf-8', mode: 0o600 });
  return fresh;
}

export function encryptSecret(plainText: string): string {
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(cipherText: string | null | undefined): string {
  if (!cipherText) return '';
  const parts = cipherText.split('.');
  if (parts.length !== 3) return '';
  try {
    const key = getVaultKey();
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const data = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function appendAuditLog(
  db: OpsDatabase,
  entry: {
    actorUserId: string;
    actorName: string;
    actorRole: TeamRole;
    action: string;
    entityType: AuditEntityType;
    entityRef: string;
    siteId?: string | null;
    summary: string;
  }
): void {
  const item: AuditLogEntry = {
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    actorUserId: entry.actorUserId,
    actorName: entry.actorName,
    actorRole: entry.actorRole,
    action: entry.action,
    entityType: entry.entityType,
    entityRef: entry.entityRef,
    siteId: entry.siteId ?? null,
    summary: entry.summary,
  };
  db.auditLogs.unshift(item);
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(0, 500);
  }
}

export function sanitizeUser(u: StoredUserAccount): UserAccount {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    siteAccessMode: u.siteAccessMode,
    assignedSiteIds: u.assignedSiteIds,
    linkedMemberId: u.linkedMemberId,
    permissions: resolveUserPermissions(u),
    active: u.active,
    mustChangePassword: u.mustChangePassword,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
  };
}

export function sanitizeEmailSettings(s: StoredEmailSettings): EmailSettingsPublic {
  const envSmtpActive = Boolean(process.env.SMTP_HOST && process.env.SMTP_PASS);
  return {
    enabled: s.enabled,
    providerPreset: s.providerPreset,
    smtpHost: process.env.SMTP_HOST?.trim() || s.smtpHost,
    smtpPort: Number(process.env.SMTP_PORT) || s.smtpPort,
    smtpSecure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : s.smtpSecure,
    smtpUser: process.env.SMTP_USER?.trim() || s.smtpUser,
    hasSmtpPass: Boolean(process.env.SMTP_PASS?.trim() || s.smtpPassEncrypted),
    envSmtpActive,
    fromName: s.fromName,
    fromEmail: process.env.SMTP_FROM?.trim() || s.fromEmail,
    toRecipients: s.toRecipients,
    ccRecipients: s.ccRecipients,
    autoDigestEnabled: s.autoDigestEnabled,
    scheduleTimes: s.scheduleTimes,
    includeDays: s.includeDays,
    sendBlockerAlerts: s.sendBlockerAlerts,
    includeMissingStandupList: s.includeMissingStandupList,
    includeProjectsSummary: s.includeProjectsSummary,
    subjectPrefix: s.subjectPrefix,
  };
}

function migrateDatabaseInPlace(parsed: OpsDatabase): OpsDatabase {
  const seed = createSeedDatabase();
  const seedSiteMap = new Map(seed.sites.map((s) => [s.id, s]));

  const defaults = defaultConfigOptions();
  if (!parsed.configOptions) {
    parsed.configOptions = defaults;
  } else {
    if (!Array.isArray(parsed.configOptions.taskCategories) || parsed.configOptions.taskCategories.length === 0) {
      parsed.configOptions.taskCategories = defaults.taskCategories;
    }
    if (!Array.isArray(parsed.configOptions.shifts) || parsed.configOptions.shifts.length === 0) {
      parsed.configOptions.shifts = defaults.shifts;
    }
    if (!Array.isArray(parsed.configOptions.specializations) || parsed.configOptions.specializations.length === 0) {
      parsed.configOptions.specializations = defaults.specializations;
    }
    if (!Array.isArray(parsed.configOptions.processTiers) || parsed.configOptions.processTiers.length === 0) {
      parsed.configOptions.processTiers = defaults.processTiers;
    }
  }
  if (!Array.isArray(parsed.users)) parsed.users = [];
  for (const u of parsed.users) {
    u.permissions = resolveUserPermissions(u);
  }
  if (!parsed.emailSettings) parsed.emailSettings = defaultEmailSettings();
  if (!Array.isArray(parsed.emailSettings.lastAutoSentDateSlots)) {
    parsed.emailSettings.lastAutoSentDateSlots = [];
  }
  if (!Array.isArray(parsed.emailLogs)) parsed.emailLogs = [];
  if (!Array.isArray(parsed.auditLogs)) parsed.auditLogs = [];

  for (const s of parsed.sites) {
    const seedSite = seedSiteMap.get(s.id);
    if (!Array.isArray(s.buildings) || s.buildings.length === 0) {
      s.buildings = seedSite?.buildings || [s.floors || 'Main Building'];
    }
    if (!Array.isArray(s.processes)) {
      s.processes = seedSite?.processes || [];
    }
  }

  for (const m of parsed.team) {
    if (!m.availabilityStatus) m.availabilityStatus = 'Available';
    if (m.leaveFrom === undefined) m.leaveFrom = null;
    if (m.leaveTo === undefined) m.leaveTo = null;
    if (m.leaveReason === undefined) m.leaveReason = '';
    if (m.backupMemberId === undefined) m.backupMemberId = null;
  }

  for (const t of parsed.tasks) {
    if (!t.etaAt) t.etaAt = `${t.date}T19:00`;
    if (t.building === undefined) t.building = '';
    if (t.processId === undefined) t.processId = null;
    if (t.processName === undefined) t.processName = '';
    if (!Array.isArray(t.history)) t.history = [];
  }

  return parsed;
}

export function loadDatabase(): OpsDatabase {
  ensureDataDir();
  if (!fs.existsSync(DB_PATH)) {
    const seed = createSeedDatabase();
    saveDatabaseSync(seed);
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as OpsDatabase;
    if (!parsed || !Array.isArray(parsed.sites) || !Array.isArray(parsed.team)) {
      throw new Error('Invalid database structure');
    }
    return migrateDatabaseInPlace(parsed);
  } catch {
    const backupPath = `${DB_PATH}.corrupt-${Date.now()}`;
    if (fs.existsSync(DB_PATH)) {
      fs.copyFileSync(DB_PATH, backupPath);
    }
    const seed = createSeedDatabase();
    saveDatabaseSync(seed);
    return seed;
  }
}

function saveDatabaseSync(db: OpsDatabase): void {
  ensureDataDir();
  const tmpPath = `${DB_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_PATH);
}

export async function mutateDatabase<T>(fn: (db: OpsDatabase) => T): Promise<T> {
  let result!: T;
  writeQueue = writeQueue.then(() => {
    const db = loadDatabase();
    result = fn(db);
    saveDatabaseSync(db);
  });
  await writeQueue;
  return result;
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return { hash: derived, salt: usedSalt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function createUserToken(userId: string, role: TeamRole): string {
  const payload = JSON.stringify({
    uid: userId,
    role,
    iat: Date.now(),
    exp: Date.now() + 1000 * 60 * 60 * 12,
  });
  const encoded = Buffer.from(payload).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyUserToken(
  token: string | undefined
): { userId: string; role: TeamRole } | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      uid?: string;
      role?: TeamRole;
      exp?: number;
    };
    if (
      parsed &&
      typeof parsed.uid === 'string' &&
      typeof parsed.role === 'string' &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Date.now()
    ) {
      return { userId: parsed.uid, role: parsed.role };
    }
    return null;
  } catch {
    return null;
  }
}

export function getNetworkInfo(port: number): NetworkInfo {
  const interfaces = os.networkInterfaces();
  const urls: string[] = [];
  for (const name of Object.keys(interfaces)) {
    const nets = interfaces[name];
    if (!nets) continue;
    for (const net of nets) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  if (urls.length === 0) {
    urls.push(`http://localhost:${port}`);
  }
  return {
    port,
    hostname: os.hostname(),
    urls,
  };
}
