import { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  Flame,
  Lock,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { IssueMap } from '../components/IssueMap';
import { SeverityBadge } from '../components/SeverityBadge';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import type {
  Complaint,
  ComplaintCategory,
  ComplaintSeverity,
  ComplaintStatus,
  HeatmapPoint,
} from '../types';
import {
  CATEGORY_LABELS,
  exportComplaintsToCsv,
  formatCategory,
  formatRelativeTime,
} from '../utils/format';

interface AdminDashboardProps {
  complaints: Complaint[];
  heatmapPoints: HeatmapPoint[];
  onSelectComplaint: (complaint: Complaint) => void;
  onOpenLogin: () => void;
}

const CATEGORIES: ComplaintCategory[] = [
  'pothole',
  'garbage',
  'water_leakage',
  'damaged_road',
  'broken_streetlight',
  'other',
];
const SEVERITIES: ComplaintSeverity[] = ['Low', 'Medium', 'High', 'Critical'];
const STATUSES: ComplaintStatus[] = [
  'Reported',
  'Verified',
  'Assigned',
  'In Progress',
  'Resolved',
];

export function AdminDashboard({
  complaints,
  heatmapPoints,
  onSelectComplaint,
  onOpenLogin,
}: AdminDashboardProps) {
  const { user } = useAuth();
  const isAuthorized = user?.role === 'admin' || user?.role === 'official';

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showHeatmap, setShowHeatmap] = useState(false);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return complaints
      .filter((c) => {
        if (categoryFilter && c.category !== categoryFilter) return false;
        if (severityFilter && c.severity !== severityFilter) return false;
        if (statusFilter && c.status !== statusFilter) return false;
        if (
          q &&
          !c.complaint_code.toLowerCase().includes(q) &&
          !c.title.toLowerCase().includes(q) &&
          !(c.address || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.priority_score - a.priority_score);
  }, [complaints, searchQuery, categoryFilter, severityFilter, statusFilter]);

  if (!isAuthorized) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-cyan-500/25 bg-slate-900/70 p-8 text-center backdrop-blur-xl space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/35 bg-amber-500/15 text-amber-300">
          <Lock className="h-7 w-7" />
        </div>
        <h2 className="font-display text-2xl font-bold text-white">
          Official &amp; Admin Command Access Required
        </h2>
        <p className="text-sm text-slate-300">
          {user
            ? `You are currently signed in as "${user.role}". Sign in with an Official or Admin account to assign departments, update status, and upload resolution photos.`
            : 'Authenticate as a Municipal Official or Command Admin to access dispatch controls and priority queues.'}
        </p>
        <button
          type="button"
          onClick={onOpenLogin}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 hover:brightness-110 transition"
        >
          <ShieldAlert className="h-4 w-4" />
          Sign In as Official / Admin
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-cyan-500/25 bg-slate-900/65 p-5 backdrop-blur-xl">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            Operations &amp; Dispatch Console
          </h1>
          <p className="text-xs text-slate-400">
            Priority-ranked civic incidents, geospatial command map &amp;
            resolution workflow
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowHeatmap((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              showHeatmap
                ? 'border-rose-500/50 bg-rose-500/20 text-rose-200'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-cyan-400/40'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            {showHeatmap ? 'Heatmap Active' : 'Show Heatmap'}
          </button>

          <button
            type="button"
            onClick={() => exportComplaintsToCsv(filteredQueue)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 transition"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV ({filteredQueue.length})
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search code, title, address..."
            className="w-full rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
        >
          <option value="">All Categories</option>
          {CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>

        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
        >
          <option value="">All Severities</option>
          {SEVERITIES.map((sev) => (
            <option key={sev} value={sev}>
              {sev}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
        >
          <option value="">All Statuses</option>
          {STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {/* Command Map */}
      <IssueMap
        complaints={filteredQueue}
        heatmapPoints={heatmapPoints}
        showHeatmap={showHeatmap}
        heightClass="h-[380px]"
        onSelectComplaint={onSelectComplaint}
      />

      {/* Priority Queue Table */}
      <div className="overflow-hidden rounded-3xl border border-cyan-500/20 bg-slate-900/65 backdrop-blur-xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 className="font-display text-lg font-bold text-white">
            Priority Dispatch Queue
          </h2>
          <span className="font-mono text-xs text-cyan-300">
            Sorted by Priority Score (DESC)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Issue</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Priority</th>
                <th className="px-4 py-3 text-right">Upvotes</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Reported</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredQueue.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="px-4 py-10 text-center text-slate-400"
                  >
                    No complaints match the active filters.
                  </td>
                </tr>
              ) : (
                filteredQueue.map((c) => (
                  <tr
                    key={c.id}
                    className="hover:bg-cyan-500/5 transition-colors"
                  >
                    <td className="px-4 py-3 font-mono font-semibold text-cyan-300 whitespace-nowrap">
                      {c.complaint_code}
                      {c.is_demo && (
                        <span className="ml-1.5 rounded bg-amber-500/15 px-1 py-0.5 text-[9px] text-amber-300 border border-amber-500/30">
                          DEMO
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 max-w-[220px]">
                      <p className="truncate font-medium text-white">
                        {c.title}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                      {formatCategory(c.category)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <SeverityBadge severity={c.severity} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-cyan-200">
                      {c.priority_score.toFixed(1)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-300">
                      {c.upvote_count}
                    </td>
                    <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                      {c.department_name || (
                        <span className="text-slate-500">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                      {formatRelativeTime(c.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectComplaint(c)}
                        className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25 transition"
                      >
                        <Eye className="h-3 w-3" />
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
