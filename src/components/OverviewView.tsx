import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  Clock,
  Mail,
  ShieldCheck,
  SlidersHorizontal,
  UserX,
} from 'lucide-react';
import type { DailyTask, ItProject, Site, TeamMember } from '../types.ts';
import {
  EtaStatusText,
  getEtaRisk,
  PriorityLabel,
  ProjectHealthLabel,
  ReviewStatusLabel,
  TaskStatusLabel,
  todayLocalDate,
} from './StatusText.tsx';
import type { NavTab } from './Sidebar.tsx';

interface OverviewViewProps {
  sites: Site[];
  team: TeamMember[];
  tasks: DailyTask[];
  projects: ItProject[];
  selectedSiteId: string;
  onSelectSiteId: (siteId: string) => void;
  onNavigate: (tab: NavTab) => void;
  onOpenTaskDetail: (task: DailyTask) => void;
  onOpenProjectDetail: (project: ItProject) => void;
  onReassignTask: (task: DailyTask) => void;
  canReassign: boolean;
  canSeeTasks?: boolean;
  canSeeProjects?: boolean;
  canSeeTeamSites?: boolean;
  canSeeAudit?: boolean;
  canSeeSetup?: boolean;
  canSeeUsers?: boolean;
  canSeeEmail?: boolean;
}

