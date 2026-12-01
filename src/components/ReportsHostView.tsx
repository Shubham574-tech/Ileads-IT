import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Globe,
  Printer,
  RefreshCw,
  Shield,
} from 'lucide-react';
import { downloadAuthenticatedFile } from '../api.ts';
import { hasPermission } from '../permissions.ts';
import type {
  DailyTask,
  ItProject,
  NetworkInfo,
  Site,
  TeamMember,
  UserAccount,
} from '../types.ts';
import { todayLocalDate } from './StatusText.tsx';

interface ReportsHostViewProps {
  organizationName: string;
  sites: Site[];
  team: TeamMember[];
  tasks: DailyTask[];
  projects: ItProject[];
  network: NetworkInfo;
  currentUser: UserAccount;
  onUpdateOrgName: (name: string) => Promise<void>;
  onResetDemo: () => Promise<void>;
}

export function ReportsHostView({
  organizationName,
  sites,
  team,
  tasks,
  projects,
  network,
  currentUser,
  onUpdateOrgName,
  onResetDemo,
}: ReportsHostViewProps) {
  const [reportDate, setReportDate] = useState(todayLocalDate());
  const [copiedDigest, setCopiedDigest] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [orgDraft, setOrgDraft] = useState(organizationName);
  const [savingOrg, setSavingOrg] = useState(false);

  const memberMap = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);
  const canManageSettings = hasPermission(currentUser, 'settings', 'manage');
  const canExportCsv = hasPermission(currentUser, 'reports', 'write');
  const canBackup = hasPermission(currentUser, 'reports', 'manage');
  const canReadTasks = hasPermission(currentUser, 'tasks', 'read');
  const canReadProjects = hasPermission(currentUser, 'projects', 'read');

  const digestText = useMemo(() => {
    const dayTasks = tasks.filter((t) => t.date === reportDate);
    const completed = dayTasks.filter((t) => t.status === 'Completed').length;
    const blocked = dayTasks.filter(
      (t) => t.status === 'Blocked' || t.managerReview === 'Escalated'
    );

    const activeMembers = team.filter((m) => m.active && m.role !== 'Senior Manager IT');
    const loggedIds = new Set(dayTasks.map((t) => t.assigneeId));
    const missing = activeMembers.filter((m) => !loggedIds.has(m.id));

    const lines: string[] = [];
    lines.push(`${organizationName} — Daily IT Operations Digest (${reportDate})`);
    lines.push(
      `Tasks Logged: ${dayTasks.length} (${completed} Completed, ${blocked.length} Blocked/Escalated)`
    );
    lines.push('');

    for (const site of sites) {
      const sTasks = dayTasks.filter((t) => t.siteId === site.id);
      lines.push(`[${site.code}] ${site.name} (${site.city}) — ${sTasks.length} updates`);
      if (sTasks.length === 0) {
        lines.push('  - No entries logged for this date.');
      } else {
        for (const t of sTasks) {
          const owner = memberMap.get(t.assigneeId);
          lines.push(
            `  - ${t.ticketRef} | ${t.shift} | ${t.status} | ${t.title} (${owner?.name || 'Unassigned'}, ${t.hoursSpent}h)`
          );
          if (t.blockerNote) lines.push(`    Blocker: ${t.blockerNote}`);
        }
      }
      lines.push('');
    }

    lines.push('Active IT Projects Summary:');
    for (const p of projects) {
      const owner = memberMap.get(p.ownerId);
      lines.push(
        `  - ${p.code}: ${p.title} [${p.health} · ${p.progressPercent}% · Target ${p.targetDate} · Owner: ${owner?.name || ''}]`
      );
    }

    if (missing.length > 0) {
      lines.push('');
      lines.push(
        `Pending Standup Updates (${missing.length}): ${missing
          .map((m) => `${m.name} (${m.role})`)
          .join(', ')}`
      );
    }

    return lines.join('\n');
  }, [organizationName, sites, team, tasks, projects, reportDate, memberMap]);

  const handleCopyDigest = async () => {
    await navigator.clipboard.writeText(digestText);
    setCopiedDigest(true);
    setTimeout(() => setCopiedDigest(false), 2000);
  };

  const handleCopyUrl = async (url: string) => {
    await navigator.clipboard.writeText(url);
    setCopiedUrl(url);
    setTimeout(() => setCopiedUrl(null), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-600" />
              <span>Local System Web Link for Your BPO Team</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Share any active LAN address below with your DM, AM, TL, and 10+ engineers. Each user signs in with their account created in the User Access Console.
            </p>
          </div>

          <div className="space-y-2">
            {network.urls.map((url) => (
              <div
                key={url}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                <span className="font-mono text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                  {url}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyUrl(url)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  {copiedUrl === url ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              Hosting Permanently on Your Local Server / Windows / Linux PC
            </div>
            <div>
              1. Build production assets once:{' '}
              <code className="font-mono bg-slate-200/70 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                npm run build
              </code>
            </div>
            <div>
              2. Run the local web server on port <span className="font-mono">{network.port}</span>:{' '}
              <code className="font-mono bg-slate-200/70 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                npm start
              </code>
            </div>
            <div>
              3. Allow inbound TCP port <span className="font-mono">{network.port}</span> in your local firewall so staff across all sites can open{' '}
              <span className="font-mono">http://{network.hostname}:{network.port}</span>.
            </div>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Shield className="w-4 h-4 text-slate-700 dark:text-slate-300" />
              <span>Workspace Settings & Backups</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Manage department display name and download authenticated CSV or JSON backups.
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Organization / IT Department Name
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={orgDraft}
                disabled={!canManageSettings}
                onChange={(e) => setOrgDraft(e.target.value)}
                className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
              {canManageSettings && (
                <button
                  type="button"
                  disabled={savingOrg || !orgDraft.trim()}
                  onClick={async () => {
                    setSavingOrg(true);
                    try {
                      await onUpdateOrgName(orgDraft.trim());
                    } finally {
                      setSavingOrg(false);
                    }
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  Save
                </button>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
            {canExportCsv && canReadTasks && (
              <button
                type="button"
                onClick={() =>
                  downloadAuthenticatedFile('/api/export/tasks.csv', 'bpo-it-daily-tasks.csv')
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>All Tasks CSV</span>
              </button>
            )}
            {canExportCsv && canReadProjects && (
              <button
                type="button"
                onClick={() =>
                  downloadAuthenticatedFile('/api/export/projects.csv', 'bpo-it-projects.csv')
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Projects CSV</span>
              </button>
            )}
            {canBackup && (
              <button
                type="button"
                onClick={() =>
                  downloadAuthenticatedFile(
                    '/api/backup',
                    `opsledger-backup-${todayLocalDate()}.json`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON Backup</span>
              </button>
            )}
            {canManageSettings && (
              <button
                type="button"
                onClick={onResetDemo}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset Sample Data</span>
              </button>
            )}
          </div>
        </section>
      </div>

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 no-print">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Daily Management Digest (Teams / Email / Print)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Auto-compiled site-by-site report of tasks, blockers, projects, and missing engineer updates
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={reportDate}
              onChange={(e) => setReportDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={handleCopyDigest}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              {copiedDigest ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedDigest ? 'Copied Digest' : 'Copy for Teams / Email'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Report</span>
            </button>
          </div>
        </div>

        <div className="p-6">
          <pre className="font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
            {digestText}
          </pre>
        </div>
      </section>
    </div>
  );
}
