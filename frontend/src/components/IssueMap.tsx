import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import {
  Crosshair,
  Layers,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import {
  CircleMarker,
  MapContainer,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import type {
  Complaint,
  ComplaintCategory,
  ComplaintSeverity,
  ComplaintStatus,
  HeatmapPoint,
} from '../types';
import { CATEGORY_LABELS, formatCategory } from '../utils/format';

const RAW_MAPTILER_KEY = (import.meta.env.VITE_MAPTILER_API_KEY || '').trim();
const HAS_CONFIGURED_MAPTILER =
  RAW_MAPTILER_KEY.length > 8 &&
  !RAW_MAPTILER_KEY.startsWith('your_') &&
  !RAW_MAPTILER_KEY.includes('replace-with');

type MapStyleId = 'dark' | 'streets' | 'satellite';

const MAPTILER_STYLES: Record<
  MapStyleId,
  { label: string; mapId: string }
> = {
  dark: { label: 'Dark', mapId: 'streets-v2-dark' },
  streets: { label: 'Streets', mapId: 'streets-v2' },
  satellite: { label: 'Satellite', mapId: 'hybrid' },
};

const CATEGORY_COLORS: Record<ComplaintCategory, string> = {
  pothole: '#f43f5e',
  garbage: '#f59e0b',
  water_leakage: '#38bdf8',
  broken_streetlight: '#eab308',
  damaged_road: '#a855f7',
  other: '#10b981',
};

const SEVERITY_COLORS: Record<ComplaintSeverity, string> = {
  Critical: '#f43f5e',
  High: '#f59e0b',
  Medium: '#22d3ee',
  Low: '#10b981',
};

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

interface GeocodingResult {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

interface IssueMapProps {
  complaints?: Complaint[];
  heatmapPoints?: HeatmapPoint[];
  showHeatmap?: boolean;
  showFilters?: boolean;
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  pickMode?: boolean;
  selectedLocation?: { lat: number; lng: number } | null;
  onPickLocation?: (lat: number, lng: number) => void;
  onSelectAddress?: (address: string) => void;
  onSelectComplaint?: (complaint: Complaint) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function MapClickHandler({
  pickMode,
  onPickLocation,
}: {
  pickMode?: boolean;
  onPickLocation?: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      if (pickMode && onPickLocation) {
        onPickLocation(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6))
        );
      }
    },
  });
  return null;
}

function MapViewController({
  targetView,
}: {
  targetView: { center: [number, number]; zoom?: number; nonce: number } | null;
}) {
  const map = useMap();
  useEffect(() => {
    if (!targetView) return;
    map.setView(targetView.center, targetView.zoom ?? map.getZoom(), {
      animate: true,
    });
  }, [targetView, map]);
  return null;
}

