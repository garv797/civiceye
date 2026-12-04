import React, { useEffect, useState } from 'react';

interface StatCardProps {
  label: string;
  value: number;
  suffix?: string;
  decimals?: number;
  subtitle?: string;
  icon: React.ReactNode;
  accent?: 'cyan' | 'emerald' | 'amber' | 'rose';
}

const ACCENT_CLASSES: Record<
  NonNullable<StatCardProps['accent']>,
  { border: string; iconBg: string; text: string; glow: string }
> = {
  cyan: {
    border: 'border-cyan-500/25 hover:border-cyan-400/50',
    iconBg: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    text: 'text-cyan-300',
    glow: 'from-cyan-500/10 to-transparent',
  },
  emerald: {
    border: 'border-emerald-500/25 hover:border-emerald-400/50',
    iconBg: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    text: 'text-emerald-300',
    glow: 'from-emerald-500/10 to-transparent',
  },
  amber: {
    border: 'border-amber-500/25 hover:border-amber-400/50',
    iconBg: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    text: 'text-amber-300',
    glow: 'from-amber-500/10 to-transparent',
  },
  rose: {
    border: 'border-rose-500/25 hover:border-rose-400/50',
    iconBg: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    text: 'text-rose-300',
    glow: 'from-rose-500/10 to-transparent',
  },
};

export function StatCard({
  label,
  value,
  suffix = '',
  decimals = 0,
  subtitle,
  icon,
  accent = 'cyan',
}: StatCardProps) {
  const [displayValue, setDisplayValue] = useState<number>(0);

  useEffect(() => {
    let rafId = 0;
    const duration = 700;
    const start = performance.now();
    const initial = 0;

    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(initial + (value - initial) * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value]);

  const theme = ACCENT_CLASSES[accent];

  return (
    <div
      className={`relative overflow-hidden rounded-2xl backdrop-blur-xl bg-slate-900/65 border ${theme.border} p-5 transition-all duration-200`}
    >
      <div
        className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${theme.glow}`}
      />
      <div className="relative flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            {label}
          </p>
          <p className="mt-2 font-display text-3xl font-bold tracking-tight text-white">
            {displayValue.toFixed(decimals)}
            {suffix && (
              <span className={`ml-1 text-lg font-semibold ${theme.text}`}>
                {suffix}
              </span>
            )}
          </p>
          {subtitle && (
            <p className="mt-1 text-xs text-slate-400">{subtitle}</p>
          )}
        </div>
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${theme.iconBg}`}
        >
          {icon}
        </div>
      </div>
    </div>
  );
}
