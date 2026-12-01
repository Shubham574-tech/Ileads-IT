import crypto from 'crypto';
import nodemailer from 'nodemailer';
import type { DailyTask, EmailLogEntry, OpsDatabase } from '../src/types.ts';
import { decryptSecret, loadDatabase, mutateDatabase } from './store.ts';

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function localDateNow(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function localTimeHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function resolveSmtpTransportConfig(db: OpsDatabase) {
  const s = db.emailSettings;
  const host = process.env.SMTP_HOST?.trim() || s.smtpHost;
  const port = Number(process.env.SMTP_PORT) || s.smtpPort || 587;
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE === 'true'
    : Boolean(s.smtpSecure);
  const user = process.env.SMTP_USER?.trim() || s.smtpUser;
  const pass = process.env.SMTP_PASS?.trim() || decryptSecret(s.smtpPassEncrypted);
  const fromEmail = process.env.SMTP_FROM?.trim() || s.fromEmail || user;
  const fromName = s.fromName || 'OpsLedger IT';

  return { host, port, secure, user, pass, fromEmail, fromName };
}

export function buildDigestEmailContent(db: OpsDatabase, targetDate?: string) {
  const date = targetDate || localDateNow();
  const dayTasks = db.tasks.filter((t) => t.date === date);
  const completed = dayTasks.filter((t) => t.status === 'Completed').length;
  const blocked = dayTasks.filter(
    (t) => t.status === 'Blocked' || t.managerReview === 'Escalated'
  );
  const activeStaff = db.team.filter((m) => m.active && m.role !== 'Senior Manager IT');
  const loggedIds = new Set(dayTasks.map((t) => t.assigneeId));
  const missingStaff = activeStaff.filter((m) => !loggedIds.has(m.id));
  const memberMap = new Map(db.team.map((m) => [m.id, m]));
  const siteMap = new Map(db.sites.map((s) => [s.id, s]));

  const onLeavePending = db.tasks.filter((t) => {
    if (t.status === 'Completed') return false;
    const owner = memberMap.get(t.assigneeId);
    return owner?.availabilityStatus === 'On Leave';
  });

  const nowMs = Date.now();
  const etaRiskTasks = db.tasks.filter((t) => {
    if (t.status === 'Completed' || !t.etaAt) return false;
    const etaMs = new Date(t.etaAt).getTime();
    return !Number.isNaN(etaMs) && etaMs - nowMs <= 2 * 60 * 60 * 1000;
  });

  const prefix = db.emailSettings.subjectPrefix || '[BPO IT Ops]';
  const subject = `${prefix} ${db.organizationName} Daily Digest — ${date} (${completed}/${dayTasks.length} Done, ${blocked.length} Blockers, ${onLeavePending.length} Leave Handover)`;

  // Plain text version
  const textLines: string[] = [];
  textLines.push(`${db.organizationName} — Daily Operations Digest (${date})`);
  textLines.push(
    `Summary: ${dayTasks.length} tasks logged | ${completed} completed | ${blocked.length} blockers/escalations | ${onLeavePending.length} on-leave handovers | ${etaRiskTasks.length} ETA risks | Standup coverage ${activeStaff.length - missingStaff.length}/${activeStaff.length}`
  );
  textLines.push('');

  if (onLeavePending.length > 0 || etaRiskTasks.length > 0) {
    textLines.push('URGENT ATTENTION (Leave Handovers & ETA Alerts):');
    for (const t of onLeavePending) {
      const owner = memberMap.get(t.assigneeId);
      const site = siteMap.get(t.siteId);
      textLines.push(
        `  - [ON LEAVE] ${t.ticketRef} (${site?.code || t.siteId} · ${t.processName || t.building}): ${t.title} — Assigned to ${owner?.name || ''} (On Leave) | ETA: ${t.etaAt}`
      );
    }
    for (const t of etaRiskTasks) {
      if (onLeavePending.some((x) => x.id === t.id)) continue;
      const owner = memberMap.get(t.assigneeId);
      const site = siteMap.get(t.siteId);
      textLines.push(
        `  - [ETA RISK] ${t.ticketRef} (${site?.code || t.siteId}): ${t.title} — Owner: ${owner?.name || ''} | ETA: ${t.etaAt}`
      );
    }
    textLines.push('');
  }

  for (const site of db.sites) {
    const sTasks = dayTasks.filter((t) => t.siteId === site.id);
    textLines.push(`[${site.code}] ${site.name} (${site.city} · ${site.buildings.length} Buildings · ${site.processes.length} Processes) — ${sTasks.length} updates`);
    if (sTasks.length === 0) {
      textLines.push('  - No updates logged today.');
    } else {
      for (const t of sTasks) {
        const owner = memberMap.get(t.assigneeId);
        const loc = [t.building, t.processName].filter(Boolean).join(' / ');
        textLines.push(
          `  - ${t.ticketRef} | ${t.shift}${loc ? ` | ${loc}` : ''} | ${t.status} | ${t.title} (${owner?.name || 'Unassigned'}, ${t.hoursSpent}h, ETA ${t.etaAt || 'N/A'})`
        );
        if (t.blockerNote) textLines.push(`    Blocker: ${t.blockerNote}`);
        if (t.handoverNote) textLines.push(`    Handover: ${t.handoverNote}`);
      }
    }
    textLines.push('');
  }

  if (db.emailSettings.includeProjectsSummary) {
    textLines.push('IT Projects & Rollouts:');
    for (const p of db.projects) {
      const owner = memberMap.get(p.ownerId);
      const sCodes = p.siteIds.map((id) => siteMap.get(id)?.code || id).join(', ');
      textLines.push(
        `  - ${p.code} (${sCodes}): ${p.title} — ${p.health} (${p.progressPercent}%, Due ${p.targetDate}, Owner: ${owner?.name || ''})`
      );
    }
    textLines.push('');
  }

  if (db.emailSettings.includeMissingStandupList && missingStaff.length > 0) {
    textLines.push(
      `Pending Daily Updates (${missingStaff.length}): ${missingStaff
        .map((m) => `${m.name} (${m.role})`)
        .join(', ')}`
    );
  }

  // Clean HTML version
  const siteRowsHtml = db.sites
    .map((site) => {
      const sTasks = dayTasks.filter((t) => t.siteId === site.id);
      const taskHtml =
        sTasks.length === 0
          ? `<p style="margin:6px 0 0;color:#64748b;font-size:13px;">No task updates logged for ${escapeHtml(date)}.</p>`
          : `<table width="100%" cellpadding="6" cellspacing="0" style="border-collapse:collapse;margin-top:8px;font-size:13px;">
              <thead>
                <tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;text-align:left;color:#475569;">
                  <th>Ref</th><th>Shift</th><th>Task</th><th>Owner</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${sTasks
                  .map((t) => {
                    const owner = memberMap.get(t.assigneeId);
                    const statusColor =
                      t.status === 'Completed'
                        ? '#15803d'
                        : t.status === 'Blocked'
                        ? '#b91c1c'
                        : '#1d4ed8';
                    return `<tr style="border-bottom:1px solid #f1f5f9;">
                      <td style="font-family:monospace;white-space:nowrap;">${escapeHtml(t.ticketRef)}</td>
                      <td style="white-space:nowrap;">${escapeHtml(t.shift)}</td>
                      <td>
                        <div style="font-weight:600;color:#0f172a;">${escapeHtml(t.title)}</div>
                        ${
                          t.blockerNote
                            ? `<div style="color:#b91c1c;font-size:12px;margin-top:2px;">Blocker: ${escapeHtml(t.blockerNote)}</div>`
                            : ''
                        }
                      </td>
                      <td style="white-space:nowrap;">${escapeHtml(owner?.name || 'Unassigned')}</td>
                      <td style="font-weight:600;color:${statusColor};white-space:nowrap;">${escapeHtml(t.status)}</td>
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>`;

      return `<div style="margin-bottom:20px;border:1px solid #e2e8f0;border-radius:8px;padding:14px;">
        <div style="font-weight:700;font-size:14px;color:#0f172a;">${escapeHtml(site.code)} — ${escapeHtml(site.name)} (${escapeHtml(site.city)})</div>
        ${taskHtml}
      </div>`;
    })
    .join('');

  const projectsHtml = db.emailSettings.includeProjectsSummary
    ? `<h3 style="margin:24px 0 8px;font-size:15px;color:#0f172a;">Active IT Projects</h3>
       <table width="100%" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-size:13px;border:1px solid #e2e8f0;">
         <thead>
           <tr style="background:#f8fafc;border-bottom:1px solid #e2e8f0;text-align:left;color:#475569;">
             <th>Code</th><th>Project</th><th>Sites</th><th>Health</th><th>Progress</th><th>Target</th>
           </tr>
         </thead>
         <tbody>
           ${db.projects
             .map((p) => {
               const sCodes = p.siteIds.map((id) => siteMap.get(id)?.code || id).join(', ');
               return `<tr style="border-bottom:1px solid #f1f5f9;">
                 <td style="font-family:monospace;">${escapeHtml(p.code)}</td>
                 <td style="font-weight:600;color:#0f172a;">${escapeHtml(p.title)}</td>
                 <td>${escapeHtml(sCodes)}</td>
                 <td>${escapeHtml(p.health)}</td>
                 <td style="font-family:monospace;">${p.progressPercent}%</td>
                 <td style="font-family:monospace;">${escapeHtml(p.targetDate)}</td>
               </tr>`;
             })
             .join('')}
         </tbody>
       </table>`
    : '';

  const missingHtml =
    db.emailSettings.includeMissingStandupList && missingStaff.length > 0
      ? `<div style="margin-top:20px;padding:12px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:13px;color:#92400e;">
           <strong>Pending Standup Updates (${missingStaff.length}):</strong>
           ${escapeHtml(missingStaff.map((m) => `${m.name} (${m.role})`).join(', '))}
         </div>`
      : '';

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:780px;margin:0 auto;color:#1e293b;line-height:1.5;">
    <div style="border-bottom:2px solid #0f172a;padding-bottom:12px;margin-bottom:18px;">
      <h2 style="margin:0;font-size:18px;color:#0f172a;">${escapeHtml(db.organizationName)} — Daily IT Operations Digest</h2>
      <div style="font-size:13px;color:#64748b;margin-top:4px;">Date: ${escapeHtml(date)} · Tasks: ${completed}/${dayTasks.length} Completed · Blockers: ${blocked.length} · Team Coverage: ${activeStaff.length - missingStaff.length}/${activeStaff.length}</div>
    </div>
    ${siteRowsHtml}
    ${projectsHtml}
    ${missingHtml}
  </div>`;

  return { subject, text: textLines.join('\n'), html };
}

async function appendEmailLog(entry: Omit<EmailLogEntry, 'id' | 'timestamp'>): Promise<EmailLogEntry> {
  const full: EmailLogEntry = {
    id: `eml-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  await mutateDatabase((db) => {
    db.emailLogs.unshift(full);
    if (db.emailLogs.length > 100) {
      db.emailLogs = db.emailLogs.slice(0, 100);
    }
  });
  return full;
}

export async function verifySmtpConnection(): Promise<{ ok: boolean; message: string }> {
  const db = loadDatabase();
  const cfg = resolveSmtpTransportConfig(db);
  if (!cfg.host) {
    return { ok: false, message: 'SMTP host is not configured.' };
  }
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
  });
  await transporter.verify();
  return { ok: true, message: `Connected to ${cfg.host}:${cfg.port} successfully.` };
}

export async function sendMailNow(options: {
  trigger: EmailLogEntry['trigger'];
  triggeredBy: string;
  toOverride?: string[];
  subject: string;
  text: string;
  html: string;
}): Promise<EmailLogEntry> {
  const db = loadDatabase();
  const cfg = resolveSmtpTransportConfig(db);
  const to = options.toOverride?.length ? options.toOverride : db.emailSettings.toRecipients;
  const cc = options.toOverride?.length ? [] : db.emailSettings.ccRecipients;

  if (!cfg.host || !cfg.fromEmail) {
    const errMsg = 'SMTP host and Sender Email must be configured before sending.';
    await appendEmailLog({
      trigger: options.trigger,
      subject: options.subject,
      recipients: to,
      status: 'Failed',
      message: errMsg,
      triggeredBy: options.triggeredBy,
    });
    throw new Error(errMsg);
  }

  if (to.length === 0) {
    const errMsg = 'At least one recipient email address is required.';
    await appendEmailLog({
      trigger: options.trigger,
      subject: options.subject,
      recipients: [],
      status: 'Failed',
      message: errMsg,
      triggeredBy: options.triggeredBy,
    });
    throw new Error(errMsg);
  }

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
    connectionTimeout: 12000,
    greetingTimeout: 12000,
  });

  try {
    const info = await transporter.sendMail({
      from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
      to: to.join(', '),
      cc: cc.length > 0 ? cc.join(', ') : undefined,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });

    return await appendEmailLog({
      trigger: options.trigger,
      subject: options.subject,
      recipients: [...to, ...cc],
      status: 'Sent',
      message: `Delivered (ID: ${info.messageId || 'ok'})`,
      triggeredBy: options.triggeredBy,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SMTP delivery failed';
    await appendEmailLog({
      trigger: options.trigger,
      subject: options.subject,
      recipients: [...to, ...cc],
      status: 'Failed',
      message: msg,
      triggeredBy: options.triggeredBy,
    });
    throw new Error(msg);
  }
}

export async function sendBlockerAlertIfEnabled(task: DailyTask, actorName: string): Promise<void> {
  const db = loadDatabase();
  const s = db.emailSettings;
  if (!s.enabled || !s.sendBlockerAlerts || s.toRecipients.length === 0) return;
  if (task.status !== 'Blocked' && task.priority !== 'P1 Critical') return;

  const site = db.sites.find((x) => x.id === task.siteId);
  const assignee = db.team.find((x) => x.id === task.assigneeId);
  const prefix = s.subjectPrefix || '[BPO IT Ops]';
  const subject = `${prefix} ALERT: ${task.priority} ${task.status} at ${site?.code || task.siteId} — ${task.ticketRef}`;
  const text = [
    `Priority / Blocker Alert (${task.date} · ${task.shift} Shift)`,
    `Site: ${site ? `${site.code} — ${site.name}` : task.siteId}`,
    `Ticket: ${task.ticketRef}`,
    `Task: ${task.title}`,
    `Owner: ${assignee ? `${assignee.name} (${assignee.role})` : 'Unassigned'}`,
    `Status: ${task.status} | Priority: ${task.priority}`,
    task.blockerNote ? `Blocker: ${task.blockerNote}` : '',
    task.handoverNote ? `Handover: ${task.handoverNote}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const html = `<div style="font-family:Arial,sans-serif;max-width:640px;color:#0f172a;">
    <h3 style="margin:0 0 8px;color:#b91c1c;">${escapeHtml(task.priority)} · ${escapeHtml(task.status)} (${escapeHtml(site?.code || task.siteId)})</h3>
    <p style="margin:4px 0;"><strong>Ticket:</strong> ${escapeHtml(task.ticketRef)} — ${escapeHtml(task.title)}</p>
    <p style="margin:4px 0;"><strong>Owner:</strong> ${escapeHtml(assignee ? `${assignee.name} (${assignee.role})` : 'Unassigned')} · <strong>Shift:</strong> ${escapeHtml(task.shift)}</p>
    ${task.blockerNote ? `<p style="margin:8px 0;padding:10px;background:#fef2f2;border:1px solid #fecaca;border-radius:6px;color:#991b1b;"><strong>Blocker:</strong> ${escapeHtml(task.blockerNote)}</p>` : ''}
    ${task.handoverNote ? `<p style="margin:6px 0;color:#475569;"><strong>Handover:</strong> ${escapeHtml(task.handoverNote)}</p>` : ''}
  </div>`;

  try {
    await sendMailNow({
      trigger: 'Blocker Alert',
      triggeredBy: actorName,
      subject,
      text,
      html,
    });
  } catch {
    // Error is recorded in emailLogs; do not block task API response
  }
}

export function startEmailScheduler(): void {
  setInterval(async () => {
    try {
      const db = loadDatabase();
      const s = db.emailSettings;
      if (!s.enabled || !s.autoDigestEnabled || s.toRecipients.length === 0) return;

      const now = new Date();
      const weekday = now.getDay();
      if (!s.includeDays.includes(weekday)) return;

      const today = localDateNow();
      const hhmm = localTimeHHMM();
      if (!s.scheduleTimes.includes(hhmm)) return;

      const slotKey = `${today}@${hhmm}`;
      if (s.lastAutoSentDateSlots.includes(slotKey)) return;

      // Mark slot first to prevent duplicate sends across ticks
      await mutateDatabase((draft) => {
        if (!draft.emailSettings.lastAutoSentDateSlots.includes(slotKey)) {
          draft.emailSettings.lastAutoSentDateSlots.unshift(slotKey);
          draft.emailSettings.lastAutoSentDateSlots = draft.emailSettings.lastAutoSentDateSlots.slice(0, 30);
        }
      });

      const digest = buildDigestEmailContent(db, today);
      await sendMailNow({
        trigger: 'Scheduled',
        triggeredBy: `Auto-Scheduler (${hhmm})`,
        subject: digest.subject,
        text: digest.text,
        html: digest.html,
      });
    } catch {
      // Errors recorded inside emailLogs
    }
  }, 30 * 1000);
}
