import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  FileUp,
  MapPin,
  Search,
  Sparkles,
  ThumbsUp,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { DetectionOverlay } from '../components/DetectionOverlay';
import { IssueMap } from '../components/IssueMap';
import { SeverityBadge } from '../components/SeverityBadge';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import type {
  AnalyzeResponse,
  Complaint,
  ComplaintCategory,
  ComplaintSeverity,
  ComplaintStatus,
} from '../types';
import {
  CATEGORY_LABELS,
  formatCategory,
  formatRelativeTime,
} from '../utils/format';

interface CitizenPortalProps {
  complaints: Complaint[];
  onRefreshComplaints: () => Promise<void>;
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

export function CitizenPortal({
  complaints,
  onRefreshComplaints,
  onSelectComplaint,
  onOpenLogin,
}: CitizenPortalProps) {
  const { user } = useAuth();

  // Upload & AI analysis state
  const [dragActive, setDragActive] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedMediaType, setSelectedMediaType] = useState<'image' | 'video'>('image');
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Form fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ComplaintCategory>('pothole');
  const [severity, setSeverity] = useState<ComplaintSeverity>('Medium');
  const [address, setAddress] = useState('');
  const [location, setLocation] = useState<{ lat: number; lng: number }>({
    lat: 28.6139,
    lng: 77.209,
  });
  const [locatingGps, setLocatingGps] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdComplaint, setCreatedComplaint] = useState<Complaint | null>(
    null
  );

  // Public feed filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [sortBy, setSortBy] = useState<'priority' | 'recent' | 'upvotes'>(
    'recent'
  );
  const [upvotingId, setUpvotingId] = useState<string | number | null>(null);

  const handleFileSelected = async (file: File) => {
    setAnalysisError(null);
    setCreatedComplaint(null);
    setSelectedFile(file);
    setSelectedMediaType(file.type.startsWith('video/') ? 'video' : 'image');
    const localUrl = URL.createObjectURL(file);
    setPreviewUrl(localUrl);
    setAnalyzing(true);

    try {
      const res = await apiClient.analyzeMedia(
        file,
        location.lat,
        location.lng
      );
      setAnalysis(res);
      setCategory(res.analysis.predicted_category);
      setSeverity(res.analysis.severity);
      if (!title.trim()) {
        setTitle(`${formatCategory(res.analysis.predicted_category)} reported via CivicEye`);
      }
    } catch (err) {
      setAnalysisError(
        err instanceof Error
          ? err.message
          : 'AI analysis failed. Make sure the backend is running.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFileSelected(file);
    }
  };

  const captureGps = () => {
    if (!navigator.geolocation) {
      setSubmitError('Geolocation is not supported by your browser.');
      return;
    }
    setLocatingGps(true);
    setSubmitError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setLocatingGps(false);
      },
      (err) => {
        setSubmitError(`GPS capture failed: ${err.message}`);
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenLogin();
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const created = await apiClient.createComplaint({
        title: title.trim(),
        description: description.trim(),
        category,
        severity,
        latitude: location.lat,
        longitude: location.lng,
        address: address.trim() || undefined,
        media_type: selectedMediaType,
        ai_detections: analysis?.analysis,
        ai_confidence: analysis?.analysis.confidence ?? null,
        image_phash: analysis?.analysis.image_phash,
        duplicate_of_id:
          analysis?.potential_duplicates &&
          analysis.potential_duplicates.length > 0
            ? analysis.potential_duplicates[0].complaint_id
            : null,
        file: selectedFile,
      });
      setCreatedComplaint(created);
      setTitle('');
      setDescription('');
      setAddress('');
      setSelectedFile(null);
      setAnalysis(null);
      setPreviewUrl(null);
      await onRefreshComplaints();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Failed to submit complaint'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpvote = async (complaint: Complaint) => {
    if (!user) {
      onOpenLogin();
      return;
    }
    setUpvotingId(complaint.id);
    try {
      await apiClient.toggleUpvote(complaint.id);
      await onRefreshComplaints();
    } catch {
      // Ignore transient errors
    } finally {
      setUpvotingId(null);
    }
  };

  const filteredFeed = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return complaints
      .filter((c) => {
        if (filterCategory && c.category !== filterCategory) return false;
        if (filterStatus && c.status !== filterStatus) return false;
        if (
          q &&
          !c.title.toLowerCase().includes(q) &&
          !c.complaint_code.toLowerCase().includes(q) &&
          !(c.address || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'priority') return b.priority_score - a.priority_score;
        if (sortBy === 'upvotes') return b.upvote_count - a.upvote_count;
        return (
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      });
  }, [complaints, searchQuery, filterCategory, filterStatus, sortBy]);

  return (
    <div className="grid gap-8 lg:grid-cols-12">
      {/* Left Column: Citizen Report Form */}
      <section className="lg:col-span-5 space-y-5">
        <div className="rounded-3xl border border-cyan-500/25 bg-slate-900/65 p-5 backdrop-blur-xl sm:p-6 space-y-5">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              Report a Civic Issue
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Upload photo or video evidence for instant AI classification,
              bounding-box detection &amp; duplicate check.
            </p>
          </div>

          {createdComplaint && (
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-200">
                <CheckCircle2 className="h-4 w-4" />
                Report Submitted Successfully
              </div>
              <p className="text-xs text-emerald-100/90">
                Tracking ID:{' '}
                <span className="rounded bg-emerald-500/25 px-2 py-0.5 font-mono font-bold text-white">
                  {createdComplaint.complaint_code}
                </span>
              </p>
            </div>
          )}

          {/* Drag & Drop Media Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition ${
              dragActive
                ? 'border-cyan-400 bg-cyan-500/10'
                : 'border-slate-700 bg-slate-950/60 hover:border-cyan-500/50'
            }`}
          >
            <FileUp className="mb-2 h-7 w-7 text-cyan-400" />
            <p className="text-xs font-medium text-slate-200">
              Drag &amp; drop issue photo or video here
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Supports JPG, PNG, MP4, WebM
            </p>
            <label className="mt-3 cursor-pointer rounded-xl border border-cyan-500/35 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 transition">
              {analyzing ? 'Analyzing with AI...' : 'Browse Media'}
              <input
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileSelected(file);
                }}
              />
            </label>
          </div>

          {analysisError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {analysisError}
            </div>
          )}

          {/* AI Detection Overlay Preview */}
          {(analysis || previewUrl) && (
            <div className="space-y-3">
              <DetectionOverlay
                mediaUrl={previewUrl || ''}
                mediaType={selectedMediaType}
                aiDetections={analysis?.analysis}
                aiConfidence={analysis?.analysis.confidence}
              />

              {analysis && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-200">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    AI Prediction:{' '}
                    <strong className="text-white">
                      {formatCategory(analysis.analysis.predicted_category)}
                    </strong>{' '}
                    ({analysis.analysis.severity})
                  </span>
                </div>
              )}

              {analysis?.potential_duplicates &&
                analysis.potential_duplicates.length > 0 && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/15 p-3 text-xs text-amber-200 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                      <AlertTriangle className="h-4 w-4" />
                      Potential Duplicate Issue Detected Nearby
                    </div>
                    {analysis.potential_duplicates.slice(0, 2).map((dup) => (
                      <p key={dup.complaint_id} className="text-[11px] text-amber-100/90">
                        <span className="font-mono font-bold">
                          {dup.complaint_code}
                        </span>{' '}
                        — {dup.title} ({dup.distance_meters.toFixed(0)}m away,{' '}
                        {(dup.similarity_score * 100).toFixed(0)}% visual match)
                      </p>
                    ))}
                  </div>
                )}
            </div>
          )}

          {/* Complaint Details Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Issue Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Deep pothole near Sector 14 intersection"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as ComplaintCategory)
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Severity
                </label>
                <select
                  value={severity}
                  onChange={(e) =>
                    setSeverity(e.target.value as ComplaintSeverity)
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                >
                  {SEVERITIES.map((sev) => (
                    <option key={sev} value={sev}>
                      {sev}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Description
              </label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe hazard size, traffic impact, or exact landmark..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            {/* Location Picker */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-300">
                  Location Coordinates
                </label>
                <button
                  type="button"
                  onClick={captureGps}
                  disabled={locatingGps}
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25 transition"
                >
                  <Crosshair className="h-3 w-3" />
                  {locatingGps ? 'Locating...' : 'Use My GPS'}
                </button>
              </div>

              <IssueMap
                pickMode
                showFilters={false}
                selectedLocation={location}
                onPickLocation={(lat, lng) => setLocation({ lat, lng })}
                onSelectAddress={(addr) => {
                  if (!address.trim()) setAddress(addr);
                }}
                heightClass="h-56"
                zoom={13}
              />

              <div className="grid grid-cols-2 gap-2 font-mono text-[11px] text-slate-400">
                <div className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5">
                  Lat: <span className="text-cyan-300">{location.lat}</span>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5">
                  Lng: <span className="text-cyan-300">{location.lng}</span>
                </div>
              </div>

              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street / Landmark (optional)"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            {submitError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {submitError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || analyzing}
              className="w-full rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 hover:brightness-110 disabled:opacity-50 transition"
            >
              {!user
                ? 'Sign In to Submit Report'
                : submitting
                  ? 'Submitting Report...'
                  : 'Submit Civic Report'}
            </button>
          </form>
        </div>
      </section>

      {/* Right Column: Public Issue Feed */}
      <section className="lg:col-span-7 space-y-4">
        <div className="rounded-3xl border border-cyan-500/20 bg-slate-900/65 p-5 backdrop-blur-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                Public Issue Feed
              </h2>
              <p className="text-xs text-slate-400">
                Track live resolution progress &amp; upvote high-impact issues
              </p>
            </div>
            <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 font-mono text-xs text-cyan-200">
              {filteredFeed.length} Issues
            </span>
          </div>

          {/* Search & Filters */}
          <div className="grid gap-2.5 sm:grid-cols-4">
            <div className="relative sm:col-span-2">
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
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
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
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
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

          <div className="flex items-center justify-end gap-2 text-xs">
            <span className="text-slate-400">Sort by:</span>
            {(['recent', 'priority', 'upvotes'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSortBy(mode)}
                className={`rounded-lg px-2.5 py-1 font-medium capitalize transition ${
                  sortBy === mode
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {/* Issue Cards */}
          <div className="space-y-3">
            {filteredFeed.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/50 py-12 text-center text-sm text-slate-400">
                No civic issues match the current filters.
              </div>
            ) : (
              filteredFeed.map((item) => (
                <article
                  key={item.id}
                  className="glass-panel-hover rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4 transition"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div
                      className="flex-1 cursor-pointer space-y-2"
                      onClick={() => onSelectComplaint(item)}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-cyan-300">
                          {item.complaint_code}
                        </span>
                        <StatusBadge status={item.status} />
                        <SeverityBadge severity={item.severity} />
                        {item.is_demo && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300 border border-amber-500/30">
                            DEMO
                          </span>
                        )}
                      </div>

                      <h3 className="font-display text-base font-semibold text-white hover:text-cyan-200 transition">
                        {item.title}
                      </h3>

                      <p className="line-clamp-2 text-xs text-slate-400">
                        {item.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
                        <span>{formatCategory(item.category)}</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-cyan-400" />
                          {item.address ||
                            `${item.latitude.toFixed(4)}, ${item.longitude.toFixed(4)}`}
                        </span>
                        <span className="font-mono">
                          {formatRelativeTime(item.created_at)}
                        </span>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={upvotingId === item.id}
                        onClick={() => void handleUpvote(item)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          item.user_has_upvoted
                            ? 'border-cyan-400/60 bg-cyan-500/25 text-cyan-200'
                            : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500/40 hover:text-cyan-200'
                        }`}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        <span className="font-mono">{item.upvote_count}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectComplaint(item)}
                        className="rounded-xl border border-slate-700/80 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-cyan-400/40 hover:text-white transition"
                      >
                        Details
                      </button>
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
