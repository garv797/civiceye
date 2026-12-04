import {
  Activity,
  CheckCircle2,
  Clock,
  Layers,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { IssueMap } from '../components/IssueMap';
import { StatCard } from '../components/StatCard';
import type { AnalyticsOverview, Complaint } from '../types';
import { formatCategory } from '../utils/format';

interface AnalyticsDashboardProps {
  analytics: AnalyticsOverview | null;
  complaints: Complaint[];
  onSelectComplaint: (complaint: Complaint) => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: '#0b1222',
  border: '1px solid rgba(34, 211, 238, 0.35)',
  borderRadius: '12px',
  color: '#f8fafc',
  fontSize: '12px',
};

export function AnalyticsDashboard({
  analytics,
  complaints,
  onSelectComplaint,
}: AnalyticsDashboardProps) {
  const kpis = {
    total_complaints: analytics?.total ?? complaints.length,
    resolved_cases:
      analytics?.resolved ??
      complaints.filter((c) => c.status === 'Resolved').length,
    pending_cases:
      analytics?.pending ??
      complaints.filter((c) => c.status !== 'Resolved').length,
    avg_resolution_hours: analytics?.avg_resolution_hours ?? 0,
  };

  const categoryData = Object.entries(analytics?.by_category || {}).map(
    ([category, count]) => ({
      name: formatCategory(category),
      count,
    })
  );

  const monthlyData = analytics?.monthly_trends || [];
  const deptData = analytics?.department_performance || [];
  const heatmapPoints = analytics?.heatmap_points || [];

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-cyan-500/25 bg-slate-900/65 p-5 backdrop-blur-xl">
        <h1 className="font-display text-2xl font-bold text-white">
          City Intelligence &amp; Performance Analytics
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Real-time KPI telemetry, department SLA throughput, and spatial
          hotspot clustering
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Complaints"
          value={kpis.total_complaints}
          icon={<Activity className="h-5 w-5" />}
          accent="cyan"
        />
        <StatCard
          label="Resolved Cases"
          value={kpis.resolved_cases}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Pending Cases"
          value={kpis.pending_cases}
          icon={<Layers className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Avg Resolution Time"
          value={kpis.avg_resolution_hours}
          decimals={1}
          suffix="h"
          icon={<Clock className="h-5 w-5" />}
          accent="rose"
        />
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Category Distribution */}
        <div className="rounded-3xl border border-cyan-500/20 bg-slate-900/65 p-5 backdrop-blur-xl">
          <h2 className="mb-4 font-display text-base font-bold text-white">
            Issue Distribution by Category
          </h2>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={categoryData}
                margin={{ top: 8, right: 16, left: -12, bottom: 20 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148, 163, 184, 0.12)"
                />
                <XAxis
                  dataKey="name"
                  stroke="#94a3b8"
                  fontSize={11}
                  angle={-15}
                  textAnchor="end"
                />
                <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar
                  dataKey="count"
                  name="Issues"
                  fill="#22d3ee"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Monthly Trends */}
        <div className="rounded-3xl border border-cyan-500/20 bg-slate-900/65 p-5 backdrop-blur-xl">
          <h2 className="mb-4 font-display text-base font-bold text-white">
            Monthly Reporting vs Resolution Trends
          </h2>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={monthlyData}
                margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="reportedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="resolvedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148, 163, 184, 0.12)"
                />
                <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="total"
                  name="Reported"
                  stroke="#22d3ee"
                  fillOpacity={1}
                  fill="url(#reportedGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="resolved"
                  name="Resolved"
                  stroke="#10b981"
                  fillOpacity={1}
                  fill="url(#resolvedGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Department Performance & Area Heatmap */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-cyan-500/20 bg-slate-900/65 p-5 backdrop-blur-xl">
          <h2 className="mb-4 font-display text-base font-bold text-white">
            Department Performance
          </h2>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={deptData}
                margin={{ top: 8, right: 16, left: -12, bottom: 20 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148, 163, 184, 0.12)"
                />
                <XAxis
                  dataKey="department_name"
                  stroke="#94a3b8"
                  fontSize={11}
                  angle={-12}
                  textAnchor="end"
                />
                <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="total"
                  name="Assigned"
                  fill="#6366f1"
                  radius={[6, 6, 0, 0]}
                />
                <Bar
                  dataKey="resolved"
                  name="Resolved"
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-3xl border border-cyan-500/20 bg-slate-900/65 p-5 backdrop-blur-xl space-y-3">
          <div>
            <h2 className="font-display text-base font-bold text-white">
              Area-Wise Problem Heatmap
            </h2>
            <p className="text-xs text-slate-400">
              High-density incident clusters weighted by severity &amp; upvotes
            </p>
          </div>
          <IssueMap
            complaints={complaints}
            heatmapPoints={heatmapPoints}
            showHeatmap
            heightClass="h-72"
            onSelectComplaint={onSelectComplaint}
          />
        </div>
      </div>
    </div>
  );
}
