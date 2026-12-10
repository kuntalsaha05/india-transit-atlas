import express, { Router } from 'express';
import fs from 'fs';
import path from 'path';
import {
  OSM_METRO_CITY_BBOXES,
  OsmMetroLinesResponse,
  fetchOsmMetroLinesForCity,
} from '../utils/osmMetroLines';

export interface GeocodePlaceResult {
  id: string;
  name: string;
  subtitle: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  osmType?: string;
  source: 'photon-osm';
}

export interface OsrmTurnStep {
  instruction: string;
  roadName: string;
  distanceMeters: number;
  durationSec: number;
}

export interface OsrmRouteResult {
  profile: 'driving' | 'cycling' | 'foot';
  source: 'osrm-live' | 'haversine-fallback';
  distanceKm: number;
  durationMin: number;
  coordinates: [number, number][];
  steps: OsrmTurnStep[];
}

export interface DecodedGtfsRtVehicle {
  id: string;
  routeId: string;
  tripId: string;
  vehicleLabel: string;
  lat: number;
  lng: number;
  speedKmh: number;
  bearing?: number;
  timestampSec?: number;
  source: 'delhi-otd-gtfs-rt';
}

// Strict allowlisted free/open HTTPS hosts (zero API keys for Photon & OSRM; free key for Delhi OTD)
const PHOTON_ENDPOINT = 'https://photon.komoot.io/api';
const OSRM_BASE = 'https://router.project-osrm.org/route/v1';
const DELHI_OTD_GTFS_RT_BASE = 'https://otd.delhi.gov.in/api/realtime/VehiclePositions.pb';

// India geographic bounding box for strict coordinate validation
const INDIA_LAT_MIN = 5.0;
const INDIA_LAT_MAX = 38.0;
const INDIA_LNG_MIN = 67.0;
const INDIA_LNG_MAX = 99.0;

// Lightweight in-memory TTL caches so free community APIs stay fast and polite
interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const geocodeCache = new Map<string, CacheEntry<GeocodePlaceResult[]>>();
const routeCache = new Map<string, CacheEntry<OsrmRouteResult>>();
const osmMetroCache = new Map<string, CacheEntry<OsmMetroLinesResponse>>();
let gtfsRtCache: CacheEntry<DecodedGtfsRtVehicle[]> | null = null;

function pruneCache<T>(map: Map<string, CacheEntry<T>>, maxEntries = 120) {
  const now = Date.now();
  for (const [k, v] of map.entries()) {
    if (v.expiresAt <= now) map.delete(k);
  }
  while (map.size > maxEntries) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
    else break;
  }
}

