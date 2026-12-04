import type { ComplaintStatus } from '../types';

const STATUS_STYLES: Record<ComplaintStatus, string> = {
  Reported: 'bg-slate-500/20 text-slate-200 border-slate-400/30',
  Verified: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/30',
  Assigned: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/30',
  'In Progress': 'bg-amber-500/20 text-amber-200 border-amber-400/35',
  Resolved: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35',
};

const STATUS_DOTS: Record<ComplaintStatus, string> = {
  Reported: 'bg-slate-400',
  Verified: 'bg-cyan-400',
  Assigned: 'bg-indigo-400',
  'In Progress': 'bg-amber-400 animate-pulse',
  Resolved: 'bg-emerald-400',
};

export function StatusBadge({ status }: { status: ComplaintStatus }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.Reported;
  const dot = STATUS_DOTS[status] || STATUS_DOTS.Reported;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${style}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {status}
    </span>
  );
}
