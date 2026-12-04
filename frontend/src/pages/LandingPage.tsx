import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Layers,
  MapPin,
  Radar,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { IssueMap } from '../components/IssueMap';
import { StatCard } from '../components/StatCard';
import type {
  AnalyticsOverview,
  AppView,
  Complaint,
  HealthStatus,
} from '../types';

interface LandingPageProps {
  complaints: Complaint[];
  analytics: AnalyticsOverview | null;
  health: HealthStatus | null;
  onNavigate: (view: AppView) => void;
  onSelectComplaint: (complaint: Complaint) => void;
  onSeedDemo: () => Promise<void>;
  seedingDemo: boolean;
}

export function LandingPage({
  complaints,
  analytics,
  health,
  onNavigate,
  onSelectComplaint,
  onSeedDemo,
  seedingDemo,
}: LandingPageProps) {
  const [showHeatmap, setShowHeatmap] = useState(true);

  const total = analytics?.total ?? complaints.length;
  const resolved =
    analytics?.resolved ??
    complaints.filter((c) => c.status === 'Resolved').length;
  const pending =
    analytics?.pending ??
    complaints.filter((c) => c.status !== 'Resolved').length;
  const avgHours = analytics?.avg_resolution_hours ?? 0;

  const hasDemo = complaints.some((c) => c.is_demo);

  return (
    <div className="space-y-8">
      {/* Demo Mode Banner */}
      {hasDemo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="flex items-center gap-2.5">
            <span className="rounded-md bg-amber-500/20 px-2 py-0.5 font-mono font-bold text-amber-300 border border-amber-500/40">
              DEMO MODE
            </span>
            <span>
              Viewing sample smart-city telemetry &amp; seeded civic reports
              (tagged <code className="font-mono text-amber-300">is_demo=true</code>).
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('citizen')}
            className="font-semibold text-amber-300 hover:text-amber-100 underline underline-offset-4"
          >
            Submit a live report →
          </button>
        </div>
      )}

      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-3xl border border-cyan-500/25 bg-slate-900/65 p-6 backdrop-blur-xl sm:p-10">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-cyan-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />

        <div className="relative grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-5 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-200">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              AI-Powered Urban Operations Command
            </div>

            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-5xl leading-[1.1]">
              Real-Time Civic Vision &amp;{' '}
              <span className="bg-gradient-to-r from-cyan-300 via-teal-200 to-emerald-300 bg-clip-text text-transparent">
                Automated Dispatch
              </span>
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
              CivicEye fuses citizen-captured imagery with YOLO + OpenCV
              computer vision, perceptual-hash duplicate detection, and
              geospatial priority scoring to route urban infrastructure repairs
              in seconds.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('citizen')}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/25 hover:brightness-110 transition"
              >
                <Sparkles className="h-4 w-4" />
                Report Civic Issue
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-slate-950/70 px-5 py-3 text-sm font-semibold text-cyan-200 hover:border-cyan-400/60 hover:bg-slate-900 transition"
              >
                <ShieldCheck className="h-4 w-4" />
                Command Dashboard
              </button>

              {complaints.length === 0 && (
                <button
                  type="button"
                  onClick={() => void onSeedDemo()}
                  disabled={seedingDemo}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/15 px-4 py-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50 transition"
                >
                  {seedingDemo ? 'Loading Demo Data...' : 'Load Demo City Data'}
                </button>
              )}
            </div>
          </div>

          {/* System Architecture & AI Pipeline Status */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-cyan-500/25 bg-slate-950/80 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Radar className="h-4 w-4 text-cyan-400" />
                  <span className="font-display text-sm font-semibold text-white">
                    AI &amp; Telemetry Pipeline
                  </span>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold border ${
                    health?.status === 'ok' || health?.status === 'healthy'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {health ? 'ONLINE' : 'CONNECTING'}
                </span>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between rounded-xl border border-slate-800/90 bg-slate-900/60 px-3 py-2.5">
                  <span className="flex items-center gap-2 text-slate-300">
                    <Cpu className="h-4 w-4 text-cyan-400" />
                    YOLO + OpenCV Vision Engine
                  </span>
                  <span className="font-mono text-emerald-300">
                    {health?.ai_engine?.yolo_available ? 'YOLO + CV' : 'OpenCV Active'}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-800/90 bg-slate-900/60 px-3 py-2.5">
                  <span className="flex items-center gap-2 text-slate-300">
                    <Layers className="h-4 w-4 text-cyan-400" />
                    Geo + Perceptual Hash Dedup
                  </span>
                  <span className="font-mono text-cyan-300">READY</span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-800/90 bg-slate-900/60 px-3 py-2.5">
                  <span className="flex items-center gap-2 text-slate-300">
                    <Database className="h-4 w-4 text-cyan-400" />
                    Spatial Data Store
                  </span>
                  <span className="font-mono text-cyan-300">
                    {health?.database_dialect === 'postgresql'
                      ? 'PostGIS / PostgreSQL'
                      : health?.database_dialect || 'PostGIS / SQL'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live City Metrics */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Reports"
          value={total}
          subtitle="City-wide tracked incidents"
          icon={<Activity className="h-5 w-5" />}
          accent="cyan"
        />
        <StatCard
          label="Resolved Cases"
          value={resolved}
          subtitle="Verified & closed by crews"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Active Queue"
          value={pending}
          subtitle="Awaiting field resolution"
          icon={<MapPin className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Avg Resolution"
          value={avgHours}
          decimals={1}
          suffix="h"
          subtitle="Mean time to repair"
          icon={<Clock className="h-5 w-5" />}
          accent="rose"
        />
      </section>

      {/* Interactive City Map Preview */}
      <section className="rounded-3xl border border-cyan-500/20 bg-slate-900/65 p-5 backdrop-blur-xl sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              Live City Incident Map
            </h2>
            <p className="text-xs text-slate-400">
              Click any marker to inspect AI bounding boxes, severity, and
              status timeline
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowHeatmap((prev) => !prev)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                showHeatmap
                  ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
              }`}
            >
              {showHeatmap ? 'Heatmap: ON' : 'Heatmap: OFF'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-cyan-400/40 hover:text-white transition"
            >
              Full Analytics →
            </button>
          </div>
        </div>

        <IssueMap
          complaints={complaints}
          heatmapPoints={analytics?.heatmap_points || []}
          showHeatmap={showHeatmap}
          heightClass="h-[420px]"
          onSelectComplaint={onSelectComplaint}
        />
      </section>
    </div>
  );
}
