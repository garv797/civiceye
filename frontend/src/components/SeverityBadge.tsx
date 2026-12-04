import type { ComplaintSeverity } from '../types';

const SEVERITY_STYLES: Record<ComplaintSeverity, string> = {
  Low: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Medium: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  High: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  Critical: 'bg-rose-500/20 text-rose-300 border-rose-500/45',
};

export function SeverityBadge({ severity }: { severity: ComplaintSeverity }) {
  const style = SEVERITY_STYLES[severity] || SEVERITY_STYLES.Medium;

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide ${style}`}
    >
      {severity}
    </span>
  );
}