function sanitizeLabel(raw: unknown, maxLen = 96): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[<>{}`]/g, '').trim().slice(0, maxLen);
}

function isIndiaCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= INDIA_LAT_MIN &&
    lat <= INDIA_LAT_MAX &&
    lng >= INDIA_LNG_MIN &&
    lng <= INDIA_LNG_MAX
  );
}

function haversineKmServer(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatOsrmStepInstruction(
  maneuverType: string | undefined,
  modifier: string | undefined,
  roadName: string
): string {
  const road = roadName ? ` onto ${roadName}` : '';
  const mod = modifier ? ` ${modifier.replace(/_/g, ' ')}` : '';
  switch (maneuverType) {
    case 'depart':
      return roadName ? `Head${mod} along ${roadName}` : `Start heading${mod || ' forward'}`;
    case 'arrive':
      return roadName ? `Arrive via ${roadName}` : 'Arrive at destination';
    case 'turn':
    case 'end of road':
      return `Turn${mod || ''}${road}`.trim();
    case 'roundabout':
    case 'rotary':
      return `Take roundabout${road}`.trim();
    case 'fork':
      return `Keep${mod || ' straight'}${road}`.trim();
    case 'merge':
      return `Merge${mod}${road}`.trim();
    default:
      return roadName ? `Continue along ${roadName}` : 'Continue straight';
  }
}

/**
 * Zero-dependency, bounds-checked GTFS-RT Protobuf wire decoder for FeedMessage -> FeedEntity -> VehiclePosition.
 * Decodes standard GTFS-Realtime v2 binary streams (used by Delhi OTD, BMTC/Kochi/global feeds).
 */
export function decodeGtfsRtVehiclePositions(buffer: Uint8Array, limit = 80): DecodedGtfsRtVehicle[] {
  const vehicles: DecodedGtfsRtVehicle[] = [];
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const decoder = new TextDecoder('utf-8');

  const readVarint = (start: number, end: number): { val: number; next: number } | null => {
    let shift = 0;
    let val = 0;
    let pos = start;
    while (pos < end && shift < 53) {
      const byte = buffer[pos++];
      val += (byte & 0x7f) * Math.pow(2, shift);
      if ((byte & 0x80) === 0) return { val, next: pos };
      shift += 7;
    }
    return null;
  };

  const skipField = (wireType: number, pos: number, end: number): number | null => {
    if (wireType === 0) {
      const r = readVarint(pos, end);
      return r ? r.next : null;
    }
    if (wireType === 1) return pos + 8 <= end ? pos + 8 : null;
    if (wireType === 2) {
      const len = readVarint(pos, end);
      if (!len || len.next + len.val > end) return null;
      return len.next + len.val;
    }
    if (wireType === 5) return pos + 4 <= end ? pos + 4 : null;
    return null;
  };

  const parseSubmessage = (
    start: number,
    end: number,
    onField: (fieldNum: number, wireType: number, pos: number, lenOrVal: number) => void
  ) => {
    let pos = start;
    let guard = 0;
    while (pos < end && guard < 10000) {
      guard++;
      const tag = readVarint(pos, end);
      if (!tag) break;
      pos = tag.next;
      const fieldNum = tag.val >>> 3;
      const wireType = tag.val & 0x07;
      if (wireType === 0) {
        const v = readVarint(pos, end);
        if (!v) break;
        onField(fieldNum, wireType, pos, v.val);
        pos = v.next;
      } else if (wireType === 2) {
        const len = readVarint(pos, end);
        if (!len || len.next + len.val > end) break;
        onField(fieldNum, wireType, len.next, len.val);
        pos = len.next + len.val;
      } else if (wireType === 5) {
        if (pos + 4 > end) break;
        onField(fieldNum, wireType, pos, 4);
        pos += 4;
      } else if (wireType === 1) {
        if (pos + 8 > end) break;
        onField(fieldNum, wireType, pos, 8);
        pos += 8;
      } else {
        const nextPos = skipField(wireType, pos, end);
        if (nextPos === null) break;
        pos = nextPos;
      }
    }
  };

  // FeedMessage: field 2 = repeated FeedEntity
  parseSubmessage(0, buffer.length, (fieldNum, wireType, start, len) => {
    if (vehicles.length >= limit) return;
    if (fieldNum !== 2 || wireType !== 2) return;

    let entityId = '';
    let tripId = '';
    let routeId = '';
    let vehicleLabel = '';
    let lat = NaN;
    let lng = NaN;
    let bearing: number | undefined;
    let speedMps = 0;
    let timestampSec: number | undefined;

    // FeedEntity: field 1 = id, field 4 = VehiclePosition
    parseSubmessage(start, start + len, (ef, ew, es, el) => {
      if (ef === 1 && ew === 2) {
        entityId = sanitizeLabel(decoder.decode(buffer.subarray(es, es + el)), 40);
      } else if (ef === 4 && ew === 2) {
        // VehiclePosition: 1=trip, 2=position, 5=timestamp, 8=vehicle
        parseSubmessage(es, es + el, (vf, vw, vs, vl) => {
          if (vf === 1 && vw === 2) {
            // TripDescriptor: 1=trip_id, 5=route_id
            parseSubmessage(vs, vs + vl, (tf, tw, ts, tl) => {
              if (tf === 1 && tw === 2) {
                tripId = sanitizeLabel(decoder.decode(buffer.subarray(ts, ts + tl)), 40);
              } else if (tf === 5 && tw === 2) {
                routeId = sanitizeLabel(decoder.decode(buffer.subarray(ts, ts + tl)), 32);
              }
            });
          } else if (vf === 8 && vw === 2) {
            // VehicleDescriptor: 1=id, 2=label
            parseSubmessage(vs, vs + vl, (df, dw, ds, dl) => {
              if ((df === 2 || (df === 1 && !vehicleLabel)) && dw === 2) {
                vehicleLabel = sanitizeLabel(decoder.decode(buffer.subarray(ds, ds + dl)), 32);
              }
            });
          } else if (vf === 2 && vw === 2) {
            // Position: 1=lat (float32), 2=lng (float32), 3=bearing (float32), 5=speed (float32 m/s)
            parseSubmessage(vs, vs + vl, (pf, pw, ps) => {
              if (pw !== 5) return;
              const f = view.getFloat32(ps, true);
              if (pf === 1) lat = f;
              else if (pf === 2) lng = f;
              else if (pf === 3) bearing = Math.round(f);
              else if (pf === 5) speedMps = f;
            });
          } else if (vf === 5 && vw === 0) {
            timestampSec = vl;
          }
        });
      }
    });

    if (isIndiaCoord(lat, lng)) {
      vehicles.push({
        id: entityId || vehicleLabel || `gtfs-rt-${vehicles.length + 1}`,
        routeId: routeId || 'DTC',
        tripId,
        vehicleLabel: vehicleLabel || entityId || 'Bus',
        lat: Number(lat.toFixed(5)),
        lng: Number(lng.toFixed(5)),
        speedKmh: Math.max(0, Math.min(110, Math.round(speedMps * 3.6))),
        bearing,
        timestampSec,
        source: 'delhi-otd-gtfs-rt',
      });
    }
  });

  return vehicles;
}

export async function fetchDelhiOtdGtfsRtVehicles(): Promise<{
  live: boolean;
  vehicles: DecodedGtfsRtVehicle[];
  reason?: string;
}> {
  const apiKey = process.env.GTFS_RT_API_KEY?.trim();
  if (!apiKey) {
    return {
      live: false,
      vehicles: [],
      reason: 'GTFS_RT_API_KEY not configured on server (free registration at otd.delhi.gov.in).',
    };
  }

  if (gtfsRtCache && gtfsRtCache.expiresAt > Date.now()) {
    return { live: true, vehicles: gtfsRtCache.value };
  }

  try {
    const url = new URL(DELHI_OTD_GTFS_RT_BASE);
    url.searchParams.set('key', apiKey);
    const upstream = await fetch(url.toString(), {
      signal: AbortSignal.timeout(6000),
      headers: { Accept: 'application/x-protobuf, application/octet-stream' },
    });
    if (!upstream.ok) {
      return {
        live: false,
        vehicles: [],
        reason: `Delhi OTD GTFS-RT returned HTTP ${upstream.status}.`,
      };
    }

    const arrayBuf = await upstream.arrayBuffer();
    if (arrayBuf.byteLength > 4 * 1024 * 1024) {
      return { live: false, vehicles: [], reason: 'GTFS-RT payload exceeded 4 MB safety limit.' };
    }

    const decoded = decodeGtfsRtVehiclePositions(new Uint8Array(arrayBuf), 60);
    gtfsRtCache = { expiresAt: Date.now() + 15_000, value: decoded };
    return { live: true, vehicles: decoded };
  } catch {
    return {
      live: false,
      vehicles: [],
      reason: 'Delhi OTD GTFS-RT feed temporarily unreachable; using IST timetable telemetry.',
    };
  }
}

export function createFreeOpenTransitRouter(): Router {
  const router = express.Router();

  // 1. Free Open Transit Stack status (100% ₹0 zero-key active stack)
  router.get('/status', (_req, res) => {
    const gtfsKeyConfigured = Boolean(process.env.GTFS_RT_API_KEY?.trim());
    res.json({
      costInr: 0,
      generatedAtIst: new Date().toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
      services: [
        {
          id: 'photon-osm',
          name: 'All-India Address & Landmark Search (Photon / OpenStreetMap)',
          active: true,
          requiresKey: false,
          statusLabel: 'Live · ₹0 OpenStreetMap Geocoder',
        },
        {
          id: 'osrm-router',
          name: 'Street-Level Turn-by-Turn Routing (OSRM)',
          active: true,
          requiresKey: false,
          statusLabel: 'Live · ₹0 Walk / Bike / Drive Street Polylines',
        },
        {
          id: 'openrailwaymap',
          name: 'OpenRailwayMap & OpenStreetMap Vector Tiles',
          active: true,
          requiresKey: false,
          statusLabel: 'Live · ₹0 Rail Track & Map Tiles',
        },
        {
          id: 'gtfs-rt-decoder',
          name: 'GTFS-RT Protobuf Decoder & IST Vehicle Engine',
          active: true,
          requiresKey: false,
          statusLabel: gtfsKeyConfigured
            ? 'Live · Delhi OTD Bus GPS Connected'
            : 'Live · ₹0 IST Telemetry (Protobuf Decoder Ready for Future Milestone)',
        },
      ],
    });
  });

  // 2. Free All-India Address & Landmark Autocomplete (Photon / OpenStreetMap)
  router.get('/geocode', async (req, res) => {
    const q = sanitizeLabel(req.query.q, 90);
    if (q.length < 2) {
      res.status(400).json({ error: 'Query q must be at least 2 characters.' });
      return;
    }

    const latRaw = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lngRaw = req.query.lng !== undefined ? Number(req.query.lng) : undefined;
    const hasBias =
      latRaw !== undefined && lngRaw !== undefined && isIndiaCoord(latRaw, lngRaw);

    const cacheKey = `${q.toLowerCase()}|${hasBias ? `${latRaw!.toFixed(2)},${lngRaw!.toFixed(2)}` : 'in'}`;
    const cached = geocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ source: 'photon-osm', cached: true, results: cached.value });
      return;
    }

    try {
      const url = new URL(PHOTON_ENDPOINT);
      url.searchParams.set('q', q);
      url.searchParams.set('limit', '6');
      url.searchParams.set('lang', 'en');
      // Restrict to India bounding box (minLon, minLat, maxLon, maxLat)
      url.searchParams.set('bbox', '68.1,6.5,97.4,37.1');
      if (hasBias) {
        url.searchParams.set('lat', latRaw!.toFixed(4));
        url.searchParams.set('lon', lngRaw!.toFixed(4));
      }

      const upstream = await fetch(url.toString(), {
        signal: AbortSignal.timeout(4500),
        headers: { 'User-Agent': 'TransitGo-IndiaTransitAtlas/1.0' },
      });
      if (!upstream.ok) {
        res.status(502).json({ error: `Photon geocoder returned HTTP ${upstream.status}`, results: [] });
        return;
      }

      const payload = (await upstream.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            osm_id?: number;
            osm_value?: string;
            name?: string;
            street?: string;
            locality?: string;
            district?: string;
            city?: string;
            state?: string;
          };
        }>;
      };

      const seen = new Set<string>();
      const results: GeocodePlaceResult[] = [];

      for (const feat of payload.features ?? []) {
        const coords = feat.geometry?.coordinates;
        if (!coords || coords.length < 2) continue;
        const lng = Number(coords[0]);
        const lat = Number(coords[1]);
        if (!isIndiaCoord(lat, lng)) continue;

        const p = feat.properties ?? {};
        const name = sanitizeLabel(p.name || p.street || p.locality || p.city || q, 80);
        if (!name) continue;

        const city = sanitizeLabel(p.city || p.district || p.locality || '', 48);
        const state = sanitizeLabel(p.state || '', 48);
        const subParts = [p.street, p.locality, city, state]
          .map((s) => sanitizeLabel(s, 48))
          .filter((s) => s && s.toLowerCase() !== name.toLowerCase());
        const dedupSub = Array.from(new Set(subParts)).slice(0, 3).join(', ');
        const dedupKey = `${name.toLowerCase()}|${lat.toFixed(3)}|${lng.toFixed(3)}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        results.push({
          id: `osm-${p.osm_id ?? results.length}-${lat.toFixed(4)}`,
          name,
          subtitle: dedupSub || 'India · OpenStreetMap',
          city,
          state,
          lat: Number(lat.toFixed(5)),
          lng: Number(lng.toFixed(5)),
          osmType: sanitizeLabel(p.osm_value || '', 24) || undefined,
          source: 'photon-osm',
        });
      }

      pruneCache(geocodeCache);
      geocodeCache.set(cacheKey, { expiresAt: Date.now() + 60_000, value: results });
      res.json({ source: 'photon-osm', cached: false, results });
    } catch {
      res.status(503).json({
        error: 'OpenStreetMap Photon search temporarily unavailable.',
        results: [],
      });
    }
  });

  // 3. Free Street-Level Turn-by-Turn Routing (OSRM)
  router.get('/route', async (req, res) => {
    const fromLat = Number(req.query.fromLat);
    const fromLng = Number(req.query.fromLng);
    const toLat = Number(req.query.toLat);
    const toLng = Number(req.query.toLng);
    const profileRaw = sanitizeLabel(req.query.profile, 16).toLowerCase() || 'driving';

    const allowedProfiles = new Set(['driving', 'cycling', 'foot']);
    if (!allowedProfiles.has(profileRaw)) {
      res.status(400).json({ error: 'profile must be driving, cycling, or foot.' });
      return;
    }
    const profile = profileRaw as 'driving' | 'cycling' | 'foot';

    if (!isIndiaCoord(fromLat, fromLng) || !isIndiaCoord(toLat, toLng)) {
      res.status(400).json({ error: 'Valid India coordinates (fromLat, fromLng, toLat, toLng) are required.' });
      return;
    }

    const cacheKey = `${profile}|${fromLat.toFixed(4)},${fromLng.toFixed(4)}|${toLat.toFixed(4)},${toLng.toFixed(4)}`;
    const cached = routeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ ...cached.value, cached: true });
      return;
    }

    const fallbackRoute = (): OsrmRouteResult => {
      const straightKm = Math.max(0.3, haversineKmServer(fromLat, fromLng, toLat, toLng) * 1.22);
      const speedKmh = profile === 'foot' ? 4.8 : profile === 'cycling' ? 14 : 24;
      return {
        profile,
        source: 'haversine-fallback',
        distanceKm: Number(straightKm.toFixed(2)),
        durationMin: Math.max(2, Math.round((straightKm / speedKmh) * 60)),
        coordinates: [
          [fromLat, fromLng],
          [toLat, toLng],
        ],
        steps: [
          {
            instruction: `Proceed toward destination (${straightKm.toFixed(1)} km)`,
            roadName: 'Local road corridor',
            distanceMeters: Math.round(straightKm * 1000),
            durationSec: Math.round((straightKm / speedKmh) * 3600),
          },
        ],
      };
    };

    try {
      const osrmProfile = profile === 'cycling' ? 'bike' : profile === 'foot' ? 'foot' : 'driving';
      const coordPath = `${fromLng.toFixed(5)},${fromLat.toFixed(5)};${toLng.toFixed(5)},${toLat.toFixed(5)}`;
      const url = new URL(`${OSRM_BASE}/${osrmProfile}/${coordPath}`);
      url.searchParams.set('overview', 'simplified');
      url.searchParams.set('geometries', 'geojson');
      url.searchParams.set('steps', 'true');

      const upstream = await fetch(url.toString(), {
        signal: AbortSignal.timeout(4500),
        headers: { 'User-Agent': 'TransitGo-IndiaTransitAtlas/1.0' },
      });

      if (!upstream.ok) {
        res.json(fallbackRoute());
        return;
      }

      const data = (await upstream.json()) as {
        code?: string;
        routes?: Array<{
          distance?: number;
          duration?: number;
          geometry?: { coordinates?: [number, number][] };
          legs?: Array<{
            steps?: Array<{
              name?: string;
              distance?: number;
              duration?: number;
              maneuver?: { type?: string; modifier?: string };
            }>;
          }>;
        }>;
      };

      const route = data.routes?.[0];
      if (!route || !route.geometry?.coordinates?.length) {
        res.json(fallbackRoute());
        return;
      }

      const rawCoords = route.geometry.coordinates;
      // Downsample slightly if very dense to keep Leaflet super snappy
      const stepStride = rawCoords.length > 90 ? Math.ceil(rawCoords.length / 90) : 1;
      const coordinates: [number, number][] = [];
      for (let i = 0; i < rawCoords.length; i += stepStride) {
        const [lng, lat] = rawCoords[i];
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          coordinates.push([Number(lat.toFixed(5)), Number(lng.toFixed(5))]);
        }
      }
      const last = rawCoords[rawCoords.length - 1];
      if (last && Number.isFinite(last[1]) && Number.isFinite(last[0])) {
        const lastPair: [number, number] = [Number(last[1].toFixed(5)), Number(last[0].toFixed(5))];
        const prev = coordinates[coordinates.length - 1];
        if (!prev || prev[0] !== lastPair[0] || prev[1] !== lastPair[1]) {
          coordinates.push(lastPair);
        }
      }

      const rawSteps = route.legs?.[0]?.steps ?? [];
      const steps: OsrmTurnStep[] = rawSteps.slice(0, 12).map((s) => {
        const roadName = sanitizeLabel(s.name || '', 60);
        return {
          instruction: formatOsrmStepInstruction(s.maneuver?.type, s.maneuver?.modifier, roadName),
          roadName,
          distanceMeters: Math.round(s.distance ?? 0),
          durationSec: Math.round(s.duration ?? 0),
        };
      });

      const distanceKm = Number(((route.distance ?? 0) / 1000).toFixed(2));
      // Urban Indian traffic realism adjustment for driving/cycling if OSRM returns optimistic free-flow
      const baseMin = Math.round((route.duration ?? 0) / 60);
      const realisticMin =
        profile === 'driving'
          ? Math.max(3, Math.round(baseMin * 1.25))
          : profile === 'cycling'
          ? Math.max(2, Math.round((distanceKm / 14.5) * 60))
          : Math.max(1, Math.round((distanceKm / 4.8) * 60));

      const result: OsrmRouteResult = {
        profile,
        source: 'osrm-live',
        distanceKm,
        durationMin: realisticMin,
        coordinates,
        steps,
      };

      pruneCache(routeCache);
      routeCache.set(cacheKey, { expiresAt: Date.now() + 90_000, value: result });
      res.json({ ...result, cached: false });
    } catch {
      res.json(fallbackRoute());
    }
  });

  // 4. Real GTFS-RT Live Vehicle Feed Decoder (Delhi OTD free key)
  router.get('/gtfs-rt', async (_req, res) => {
    const result = await fetchDelhiOtdGtfsRtVehicles();
    res.json({
      generatedAtIst: new Date().toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }),
      live: result.live,
      count: result.vehicles.length,
      reason: result.reason,
      vehicles: result.vehicles,
    });
  });

  // 5. Real OpenStreetMap Metro / Monorail / RRTS Track Geometries (Overpass API, ₹0 zero-key)
  router.get('/osm-metro-lines', async (req, res) => {
    const cityId = sanitizeLabel(req.query.cityId, 32).toLowerCase();
    if (!cityId || !Object.prototype.hasOwnProperty.call(OSM_METRO_CITY_BBOXES, cityId)) {
      res.status(400).json({
        error: 'Valid allowlisted Indian metro cityId is required.',
        allowedCities: Object.keys(OSM_METRO_CITY_BBOXES),
      });
      return;
    }

    const cached = osmMetroCache.get(cityId);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ ...cached.value, cached: true });
      return;
    }

    // Fast-path: check verified OpenStreetMap track snapshot on disk first (strictly allowlisted cityId)
    const snapshotPath = path.resolve(process.cwd(), 'public', 'data', 'osm-metro', `${cityId}.json`);
    if (fs.existsSync(snapshotPath)) {
      try {
        const snap = JSON.parse(fs.readFileSync(snapshotPath, 'utf-8')) as OsmMetroLinesResponse;
        if (Array.isArray(snap.lines) && snap.lines.length > 0) {
          osmMetroCache.set(cityId, {
            expiresAt: Date.now() + 12 * 60 * 60 * 1000,
            value: snap,
          });
          res.json({ ...snap, cached: true });
          return;
        }
      } catch {
        // Fall through to live Overpass query
      }
    }

    const result = await fetchOsmMetroLinesForCity(cityId);
    if (result.lines.length > 0) {
      // Cache accurate OSM metro track geometries for 12 hours
      osmMetroCache.set(cityId, {
        expiresAt: Date.now() + 12 * 60 * 60 * 1000,
        value: result,
      });
    }
    res.json(result);
  });

  return router;
}
