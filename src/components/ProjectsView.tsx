import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  Plus,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { downloadAuthenticatedFile } from '../api.ts';
import type { ItProject, ProjectHealth, Site, TeamMember } from '../types.ts';
import { ProjectHealthLabel, todayLocalDate } from './StatusText.tsx';

interface ProjectsViewProps {
  sites: Site[];
  team: TeamMember[];
  projects: ItProject[];
  activeMemberId: string;
  selectedSiteId: string;
  onSelectSiteId: (id: string) => void;
  onOpenNewProject: () => void;
  onEditProject: (proj: ItProject) => void;
  onToggleMilestone: (projectId: string, milestoneId: string, completed: boolean) => Promise<void>;
  onAddMilestone: (
    projectId: string,
    payload: { title: string; ownerId: string; dueDate: string }
  ) => Promise<void>;
  onDeleteMilestone: (projectId: string, milestoneId: string) => Promise<void>;
  onAddProjectUpdate: (
    projectId: string,
    payload: { authorId: string; summary: string; healthSnapshot: ProjectHealth; date: string }
  ) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
  inspectedProject: ItProject | null;
  onInspectProject: (proj: ItProject | null) => void;
  canManageAdmin: boolean;
  canEditProjects?: boolean;
  canDeleteProjects?: boolean;
  canExportReports?: boolean;
}

const HEALTH_FILTERS: ('ALL' | ProjectHealth)[] = [
  'ALL',
  'On Track',
  'At Risk',
  'Blocked',
  'Completed',
];

