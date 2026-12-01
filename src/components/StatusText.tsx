import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  PauseCircle,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  ManagerReviewStatus,
  ProjectHealth,
  TaskPriority,
  TaskStatus,
} from '../types.ts';

export function todayLocalDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function defaultEtaDateTime(dateStr?: string): string {
  const d = dateStr || todayLocalDate();
  return `${d}T19:00`;
}

export type EtaRisk = 'completed' | 'overdue' | 'soon' | 'ok' | 'none';

export function getEtaRisk(etaAt: string | undefined, status: TaskStatus): EtaRisk {
  if (status === 'Completed') return 'completed';
  if (!etaAt) return 'none';
  const targetMs = new Date(etaAt).getTime();
  if (Number.isNaN(targetMs)) return 'none';
  const diffMin = (targetMs - Date.now()) / 60000;
  if (diffMin < 0) return 'overdue';
  if (diffMin <= 120) return 'soon';
  return 'ok';
}

export function formatEtaDisplay(etaAt?: string): string {
  if (!etaAt) return 'No ETA';
  return etaAt.replace('T', ' ');
}

export function EtaStatusText({
  etaAt,
  status,
}: {
  etaAt?: string;
  status: TaskStatus;
}) {
  const risk = getEtaRisk(etaAt, status);
  if (risk === 'none') {
    return (
      <span className="font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
        No ETA
      </span>
    );
  }
  if (risk === 'completed') {
    return (
      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
        {formatEtaDisplay(etaAt)}
      </span>
    );
  }
  if (risk === 'overdue') {
    return (
      <span className="font-mono text-xs font-semibold text-red-700 dark:text-red-400 tabular-nums whitespace-nowrap">
        Overdue · {formatEtaDisplay(etaAt)}
      </span>
    );
  }
  if (risk === 'soon') {
    return (
      <span className="font-mono text-xs font-semibold text-amber-700 dark:text-amber-400 tabular-nums whitespace-nowrap">
        Due &lt;2h · {formatEtaDisplay(etaAt)}
      </span>
    );
  }
  return (
    <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
      {formatEtaDisplay(etaAt)}
    </span>
  );
}

export function TaskStatusLabel({ status }: { status: TaskStatus }) {
  switch (status) {
    case 'Completed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Completed</span>
        </span>
      );
    case 'Blocked':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>Blocked</span>
        </span>
      );
    case 'In Progress':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>In Progress</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
          <PauseCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Pending</span>
        </span>
      );
  }
}

export function PriorityLabel({ priority }: { priority: TaskPriority }) {
  if (priority === 'P1 Critical') {
    return (
      <span className="font-mono text-xs font-semibold text-red-700 dark:text-red-400 whitespace-nowrap">
        P1 Critical
      </span>
    );
  }
  if (priority === 'P2 High') {
    return (
      <span className="font-mono text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
        P2 High
      </span>
    );
  }
  return (
    <span className="font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
      P3 Normal
    </span>
  );
}

export function ReviewStatusLabel({ review }: { review: ManagerReviewStatus }) {
  if (review === 'Reviewed') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
        <span>Reviewed</span>
      </span>
    );
  }
  if (review === 'Escalated') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        <span>Escalated</span>
      </span>
    );
  }
  return (
    <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
      Pending Review
    </span>
  );
}

export function ProjectHealthLabel({ health }: { health: ProjectHealth }) {
  switch (health) {
    case 'Completed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Completed</span>
        </span>
      );
    case 'At Risk':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>At Risk</span>
        </span>
      );
    case 'Blocked':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span>Blocked</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>On Track</span>
        </span>
      );
  }
}
