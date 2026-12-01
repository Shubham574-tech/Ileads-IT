import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarOff,
  CheckCircle2,
  Clock,
  Edit2,
  Plus,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AvailabilityStatus,
  DailyTask,
  OpsConfigOptions,
  ProcessCriticality,
  ShiftType,
  Site,
  SiteProcess,
  TeamMember,
  TeamRole,
} from '../types.ts';
import { todayLocalDate } from './StatusText.tsx';

interface TeamSitesViewProps {
  sites: Site[];
  team: TeamMember[];
  tasks: DailyTask[];
  configOptions: OpsConfigOptions;
  canManageAdmin: boolean;
  canManageStructure: boolean;
  canManageProcesses: boolean;
  canManageRoster: boolean;
  canReadSites?: boolean;
  canWriteSites?: boolean;
  canManageSites?: boolean;
  canReadProcesses?: boolean;
  canWriteProcesses?: boolean;
  canManageProcessesDelete?: boolean;
  canReadRoster?: boolean;
  canWriteRoster?: boolean;
  canManageRosterDelete?: boolean;
  canWriteTasks?: boolean;
  canReassignTasks?: boolean;
  onCreateSite: (payload: Omit<Site, 'id' | 'processes'>) => Promise<void>;
  onUpdateSite: (id: string, payload: Partial<Site>) => Promise<void>;
  onDeleteSite: (id: string) => Promise<void>;
  onAddBuilding: (siteId: string, name: string) => Promise<void>;
  onRemoveBuilding: (siteId: string, buildingName: string) => Promise<void>;
  onCreateProcess: (siteId: string, payload: Omit<SiteProcess, 'id'>) => Promise<void>;
  onUpdateProcess: (
    siteId: string,
    procId: string,
    payload: Partial<SiteProcess>
  ) => Promise<void>;
  onDeleteProcess: (siteId: string, procId: string) => Promise<void>;
  onCreateMember: (payload: Omit<TeamMember, 'id' | 'active'>) => Promise<void>;
  onUpdateMember: (id: string, payload: Partial<TeamMember>) => Promise<void>;
  onDeleteMember: (id: string) => Promise<void>;
  onLogTaskForMember: (member: TeamMember) => void;
  onReassignTask: (task: DailyTask) => void;
}

const ROLE_ORDER: Record<TeamRole, number> = {
  'Senior Manager IT': 1,
  DM: 2,
  AM: 3,
  TL: 4,
  Engineer: 5,
};