export function OverviewView({
  sites,
  team,
  tasks,
  projects,
  selectedSiteId,
  onSelectSiteId,
  onNavigate,
  onOpenTaskDetail,
  onOpenProjectDetail,
  onReassignTask,
  canReassign,
  canSeeTasks = true,
  canSeeProjects = true,
  canSeeTeamSites = true,
  canSeeAudit = true,
  canSeeSetup = false,
  canSeeUsers = false,
  canSeeEmail = false,
}: OverviewViewProps) {
  const today = todayLocalDate();
  const activeMembers = team.filter((m) => m.active);
  const siteMap = new Map(sites.map((s) => [s.id, s]));
  const memberMap = new Map(team.map((m) => [m.id, m]));

  const scopedTasksToday = tasks.filter(
    (t) => t.date === today && (selectedSiteId === 'ALL' || t.siteId === selectedSiteId)
  );
  const completedToday = scopedTasksToday.filter((t) => t.status === 'Completed').length;
  const blockedAll = tasks.filter(
    (t) =>
      (t.status === 'Blocked' || t.managerReview === 'Escalated') &&
      (selectedSiteId === 'ALL' || t.siteId === selectedSiteId)
  );

  // Senior Manager Attention Queue: open tasks where assignee is On Leave, ETA is overdue/<2h, or Blocked/Escalated
  const attentionQueue = tasks
    .filter((t) => {
      if (selectedSiteId !== 'ALL' && t.siteId !== selectedSiteId) return false;
      if (t.status === 'Completed') return false;
      const assignee = memberMap.get(t.assigneeId);
      const isOnLeave = assignee?.availabilityStatus === 'On Leave';
      const etaRisk = getEtaRisk(t.etaAt, t.status);
      const isEtaRisk = etaRisk === 'overdue' || etaRisk === 'soon';
      const isEscalated = t.status === 'Blocked' || t.managerReview === 'Escalated';
      return isOnLeave || isEtaRisk || isEscalated;
    })
    .map((t) => {
      const assignee = memberMap.get(t.assigneeId);
      const isOnLeave = assignee?.availabilityStatus === 'On Leave';
      const etaRisk = getEtaRisk(t.etaAt, t.status);
      const isEscalated = t.status === 'Blocked' || t.managerReview === 'Escalated';
      const score =
        (isOnLeave ? 4 : 0) +
        (etaRisk === 'overdue' ? 3 : etaRisk === 'soon' ? 2 : 0) +
        (isEscalated ? 2 : 0);
      return { task: t, isOnLeave, etaRisk, isEscalated, score };
    })
    .sort((a, b) => b.score - a.score);

  const scopedProjects = projects.filter(
    (p) => selectedSiteId === 'ALL' || p.siteIds.includes(selectedSiteId)
  );
  const projectsAtRisk = scopedProjects.filter(
    (p) => p.health === 'At Risk' || p.health === 'Blocked'
  ).length;

  const scopedMembers = activeMembers.filter(
    (m) =>
      (selectedSiteId === 'ALL' || m.siteId === selectedSiteId) &&
      m.availabilityStatus !== 'On Leave'
  );
  const onLeaveScopedCount = activeMembers.filter(
    (m) =>
      (selectedSiteId === 'ALL' || m.siteId === selectedSiteId) &&
      m.availabilityStatus === 'On Leave'
  ).length;
  const membersLoggedToday = new Set(
    scopedTasksToday.map((t) => t.assigneeId).concat(scopedTasksToday.map((t) => t.submittedById))
  );
  const loggedMemberCount = scopedMembers.filter((m) => membersLoggedToday.has(m.id)).length;

  const completionRate =
    scopedTasksToday.length > 0
      ? Math.round((completedToday / scopedTasksToday.length) * 100)
      : 0;

  return (
    <div className="space-y-8">
      {/* Site Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => onSelectSiteId('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              selectedSiteId === 'ALL'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            All Sites ({sites.length})
          </button>
          {sites.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectSiteId(s.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedSiteId === s.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {s.code} · {s.city}
            </button>
          ))}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          Operations Date: {today}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Daily Tasks Logged Today
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {completedToday} / {scopedTasksToday.length}
            </div>
            <span className="font-mono text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
              {completionRate}% done
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Completed vs total shift entries today
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Leave Handovers & ETA Alerts
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {attentionQueue.length}
            </div>
            <span
              className={`font-mono text-xs tabular-nums ${
                attentionQueue.length > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {attentionQueue.length > 0 ? `${blockedAll.length} blocked` : 'Clear'}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Open tasks needing handover or escalation action
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Active IT Projects
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {scopedProjects.length}
            </div>
            <span
              className={`font-mono text-xs tabular-nums ${
                projectsAtRisk > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {projectsAtRisk} at risk
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Multi-site infra & client ramps
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Available Roster Coverage
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {loggedMemberCount} / {scopedMembers.length}
            </div>
            <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              {onLeaveScopedCount > 0 ? `${onLeaveScopedCount} on leave` : 'All available'}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Active staff logged today (excludes leave)
          </div>
        </div>
      </div>

      {/* Quick GUI Administration Bar */}
      {(canSeeSetup || canSeeTeamSites || canSeeUsers || canSeeEmail) && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <SlidersHorizontal className="w-4 h-4 text-blue-600 shrink-0" />
            <span>GUI Setup & Controls:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canSeeSetup && (
              <button
                type="button"
                onClick={() => onNavigate('setup')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Master Setup & Options</span>
              </button>
            )}
            {canSeeTeamSites && (
              <button
                type="button"
                onClick={() => onNavigate('team')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Sites, Processes & Roster</span>
              </button>
            )}
            {canSeeUsers && (
              <button
                type="button"
                onClick={() => onNavigate('users')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Users & Permissions</span>
              </button>
            )}
            {canSeeEmail && (
              <button
                type="button"
                onClick={() => onNavigate('email')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email & Auto-Digest</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Senior Manager Action Queue (On-Leave Handover, ETA Breaches, Escalations) */}
      {attentionQueue.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-red-200/80 dark:border-red-900/50 bg-red-50/60 dark:bg-red-950/20 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0" />
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Senior Manager Attention Queue ({attentionQueue.length})
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Pending tasks assigned to staff on leave, approaching/overdue ETAs, or active
                  blockers—reassign immediately to avoid client escalation
                </p>
              </div>
            </div>
            {canSeeAudit && (
              <button
                type="button"
                onClick={() => onNavigate('audit')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
              >
                View Accountability Trail →
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {attentionQueue.map(({ task, isOnLeave, etaRisk, isEscalated }) => {
              const site = siteMap.get(task.siteId);
              const assignee = memberMap.get(task.assigneeId);
              const backup = assignee?.backupMemberId
                ? memberMap.get(assignee.backupMemberId)
                : null;
              return (
                <div
                  key={task.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                >
                  <button
                    type="button"
                    onClick={() => onOpenTaskDetail(task)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {task.ticketRef}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600 dark:text-slate-300">
                        {site?.code || task.siteId}
                        {task.building ? ` / ${task.building}` : ''}
                        {task.processName ? ` / ${task.processName}` : ''}
                      </span>
                      {isOnLeave && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="inline-flex items-center gap-1 font-medium text-red-700 dark:text-red-400">
                            <UserX className="w-3.5 h-3.5 shrink-0" />
                            <span>Assignee On Leave</span>
                          </span>
                        </>
                      )}
                      {(etaRisk === 'overdue' || etaRisk === 'soon') && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span
                            className={`inline-flex items-center gap-1 font-mono font-medium ${
                              etaRisk === 'overdue'
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {etaRisk === 'overdue' ? 'ETA Overdue' : 'ETA <2h'} (
                              {task.etaAt.replace('T', ' ')})
                            </span>
                          </span>
                        </>
                      )}
                      {isEscalated && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="font-medium text-red-700 dark:text-red-400">
                            {task.status === 'Blocked' ? 'Blocked' : 'Escalated'}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {task.title}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Owner: {assignee ? `${assignee.name} (${assignee.role})` : 'Unassigned'}
                      {backup ? ` · Suggested Backup: ${backup.name}` : ''}
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    {canReassign && (
                      <button
                        type="button"
                        onClick={() => onReassignTask(task)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        <span>Reassign</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenTaskDetail(task)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Site-by-Site Operations Matrix */}
      {canSeeTeamSites && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                BPO Delivery Sites, Buildings & Processes Matrix
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Building/tower footprint, active client processes, IT staff availability, and today&apos;s output
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('team')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>Manage Sites & Processes</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                <th className="py-2.5 px-5">Site & Footprint</th>
                <th className="py-2.5 px-4">Site Lead</th>
                <th className="py-2.5 px-4 text-right">Bldgs / Proc</th>
                <th className="py-2.5 px-4 text-right">Seats</th>
                <th className="py-2.5 px-4 text-right">Staff / Leave</th>
                <th className="py-2.5 px-4 text-right">Today Tasks</th>
                <th className="py-2.5 px-5">Network & Dialer Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {sites.map((site) => {
                const lead = memberMap.get(site.primaryLeadId);
                const siteStaff = activeMembers.filter((m) => m.siteId === site.id);
                const onLeaveCount = siteStaff.filter(
                  (m) => m.availabilityStatus === 'On Leave'
                ).length;
                const siteTasksToday = tasks.filter(
                  (t) => t.siteId === site.id && t.date === today
                );
                const siteCompleted = siteTasksToday.filter((t) => t.status === 'Completed').length;

                return (
                  <tr
                    key={site.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                    onClick={() => onSelectSiteId(site.id)}
                  >
                    <td className="py-3 px-5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {site.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="font-mono">{site.code}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{site.buildings.join(', ')}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {lead ? `${lead.name} (${lead.role})` : 'Unassigned'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {site.buildings.length}B · {site.processes.length}P
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                      {site.totalSeats}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="text-slate-800 dark:text-slate-200">{siteStaff.length}</span>
                      {onLeaveCount > 0 && (
                        <span className="text-amber-700 dark:text-amber-400">
                          {' '}
                          ({onLeaveCount} leave)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums">
                      {siteCompleted}/{siteTasksToday.length}
                    </td>
                    <td className="py-3 px-5 text-xs text-slate-600 dark:text-slate-300 max-w-md">
                      <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {site.dialerPlatform} · {site.ispSummary}
                      </div>
                      {site.siteHealthNote && (
                        <div className="truncate text-slate-500 dark:text-slate-400 mt-0.5">
                          {site.siteHealthNote}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Two-Column Split: Escalations/Today Updates + Active Projects Summary */}
      {(canSeeTasks || canSeeProjects) && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {canSeeTasks && (
            <section
              className={`${
                canSeeProjects ? 'xl:col-span-7' : 'xl:col-span-12'
              } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden`}
            >
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Today&apos;s Shift Updates & Escalations
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Click any entry to inspect handover notes, ETA risk, or immutable history
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('daily')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>All Daily Logs</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {scopedTasksToday.length === 0 && blockedAll.length === 0 ? (
            <div className="p-8 text-center">
              <CheckCircle2 className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                No shift updates logged yet for {today}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Engineers, TLs, AM, and DM can log daily tasks from the top action button.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {(blockedAll.length > 0 ? blockedAll : scopedTasksToday)
                .concat(
                  blockedAll.length > 0
                    ? scopedTasksToday.filter((t) => !blockedAll.some((b) => b.id === t.id))
                    : []
                )
                .slice(0, 7)
                .map((task) => {
                  const site = siteMap.get(task.siteId);
                  const assignee = memberMap.get(task.assigneeId);
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => onOpenTaskDetail(task)}
                      className="w-full text-left px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors block"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                              {task.ticketRef}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {site?.code || task.siteId}
                              {task.building ? ` (${task.building})` : ''}
                            </span>
                            {task.processName && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{task.processName}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <EtaStatusText etaAt={task.etaAt} status={task.status} />
                          </div>
                          <div className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {task.title}
                          </div>
                          {task.blockerNote && (
                            <div className="mt-1 text-xs text-red-700 dark:text-red-400 flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{task.blockerNote}</span>
                            </div>
                          )}
                          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                            {assignee ? `${assignee.name} (${assignee.role})` : 'Unassigned'}
                            {assignee?.availabilityStatus === 'On Leave' && (
                              <span className="text-red-700 dark:text-red-400 font-medium">
                                {' '}
                                · On Leave
                              </span>
                            )}
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono tabular-nums">{task.hoursSpent}h</span>
                            <span aria-hidden="true"> · </span>
                            <ReviewStatusLabel review={task.managerReview} />
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <TaskStatusLabel status={task.status} />
                          <PriorityLabel priority={task.priority} />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
          )}

          {canSeeProjects && (
            <section
              className={`${
                canSeeTasks ? 'xl:col-span-5' : 'xl:col-span-12'
              } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden`}
            >
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                IT Projects & Client Ramps
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Milestone completion & delivery risks
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>All Projects</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {scopedProjects.map((proj) => {
              const owner = memberMap.get(proj.ownerId);
              const siteCodes = proj.siteIds
                .map((id) => siteMap.get(id)?.code || id)
                .join(', ');
              return (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => onOpenProjectDetail(proj)}
                  className="w-full text-left px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors block"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono">{proj.code}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{siteCodes}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">{proj.seatsImpacted} seats</span>
                      </div>
                      <div className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {proj.title}
                      </div>
                    </div>
                    <ProjectHealthLabel health={proj.health} />
                  </div>

                  <div className="mt-3 flex items-center gap-3">
                    <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          proj.health === 'At Risk'
                            ? 'bg-amber-600'
                            : proj.health === 'Blocked'
                            ? 'bg-red-600'
                            : 'bg-blue-600'
                        }`}
                        style={{ width: `${proj.progressPercent}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
                      {proj.progressPercent}%
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Owner: {owner ? `${owner.name} (${owner.role})` : 'Unassigned'}</span>
                    <span className="font-mono tabular-nums">Target {proj.targetDate}</span>
                  </div>
                </button>
              );
            })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
