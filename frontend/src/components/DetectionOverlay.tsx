import { useState } from 'react';
import { Cpu, Eye, Sparkles } from 'lucide-react';
import type { AIDetectionsData } from '../types';

interface DetectionOverlayProps {
  mediaUrl: string;
  mediaType?: 'image' | 'video' | null;
  aiDetections?: AIDetectionsData | null;
  aiConfidence?: number | null;
  className?: string;
}

export function DetectionOverlay({
  mediaUrl,
  mediaType = 'image',
  aiDetections,
  aiConfidence,
  className = '',
}: DetectionOverlayProps) {
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const detections = aiDetections?.detections ?? [];
  const imgW = aiDetections?.image_width || naturalSize?.width || 0;
  const imgH = aiDetections?.image_height || naturalSize?.height || 0;

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="relative overflow-hidden rounded-xl border border-cyan-500/25 bg-slate-950/90">
        {mediaType === 'video' ? (
          <video
            src={mediaUrl}
            controls
            className="max-h-80 w-full object-contain bg-black"
          />
        ) : (
          <div className="relative w-full">
            <img
              src={mediaUrl}
              alt="Civic issue evidence"
              onLoad={(e) => {
                const img = e.currentTarget;
                setNaturalSize({
                  width: img.naturalWidth,
                  height: img.naturalHeight,
                });
              }}
              className="block max-h-80 w-full object-contain bg-slate-950"
            />

            {detections.length > 0 && (
              <div className="pointer-events-none absolute inset-0">
                {detections.map((det, idx) => {
                  const [x1, y1, x2, y2] = det.bbox;
                  const isNormalized =
                    det.normalized ||
                    (x1 <= 1 && y1 <= 1 && x2 <= 1 && y2 <= 1);

                  let leftPct = 0;
                  let topPct = 0;
                  let widthPct = 0;
                  let heightPct = 0;

                  if (isNormalized) {
                    leftPct = x1 * 100;
                    topPct = y1 * 100;
                    widthPct = (x2 - x1) * 100;
                    heightPct = (y2 - y1) * 100;
                  } else if (imgW > 0 && imgH > 0) {
                    leftPct = (x1 / imgW) * 100;
                    topPct = (y1 / imgH) * 100;
                    widthPct = ((x2 - x1) / imgW) * 100;
                    heightPct = ((y2 - y1) / imgH) * 100;
                  }

                  if (widthPct <= 0 || heightPct <= 0) return null;

                  return (
                    <div
                      key={`${det.label}-${idx}`}
                      style={{
                        left: `${Math.max(0, leftPct)}%`,
                        top: `${Math.max(0, topPct)}%`,
                        width: `${Math.min(100, widthPct)}%`,
                        height: `${Math.min(100, heightPct)}%`,
                      }}
                      className="absolute border-2 border-cyan-400 bg-cyan-400/10 shadow-[0_0_12px_rgba(34,211,238,0.45)]"
                    >
                      <span className="absolute -top-6 left-0 inline-flex items-center gap-1 whitespace-nowrap rounded bg-cyan-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950 shadow">
                        {det.label} {(det.confidence * 100).toFixed(0)}%
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cyan-500/20 bg-slate-900/90 px-3 py-2 text-xs">
          <div className="flex items-center gap-2 text-cyan-300">
            <Eye className="h-3.5 w-3.5" />
            <span className="font-mono font-medium">
              {detections.length > 0
                ? `${detections.length} AI region${detections.length > 1 ? 's' : ''} detected`
                : 'OpenCV visual telemetry scan'}
            </span>
          </div>
          {aiConfidence !== null && aiConfidence !== undefined && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-300 border border-emerald-500/30">
              <Sparkles className="h-3 w-3" />
              Confidence {(aiConfidence * 100).toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      {aiDetections?.visual_metrics &&
        Object.keys(aiDetections.visual_metrics).length > 0 && (
          <div className="rounded-xl border border-slate-700/70 bg-slate-900/50 p-3">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Cpu className="h-3.5 w-3.5 text-cyan-400" />
              CV Visual Metrics
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {Object.entries(aiDetections.visual_metrics).map(([k, v]) => (
                <div
                  key={k}
                  className="rounded-lg bg-slate-950/70 px-2.5 py-1.5 border border-slate-800"
                >
                  <div className="truncate text-[10px] uppercase tracking-wider text-slate-400">
                    {k.replace(/_/g, ' ')}
                  </div>
                  <div className="font-mono text-xs font-semibold text-cyan-200">
                    {typeof v === 'number' ? v.toFixed(3) : String(v)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
    </div>
  );
}
