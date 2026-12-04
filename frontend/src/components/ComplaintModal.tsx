import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  MapPin,
  ShieldCheck,
  ThumbsUp,
  Upload,
  X,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type {
  Complaint,
  ComplaintStatus,
  Department,
} from '../types';
import { formatCategory, formatDateTime } from '../utils/format';
import { DetectionOverlay } from './DetectionOverlay';
import { SeverityBadge } from './SeverityBadge';
import { StatusBadge } from './StatusBadge';

const ALL_STATUSES: ComplaintStatus[] = [
  'Reported',
  'Verified',
  'Assigned',
  'In Progress',
  'Resolved',
];

interface ComplaintModalProps {
  complaint: Complaint | null;
  departments?: Department[];
  onClose: () => void;
  onUpdated?: (updated: Complaint) => void;
}

export function ComplaintModal({
  complaint,
  departments = [],
  onClose,
  onUpdated,
}: ComplaintModalProps) {
  const { user } = useAuth();
  const [detail, setDetail] = useState<Complaint | null>(complaint);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [selectedDeptId, setSelectedDeptId] = useState<string>('');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [assigning, setAssigning] = useState(false);

  const [newStatus, setNewStatus] = useState<ComplaintStatus>('Reported');
  const [statusNote, setStatusNote] = useState('');
  const [resolutionFile, setResolutionFile] = useState<File | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const canManage = user?.role === 'admin' || user?.role === 'official';

  useEffect(() => {
    if (!complaint) {
      setDetail(null);
      return;
    }
    setDetail(complaint);
    setNewStatus(complaint.status);
    setSelectedDeptId(
      complaint.department_id ? String(complaint.department_id) : ''
    );
    setSelectedStaffId(
      complaint.assigned_to_id ? String(complaint.assigned_to_id) : ''
    );
    setStatusNote('');
    setResolutionFile(null);
    setFeedback(null);

    let active = true;
    setLoadingDetail(true);
    apiClient
      .getComplaintById(complaint.id)
      .then((full) => {
        if (active) {
          setDetail(full);
          setNewStatus(full.status);
          setSelectedDeptId(
            full.department_id ? String(full.department_id) : ''
          );
          setSelectedStaffId(
            full.assigned_to_id ? String(full.assigned_to_id) : ''
          );
        }
      })
      .catch(() => {
        // Keep initial complaint object if detail fetch fails
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });

    return () => {
      active = false;
    };
  }, [complaint]);

  if (!complaint || !detail) return null;

  const currentDept = departments.find(
    (d) => String(d.id) === selectedDeptId
  );
  const staffOptions = currentDept?.staff || [];

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDeptId) return;
    setAssigning(true);
    setFeedback(null);
    try {
      const updated = await apiClient.assignComplaint(
        detail.id,
        selectedDeptId,
        selectedStaffId || null
      );
      setDetail(updated);
      onUpdated?.(updated);
      setFeedback({
        type: 'success',
        text: 'Department & personnel assignment updated.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to assign complaint',
      });
    } finally {
      setAssigning(false);
    }
  };

  const handleStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpdatingStatus(true);
    setFeedback(null);
    try {
      const updated = await apiClient.updateComplaintStatus(
        detail.id,
        newStatus,
        statusNote.trim() || undefined,
        resolutionFile
      );
      setDetail(updated);
      setStatusNote('');
      setResolutionFile(null);
      onUpdated?.(updated);
      setFeedback({
        type: 'success',
        text: `Status updated to "${updated.status}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to update status',
      });
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
      <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-cyan-500/30 bg-[#0b1222] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800/90 px-6 py-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-cyan-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-cyan-300 border border-cyan-500/30">
                {detail.complaint_code}
              </span>
              <StatusBadge status={detail.status} />
              <SeverityBadge severity={detail.severity} />
              {detail.is_demo && (
                <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-300 border border-amber-500/30">
                  DEMO DATA
                </span>
              )}
            </div>
            <h2 className="font-display text-xl font-bold text-white">
              {detail.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {feedback && (
            <div
              className={`rounded-xl border px-4 py-3 text-sm ${
                feedback.type === 'success'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Left: Media & AI Detections */}
            <div className="space-y-4">
              {detail.media_url ? (
                <DetectionOverlay
                  mediaUrl={detail.media_url}
                  mediaType={detail.media_type}
                  aiDetections={detail.ai_detections}
                  aiConfidence={detail.ai_confidence}
                />
              ) : (
                <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-900/50 text-sm text-slate-400">
                  No media attached to this report
                </div>
              )}

              {detail.resolution_media_url && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    Resolution Verification Photo
                  </div>
                  <img
                    src={detail.resolution_media_url}
                    alt="Resolution verification"
                    className="max-h-56 w-full rounded-lg object-contain bg-slate-950"
                  />
                </div>
              )}
            </div>

            {/* Right: Metadata & Description */}
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
                <p className="text-sm text-slate-200 leading-relaxed">
                  {detail.description}
                </p>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-800/80 text-xs">
                  <div>
                    <span className="text-slate-400">Category</span>
                    <p className="font-medium text-white">
                      {formatCategory(detail.category)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Priority Score</span>
                    <p className="font-mono font-semibold text-cyan-300">
                      {detail.priority_score.toFixed(1)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Citizen Upvotes</span>
                    <p className="inline-flex items-center gap-1 font-mono font-semibold text-white">
                      <ThumbsUp className="h-3.5 w-3.5 text-cyan-400" />
                      {detail.upvote_count}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Linked Duplicates</span>
                    <p className="font-mono font-semibold text-white">
                      {detail.duplicate_count}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2 pt-2 border-t border-slate-800/80 text-xs text-slate-300">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                  <div>
                    {detail.address && <p className="text-white">{detail.address}</p>}
                    <p className="font-mono text-slate-400">
                      {detail.latitude.toFixed(5)}, {detail.longitude.toFixed(5)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-800/80 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="h-3.5 w-3.5 text-cyan-400" />
                    {detail.department_name || 'Unassigned Department'}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-cyan-400" />
                    {formatDateTime(detail.created_at)}
                  </span>
                </div>
              </div>

              {/* Status Timeline */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Clock className="h-3.5 w-3.5 text-cyan-400" />
                  Audit & Status Timeline
                </h3>
                {loadingDetail && (!detail.history || detail.history.length === 0) ? (
                  <p className="text-xs text-slate-400">Loading timeline...</p>
                ) : detail.history && detail.history.length > 0 ? (
                  <div className="space-y-3 border-l border-cyan-500/30 pl-4">
                    {detail.history.map((h) => (
                      <div key={h.id} className="relative text-xs">
                        <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-cyan-400 ring-4 ring-[#0b1222]" />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-white">
                            {h.old_status
                              ? `${h.old_status} → ${h.new_status}`
                              : h.new_status}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {formatDateTime(h.created_at)}
                          </span>
                        </div>
                        {h.note && (
                          <p className="mt-0.5 text-slate-300">{h.note}</p>
                        )}
                        {h.changed_by_name && (
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            By {h.changed_by_name}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    Reported on {formatDateTime(detail.created_at)}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Admin / Official Controls */}
          {canManage && (
            <div className="grid gap-4 rounded-xl border border-cyan-500/25 bg-slate-900/80 p-4 md:grid-cols-2">
              {/* Assignment Form */}
              <form onSubmit={handleAssign} className="space-y-3">
                <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  <ShieldCheck className="h-4 w-4" />
                  Department & Staff Assignment
                </h4>
                <div className="space-y-2">
                  <label className="block text-xs text-slate-400">
                    Department
                  </label>
                  <select
                    value={selectedDeptId}
                    onChange={(e) => {
                      setSelectedDeptId(e.target.value);
                      setSelectedStaffId('');
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    required
                  >
                    <option value="">Select department...</option>
                    {departments.map((d) => (
                      <option key={d.id} value={String(d.id)}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                </div>

                {staffOptions.length > 0 && (
                  <div className="space-y-2">
                    <label className="block text-xs text-slate-400">
                      Assign Official (optional)
                    </label>
                    <select
                      value={selectedStaffId}
                      onChange={(e) => setSelectedStaffId(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    >
                      <option value="">Unassigned</option>
                      {staffOptions.map((s) => (
                        <option key={s.id} value={String(s.id)}>
                          {s.full_name} ({s.email})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={assigning || !selectedDeptId}
                  className="w-full rounded-lg bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-200 border border-cyan-500/40 hover:bg-cyan-500/30 disabled:opacity-50 transition"
                >
                  {assigning ? 'Assigning...' : 'Save Assignment'}
                </button>
              </form>

              {/* Status Update & Resolution Photo */}
              <form onSubmit={handleStatusUpdate} className="space-y-3">
                <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  Workflow Status & Resolution
                </h4>
                <div className="space-y-2">
                  <label className="block text-xs text-slate-400">
                    New Status
                  </label>
                  <select
                    value={newStatus}
                    onChange={(e) =>
                      setNewStatus(e.target.value as ComplaintStatus)
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  >
                    {ALL_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs text-slate-400">
                    Official Note
                  </label>
                  <input
                    type="text"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder="Inspection findings or repair update..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs text-slate-400">
                    Resolution Photo (optional)
                  </label>
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-slate-300 hover:border-emerald-400/50 hover:text-emerald-200 transition">
                    <Upload className="h-3.5 w-3.5" />
                    <span>
                      {resolutionFile
                        ? resolutionFile.name
                        : 'Upload completion photo'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        setResolutionFile(e.target.files?.[0] || null)
                      }
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={updatingStatus}
                  className="w-full rounded-lg bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 border border-emerald-500/40 hover:bg-emerald-500/30 disabled:opacity-50 transition"
                >
                  {updatingStatus ? 'Updating...' : 'Update Status'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