function ClusteredComplaintMarkers({
  complaints,
  onSelectComplaint,
}: {
  complaints: Complaint[];
  onSelectComplaint?: (complaint: Complaint) => void;
}) {
  const map = useMap();
  const onSelectRef = useRef(onSelectComplaint);
  onSelectRef.current = onSelectComplaint;

  useEffect(() => {
    if (!map) return;

    let markerGroup: L.LayerGroup;
    try {
      markerGroup = new MarkerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 48,
        spiderfyOnMaxZoom: true,
        iconCreateFunction: (cluster) => {
          const count = cluster.getChildCount();
          return L.divIcon({
            html: `<div class="civiceye-cluster-badge">${count}</div>`,
            className: 'civiceye-cluster-icon',
            iconSize: L.point(38, 38),
          });
        },
      }) as unknown as L.LayerGroup;
    } catch {
      // Fallback to standard Leaflet layer group if clustering fails to initialize
      markerGroup = L.layerGroup();
    }

    complaints.forEach((c) => {
      const catColor = CATEGORY_COLORS[c.category] || '#10b981';
      const isCritical = c.severity === 'Critical';
      const size = isCritical ? 20 : 16;

      const icon = L.divIcon({
        className: 'civiceye-pin-icon',
        html: `<div style="
          width:${size}px;
          height:${size}px;
          border-radius:9999px;
          background:${catColor};
          border:2.5px solid #060a13;
          box-shadow:0 0 ${isCritical ? '14px' : '8px'} ${catColor};
        "></div>`,
        iconSize: L.point(size, size),
        iconAnchor: L.point(size / 2, size / 2),
      });

      const marker = L.marker([c.latitude, c.longitude], { icon });

      const popupEl = document.createElement('div');
      popupEl.className = 'min-w-[220px] space-y-2 p-0.5';
      popupEl.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span style="font-family:monospace;font-size:11px;font-weight:700;color:#67e8f9;">${escapeHtml(c.complaint_code)}</span>
          <span style="font-size:10px;font-weight:700;padding:2px 7px;border-radius:9999px;border:1px solid ${SEVERITY_COLORS[c.severity]}66;color:${SEVERITY_COLORS[c.severity]};background:${SEVERITY_COLORS[c.severity]}1f;">
            ${escapeHtml(c.severity)}
          </span>
        </div>
        <p style="margin:0;font-size:13px;font-weight:600;color:#ffffff;line-height:1.35;">${escapeHtml(c.title)}</p>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:#cbd5e1;">
          <span style="display:inline-flex;align-items:center;gap:5px;">
            <span style="width:8px;height:8px;border-radius:9999px;background:${catColor};display:inline-block;"></span>
            ${escapeHtml(formatCategory(c.category))}
          </span>
          <span style="font-weight:600;color:#a5f3fc;">${escapeHtml(c.status)}</span>
        </div>
        ${c.address ? `<p style="margin:0;font-size:10px;color:#94a3b8;">${escapeHtml(c.address)}</p>` : ''}
        ${c.is_demo ? `<span style="display:inline-block;border-radius:4px;background:rgba(245,158,11,0.2);padding:2px 6px;font-family:monospace;font-size:10px;color:#fcd34d;">DEMO DATA</span>` : ''}
      `;

      if (onSelectRef.current) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Inspect Complaint';
        btn.style.cssText =
          'margin-top:6px;width:100%;border-radius:8px;background:rgba(6,182,212,0.22);padding:6px 10px;font-size:11px;font-weight:600;color:#a5f3fc;border:1px solid rgba(6,182,212,0.35);cursor:pointer;';
        btn.onclick = () => onSelectRef.current?.(c);
        popupEl.appendChild(btn);
      }

      marker.bindPopup(popupEl);
      markerGroup.addLayer(marker);
    });

    map.addLayer(markerGroup);
    return () => {
      map.removeLayer(markerGroup);
    };
  }, [complaints, map]);

  return null;
}

export function IssueMap({
  complaints = [],
  heatmapPoints = [],
  showHeatmap = false,
  showFilters,
  center = [28.6139, 77.209],
  zoom = 12,
  heightClass = 'h-96',
  pickMode = false,
  selectedLocation = null,
  onPickLocation,
  onSelectAddress,
  onSelectComplaint,
}: IssueMapProps) {
  const filtersVisible = showFilters ?? !pickMode;

  const [mapStyle, setMapStyle] = useState<MapStyleId>('dark');
  const [tileFallback, setTileFallback] = useState<boolean>(!HAS_CONFIGURED_MAPTILER);

  // Map-local filters
  const [catFilter, setCatFilter] = useState<string>('');
  const [sevFilter, setSevFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');

  // Geocoding search state
  const [searchText, setSearchText] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<GeocodingResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  // GPS locate state
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsMarker, setGpsMarker] = useState<{ lat: number; lng: number } | null>(null);

  const [targetView, setTargetView] = useState<{
    center: [number, number];
    zoom?: number;
    nonce: number;
  } | null>(null);

  // Sync map view when selectedLocation changes externally
  useEffect(() => {
    if (selectedLocation) {
      setTargetView((prev) => ({
        center: [selectedLocation.lat, selectedLocation.lng],
        nonce: (prev?.nonce ?? 0) + 1,
      }));
    }
  }, [selectedLocation?.lat, selectedLocation?.lng]);

  const filteredComplaints = useMemo(() => {
    return complaints.filter((c) => {
      if (catFilter && c.category !== catFilter) return false;
      if (sevFilter && c.severity !== sevFilter) return false;
      if (statusFilter && c.status !== statusFilter) return false;
      return true;
    });
  }, [complaints, catFilter, sevFilter, statusFilter]);

  const initialCenter: [number, number] = selectedLocation
    ? [selectedLocation.lat, selectedLocation.lng]
    : complaints.length > 0
      ? [complaints[0].latitude, complaints[0].longitude]
      : center;

  const tileConfig = useMemo(() => {
    if (!tileFallback && HAS_CONFIGURED_MAPTILER) {
      const styleDef = MAPTILER_STYLES[mapStyle];
      return {
        url: `https://api.maptiler.com/maps/${styleDef.mapId}/256/{z}/{x}/{y}.png?key=${RAW_MAPTILER_KEY}`,
        attribution:
          '&copy; <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer">MapTiler</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
      };
    }
    return {
      url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>',
    };
  }, [tileFallback, mapStyle]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchText.trim();
    if (!q) return;

    setSearching(true);
    setSearchError(null);
    setSearchResults([]);

    try {
      let results: GeocodingResult[] = [];

      if (!tileFallback && HAS_CONFIGURED_MAPTILER) {
        const res = await fetch(
          `https://api.maptiler.com/geocoding/${encodeURIComponent(q)}.json?key=${RAW_MAPTILER_KEY}&limit=5`
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.features)) {
            results = data.features
              .filter(
                (f: { center?: number[] }) =>
                  Array.isArray(f.center) && f.center.length >= 2
              )
              .map(
                (f: {
                  id?: string;
                  place_name?: string;
                  text?: string;
                  center: [number, number];
                }) => ({
                  id: String(f.id || `${f.center[1]}-${f.center[0]}`),
                  label: f.place_name || f.text || q,
                  lng: Number(f.center[0].toFixed(6)),
                  lat: Number(f.center[1].toFixed(6)),
                })
              );
          }
        }
      }

      // Fallback to OpenStreetMap Nominatim if MapTiler key missing or returned no results
      if (results.length === 0) {
        const nomRes = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`
        );
        if (nomRes.ok) {
          const nomData = await nomRes.json();
          if (Array.isArray(nomData)) {
            results = nomData.map(
              (item: {
                place_id: number;
                display_name: string;
                lat: string;
                lon: string;
              }) => ({
                id: String(item.place_id),
                label: item.display_name,
                lat: Number(parseFloat(item.lat).toFixed(6)),
                lng: Number(parseFloat(item.lon).toFixed(6)),
              })
            );
          }
        }
      }

      if (results.length === 0) {
        setSearchError('No matching locations found.');
      } else {
        setSearchResults(results);
      }
    } catch {
      setSearchError('Location search failed. Check network connection.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectSearchResult = (item: GeocodingResult) => {
    setTargetView((prev) => ({
      center: [item.lat, item.lng],
      zoom: 15,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
    if (pickMode && onPickLocation) {
      onPickLocation(item.lat, item.lng);
    }
    if (onSelectAddress) {
      onSelectAddress(item.label);
    }
    setSearchResults([]);
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setGpsMarker({ lat, lng });
        setTargetView((prev) => ({
          center: [lat, lng],
          zoom: 15,
          nonce: (prev?.nonce ?? 0) + 1,
        }));
        if (pickMode && onPickLocation) {
          onPickLocation(lat, lng);
        }
        setLocating(false);
      },
      (err) => {
        setGpsError(`GPS unavailable: ${err.message}`);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Map Controls & Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Geocoding Search */}
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <form onSubmit={handleSearch} className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search address or landmark..."
                className="w-full rounded-xl border border-slate-700/90 bg-slate-950/90 py-1.5 pl-8 pr-7 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchText('');
                    setSearchResults([]);
                    setSearchError(null);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={searching}
              className="rounded-xl border border-cyan-500/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 transition"
            >
              {searching ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                'Search'
              )}
            </button>
          </form>

          {searchResults.length > 0 && (
            <div className="absolute left-0 right-0 z-[600] mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-cyan-500/30 bg-[#0b1222]/95 shadow-2xl backdrop-blur-xl divide-y divide-slate-800/80">
              {searchResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSearchResult(item)}
                  className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs text-slate-200 hover:bg-cyan-500/15 transition"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                  <span className="line-clamp-2">{item.label}</span>
                </button>
              ))}
            </div>
          )}

          {searchError && (
            <p className="mt-1 text-[11px] text-amber-300">{searchError}</p>
          )}
        </div>

        {/* GPS Locate + MapTiler Style Switcher */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locating}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 transition"
            title="Detect my current GPS location"
          >
            {locating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Crosshair className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">My Location</span>
          </button>

          {!tileFallback && HAS_CONFIGURED_MAPTILER ? (
            <div className="inline-flex items-center rounded-xl border border-slate-700/80 bg-slate-950/90 p-0.5">
              {(Object.keys(MAPTILER_STYLES) as MapStyleId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMapStyle(id)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                    mapStyle === id
                      ? 'bg-cyan-500/25 text-cyan-200'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {MAPTILER_STYLES[id].label}
                </button>
              ))}
            </div>
          ) : (
            <span
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-950/80 px-2.5 py-1.5 font-mono text-[10px] text-slate-400"
              title="Set VITE_MAPTILER_API_KEY in .env to enable MapTiler tiles & geocoding"
            >
              <Layers className="h-3 w-3 text-cyan-400" />
              OSM Fallback
            </span>
          )}
        </div>
      </div>

      {/* Category, Severity & Status Map Filters */}
      {filtersVisible && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-lg border border-slate-700/90 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-400 focus:outline-none"
          >
            <option value="">All Categories</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          <select
            value={sevFilter}
            onChange={(e) => setSevFilter(e.target.value)}
            className="rounded-lg border border-slate-700/90 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-400 focus:outline-none"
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
            className="rounded-lg border border-slate-700/90 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-400 focus:outline-none"
          >
            <option value="">All Statuses</option>
            {STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          {(catFilter || sevFilter || statusFilter) && (
            <button
              type="button"
              onClick={() => {
                setCatFilter('');
                setSevFilter('');
                setStatusFilter('');
              }}
              className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:border-cyan-400/50 hover:text-white"
            >
              Reset
            </button>
          )}

          <span className="ml-auto font-mono text-[11px] text-slate-400">
            {filteredComplaints.length} / {complaints.length} markers
          </span>
        </div>
      )}

      {gpsError && (
        <p className="text-[11px] text-rose-300">{gpsError}</p>
      )}

      {/* Map Canvas */}
      <div
        className={`relative w-full overflow-hidden rounded-2xl border border-cyan-500/25 bg-slate-950 ${heightClass}`}
      >
        {pickMode && (
          <div className="pointer-events-none absolute left-3 top-3 z-[500] rounded-lg border border-cyan-400/40 bg-slate-950/90 px-3 py-1.5 text-xs font-medium text-cyan-200 backdrop-blur-md">
            Click anywhere on the map to pin issue coordinates
          </div>
        )}

        <MapContainer
          center={initialCenter}
          zoom={zoom}
          className="h-full w-full"
          scrollWheelZoom
        >
          <TileLayer
            key={tileConfig.url}
            attribution={tileConfig.attribution}
            url={tileConfig.url}
            eventHandlers={{
              tileerror: () => {
                if (!tileFallback) {
                  setTileFallback(true);
                }
              },
            }}
          />

          <MapViewController targetView={targetView} />
          <MapClickHandler pickMode={pickMode} onPickLocation={onPickLocation} />

          {showHeatmap &&
            heatmapPoints.map((pt, idx) => {
              const w = pt.weight ?? 0.5;
              const radius = Math.max(14, Math.min(42, w * 32));
              const color = pt.severity
                ? SEVERITY_COLORS[pt.severity]
                : w >= 0.9
                  ? '#f43f5e'
                  : w >= 0.7
                    ? '#f59e0b'
                    : '#22d3ee';
              return (
                <CircleMarker
                  key={`heat-${idx}`}
                  center={[pt.latitude, pt.longitude]}
                  radius={radius}
                  pathOptions={{
                    color,
                    fillColor: color,
                    fillOpacity: 0.2,
                    weight: 1,
                    opacity: 0.38,
                  }}
                >
                  {(pt.complaint_code || pt.category) && (
                    <Popup>
                      <div className="text-xs">
                        <p className="font-semibold text-cyan-200">
                          {pt.complaint_code ||
                            formatCategory(pt.category || 'other')}
                        </p>
                        <p className="text-slate-300">
                          Weight: {w.toFixed(2)}
                        </p>
                      </div>
                    </Popup>
                  )}
                </CircleMarker>
              );
            })}

          {filteredComplaints.length > 0 && (
            <ClusteredComplaintMarkers
              complaints={filteredComplaints}
              onSelectComplaint={onSelectComplaint}
            />
          )}

          {gpsMarker && (
            <CircleMarker
              center={[gpsMarker.lat, gpsMarker.lng]}
              radius={8}
              pathOptions={{
                color: '#34d399',
                weight: 3,
                fillColor: '#10b981',
                fillOpacity: 0.65,
              }}
            >
              <Popup>
                <div className="font-mono text-xs text-emerald-200">
                  Your GPS: {gpsMarker.lat.toFixed(5)}, {gpsMarker.lng.toFixed(5)}
                </div>
              </Popup>
            </CircleMarker>
          )}

          {selectedLocation && (
            <CircleMarker
              center={[selectedLocation.lat, selectedLocation.lng]}
              radius={9}
              pathOptions={{
                color: '#22d3ee',
                weight: 3,
                fillColor: '#06b6d4',
                fillOpacity: 0.5,
              }}
            >
              <Popup>
                <div className="font-mono text-xs text-cyan-200">
                  Selected: {selectedLocation.lat.toFixed(5)},{' '}
                  {selectedLocation.lng.toFixed(5)}
                </div>
              </Popup>
            </CircleMarker>
          )}
        </MapContainer>

        {/* Category Color Legend */}
        {complaints.length > 0 && !pickMode && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-[450] hidden sm:flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-700/80 bg-slate-950/85 px-3 py-1.5 text-[10px] text-slate-300 backdrop-blur-md">
            {(
              [
                ['pothole', 'Pothole'],
                ['garbage', 'Garbage'],
                ['water_leakage', 'Water Leak'],
                ['broken_streetlight', 'Streetlight'],
                ['damaged_road', 'Damaged Road'],
              ] as [ComplaintCategory, string][]
            ).map(([cat, label]) => (
              <span key={cat} className="inline-flex items-center gap-1">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: CATEGORY_COLORS[cat] }}
                />
                {label}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
