import { useEffect, useState } from 'react';
import { OsmMetroLine, OsmMetroLinesResponse } from '../utils/osmMetroLines';

interface CachedCityTracks {
  expiresAt: number;
  lines: OsmMetroLine[];
  source: 'osm-overpass' | 'unavailable';
}

const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const STORAGE_PREFIX = 'transitgo_osm_metro_v2_';

const EXCLUDED_DELHI_LINE_IDS = new Set(['osm-delhi-aqua-noida', 'osm-delhi-rrts']);
function filterCityOsmLines(cityId: string, lines: OsmMetroLine[]): OsmMetroLine[] {
  if (cityId !== 'delhi') return lines;
  return lines.filter(
    (line) =>
      !EXCLUDED_DELHI_LINE_IDS.has(line.id) &&
      line.mode !== 'rrts' &&
      !/aqua\s*line|noida\s*metro|\bnmrc\b|rrts|namo\s*bharat/i.test(line.name)
  );
}

const memoryCache = new Map<string, CachedCityTracks>();
const inFlightRequests = new Map<string, Promise<CachedCityTracks>>();

function readStorageCache(cityId: string): CachedCityTracks | null {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${cityId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedCityTracks;
    if (
      parsed &&
      typeof parsed.expiresAt === 'number' &&
      parsed.expiresAt > Date.now() &&
      Array.isArray(parsed.lines) &&
      parsed.lines.length > 0
    ) {
      return parsed;
    }
  } catch {
    // ignore corrupted storage
  }
  return null;
}

function writeStorageCache(cityId: string, entry: CachedCityTracks): void {
  if (entry.lines.length === 0) return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${cityId}`, JSON.stringify(entry));
  } catch {
    // ignore storage quota limits
  }
}

async function fetchCityTracks(cityId: string): Promise<CachedCityTracks> {
  const mem = memoryCache.get(cityId);
  if (mem && mem.expiresAt > Date.now()) {
    return mem;
  }

  const stored = readStorageCache(cityId);
  if (stored) {
    memoryCache.set(cityId, stored);
    return stored;
  }

  const existing = inFlightRequests.get(cityId);
  if (existing) return existing;

  const promise = (async (): Promise<CachedCityTracks> => {
    // 1. Instant verified OpenStreetMap track geometry snapshot (works on Express, Cloud Run & GitHub Pages)
    try {
      const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
      const snapRes = await fetch(`${base}data/osm-metro/${encodeURIComponent(cityId)}.json`);
      if (snapRes.ok) {
        const contentType = snapRes.headers.get('content-type') || '';
        if (contentType.includes('json')) {
          const snapData = (await snapRes.json()) as OsmMetroLinesResponse;
          if (Array.isArray(snapData.lines) && snapData.lines.length > 0) {
            const filteredLines = filterCityOsmLines(cityId, snapData.lines);
            const entry: CachedCityTracks = {
              expiresAt: Date.now() + CACHE_TTL_MS,
              lines: filteredLines,
              source: 'osm-overpass',
            };
            memoryCache.set(cityId, entry);
            writeStorageCache(cityId, entry);
            return entry;
          }
        }
      }
    } catch {
      // Fall through to live Overpass API endpoint
    }

    // 2. Live Overpass API proxy / static browser fallback
    try {
      const res = await fetch(`/api/free-live/osm-metro-lines?cityId=${encodeURIComponent(cityId)}`);
      if (!res.ok) {
        return { expiresAt: Date.now() + 60_000, lines: [], source: 'unavailable' };
      }
      const data = (await res.json()) as OsmMetroLinesResponse;
      const filteredLines = Array.isArray(data.lines) ? filterCityOsmLines(cityId, data.lines) : [];
      const entry: CachedCityTracks = {
        expiresAt: Date.now() + (filteredLines.length ? CACHE_TTL_MS : 60_000),
        lines: filteredLines,
        source: filteredLines.length ? 'osm-overpass' : 'unavailable',
      };
      memoryCache.set(cityId, entry);
      if (entry.lines.length > 0) {
        writeStorageCache(cityId, entry);
      }
      return entry;
    } catch {
      return { expiresAt: Date.now() + 60_000, lines: [], source: 'unavailable' };
    } finally {
      inFlightRequests.delete(cityId);
    }
  })();

  inFlightRequests.set(cityId, promise);
  return promise;
}

export function useOsmMetroTracks(cityId: string | null | undefined) {
  const normalizedCity = cityId ? cityId.trim().toLowerCase() : null;

  const [state, setState] = useState<{
    cityId: string | null;
    lines: OsmMetroLine[];
    loading: boolean;
    source: 'osm-overpass' | 'unavailable' | 'idle';
  }>(() => {
    if (!normalizedCity) {
      return { cityId: null, lines: [], loading: false, source: 'idle' };
    }
    const cached = memoryCache.get(normalizedCity) ?? readStorageCache(normalizedCity);
    if (cached && cached.expiresAt > Date.now()) {
      memoryCache.set(normalizedCity, cached);
      return {
        cityId: normalizedCity,
        lines: cached.lines,
        loading: false,
        source: cached.source,
      };
    }
    return { cityId: normalizedCity, lines: [], loading: true, source: 'idle' };
  });

  useEffect(() => {
    if (!normalizedCity) {
      setState({ cityId: null, lines: [], loading: false, source: 'idle' });
      return;
    }

    const cached = memoryCache.get(normalizedCity) ?? readStorageCache(normalizedCity);
    if (cached && cached.expiresAt > Date.now()) {
      memoryCache.set(normalizedCity, cached);
      setState({
        cityId: normalizedCity,
        lines: cached.lines,
        loading: false,
        source: cached.source,
      });
      return;
    }

    let cancelled = false;
    setState((prev) => ({
      cityId: normalizedCity,
      lines: prev.cityId === normalizedCity ? prev.lines : [],
      loading: true,
      source: 'idle',
    }));

    fetchCityTracks(normalizedCity).then((entry) => {
      if (!cancelled) {
        setState({
          cityId: normalizedCity,
          lines: entry.lines,
          loading: false,
          source: entry.source,
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [normalizedCity]);

  return state;
}