export function ProjectsView({
  sites,
  team,
  projects,
  activeMemberId,
  selectedSiteId,
  onSelectSiteId,
  onOpenNewProject,
  onEditProject,
  onToggleMilestone,
  onAddMilestone,
  onDeleteMilestone,
  onAddProjectUpdate,
  onDeleteProject,
  inspectedProject,
  onInspectProject,
  canManageAdmin,
  canEditProjects = true,
  canDeleteProjects = canManageAdmin,
  canExportReports = true,
}: ProjectsViewProps) {
  const [healthFilter, setHealthFilter] = useState<'ALL' | ProjectHealth>('ALL');
  const [msTitle, setMsTitle] = useState('');
  const [msOwnerId, setMsOwnerId] = useState(activeMemberId || team[0]?.id || '');
  const [msDueDate, setMsDueDate] = useState(todayLocalDate());

  const [updateSummary, setUpdateSummary] = useState('');
  const [updateHealth, setUpdateHealth] = useState<ProjectHealth>('On Track');
  const [busy, setBusy] = useState(false);

  const siteMap = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites]);
  const memberMap = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);
  const activeTeam = useMemo(() => team.filter((m) => m.active), [team]);

  const filtered = useMemo(() => {
    return projects.filter((p) => {
      if (selectedSiteId !== 'ALL' && !p.siteIds.includes(selectedSiteId)) return false;
      if (healthFilter !== 'ALL' && p.health !== healthFilter) return false;
      return true;
    });
  }, [projects, selectedSiteId, healthFilter]);

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedProject || !msTitle.trim()) return;
    setBusy(true);
    try {
      await onAddMilestone(inspectedProject.id, {
        title: msTitle.trim(),
        ownerId: msOwnerId || activeMemberId || team[0]?.id || '',
        dueDate: msDueDate,
      });
      setMsTitle('');
    } finally {
      setBusy(false);
    }
  };

  const handlePostUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedProject || !updateSummary.trim()) return;
    setBusy(true);
    try {
      await onAddProjectUpdate(inspectedProject.id, {
        authorId: activeMemberId || team[0]?.id || '',
        summary: updateSummary.trim(),
        healthSnapshot: updateHealth,
        date: todayLocalDate(),
      });
      setUpdateSummary('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedSiteId}
            onChange={(e) => onSelectSiteId(e.target.value)}
            aria-label="Filter projects by site"
            className="px-2.5 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
          >
            <option value="ALL">All Sites ({sites.length})</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
            {HEALTH_FILTERS.map((hf) => (
              <button
                key={hf}
                type="button"
                onClick={() => setHealthFilter(hf)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  healthFilter === hf
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {hf === 'ALL' ? 'All Health' : hf}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canExportReports && (
            <button
              type="button"
              onClick={() => downloadAuthenticatedFile('/api/export/projects.csv', 'bpo-it-projects.csv')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}
          {canEditProjects && (
            <button
              type="button"
              onClick={onOpenNewProject}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New IT Project</span>
            </button>
          )}
        </div>
      </div>

      {/* Projects List */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No IT projects match the current filter.
          </p>
          {canEditProjects && (
            <button
              type="button"
              onClick={onOpenNewProject}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create IT Project</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((p) => {
            const owner = memberMap.get(p.ownerId);
            const siteCodes = p.siteIds.map((id) => siteMap.get(id)?.code || id).join(', ');
            const completedMs = p.milestones.filter((m) => m.completed).length;

            return (
              <div
                key={p.id}
                onClick={() => {
                  onInspectProject(p);
                  setUpdateHealth(p.health);
                }}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                        {p.code}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{siteCodes}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{p.priority} Priority</span>
                    </div>
                    <ProjectHealthLabel health={p.health} />
                  </div>

                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mt-1.5">
                    {p.title}
                  </h3>

                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                    {p.description}
                  </p>

                  {p.riskSummary && (
                    <div className="mt-3 text-xs text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 rounded-lg px-3 py-2">
                      Risk / Note: {p.riskSummary}
                    </div>
                  )}
                </div>

                <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          p.health === 'At Risk'
                            ? 'bg-amber-600'
                            : p.health === 'Blocked'
                            ? 'bg-red-600'
                            : p.health === 'Completed'
                            ? 'bg-emerald-600'
                            : 'bg-blue-600'
                        }`}
                        style={{ width: `${p.progressPercent}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                      {p.progressPercent}%
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      Owner: <strong className="font-medium text-slate-700 dark:text-slate-300">{owner ? `${owner.name} (${owner.role})` : 'Unassigned'}</strong>
                    </span>
                    <span className="font-mono tabular-nums">
                      {completedMs}/{p.milestones.length} milestones · {p.seatsImpacted} seats · Due {p.targetDate}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Project Detail, Milestones & Updates Drawer */}
      {inspectedProject && (
        <div className="fixed inset-0 z-50 flex justify-end no-print">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => onInspectProject(null)}
          />
          <div className="relative z-10 w-full max-w-2xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full overflow-y-auto p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {inspectedProject.code} · Target {inspectedProject.targetDate} ·{' '}
                  {inspectedProject.seatsImpacted} seats
                </div>
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {inspectedProject.title}
                </h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <ProjectHealthLabel health={inspectedProject.health} />
                  <span aria-hidden="true">·</span>
                  <span>
                    Sites:{' '}
                    {inspectedProject.siteIds
                      .map((id) => siteMap.get(id)?.code || id)
                      .join(', ')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Owner: {memberMap.get(inspectedProject.ownerId)?.name} (
                    {memberMap.get(inspectedProject.ownerId)?.role})
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onInspectProject(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                aria-label="Close project drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-sm text-slate-700 dark:text-slate-300">
              {inspectedProject.description}
            </div>

            {/* Milestones Checklist */}
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Milestones ({inspectedProject.milestones.filter((m) => m.completed).length}/
                  {inspectedProject.milestones.length})
                </h4>
                <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                  {inspectedProject.progressPercent}% Complete
                </span>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {inspectedProject.milestones.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                    No milestones added yet. Add the first deliverable below.
                  </div>
                ) : (
                  inspectedProject.milestones.map((ms) => {
                    const msOwner = memberMap.get(ms.ownerId);
                    return (
                      <div
                        key={ms.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <button
                          type="button"
                          disabled={!canEditProjects}
                          onClick={() =>
                            onToggleMilestone(inspectedProject.id, ms.id, !ms.completed)
                          }
                          className="flex-1 text-left flex items-center gap-2.5 min-w-0 disabled:cursor-default"
                        >
                          {ms.completed ? (
                            <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <span
                            className={`text-xs font-medium truncate ${
                              ms.completed
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {ms.title}
                          </span>
                        </button>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
                            {msOwner?.name.split(' ')[0] || ''} · {ms.dueDate}
                          </span>
                          {canDeleteProjects && (
                            <button
                              type="button"
                              onClick={() => onDeleteMilestone(inspectedProject.id, ms.id)}
                              className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded"
                              aria-label={`Remove milestone ${ms.title}`}
                              title="Remove milestone"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Add Milestone inline */}
              {canEditProjects && (
                <form onSubmit={handleAddMilestone} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={msTitle}
                    onChange={(e) => setMsTitle(e.target.value)}
                    placeholder="Add new milestone..."
                    className="sm:col-span-5 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <select
                    value={msOwnerId}
                    onChange={(e) => setMsOwnerId(e.target.value)}
                    className="sm:col-span-3 px-2 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {activeTeam.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.role})
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={msDueDate}
                    onChange={(e) => setMsDueDate(e.target.value)}
                    className="sm:col-span-2 px-2 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={busy || !msTitle.trim()}
                    className="sm:col-span-2 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                  >
                    Add
                  </button>
                </form>
              )}
            </div>

            {/* Post Project Progress Update */}
            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Project Progress Timeline
              </h4>

              {canEditProjects && (
                <form onSubmit={handlePostUpdate} className="space-y-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                  <textarea
                    rows={2}
                    value={updateSummary}
                    onChange={(e) => setUpdateSummary(e.target.value)}
                    placeholder="Post today's project update, vendor escalation, or site rollout progress..."
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Set Project Health:
                      </span>
                      <select
                        value={updateHealth}
                        onChange={(e) => setUpdateHealth(e.target.value as ProjectHealth)}
                        className="px-2.5 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                      >
                        <option value="On Track">On Track</option>
                        <option value="At Risk">At Risk</option>
                        <option value="Blocked">Blocked</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={busy || !updateSummary.trim()}
                      className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
                    >
                      Post Update
                    </button>
                  </div>
                </form>
              )}

              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {inspectedProject.updates.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                    No project updates posted yet.
                  </p>
                ) : (
                  inspectedProject.updates.map((u) => {
                    const author = memberMap.get(u.authorId);
                    return (
                      <div key={u.id} className="py-3">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>
                            <strong className="font-medium text-slate-800 dark:text-slate-200">
                              {author ? `${author.name} (${author.role})` : 'Team Member'}
                            </strong>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono tabular-nums">{u.date}</span>
                          </span>
                          <ProjectHealthLabel health={u.healthSnapshot} />
                        </div>
                        <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                          {u.summary}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              {canEditProjects ? (
                <button
                  type="button"
                  onClick={() => onEditProject(inspectedProject)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  Edit Project Details
                </button>
              ) : (
                <span />
              )}

              {canDeleteProjects && (
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteProject(inspectedProject.id);
                    onInspectProject(null);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Project</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
