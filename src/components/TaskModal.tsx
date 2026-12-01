import { useMemo, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type {
  DailyTask,
  OpsConfigOptions,
  ShiftType,
  Site,
  TaskCategory,
  TaskPriority,
  TaskStatus,
  TeamMember,
} from '../types.ts';
import { defaultEtaDateTime, todayLocalDate } from './StatusText.tsx';

interface TaskModalProps {
  sites: Site[];
  team: TeamMember[];
  configOptions: OpsConfigOptions;
  activeMemberId: string;
  initialTask?: DailyTask | null;
  prefill?: Partial<DailyTask> | null;
  onClose: () => void;
  onSave: (
    payload: Omit<
      DailyTask,
      'id' | 'managerReview' | 'managerComment' | 'history' | 'createdAt' | 'updatedAt'
    >,
    existingId?: string
  ) => Promise<void>;
}

export function TaskModal({
  sites,
  team,
  configOptions,
  activeMemberId,
  initialTask,
  prefill,
  onClose,
  onSave,
}: TaskModalProps) {
  const categoryOptions = useMemo(() => {
    const base = [...configOptions.taskCategories];
    const current = initialTask?.category || prefill?.category;
    if (current && !base.includes(current)) base.push(current);
    return base;
  }, [configOptions.taskCategories, initialTask?.category, prefill?.category]);

  const shiftOptions = useMemo(() => {
    const base = [...configOptions.shifts];
    const current = initialTask?.shift || prefill?.shift;
    if (current && !base.includes(current)) base.push(current);
    return base;
  }, [configOptions.shifts, initialTask?.shift, prefill?.shift]);

  const activeTeam = useMemo(() => team.filter((m) => m.active), [team]);
  const availableTeam = useMemo(
    () => activeTeam.filter((m) => m.availabilityStatus !== 'On Leave'),
    [activeTeam]
  );

  const resolvedDefaultAssignee = useMemo(() => {
    const requested = initialTask?.assigneeId || prefill?.assigneeId || activeMemberId;
    const requestedObj = activeTeam.find((m) => m.id === requested);
    if (initialTask) return requested;
    if (requestedObj && requestedObj.availabilityStatus !== 'On Leave') return requestedObj.id;
    return availableTeam[0]?.id || requested || '';
  }, [initialTask, prefill?.assigneeId, activeMemberId, activeTeam, availableTeam]);

  const defaultMemberObj = activeTeam.find((m) => m.id === resolvedDefaultAssignee);
  const initialDate = initialTask?.date || prefill?.date || todayLocalDate();
  const initialSiteId =
    initialTask?.siteId || prefill?.siteId || defaultMemberObj?.siteId || sites[0]?.id || '';
  const initialSiteObj = sites.find((s) => s.id === initialSiteId);

  const [date, setDate] = useState(initialDate);
  const [etaAt, setEtaAt] = useState(
    initialTask?.etaAt || prefill?.etaAt || defaultEtaDateTime(initialDate)
  );
  const [ticketRef, setTicketRef] = useState(
    initialTask?.ticketRef ||
      prefill?.ticketRef ||
      `OPS-${Math.floor(1000 + Math.random() * 8999)}`
  );
  const [siteId, setSiteId] = useState(initialSiteId);
  const [building, setBuilding] = useState(
    initialTask?.building || prefill?.building || initialSiteObj?.buildings[0] || ''
  );
  const [processId, setProcessId] = useState(initialTask?.processId || prefill?.processId || '');
  const [shift, setShift] = useState<ShiftType>(
    initialTask?.shift || prefill?.shift || defaultMemberObj?.shift || shiftOptions[0] || 'Morning'
  );
  const [category, setCategory] = useState<TaskCategory>(
    initialTask?.category || prefill?.category || categoryOptions[0] || 'Desktop / VDI'
  );
  const [priority, setPriority] = useState<TaskPriority>(
    initialTask?.priority || prefill?.priority || 'P2 High'
  );
  const [assigneeId, setAssigneeId] = useState(resolvedDefaultAssignee);
  const [status, setStatus] = useState<TaskStatus>(
    initialTask?.status || prefill?.status || 'In Progress'
  );
  const [hoursSpent, setHoursSpent] = useState<string>(
    String(initialTask?.hoursSpent ?? prefill?.hoursSpent ?? 2)
  );
  const [title, setTitle] = useState(initialTask?.title || prefill?.title || '');
  const [details, setDetails] = useState(initialTask?.details || prefill?.details || '');
  const [blockerNote, setBlockerNote] = useState(
    initialTask?.blockerNote || prefill?.blockerNote || ''
  );
  const [handoverNote, setHandoverNote] = useState(
    initialTask?.handoverNote || prefill?.handoverNote || ''
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selectedSite = sites.find((s) => s.id === siteId);
  const siteBuildings = selectedSite?.buildings || [];
  const siteProcesses = selectedSite?.processes || [];
  const selectedAssignee = activeTeam.find((m) => m.id === assigneeId);
  const assigneeOnLeave = selectedAssignee?.availabilityStatus === 'On Leave';

  const handleSiteChange = (nextSiteId: string) => {
    setSiteId(nextSiteId);
    const nextSite = sites.find((s) => s.id === nextSiteId);
    setBuilding(nextSite?.buildings[0] || '');
    setProcessId('');
  };

  const handleProcessChange = (nextProcId: string) => {
    setProcessId(nextProcId);
    const proc = siteProcesses.find((p) => p.id === nextProcId);
    if (proc?.building) {
      setBuilding(proc.building);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a clear task summary.');
      return;
    }
    if (assigneeOnLeave && status !== 'Completed') {
      setError(
        `${selectedAssignee?.name || 'Selected member'} is On Leave. Select an Available engineer or backup.`
      );
      return;
    }
    setSaving(true);
    setError('');
    try {
      const selectedProc = siteProcesses.find((p) => p.id === processId);
      await onSave(
        {
          ticketRef: ticketRef.trim(),
          date,
          etaAt: etaAt || defaultEtaDateTime(date),
          siteId,
          building: building.trim(),
          processId: selectedProc?.id || null,
          processName: selectedProc?.name || '',
          shift,
          category,
          priority,
          title: title.trim(),
          details: details.trim(),
          assigneeId,
          submittedById: activeMemberId || assigneeId,
          status,
          hoursSpent: Math.max(0, Math.min(24, Number(hoursSpent) || 0)),
          blockerNote: blockerNote.trim(),
          handoverNote: handoverNote.trim(),
        },
        initialTask?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save task update.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-slate-950/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {initialTask ? 'Edit Daily Task Update' : 'Log Daily Task & Shift Update'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Stamped automatically to the accountability trail with site, building, process & ETA
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg">
              {error}
            </div>
          )}

          {assigneeOnLeave && status !== 'Completed' && (
            <div className="p-3 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {selectedAssignee?.name} is marked On Leave ({selectedAssignee?.leaveFrom || 'today'} to{' '}
                {selectedAssignee?.leaveTo || 'TBD'}). Switch assignee to an Available member before
                saving an open task.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Task Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Target ETA (Deadline)
              </label>
              <input
                type="datetime-local"
                value={etaAt}
                onChange={(e) => setEtaAt(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Ticket / Ref ID
              </label>
              <input
                type="text"
                value={ticketRef}
                onChange={(e) => setTicketRef(e.target.value)}
                placeholder="INC-4821"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Assigned Team Member
              </label>
              <select
                value={assigneeId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setAssigneeId(nextId);
                  const m = activeTeam.find((x) => x.id === nextId);
                  if (m && !initialTask) {
                    handleSiteChange(m.siteId);
                    setShift(m.shift);
                  }
                }}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {activeTeam.map((m) => {
                  const onLeave = m.availabilityStatus === 'On Leave';
                  return (
                    <option
                      key={m.id}
                      value={m.id}
                      disabled={onLeave && status !== 'Completed'}
                    >
                      {m.name} — {m.role} ({sites.find((s) => s.id === m.siteId)?.code})
                      {onLeave ? ' — On Leave (Blocked)' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                BPO Site
              </label>
              <select
                value={siteId}
                onChange={(e) => handleSiteChange(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Building / Tower
              </label>
              <select
                value={building}
                onChange={(e) => setBuilding(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="">All / Common Area</option>
                {siteBuildings.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
                {building && !siteBuildings.includes(building) && (
                  <option value={building}>{building}</option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Process / Client Line
              </label>
              <select
                value={processId}
                onChange={(e) => handleProcessChange(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="">Site-wide / General Infra</option>
                {siteProcesses.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.building})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Hours Spent
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="24"
                value={hoursSpent}
                onChange={(e) => setHoursSpent(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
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

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {categoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="P1 Critical">P1 Critical</option>
                <option value="P2 High">P2 High</option>
                <option value="P3 Normal">P3 Normal</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="Pending">Pending</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="Blocked">Blocked</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Task Summary *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="e.g., Floor 3 Avaya softphone provisioning for 30 agents"
              className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Execution Details
            </label>
            <textarea
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Seats covered, tickets resolved, switch/ISP observations..."
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Blocker / Escalation Note
              </label>
              <textarea
                rows={2}
                value={blockerNote}
                onChange={(e) => setBlockerNote(e.target.value)}
                placeholder="Any ISP, vendor, hardware, or client dependency..."
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Next Shift Handover Note
              </label>
              <textarea
                rows={2}
                value={handoverNote}
                onChange={(e) => setHandoverNote(e.target.value)}
                placeholder="Instructions for incoming Afternoon / Night shift..."
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || (assigneeOnLeave && status !== 'Completed')}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
            >
              {saving ? 'Saving...' : initialTask ? 'Save Changes' : 'Submit Task Update'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
