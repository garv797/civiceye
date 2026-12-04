import type { Complaint, ComplaintCategory } from '../types';

export const CATEGORY_LABELS: Record<ComplaintCategory, string> = {
  pothole: 'Pothole',
  garbage: 'Garbage & Waste',
  water_leakage: 'Water Leakage',
  damaged_road: 'Damaged Road',
  broken_streetlight: 'Broken Streetlight',
  other: 'Other Infrastructure',
};

export function formatCategory(category: string): string {
  return (
    CATEGORY_LABELS[category as ComplaintCategory] ||
    category
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function exportComplaintsToCsv(complaints: Complaint[]): void {
  const headers = [
    'Code',
    'Title',
    'Category',
    'Severity',
    'Status',
    'Priority Score',
    'Upvotes',
    'Duplicates',
    'Latitude',
    'Longitude',
    'Address',
    'Department',
    'Demo',
    'Created At',
  ];

  const escapeCsv = (val: unknown) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = complaints.map((c) => [
    c.complaint_code,
    c.title,
    formatCategory(c.category),
    c.severity,
    c.status,
    c.priority_score.toFixed(1),
    c.upvote_count,
    c.duplicate_count,
    c.latitude,
    c.longitude,
    c.address || '',
    c.department_name || '',
    c.is_demo ? 'Yes' : 'No',
    c.created_at,
  ]);

  const csvContent =
    [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `civiceye-complaints-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
