import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Copy,
  Download,
  History,
  Plus,
  Search,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
import { downloadAuthenticatedFile } from '../api.ts';
import type {
  DailyTask,
  ManagerReviewStatus,
  OpsConfigOptions,
  ShiftType,
  Site,
  TaskStatus,
  TeamMember,
  TeamRole,
} from '../types.ts';
import {
  EtaStatusText,
  PriorityLabel,
  ReviewStatusLabel,
  TaskStatusLabel,
  todayLocalDate,
} from './StatusText.tsx';

interface DailyTasksViewProps {
  sites: Site[];
  team: TeamMember[];
  tasks: DailyTask[];
  configOptions: OpsConfigOptions;
  selectedSiteId: string;
  onSelectSiteId: (id: string) => void;
  onOpenNewTask: (prefill?: Partial<DailyTask>) => void;
  onEditTask: (task: DailyTask) => void;
  onReassignTask: (task: DailyTask) => void;
  onQuickUpdateTask: (id: string, patch: Partial<DailyTask>) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  inspectedTask: DailyTask | null;
  onInspectTask: (task: DailyTask | null) => void;
  canManageAdmin: boolean;
  canReassign: boolean;
  canWriteTasks?: boolean;
  canManageTasks?: boolean;
  canExportReports?: boolean;
}

const STATUSES: ('ALL' | TaskStatus)[] = ['ALL', 'Pending', 'In Progress', 'Completed', 'Blocked'];
const ROLES: ('ALL' | TeamRole)[] = ['ALL', 'DM', 'AM', 'TL', 'Engineer'];

function formatHistoryTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${min}`;
}

export function DailyTasksView({
  sites,
  team,
  tasks,
  configOptions,
  selectedSiteId,
  onSelectSiteId,
  onOpenNewTask,
  onEditTask,
  onReassignTask,
  onQuickUpdateTask,
  onDeleteTask,
  inspectedTask,
  onInspectTask,
  canManageAdmin,
  canReassign,
  canWriteTasks = true,
  canManageTasks = canManageAdmin,
  canExportReports = true,
}: DailyTasksViewProps) {
  const [dateFilter, setDateFilter] = useState<string>(todayLocalDate());
  const [showAllDates, setShowAllDates] = useState<boolean>(false);
  const [shiftFilter, setShiftFilter] = useState<'ALL' | ShiftType>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TaskStatus>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | TeamRole>('ALL');
  const [search, setSearch] = useState<string>('');
  const [managerCommentDraft, setManagerCommentDraft] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const shiftOptions = useMemo(() => ['ALL', ...configOptions.shifts], [configOptions.shifts]);

  const siteMap = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites]);
  const memberMap = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (!showAllDates && dateFilter && t.date !== dateFilter) return false;
      if (selectedSiteId !== 'ALL' && t.siteId !== selectedSiteId) return false;
      if (shiftFilter !== 'ALL' && t.shift !== shiftFilter) return false;
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      const assignee = memberMap.get(t.assigneeId);
      if (roleFilter !== 'ALL' && assignee?.role !== roleFilter) return false;
      if (q) {
        const site = siteMap.get(t.siteId);
        const hay =
          `${t.ticketRef} ${t.title} ${t.details} ${t.blockerNote} ${t.handoverNote} ${t.category} ${t.building} ${t.processName} ${assignee?.name || ''} ${site?.code || ''} ${site?.city || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    tasks,
    showAllDates,
    dateFilter,
    selectedSiteId,
    shiftFilter,
    categoryFilter,
    statusFilter,
    roleFilter,
    search,
    memberMap,
    siteMap,
  ]);

  const totalHours = useMemo(
    () => filteredTasks.reduce((acc, t) => acc + (Number(t.hoursSpent) || 0), 0),
    [filteredTasks]
  );

  const handleStatusChange = async (id: string, status: TaskStatus) => {
    setBusyId(id);
    try {
      await onQuickUpdateTask(id, { status });
    } finally {
      setBusyId(null);
    }
  };

  const handleManagerSignOff = async (
    task: DailyTask,
    managerReview: ManagerReviewStatus,
    comment?: string
  ) => {
    setBusyId(task.id);
    try {
      await onQuickUpdateTask(task.id, {
        managerReview,
        managerComment: comment !== undefined ? comment : task.managerComment,
      });
    } finally {
      setBusyId(null);
    }
  };

  const csvUrl = `/api/export/tasks.csv?${new URLSearchParams({
    ...(showAllDates ? {} : { date: dateFilter }),
    ...(selectedSiteId !== 'ALL' ? { siteId: selectedSiteId } : {}),
  }).toString()}`;

  const inspectedAssignee = inspectedTask ? memberMap.get(inspectedTask.assigneeId) : null;

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ticket, building, process, engineer..."
                className="pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 w-64 sm:w-72 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dateFilter}
                disabled={showAllDates}
                onChange={(e) => setDateFilter(e.target.value)}
                className="px-2.5 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShowAllDates((v) => !v)}
                className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  showAllDates
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {showAllDates ? 'Showing All Dates' : 'All Dates'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canExportReports && (
              <button
                type="button"
                onClick={() => downloadAuthenticatedFile(csvUrl, 'bpo-it-daily-tasks.csv')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            )}
            {canWriteTasks && (
              <button
                type="button"
                onClick={() => onOpenNewTask()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Task Update</span>
              </button>
            )}
          </div>
        </div>

        {/* Segmented Site / Shift / Status / Role Controls */}
        <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
          <select
            value={selectedSiteId}
            onChange={(e) => onSelectSiteId(e.target.value)}
            aria-label="Filter by site"
            className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
          >
            <option value="ALL">All Sites ({sites.length})</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'ALL' | TeamRole)}
            aria-label="Filter by role"
            className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r === 'ALL' ? 'All Roles (DM/AM/TL/Eng)' : r}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
          >
            <option value="ALL">All Categories</option>
            {configOptions.taskCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
            {shiftOptions.map((sh) => (
              <button
                key={sh}
                type="button"
                onClick={() => setShiftFilter(sh)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  shiftFilter === sh
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {sh === 'ALL' ? 'All Shifts' : sh}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
            {STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {st === 'ALL' ? 'All Status' : st}
              </button>
            ))}
          </div>

          <div className="ml-auto text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {filteredTasks.length} entries · {totalHours.toFixed(1)}h logged
          </div>
        </div>
      </div>

      {/* High-Density Task Data Grid */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filteredTasks.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No task updates match the selected filters.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Switch to &ldquo;All Dates&rdquo; or log a new shift update for your team.
            </p>
            {canWriteTasks && (
              <button
                type="button"
                onClick={() => onOpenNewTask({ date: dateFilter })}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log First Entry</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                  <th className="py-2.5 px-4">Ref / ETA</th>
                  <th className="py-2.5 px-4">Site · Bldg · Process</th>
                  <th className="py-2.5 px-4">Task & Handover Summary</th>
                  <th className="py-2.5 px-4">Owner</th>
                  <th className="py-2.5 px-4">Priority</th>
                  <th className="py-2.5 px-4 text-right">Hrs</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Review / Handover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredTasks.map((t) => {
                  const site = siteMap.get(t.siteId);
                  const assignee = memberMap.get(t.assigneeId);
                  const isOnLeave = assignee?.availabilityStatus === 'On Leave';
                  const isSelected = inspectedTask?.id === t.id;
                  return (
                    <tr
                      key={t.id}
                      onClick={() => {
                        onInspectTask(t);
                        setManagerCommentDraft(t.managerComment || '');
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 px-4 whitespace-nowrap align-top">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {t.ticketRef}
                        </div>
                        <div className="mt-0.5">
                          <EtaStatusText etaAt={t.etaAt} status={t.status} />
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap align-top">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {site?.code || t.siteId}
                          {t.building ? ` · ${t.building}` : ''}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-[200px] truncate">
                          {t.processName ? `${t.processName} · ` : ''}
                          {t.shift}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top max-w-md">
                        <div className="font-medium text-slate-900 dark:text-slate-100 line-clamp-1">
                          {t.title}
                        </div>
                        {t.blockerNote ? (
                          <div className="mt-0.5 text-xs text-red-700 dark:text-red-400 flex items-center gap-1 truncate">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span className="truncate">Blocker: {t.blockerNote}</span>
                          </div>
                        ) : t.handoverNote ? (
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                            Handover: {t.handoverNote}
                          </div>
                        ) : (
                          <div className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                            {t.category}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap align-top">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {assignee?.name || 'Unassigned'}
                        </div>
                        <div className="text-xs mt-0.5">
                          {isOnLeave && t.status !== 'Completed' ? (
                            <span className="inline-flex items-center gap-1 font-medium text-red-700 dark:text-red-400">
                              <UserX className="w-3 h-3" />
                              <span>On Leave</span>
                            </span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">
                              {assignee?.role || ''}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap align-top">
                        <PriorityLabel priority={t.priority} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums align-top">
                        {t.hoursSpent.toFixed(1)}
                      </td>
                      <td
                        className="py-3 px-4 whitespace-nowrap align-top"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          value={t.status}
                          disabled={!canWriteTasks || busyId === t.id}
                          onChange={(e) => handleStatusChange(t.id, e.target.value as TaskStatus)}
                          aria-label={`Change status for ${t.ticketRef}`}
                          className="text-xs font-medium bg-transparent border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
                        >
                          <option value="Pending">Pending</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                          <option value="Blocked">Blocked</option>
                        </select>
                      </td>
                      <td
                        className="py-3 px-4 whitespace-nowrap align-top"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex flex-col items-start gap-1">
                          <ReviewStatusLabel review={t.managerReview} />
                          {canReassign && t.status !== 'Completed' && (
                            <button
                              type="button"
                              onClick={() => onReassignTask(t)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>Reassign</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Task Inspection, Accountability Timeline & Senior Manager Review Drawer */}
      {inspectedTask && (
        <div className="fixed inset-0 z-50 flex justify-end no-print">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => onInspectTask(null)}
          />
          <div className="relative z-10 w-full max-w-lg bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full overflow-y-auto p-6 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {inspectedTask.ticketRef} · {inspectedTask.date} ·{' '}
                    {siteMap.get(inspectedTask.siteId)?.code || inspectedTask.siteId}
                    {inspectedTask.building ? ` · ${inspectedTask.building}` : ''}
                  </div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">
                    {inspectedTask.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onInspectTask(null)}
                  className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                  aria-label="Close task drawer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {inspectedAssignee?.availabilityStatus === 'On Leave' &&
                inspectedTask.status !== 'Completed' && (
                  <div className="p-3 bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 rounded-lg flex items-center justify-between gap-3">
                    <div className="text-xs text-red-800 dark:text-red-300">
                      <span className="font-semibold">{inspectedAssignee.name}</span> is On Leave.
                      Reassign this open task to avoid missed ETA.
                    </div>
                    {canReassign && (
                      <button
                        type="button"
                        onClick={() => onReassignTask(inspectedTask)}
                        className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0"
                      >
                        Reassign Now
                      </button>
                    )}
                  </div>
                )}

              <div className="grid grid-cols-2 gap-4 text-xs border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Assignee</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 mt-0.5 block">
                    {inspectedAssignee?.name} ({inspectedAssignee?.role})
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">
                    Process & Building
                  </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 mt-0.5 block">
                    {inspectedTask.processName || 'Site-wide'} ·{' '}
                    {inspectedTask.building || 'General'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Target ETA</span>
                  <div className="mt-1">
                    <EtaStatusText etaAt={inspectedTask.etaAt} status={inspectedTask.status} />
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">
                    Status, Hrs & Priority
                  </span>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <TaskStatusLabel status={inspectedTask.status} />
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {inspectedTask.hoursSpent}h
                    </span>
                    <span aria-hidden="true">·</span>
                    <PriorityLabel priority={inspectedTask.priority} />
                  </div>
                </div>
              </div>

              <div className="space-y-4 text-sm">
                <div>
                  <h4 className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Work Details & Execution Log
                  </h4>
                  <p className="mt-1 text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                    {inspectedTask.details || 'No detailed execution notes provided.'}
                  </p>
                </div>

                {inspectedTask.blockerNote && (
                  <div className="p-3.5 bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 rounded-lg">
                    <h4 className="text-xs font-semibold text-red-800 dark:text-red-300">
                      Active Blocker / Vendor Dependency
                    </h4>
                    <p className="mt-1 text-xs text-red-700 dark:text-red-300">
                      {inspectedTask.blockerNote}
                    </p>
                  </div>
                )}

                {inspectedTask.handoverNote && (
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg">
                    <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Next Shift Handover Note
                    </h4>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      {inspectedTask.handoverNote}
                    </p>
                  </div>
                )}
              </div>

              {/* Immutable Task Accountability History */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <History className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Accountability & Handover History ({inspectedTask.history.length})</span>
                </div>
                {inspectedTask.history.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No prior events recorded.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {inspectedTask.history.map((ev) => (
                      <div
                        key={ev.id}
                        className="text-xs py-1.5 border-b border-slate-100 dark:border-slate-800/80 last:border-0"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {ev.action} · {ev.actorName} ({ev.actorRole})
                          </span>
                          <span className="font-mono text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                            {formatHistoryTimestamp(ev.timestamp)}
                          </span>
                        </div>
                        <div className="text-slate-600 dark:text-slate-300 mt-0.5">{ev.note}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Senior Manager Sign-off Section */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Senior Manager IT Sign-off
                  </h4>
                  <ReviewStatusLabel review={inspectedTask.managerReview} />
                </div>

                <textarea
                  rows={2}
                  disabled={!canManageTasks}
                  value={managerCommentDraft}
                  onChange={(e) => setManagerCommentDraft(e.target.value)}
                  placeholder="Add Senior Manager feedback, escalation instruction, or approval note..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!canManageTasks || busyId === inspectedTask.id}
                    onClick={() =>
                      handleManagerSignOff(inspectedTask, 'Reviewed', managerCommentDraft)
                    }
                    className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    Mark Reviewed
                  </button>
                  <button
                    type="button"
                    disabled={!canManageTasks || busyId === inspectedTask.id}
                    onClick={() =>
                      handleManagerSignOff(inspectedTask, 'Escalated', managerCommentDraft)
                    }
                    className="px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    Flag Escalated
                  </button>
                  {!canManageTasks && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Requires Tasks &ldquo;Manage&rdquo; permission for sign-off.
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {canWriteTasks && (
                  <button
                    type="button"
                    onClick={() => {
                      onEditTask(inspectedTask);
                    }}
                    className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    Edit Entry
                  </button>
                )}
                {canReassign && inspectedTask.status !== 'Completed' && (
                  <button
                    type="button"
                    onClick={() => onReassignTask(inspectedTask)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/50"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Reassign</span>
                  </button>
                )}
                {canWriteTasks && (
                  <button
                    type="button"
                    onClick={() => {
                      onInspectTask(null);
                      onOpenNewTask({
                        date: todayLocalDate(),
                        siteId: inspectedTask.siteId,
                        building: inspectedTask.building,
                        processId: inspectedTask.processId,
                        processName: inspectedTask.processName,
                        shift: inspectedTask.shift,
                        category: inspectedTask.category,
                        priority: inspectedTask.priority,
                        title: inspectedTask.title,
                        details: inspectedTask.details,
                        assigneeId: inspectedTask.assigneeId,
                        status: 'In Progress',
                        handoverNote: inspectedTask.handoverNote,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Carry Over</span>
                  </button>
                )}
              </div>

              {canManageTasks && (
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteTask(inspectedTask.id);
                    onInspectTask(null);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
