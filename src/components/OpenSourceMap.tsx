import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';

export interface OpenMapPolyline {
  id: string;
  coordinates?: [number, number][];
  segments?: [number, number][][];
  color: string;
  weight?: number;
  dashArray?: string;
  opacity?: number;
  casingOpacity?: number;
  layerRole?: 'network' | 'route';
  interactive?: boolean;
  label?: string;
  sublabel?: string;
  onClick?: () => void;
}

export interface OpenMapMarker {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  badgeText?: string;
  color: string;
  radius?: number;
  kind?:
    | 'city'
    | 'station'
    | 'live-metro'
    | 'live-bus'
    | 'live-scooter'
    | 'origin'
    | 'destination'
    | 'transfer'
    | 'alert'
    | 'hotel'
    | 'user'
    | 'coming-soon'
    | 'poi';
  popupHtml?: string;
  onClick?: () => void;
}

export type TileStyleId = 'osm-standard' | 'osm-hot' | 'open-topo' | 'carto-dark' | 'carto-light';

interface OpenSourceMapProps {
  center: [number, number];
  zoom: number;
  polylines?: OpenMapPolyline[];
  markers?: OpenMapMarker[];
  heightClass?: string;
  fitBoundsPoints?: [number, number][];
  showTileSwitcher?: boolean;
  defaultTileStyle?: TileStyleId;
  darkMode?: boolean;
  externalRailOverlay?: boolean;
  hideOsmLink?: boolean;
  onUserLocate?: (coords: [number, number]) => void;
}

const TILE_LAYERS: Record<
  TileStyleId,
  { label: string; url: string; attribution: string; maxZoom: number }