export function TeamSitesView({
  sites,
  team,
  tasks,
  configOptions,
  canManageAdmin,
  canManageStructure,
  canManageProcesses,
  canManageRoster,
  canReadSites = true,
  canWriteSites = canManageStructure,
  canManageSites = canManageAdmin,
  canReadProcesses = true,
  canWriteProcesses = canManageProcesses,
  canManageProcessesDelete = canManageStructure,
  canReadRoster = true,
  canWriteRoster = canManageRoster,
  canManageRosterDelete = canManageStructure,
  canWriteTasks = true,
  canReassignTasks = canManageRoster,
  onCreateSite,
  onUpdateSite,
  onDeleteSite,
  onAddBuilding,
  onRemoveBuilding,
  onCreateProcess,
  onUpdateProcess,
  onDeleteProcess,
  onCreateMember,
  onUpdateMember,
  onDeleteMember,
  onLogTaskForMember,
  onReassignTask,
}: TeamSitesViewProps) {
  const today = todayLocalDate();
  const [siteFilter, setSiteFilter] = useState<string>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | TeamRole>('ALL');
  const [availabilityFilter, setAvailabilityFilter] = useState<'ALL' | AvailabilityStatus>('ALL');
  const [complianceFilter, setComplianceFilter] = useState<'ALL' | 'LOGGED' | 'MISSING'>('ALL');
  const [buildingDrafts, setBuildingDrafts] = useState<Record<string, string>>({});

  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [leaveTargetMember, setLeaveTargetMember] = useState<TeamMember | null>(null);

  const [editingSite, setEditingSite] = useState<Site | null>(null);
  const [showSiteModal, setShowSiteModal] = useState(false);

  const [processModalTarget, setProcessModalTarget] = useState<{
    site: Site;
    process: SiteProcess | null;
  } | null>(null);

  const siteMap = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites]);
  const memberMap = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);

  const todayTaskCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tasks) {
      if (t.date === today) {
        counts.set(t.assigneeId, (counts.get(t.assigneeId) || 0) + 1);
      }
    }
    return counts;
  }, [tasks, today]);

  const openTasksByMember = useMemo(() => {
    const map = new Map<string, DailyTask[]>();
    for (const t of tasks) {
      if (t.status !== 'Completed') {
        const list = map.get(t.assigneeId) || [];
        list.push(t);
        map.set(t.assigneeId, list);
      }
    }
    return map;
  }, [tasks]);

  const sortedTeam = useMemo(() => {
    return [...team]
      .sort((a, b) => {
        const ra = ROLE_ORDER[a.role] || 9;
        const rb = ROLE_ORDER[b.role] || 9;
        if (ra !== rb) return ra - rb;
        return a.name.localeCompare(b.name);
      })
      .filter((m) => {
        if (siteFilter !== 'ALL' && m.siteId !== siteFilter) return false;
        if (roleFilter !== 'ALL' && m.role !== roleFilter) return false;
        if (availabilityFilter !== 'ALL' && m.availabilityStatus !== availabilityFilter) return false;
        const count = todayTaskCounts.get(m.id) || 0;
        if (complianceFilter === 'LOGGED' && count === 0) return false;
        if (complianceFilter === 'MISSING' && count > 0) return false;
        return true;
      });
  }, [team, siteFilter, roleFilter, availabilityFilter, complianceFilter, todayTaskCounts]);

  const activeAvailableNonManagers = team.filter(
    (m) => m.active && m.role !== 'Senior Manager IT' && m.availabilityStatus !== 'On Leave'
  );
  const missingTodayCount = activeAvailableNonManagers.filter(
    (m) => (todayTaskCounts.get(m.id) || 0) === 0
  ).length;
  const onLeaveCount = team.filter((m) => m.active && m.availabilityStatus === 'On Leave').length;

  const roleSummary = useMemo(() => {
    const counts: Record<TeamRole, number> = {
      'Senior Manager IT': 0,
      DM: 0,
      AM: 0,
      TL: 0,
      Engineer: 0,
    };
    for (const m of team) {
      if (m.active) counts[m.role] += 1;
    }
    return counts;
  }, [team]);

  return (
    <div className="space-y-8">
      {/* Hierarchy Summary Header */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        {(Object.keys(roleSummary) as TeamRole[]).map((role) => (
          <div
            key={role}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400">{role}</div>
            <div className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {roleSummary[role]}
            </div>
          </div>
        ))}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">On Leave Today</div>
          <div
            className={`mt-1 font-display text-xl font-bold tabular-nums ${
              onLeaveCount > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {onLeaveCount}
          </div>
        </div>
      </div>

      {/* BPO Sites, Buildings & Processes Section */}
      {(canReadSites || canReadProcesses) && (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              BPO Delivery Sites, Buildings & Client Processes ({sites.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Configure multiple buildings/towers and map client processes per site (e.g., Noida 4
              buildings, Gurugram multi-process floors)
            </p>
          </div>
          {canManageSites && (
            <button
              type="button"
              onClick={() => {
                setEditingSite(null);
                setShowSiteModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Site</span>
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {sites.map((site) => {
            const lead = memberMap.get(site.primaryLeadId);
            const assignedCount = team.filter((m) => m.active && m.siteId === site.id).length;
            return (
              <div key={site.id} className="p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {site.code} · {site.city} · {site.buildings.length} Building(s) ·{' '}
                      {site.floors}
                    </div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      {site.name}
                    </h3>
                    <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        <span className="font-mono tabular-nums">{site.totalSeats}</span> seats ·{' '}
                        <span className="font-mono tabular-nums">{assignedCount}</span> IT staff ·{' '}
                        {site.shiftWindow}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">|</span>
                      <span>
                        Lead: {lead ? `${lead.name} (${lead.role})` : 'Unassigned'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Infra: {site.dialerPlatform} · {site.ispSummary}
                      {site.siteHealthNote ? ` · Note: ${site.siteHealthNote}` : ''}
                    </div>

                    {/* Buildings Add / Remove Strip */}
                    <div className="pt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
                        Buildings:
                      </span>
                      {site.buildings.map((bldg) => (
                        <span
                          key={bldg}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
                        >
                          <span>{bldg}</span>
                          {canManageSites && site.buildings.length > 1 && (
                            <button
                              type="button"
                              onClick={() => onRemoveBuilding(site.id, bldg)}
                              className="text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                              aria-label={`Remove ${bldg} from ${site.code}`}
                              title="Remove building"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </span>
                      ))}
                      {canWriteSites && (
                        <span className="inline-flex items-center gap-1">
                          <input
                            type="text"
                            value={buildingDrafts[site.id] || ''}
                            onChange={(e) =>
                              setBuildingDrafts((prev) => ({ ...prev, [site.id]: e.target.value }))
                            }
                            onKeyDown={async (e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const val = (buildingDrafts[site.id] || '').trim();
                                if (!val) return;
                                await onAddBuilding(site.id, val);
                                setBuildingDrafts((prev) => ({ ...prev, [site.id]: '' }));
                              }
                            }}
                            placeholder="+ Add building"
                            className="px-2 py-0.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 w-32"
                          />
                          {(buildingDrafts[site.id] || '').trim() && (
                            <button
                              type="button"
                              onClick={async () => {
                                const val = (buildingDrafts[site.id] || '').trim();
                                if (!val) return;
                                await onAddBuilding(site.id, val);
                                setBuildingDrafts((prev) => ({ ...prev, [site.id]: '' }));
                              }}
                              className="px-2 py-0.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
                            >
                              Add
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {canWriteProcesses && (
                      <button
                        type="button"
                        onClick={() => setProcessModalTarget({ site, process: null })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/50 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Process</span>
                      </button>
                    )}
                    {canWriteSites && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSite(site);
                          setShowSiteModal(true);
                        }}
                        className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md"
                        aria-label={`Edit ${site.name}`}
                        title="Edit site & buildings"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canManageSites && (
                      <button
                        type="button"
                        onClick={() => onDeleteSite(site.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-md"
                        aria-label={`Delete ${site.name}`}
                        title="Remove site"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Site Processes Table */}
                {canReadProcesses && (
                <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>Active Processes at {site.code} ({site.processes.length})</span>
                    </div>
                  </div>
                  {site.processes.length === 0 ? (
                    <div className="text-xs text-slate-400 dark:text-slate-500 py-1">
                      No processes configured yet. Click &ldquo;Add Process&rdquo; to map a client
                      process to a building.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                            <th className="py-1.5 pr-3 font-medium">Code · Process Name</th>
                            <th className="py-1.5 px-3 font-medium">Building</th>
                            <th className="py-1.5 px-3 font-medium text-right">Seats</th>
                            <th className="py-1.5 px-3 font-medium">Shift Window</th>
                            <th className="py-1.5 px-3 font-medium">Tier</th>
                            <th className="py-1.5 px-3 font-medium">IT Lead</th>
                            {(canWriteProcesses || canManageProcessesDelete) && (
                              <th className="py-1.5 pl-3 font-medium text-right">Actions</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                          {site.processes.map((proc) => {
                            const procLead = memberMap.get(proc.leadMemberId);
                            return (
                              <tr key={proc.id}>
                                <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                  <span className="font-mono text-slate-500 dark:text-slate-400">
                                    {proc.clientCode}
                                  </span>
                                  <span aria-hidden="true"> · </span>
                                  <span>{proc.name}</span>
                                </td>
                                <td className="py-2 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                  {proc.building}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {proc.seats}
                                </td>
                                <td className="py-2 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                  {proc.shiftWindow}
                                </td>
                                <td className="py-2 px-3 whitespace-nowrap">
                                  <span
                                    className={`font-medium ${
                                      proc.criticality === 'Tier 1'
                                        ? 'text-red-700 dark:text-red-400'
                                        : proc.criticality === 'Tier 2'
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-slate-600 dark:text-slate-400'
                                    }`}
                                  >
                                    {proc.criticality}
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                  {procLead ? procLead.name : 'Unassigned'}
                                </td>
                                {(canWriteProcesses || canManageProcessesDelete) && (
                                  <td className="py-2 pl-3 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      {canWriteProcesses && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setProcessModalTarget({ site, process: proc })
                                          }
                                          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                          aria-label={`Edit process ${proc.name}`}
                                        >
                                          <Edit2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {canManageProcessesDelete && (
                                        <button
                                          type="button"
                                          onClick={() => onDeleteProcess(site.id, proc.id)}
                                          className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                                          aria-label={`Delete process ${proc.name}`}
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      )}

      {/* Team Roster, Leave Guard & Standup Compliance Grid */}
      {canReadRoster && (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              IT Team Roster, Leave Guard & Today&apos;s Update Compliance
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Staff marked &ldquo;On Leave&rdquo; cannot be assigned new tasks; open tasks on leave
              surface for 1-click handover. {missingTodayCount} of{' '}
              {activeAvailableNonManagers.length} available staff pending log for {today}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={siteFilter}
              onChange={(e) => setSiteFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">All Sites</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code}
                </option>
              ))}
            </select>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'ALL' | TeamRole)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">All Roles</option>
              <option value="Senior Manager IT">Senior Manager IT</option>
              <option value="DM">DM</option>
              <option value="AM">AM</option>
              <option value="TL">TL</option>
              <option value="Engineer">Engineer</option>
            </select>

            <select
              value={availabilityFilter}
              onChange={(e) =>
                setAvailabilityFilter(e.target.value as 'ALL' | AvailabilityStatus)
              }
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">All Availability</option>
              <option value="Available">Available Only</option>
              <option value="On Leave">On Leave Only</option>
            </select>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['ALL', 'LOGGED', 'MISSING'] as const).map((cf) => (
                <button
                  key={cf}
                  type="button"
                  onClick={() => setComplianceFilter(cf)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    complianceFilter === cf
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {cf === 'ALL' ? 'All' : cf === 'LOGGED' ? 'Logged Today' : 'Pending Today'}
                </button>
              ))}
            </div>

            {canWriteRoster && (
              <button
                type="button"
                onClick={() => {
                  setEditingMember(null);
                  setShowMemberModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Member</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                <th className="py-2.5 px-5">Emp ID</th>
                <th className="py-2.5 px-4">Name & Specialization</th>
                <th className="py-2.5 px-4">Role & Reports To</th>
                <th className="py-2.5 px-4">Primary Site & Shift</th>
                <th className="py-2.5 px-4">Availability / Leave</th>
                <th className="py-2.5 px-4 text-right">Today Logs</th>
                <th className="py-2.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {sortedTeam.map((m) => {
                const site = siteMap.get(m.siteId);
                const mgr = m.reportsToId ? memberMap.get(m.reportsToId) : null;
                const logsToday = todayTaskCounts.get(m.id) || 0;
                const openTasks = openTasksByMember.get(m.id) || [];
                const isOnLeave = m.availabilityStatus === 'On Leave';
                const backup = m.backupMemberId ? memberMap.get(m.backupMemberId) : null;

                return (
                  <tr
                    key={m.id}
                    className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                      !m.active ? 'opacity-50' : ''
                    }`}
                  >
                    <td className="py-3 px-5 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {m.empCode}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {m.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {m.specialization} · {m.contactExt}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {m.role}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {mgr ? `Reports to ${mgr.name}` : 'Department Head'}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        {site ? `${site.code} · ${site.city}` : m.siteId}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {m.shift} Shift
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {isOnLeave ? (
                        <div className="space-y-0.5">
                          <div className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400">
                            <CalendarOff className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              On Leave ({m.leaveFrom || 'Today'} → {m.leaveTo || 'TBD'})
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {backup ? `Backup: ${backup.name}` : m.leaveReason || 'No backup set'}
                          </div>
                          {openTasks.length > 0 && canReassignTasks && (
                            <button
                              type="button"
                              onClick={() => onReassignTask(openTasks[0])}
                              className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline"
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>{openTasks.length} open task(s) — Reassign</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <UserCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>Available</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {m.role === 'Senior Manager IT' ? (
                        <span className="text-xs text-slate-400">Oversight</span>
                      ) : isOnLeave ? (
                        <span className="text-xs text-slate-400">On Leave</span>
                      ) : logsToday > 0 ? (
                        <span className="inline-flex items-center gap-1 font-mono text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{logsToday} logged</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-amber-700 dark:text-amber-400">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Pending</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2.5">
                        {isOnLeave ? (
                          <span
                            className="text-xs text-slate-400 dark:text-slate-500"
                            title="Task assignment blocked while member is On Leave"
                          >
                            Assign Blocked
                          </span>
                        ) : canWriteTasks ? (
                          <button
                            type="button"
                            onClick={() => onLogTaskForMember(m)}
                            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                          >
                            Log Task
                          </button>
                        ) : null}
                        {canWriteRoster && (
                          <>
                            <button
                              type="button"
                              onClick={() => setLeaveTargetMember(m)}
                              className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:underline"
                            >
                              {isOnLeave ? 'End Leave' : 'Set Leave'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMember(m);
                                setShowMemberModal(true);
                              }}
                              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              aria-label={`Edit ${m.name}`}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {canManageRosterDelete && m.role !== 'Senior Manager IT' && (
                          <button
                            type="button"
                            onClick={() => onDeleteMember(m.id)}
                            className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                            aria-label={`Remove ${m.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
      </section>
      )}

      {/* Site Add/Edit Modal */}
      {showSiteModal && (
        <SiteFormModal
          initialSite={editingSite}
          team={team}
          onClose={() => setShowSiteModal(false)}
          onSave={async (payload, id) => {
            if (id) {
              await onUpdateSite(id, payload);
            } else {
              await onCreateSite(payload);
            }
          }}
        />
      )}

      {/* Process Add/Edit Modal */}
      {processModalTarget && (
        <ProcessFormModal
          site={processModalTarget.site}
          initialProcess={processModalTarget.process}
          team={team}
          processTiers={configOptions.processTiers}
          onClose={() => setProcessModalTarget(null)}
          onSave={async (payload, procId) => {
            if (procId) {
              await onUpdateProcess(processModalTarget.site.id, procId, payload);
            } else {
              await onCreateProcess(processModalTarget.site.id, payload);
            }
          }}
        />
      )}

      {/* Team Member Add/Edit Modal */}
      {showMemberModal && (
        <MemberFormModal
          initialMember={editingMember}
          sites={sites}
          team={team}
          configOptions={configOptions}
          onClose={() => setShowMemberModal(false)}
          onSave={async (payload, id) => {
            if (id) {
              await onUpdateMember(id, payload);
            } else {
              await onCreateMember(payload);
            }
          }}
        />
      )}

      {/* Quick Leave & Backup Modal */}
      {leaveTargetMember && (
        <LeaveStatusModal
          member={leaveTargetMember}
          team={team}
          openTaskCount={(openTasksByMember.get(leaveTargetMember.id) || []).length}
          onClose={() => setLeaveTargetMember(null)}
          onSave={async (patch) => {
            await onUpdateMember(leaveTargetMember.id, patch);
          }}
        />
      )}
    </div>
  );
}

function SiteFormModal({
  initialSite,
  team,
  onClose,
  onSave,
}: {
  initialSite: Site | null;
  team: TeamMember[];
  onClose: () => void;
  onSave: (payload: Omit<Site, 'id' | 'processes'>, id?: string) => Promise<void>;
}) {
  const [code, setCode] = useState(initialSite?.code || '');
  const [name, setName] = useState(initialSite?.name || '');
  const [city, setCity] = useState(initialSite?.city || '');
  const [buildings, setBuildings] = useState<string[]>(
    initialSite?.buildings && initialSite.buildings.length > 0
      ? initialSite.buildings
      : ['Tower 1', 'Tower 2']
  );
  const [newBuildingName, setNewBuildingName] = useState('');
  const [floors, setFloors] = useState(initialSite?.floors || 'Floors 1 & 2');
  const [totalSeats, setTotalSeats] = useState(String(initialSite?.totalSeats ?? 300));
  const [shiftWindow, setShiftWindow] = useState(initialSite?.shiftWindow || '24x7 (3 Shifts)');
  const [primaryLeadId, setPrimaryLeadId] = useState(
    initialSite?.primaryLeadId || team[0]?.id || ''
  );
  const [ispSummary, setIspSummary] = useState(initialSite?.ispSummary || 'Dual ILL 1Gbps');
  const [dialerPlatform, setDialerPlatform] = useState(
    initialSite?.dialerPlatform || 'Genesys Cloud CX'
  );
  const [siteHealthNote, setSiteHealthNote] = useState(initialSite?.siteHealthNote || '');
  const [saving, setSaving] = useState(false);

  const handleAddBuildingItem = () => {
    const clean = newBuildingName.trim();
    if (!clean) return;
    if (!buildings.some((b) => b.toLowerCase() === clean.toLowerCase())) {
      setBuildings((prev) => [...prev, clean]);
    }
    setNewBuildingName('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(
        {
          code,
          name,
          city,
          buildings: buildings.length > 0 ? buildings : ['Building 1'],
          floors,
          totalSeats: Number(totalSeats) || 100,
          shiftWindow,
          primaryLeadId,
          ispSummary,
          dialerPlatform,
          siteHealthNote,
        },
        initialSite?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-slate-950/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {initialSite ? 'Edit BPO Delivery Site & Buildings' : 'Add BPO Delivery Site'}
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3 overflow-y-auto">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Site Code *
              </label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="NOI-02"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Site Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Noida Sec-62 Tech Campus"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Buildings / Towers ({buildings.length})
            </label>
            <div className="flex flex-wrap gap-1.5">
              {buildings.map((b) => (
                <div
                  key={b}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200"
                >
                  <span>{b}</span>
                  {buildings.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setBuildings((prev) => prev.filter((x) => x !== b))}
                      className="text-slate-400 hover:text-red-600"
                      aria-label={`Remove ${b}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newBuildingName}
                onChange={(e) => setNewBuildingName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddBuildingItem();
                  }
                }}
                placeholder="e.g., Tower 3, Block B..."
                className="flex-1 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddBuildingItem}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Building</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                City *
              </label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Floors / Bays
              </label>
              <input
                type="text"
                value={floors}
                onChange={(e) => setFloors(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Total Seats
              </label>
              <input
                type="number"
                value={totalSeats}
                onChange={(e) => setTotalSeats(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Primary Site Lead
              </label>
              <select
                value={primaryLeadId}
                onChange={(e) => setPrimaryLeadId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {team.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Shift Window
              </label>
              <input
                type="text"
                value={shiftWindow}
                onChange={(e) => setShiftWindow(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Dialer Platform
              </label>
              <input
                type="text"
                value={dialerPlatform}
                onChange={(e) => setDialerPlatform(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                ISP Summary
              </label>
              <input
                type="text"
                value={ispSummary}
                onChange={(e) => setIspSummary(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Site Health / Maintenance Note
            </label>
            <input
              type="text"
              value={siteHealthNote}
              onChange={(e) => setSiteHealthNote(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              {saving ? 'Saving...' : 'Save Site'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ProcessFormModal({
  site,
  initialProcess,
  team,
  processTiers,
  onClose,
  onSave,
}: {
  site: Site;
  initialProcess: SiteProcess | null;
  team: TeamMember[];
  processTiers: string[];
  onClose: () => void;
  onSave: (payload: Omit<SiteProcess, 'id'>, procId?: string) => Promise<void>;
}) {
  const tierOptions = useMemo(() => {
    const base = [...processTiers];
    if (initialProcess?.criticality && !base.includes(initialProcess.criticality)) {
      base.push(initialProcess.criticality);
    }
    return base;
  }, [processTiers, initialProcess?.criticality]);

  const [name, setName] = useState(initialProcess?.name || '');
  const [clientCode, setClientCode] = useState(initialProcess?.clientCode || '');
  const [building, setBuilding] = useState(
    initialProcess?.building || site.buildings[0] || 'Building 1'
  );
  const [seats, setSeats] = useState(String(initialProcess?.seats ?? 80));
  const [shiftWindow, setShiftWindow] = useState(
    initialProcess?.shiftWindow || '24x7 (3 Shifts)'
  );
  const [criticality, setCriticality] = useState<ProcessCriticality>(
    initialProcess?.criticality || tierOptions[0] || 'Tier 1'
  );
  const [leadMemberId, setLeadMemberId] = useState(
    initialProcess?.leadMemberId ||
      team.find((m) => m.siteId === site.id && m.active)?.id ||
      team[0]?.id ||
      ''
  );
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim(),
          clientCode: clientCode.trim().toUpperCase() || 'PROC',
          building: building.trim() || site.buildings[0] || 'Building 1',
          seats: Math.max(1, Number(seats) || 50),
          shiftWindow: shiftWindow.trim() || '24x7 (3 Shifts)',
          criticality,
          leadMemberId,
        },
        initialProcess?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-slate-950/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {initialProcess ? 'Edit Client Process' : 'Add Client Process'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {site.code} — {site.name}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Code *
              </label>
              <input
                type="text"
                required
                value={clientCode}
                onChange={(e) => setClientCode(e.target.value)}
                placeholder="USH-01"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Process Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="US Healthcare Claims"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Building / Tower *
              </label>
              <input
                list="site-buildings-list"
                required
                value={building}
                onChange={(e) => setBuilding(e.target.value)}
                placeholder="Tower 1"
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
              <datalist id="site-buildings-list">
                {site.buildings.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Seat Count
              </label>
              <input
                type="number"
                min="1"
                value={seats}
                onChange={(e) => setSeats(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Criticality Tier
              </label>
              <select
                value={criticality}
                onChange={(e) => setCriticality(e.target.value as ProcessCriticality)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {tierOptions.map((tier) => (
                  <option key={tier} value={tier}>
                    {tier}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Shift Window
              </label>
              <input
                type="text"
                value={shiftWindow}
                onChange={(e) => setShiftWindow(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              IT Support Lead
            </label>
            <select
              value={leadMemberId}
              onChange={(e) => setLeadMemberId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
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

          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              {saving ? 'Saving...' : 'Save Process'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function LeaveStatusModal({
  member,
  team,
  openTaskCount,
  onClose,
  onSave,
}: {
  member: TeamMember;
  team: TeamMember[];
  openTaskCount: number;
  onClose: () => void;
  onSave: (patch: Partial<TeamMember>) => Promise<void>;
}) {
  const today = todayLocalDate();
  const [availabilityStatus, setAvailabilityStatus] = useState<AvailabilityStatus>(
    member.availabilityStatus === 'On Leave' ? 'Available' : 'On Leave'
  );
  const [leaveFrom, setLeaveFrom] = useState(member.leaveFrom || today);
  const [leaveTo, setLeaveTo] = useState(member.leaveTo || today);
  const [leaveReason, setLeaveReason] = useState(member.leaveReason || '');
  const [backupMemberId, setBackupMemberId] = useState(member.backupMemberId || '');
  const [saving, setSaving] = useState(false);

  const backupCandidates = team.filter(
    (m) => m.active && m.id !== member.id && m.availabilityStatus !== 'On Leave'
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        availabilityStatus,
        leaveFrom: availabilityStatus === 'On Leave' ? leaveFrom : null,
        leaveTo: availabilityStatus === 'On Leave' ? leaveTo : null,
        leaveReason: availabilityStatus === 'On Leave' ? leaveReason.trim() : '',
        backupMemberId: backupMemberId || null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-slate-950/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Roster Availability · {member.name}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {member.role} · {member.shift} Shift
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          {availabilityStatus === 'On Leave' && openTaskCount > 0 && (
            <div className="p-3 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {member.name} currently has <strong>{openTaskCount}</strong> open task(s). After
                saving leave status, reassign those tasks to the backup engineer from the Attention
                Queue.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Availability Status
            </label>
            <select
              value={availabilityStatus}
              onChange={(e) => setAvailabilityStatus(e.target.value as AvailabilityStatus)}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              <option value="Available">Available (Active on Shift)</option>
              <option value="On Leave">On Leave (Block New Task Assignment)</option>
            </select>
          </div>

          {availabilityStatus === 'On Leave' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Leave From
                  </label>
                  <input
                    type="date"
                    value={leaveFrom}
                    onChange={(e) => setLeaveFrom(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Leave To
                  </label>
                  <input
                    type="date"
                    value={leaveTo}
                    onChange={(e) => setLeaveTo(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Designated Backup Engineer / Lead
                </label>
                <select
                  value={backupMemberId}
                  onChange={(e) => setBackupMemberId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="">Select backup person (recommended)</option>
                  {backupCandidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.role} · {c.shift})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Leave Reason / Note
                </label>
                <input
                  type="text"
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Planned leave, medical leave, comp-off..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            </>
          )}

          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              {saving ? 'Updating...' : 'Update Availability'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function MemberFormModal({
  initialMember,
  sites,
  team,
  configOptions,
  onClose,
  onSave,
}: {
  initialMember: TeamMember | null;
  sites: Site[];
  team: TeamMember[];
  configOptions: OpsConfigOptions;
  onClose: () => void;
  onSave: (payload: Omit<TeamMember, 'id' | 'active'>, id?: string) => Promise<void>;
}) {
  const shiftOptions = useMemo(() => {
    const base = [...configOptions.shifts];
    if (initialMember?.shift && !base.includes(initialMember.shift)) base.push(initialMember.shift);
    return base;
  }, [configOptions.shifts, initialMember?.shift]);

  const specOptions = useMemo(() => {
    const base = [...configOptions.specializations];
    if (initialMember?.specialization && !base.includes(initialMember.specialization)) {
      base.push(initialMember.specialization);
    }
    return base;
  }, [configOptions.specializations, initialMember?.specialization]);

  const [empCode, setEmpCode] = useState(
    initialMember?.empCode || `IT-${Math.floor(2030 + Math.random() * 900)}`
  );
  const [name, setName] = useState(initialMember?.name || '');
  const [role, setRole] = useState<TeamRole>(initialMember?.role || 'Engineer');
  const [reportsToId, setReportsToId] = useState(
    initialMember?.reportsToId || team.find((m) => m.role === 'TL')?.id || ''
  );
  const [siteId, setSiteId] = useState(initialMember?.siteId || sites[0]?.id || '');
  const [shift, setShift] = useState<ShiftType>(
    initialMember?.shift || shiftOptions[0] || 'Morning'
  );
  const [specialization, setSpecialization] = useState(
    initialMember?.specialization || specOptions[0] || 'Desktop & VDI Support'
  );
  const [contactExt, setContactExt] = useState(initialMember?.contactExt || 'ext. 4150');
  const [availabilityStatus, setAvailabilityStatus] = useState<AvailabilityStatus>(
    initialMember?.availabilityStatus || 'Available'
  );
  const [leaveFrom, setLeaveFrom] = useState(initialMember?.leaveFrom || todayLocalDate());
  const [leaveTo, setLeaveTo] = useState(initialMember?.leaveTo || todayLocalDate());
  const [leaveReason, setLeaveReason] = useState(initialMember?.leaveReason || '');
  const [backupMemberId, setBackupMemberId] = useState(initialMember?.backupMemberId || '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(
        {
          empCode,
          name,
          role,
          reportsToId: reportsToId || null,
          siteId,
          shift,
          specialization,
          contactExt,
          availabilityStatus,
          leaveFrom: availabilityStatus === 'On Leave' ? leaveFrom : null,
          leaveTo: availabilityStatus === 'On Leave' ? leaveTo : null,
          leaveReason: availabilityStatus === 'On Leave' ? leaveReason : '',
          backupMemberId: backupMemberId || null,
        },
        initialMember?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-slate-950/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {initialMember ? 'Edit Team Member' : 'Add IT Team Member'}
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3 overflow-y-auto">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Emp ID
              </label>
              <input
                type="text"
                value={empCode}
                onChange={(e) => setEmpCode(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as TeamRole)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="Senior Manager IT">Senior Manager IT</option>
                <option value="DM">DM</option>
                <option value="AM">AM</option>
                <option value="TL">TL</option>
                <option value="Engineer">Engineer</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Reports To
              </label>
              <select
                value={reportsToId}
                onChange={(e) => setReportsToId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="">None (Department Head)</option>
                {team
                  .filter((m) => m.id !== initialMember?.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Assigned Site
              </label>
              <select
                value={siteId}
                onChange={(e) => setSiteId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.city}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Shift
              </label>
              <select
                value={shift}
                onChange={(e) => setShift(e.target.value as ShiftType)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {shiftOptions.map((sh) => (
                  <option key={sh} value={sh}>
                    {sh}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Specialization
              </label>
              <select
                value={specialization}
                onChange={(e) => setSpecialization(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {specOptions.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Extension / Contact
              </label>
              <input
                type="text"
                value={contactExt}
                onChange={(e) => setContactExt(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Availability
              </label>
              <select
                value={availabilityStatus}
                onChange={(e) => setAvailabilityStatus(e.target.value as AvailabilityStatus)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="Available">Available</option>
                <option value="On Leave">On Leave</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Backup Member
              </label>
              <select
                value={backupMemberId}
                onChange={(e) => setBackupMemberId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="">None</option>
                {team
                  .filter((m) => m.id !== initialMember?.id && m.active)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {availabilityStatus === 'On Leave' && (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Leave From
                </label>
                <input
                  type="date"
                  value={leaveFrom}
                  onChange={(e) => setLeaveFrom(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Leave To
                </label>
                <input
                  type="date"
                  value={leaveTo}
                  onChange={(e) => setLeaveTo(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Reason
                </label>
                <input
                  type="text"
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Planned leave"
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          <div className="pt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              {saving ? 'Saving...' : 'Save Member'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