> = {
  'osm-standard': {
    label: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors (ODbL)',
    maxZoom: 19,
  },
  'osm-hot': {
    label: 'OSM Humanitarian',
    url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors, Humanitarian OSM Team',
    maxZoom: 19,
  },
  'open-topo': {
    label: 'OpenTopoMap',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors, SRTM &copy; OpenTopoMap',
    maxZoom: 17,
  },
  'carto-dark': {
    label: 'Dark Vector',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
    maxZoom: 19,
  },
  'carto-light': {
    label: 'Atlas Light',
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
    maxZoom: 19,
  },
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const OpenSourceMap: React.FC<OpenSourceMapProps> = ({
  center,
  zoom,
  polylines = [],
  markers = [],
  heightClass = 'h-[420px]',
  fitBoundsPoints,
  showTileSwitcher = true,
  defaultTileStyle = 'osm-standard',
  darkMode = false,
  externalRailOverlay,
  hideOsmLink = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const railOverlayRef = useRef<L.TileLayer | null>(null);
  const vectorGroupRef = useRef<L.LayerGroup | null>(null);

  const [tileStyle, setTileStyle] = useState<TileStyleId>(defaultTileStyle);
  const [internalRailTracks, setInternalRailTracks] = useState<boolean>(false);

  const showRailTracks =
    typeof externalRailOverlay === 'boolean' ? externalRailOverlay : internalRailTracks;

  // Initialize Leaflet map once + ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center,
      zoom,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    const layerConf = TILE_LAYERS[tileStyle];
    const tile = L.tileLayer(layerConf.url, {
      attribution: layerConf.attribution,
      maxZoom: layerConf.maxZoom,
    }).addTo(map);

    // Dedicated panes so active trip legs always render cleanly above background metro network tracks
    const networkPane = map.createPane('metroNetworkPane');
    networkPane.style.zIndex = '410';
    const routePane = map.createPane('activeRoutePane');
    routePane.style.zIndex = '430';

    const group = L.layerGroup().addTo(map);

    mapRef.current = map;
    tileLayerRef.current = tile;
    vectorGroupRef.current = group;

    const observer = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    observer.observe(el);

    const rafId = window.requestAnimationFrame(() => {
      map.invalidateSize({ animate: false });
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      railOverlayRef.current = null;
      vectorGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch open-source base tile provider cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const conf = TILE_LAYERS[tileStyle];
    tileLayerRef.current = L.tileLayer(conf.url, {
      attribution: conf.attribution,
      maxZoom: conf.maxZoom,
    }).addTo(map);
    if (railOverlayRef.current) {
      railOverlayRef.current.bringToFront();
    }
  }, [tileStyle]);

  // Toggle open-source OpenRailwayMap infrastructure track overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (railOverlayRef.current) {
      map.removeLayer(railOverlayRef.current);
      railOverlayRef.current = null;
    }
    if (showRailTracks) {
      railOverlayRef.current = L.tileLayer(
        'https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png',
        {
          attribution: '&copy; OpenRailwayMap contributors',
          maxZoom: 19,
          opacity: 0.72,
        }
      ).addTo(map);
    }
  }, [showRailTracks]);

  // Update camera center/zoom smoothly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (fitBoundsPoints && fitBoundsPoints.length >= 2) {
      const bounds = L.latLngBounds(fitBoundsPoints);
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14 });
    } else {
      map.setView(center, zoom, { animate: true });
    }
  }, [center[0], center[1], zoom, fitBoundsPoints]);

  // Render polylines & markers
  useEffect(() => {
    const group = vectorGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const isDarkTiles = tileStyle === 'carto-dark';
    const haloColor = isDarkTiles ? '#0B1120' : '#FFFFFF';
    const popupTitleColor = '#141821';
    const popupSubColor = '#525866';

    const orderedLines = [...polylines].sort((a, b) => {
      const rankA = a.layerRole === 'route' ? 1 : 0;
      const rankB = b.layerRole === 'route' ? 1 : 0;
      return rankA - rankB;
    });

    for (const line of orderedLines) {
      const validSegments = line.segments
        ? line.segments.filter((seg) => Array.isArray(seg) && seg.length >= 2)
        : line.coordinates && line.coordinates.length >= 2
        ? [line.coordinates]
        : [];
      if (validSegments.length === 0) continue;

      const latLngs: L.LatLngExpression[][] = validSegments;
      const paneName = line.layerRole === 'route' ? 'activeRoutePane' : 'metroNetworkPane';

      const isLightStroke =
        line.color.toUpperCase() === '#F8FAFC' || line.color.toUpperCase() === '#FFFFFF';
      const strokeColor = !isDarkTiles && isLightStroke ? '#1E293B' : line.color;
      const baseWeight = line.weight ?? 4;
      const strokeOpacity = line.opacity ?? 0.95;
      const haloOpacity =
        line.casingOpacity ??
        Math.min(0.92, Math.max(0.28, (line.dashArray ? 0.78 : 0.9) * strokeOpacity));

      // Crisp contrast casing halo so accurate colored metro tracks sit cleanly above OSM roads & rails
      L.polyline(latLngs, {
        pane: paneName,
        color: haloColor,
        weight: baseWeight + 3,
        opacity: haloOpacity,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
      }).addTo(group);

      const poly = L.polyline(latLngs, {
        pane: paneName,
        color: strokeColor,
        weight: baseWeight,
        opacity: strokeOpacity,
        dashArray: line.dashArray,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: line.interactive !== false,
      }).addTo(group);

      if (line.label) {
        const swatch = `<span style="display:inline-block;width:9px;height:9px;border-radius:9999px;background:${escapeHtml(
          strokeColor
        )};margin-right:6px;vertical-align:middle;border:1px solid rgba(15,23,42,0.22);"></span>`;
        poly.bindPopup(
          `<div style="min-width:170px;font-family:Plus Jakarta Sans,sans-serif;">
            <div style="font-weight:700;font-size:13px;color:${popupTitleColor};">${swatch}${escapeHtml(
              line.label
            )}</div>
            ${
              line.sublabel
                ? `<div style="font-size:11px;color:${popupSubColor};margin-top:3px;line-height:1.4;">${escapeHtml(
                    line.sublabel
                  )}</div>`
                : ''
            }
          </div>`
        );
        poly.bindTooltip(
          `<span style="font-family:Plus Jakarta Sans,sans-serif;font-size:11px;font-weight:600;color:${popupTitleColor};">${swatch}${escapeHtml(
            line.label
          )}</span>`,
          { sticky: true, direction: 'top', opacity: 0.96 }
        );
      }

      if (line.onClick) {
        poly.on('click', line.onClick);
      }
    }

    for (const m of markers) {
      if (!Number.isFinite(m.lat) || !Number.isFinite(m.lng)) continue;

      let layer: L.Layer;
      if (m.kind === 'live-metro' || m.kind === 'live-bus' || m.kind === 'live-scooter') {
        const iconText =
          m.badgeText ||
          (m.kind === 'live-metro' ? 'M' : m.kind === 'live-bus' ? 'B' : 'S');
        const radiusCss = m.kind === 'live-scooter' ? '9999px' : '6px';
        const divIcon = L.divIcon({
          className: '',
          html: `<div style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:${radiusCss};background:${m.color};color:#fff;font-weight:700;font-size:10px;border:2px solid #0F172A;box-shadow:0 2px 10px rgba(0,0,0,0.45);font-family:IBM Plex Mono,monospace;">${escapeHtml(iconText)}</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });
        layer = L.marker([m.lat, m.lng], { icon: divIcon });
      } else if (m.kind === 'origin' || m.kind === 'destination') {
        const label = m.kind === 'origin' ? 'A' : 'B';
        const ring = m.kind === 'origin' ? 'rgba(56,189,248,0.35)' : 'rgba(168,85,247,0.35)';
        const divIcon = L.divIcon({
          className: '',
          html: `<div style="display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:9999px;background:${m.color};color:#0B1120;font-weight:800;font-size:11px;border:2px solid #FFFFFF;box-shadow:0 0 0 5px ${ring};font-family:IBM Plex Mono,monospace;">${label}</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        layer = L.marker([m.lat, m.lng], { icon: divIcon });
      } else if (m.kind === 'transfer') {
        const divIcon = L.divIcon({
          className: '',
          html: `<div style="display:flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:9999px;background:#0F172A;border:3px solid ${m.color};box-shadow:0 2px 8px rgba(0,0,0,0.55);"></div>`,
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        });
        layer = L.marker([m.lat, m.lng], { icon: divIcon });
      } else if (m.kind === 'user') {
        const divIcon = L.divIcon({
          className: '',
          html: `<div style="display:flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:9999px;background:#38BDF8;border:3px solid #fff;box-shadow:0 0 0 5px rgba(56,189,248,0.32);"></div>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        });
        layer = L.marker([m.lat, m.lng], { icon: divIcon });
      } else if (m.kind === 'hotel' || m.kind === 'poi') {
        const badge = m.kind === 'hotel' ? 'H' : '★';
        const divIcon = L.divIcon({
          className: '',
          html: `<div style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:9999px;background:${m.color};color:#fff;font-weight:700;font-size:11px;border:2px solid #0F172A;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${badge}</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });
        layer = L.marker([m.lat, m.lng], { icon: divIcon });
      } else {
        layer = L.circleMarker([m.lat, m.lng], {
          radius: m.radius ?? (m.kind === 'city' ? 8.5 : 6),
          fillColor: m.color,
          color: m.kind === 'coming-soon' ? '#F59E0B' : '#0F172A',
          weight: 2,
          dashArray: m.kind === 'coming-soon' ? '3 2' : undefined,
          opacity: 1,
          fillOpacity: 0.92,
        });
      }

      const defaultPopup = `<div style="min-width:170px;font-family:Plus Jakarta Sans,sans-serif;">
        <div style="font-weight:700;font-size:13px;color:${popupTitleColor};">${escapeHtml(m.title)}</div>
        ${m.subtitle ? `<div style="font-size:11px;color:${popupSubColor};margin-top:3px;line-height:1.4;">${escapeHtml(m.subtitle)}</div>` : ''}
      </div>`;

      layer.bindPopup(m.popupHtml || defaultPopup);

      if (m.onClick) {
        layer.on('click', m.onClick);
      }

      layer.addTo(group);
    }
  }, [polylines, markers, darkMode, tileStyle]);

  const osmUrl = `https://www.openstreetmap.org/#map=${zoom}/${center[0].toFixed(4)}/${center[1].toFixed(4)}`;

  return (
    <div className={`relative w-full ${heightClass} bg-[#EAE8E3]`}>
      <div ref={containerRef} className="w-full h-full" />

      {showTileSwitcher && (
        <div className="absolute top-2.5 right-2.5 z-[30] flex flex-wrap items-center justify-end gap-1 bg-white/95 backdrop-blur-md border border-[#E2E0DA] rounded-lg p-1 shadow-sm max-w-[calc(100%-56px)]">
          {(Object.keys(TILE_LAYERS) as TileStyleId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setTileStyle(id)}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                tileStyle === id
                  ? 'bg-[#1D4ED8] text-white font-semibold'
                  : 'text-[#525866] hover:text-[#141821] hover:bg-[#F8F7F4]'
              }`}
            >
              {TILE_LAYERS[id].label}
            </button>
          ))}
          {typeof externalRailOverlay !== 'boolean' && (
            <button
              type="button"
              onClick={() => setInternalRailTracks((prev) => !prev)}
              className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                showRailTracks
                  ? 'bg-[#B45309] text-white border-[#B45309] font-semibold'
                  : 'bg-[#F8F7F4] text-[#525866] border-[#E2E0DA] hover:text-[#141821]'
              }`}
              title="Toggle OpenRailwayMap track & metro rail infrastructure layer"
            >
              Rail Overlay
            </button>
          )}
        </div>
      )}

      {!hideOsmLink && (
        <a
          href={osmUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="absolute bottom-2.5 left-2.5 z-[30] px-2.5 py-1 text-[10px] font-mono text-[#141821] bg-white/95 hover:bg-[#F8F7F4] border border-[#E2E0DA] rounded-md shadow-xs transition-colors"
        >
          OpenStreetMap ↗
        </a>
      )}
    </div>
  );
};
