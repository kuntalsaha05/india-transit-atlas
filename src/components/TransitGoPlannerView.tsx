import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Bike,
  Bus,
  Car,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Footprints,
  Layers,
  LocateFixed,
  Navigation,
  Ship,
  Smartphone,
  Ticket,
  Train,
  TrainFront,
  Zap,
} from 'lucide-react';
import { useTransitData } from '../context/TransitDataContext';
import { useOsmMetroTracks } from '../hooks/useOsmMetroTracks';
import { LiveTransitVehicle, Station } from '../types/transit';
import { haversineKm } from '../utils/geoLocation';
import {
  calculateLastMileOptions,
  EndpointLastMilePlan,
  findKnownPlacesForCity,
  InterchangeTransferInfo,
  resolveEndpointPlace,
  resolveInterchangeTransfer,
} from '../utils/lastMileConnectivity';
import { traceRealOsmMetroLeg } from '../utils/osmMetroLines';
import { FirstLastMilePanel } from './FirstLastMilePanel';
import { OpenMapMarker, OpenMapPolyline, OpenSourceMap } from './OpenSourceMap';

type FilterMode = 'all' | 'metro' | 'bus' | 'scooter' | 'train' | 'rideshare' | 'ferry';

interface RouteLeg {
  id: string;
  mode: 'metro' | 'scooter' | 'walk' | 'bus' | 'train' | 'rideshare' | 'ferry';
  label: string;
  code?: string;
  durationMin: number;
  startTime: string;
  endTime: string;
  fromName: string;
  toName: string;
  instruction: string;
  color: string;
  dashArray?: string;
  weight?: number;
  coordinates: [number, number][];
}

interface RouteOption {
  id: string;
  title: string;
  subtitle: string;
  modes: FilterMode[];
  isRecommended?: boolean;
  totalMin: number;
  departureWindow: string;
  fareInr: number;
  fareDisplay?: string;
  transfers: number;
  ticketLabel: string;
  telemetryLine: string;
  co2SavedKg: number;
  legs: RouteLeg[];
  interchangeNote?: InterchangeTransferInfo | null;
  transferPoints: { lat: number; lng: number; name: string; color: string }[];
}

interface AlertSummary {
  id: string;
  cityName: string;
  affectedCorridor?: string;
  corridor?: string;
  severity: string;
  statusWindow?: string;
  summary?: string;
  headline?: string;
  systemName?: string;
}

interface FreeGeocodeResult {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
}

interface FreeOsrmRoute {
  profile: 'driving' | 'cycling' | 'foot';
  source: 'osrm-live' | 'haversine-fallback';
  distanceKm: number;
  durationMin: number;
  coordinates: [number, number][];
  steps: { instruction: string; roadName: string; distanceMeters: number; durationSec: number }[];
}

interface LiveOsrmBundle {
  walkAccess: FreeOsrmRoute | null;
  scooterLastMile: FreeOsrmRoute | null;
  directDrive: FreeOsrmRoute | null;
  directBike: FreeOsrmRoute | null;
}

interface TransitGoPlannerViewProps {
  activeCityId: string;
  userCoords: [number, number] | null;
  initialOriginName?: string | null;
  initialDestName?: string | null;
  routePresetNonce?: number;
  onRequestLocate: () => void;
  onOpenBooking: (cityId?: string, systemId?: string) => void;
  onOpenDisruptions: () => void;
}

const MODAL_FILTERS: {
  id: FilterMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'all', label: 'All Routes', icon: Layers },
  { id: 'metro', label: 'Metro', icon: TrainFront },
  { id: 'bus', label: 'Bus', icon: Bus },
  { id: 'scooter', label: 'Bike & Scooter', icon: Bike },
  { id: 'train', label: 'Train', icon: Train },
  { id: 'rideshare', label: 'Rideshare', icon: Car },
  { id: 'ferry', label: 'Ferry', icon: Ship },
];

function formatIstClock(date: Date): string {
  return date.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function addMinutes(base: Date, mins: number): Date {
  return new Date(base.getTime() + mins * 60_000);
}

function interpolatePath(
  a: [number, number],
  b: [number, number],
  bendLat = 0,
  bendLng = 0
): [number, number][] {
  const mid1: [number, number] = [
    a[0] + (b[0] - a[0]) * 0.35 + bendLat,
    a[1] + (b[1] - a[1]) * 0.35 + bendLng,
  ];
  const mid2: [number, number] = [
    a[0] + (b[0] - a[0]) * 0.7 + bendLat * 0.6,
    a[1] + (b[1] - a[1]) * 0.7 + bendLng * 0.6,
  ];
  return [a, mid1, mid2, b];
}

export const TransitGoPlannerView: React.FC<TransitGoPlannerViewProps> = ({
  activeCityId,
  userCoords,
  initialOriginName = null,
  initialDestName = null,
  routePresetNonce = 0,
  onRequestLocate,
  onOpenBooking,
  onOpenDisruptions,
}) => {
  const { cities, systems, lines, stations, hotels, ticketingProfiles } = useTransitData();

  const activeCity = useMemo(
    () => cities.find((c) => c.id === activeCityId) ?? cities[0],
    [cities, activeCityId]
  );

  const cityStations = useMemo(
    () => stations.filter((s) => s.cityId === activeCity.id),
    [stations, activeCity.id]
  );

  const cityLines = useMemo(
    () => lines.filter((l) => l.cityId === activeCity.id),
    [lines, activeCity.id]
  );

  const cityHotels = useMemo(
    () => hotels.filter((h) => h.cityId === activeCity.id),
    [hotels, activeCity.id]
  );

  // Live accurate OpenStreetMap Overpass metro / monorail / RRTS tracks for the active city
  const osmMetro = useOsmMetroTracks(activeCity.id);
  const [highlightedLineId, setHighlightedLineId] = useState<string | null>(null);
  const [legendExpanded, setLegendExpanded] = useState<boolean>(true);

  useEffect(() => {
    setHighlightedLineId(null);
  }, [activeCity.id]);

  const primaryMetroSystem = useMemo(
    () =>
      systems.find((s) => s.cityId === activeCity.id && s.modeId === 'metro-rail') ??
      systems.find((s) => s.cityId === activeCity.id),
    [systems, activeCity.id]
  );

  const primaryTicket = useMemo(
    () =>
      ticketingProfiles.find((t) => t.systemId === primaryMetroSystem?.id) ??
      ticketingProfiles.find((t) => t.cityId === activeCity.id) ??
      ticketingProfiles[0],
    [ticketingProfiles, primaryMetroSystem, activeCity.id]
  );

  // Origin & Destination state
  const [originText, setOriginText] = useState<string>('Current Location (Home)');
  const [destText, setDestText] = useState<string>('Work (Downtown)');
  const [selectedOriginStationId, setSelectedOriginStationId] = useState<string>('home');
  const [selectedDestStationId, setSelectedDestStationId] = useState<string>('work');
  const [originCoordsOverride, setOriginCoordsOverride] = useState<[number, number] | null>(null);
  const [destCoordsOverride, setDestCoordsOverride] = useState<[number, number] | null>(null);
  const [originOsmSuggestions, setOriginOsmSuggestions] = useState<FreeGeocodeResult[]>([]);
  const [destOsmSuggestions, setDestOsmSuggestions] = useState<FreeGeocodeResult[]>([]);
  const [originSearching, setOriginSearching] = useState<boolean>(false);
  const [destSearching, setDestSearching] = useState<boolean>(false);
  const [showOriginMenu, setShowOriginMenu] = useState(false);
  const [showDestMenu, setShowDestMenu] = useState(false);

  // Filter & selection state
  const [activeFilter, setActiveFilter] = useState<FilterMode>('all');
  const [selectedRouteId, setSelectedRouteId] = useState<string>('recommended-hybrid');
  const [navActive, setNavActive] = useState(false);
  const [sentToast, setSentToast] = useState(false);

  // Floating map overlay controls
  const [trackerExpanded, setTrackerExpanded] = useState(true);
  const [itineraryExpanded, setItineraryExpanded] = useState(true);
  const [trackerLayers, setTrackerLayers] = useState({
    metro: true,
    bus: true,
    micromobility: true,
    traffic: false,
  });

  // Live backend vehicles, GTFS-RT live count, OSRM street routes & system alerts
  const [liveVehicles, setLiveVehicles] = useState<LiveTransitVehicle[]>([]);
  const [gtfsRtLiveCount, setGtfsRtLiveCount] = useState<number>(0);
  const [osrmBundle, setOsrmBundle] = useState<LiveOsrmBundle>({
    walkAccess: null,
    scooterLastMile: null,
    directDrive: null,
    directBike: null,
  });
  const [osrmLoading, setOsrmLoading] = useState<boolean>(false);
  const [cityAlert, setCityAlert] = useState<AlertSummary | null>(null);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  // Keep live IST clock fresh every 30s
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Reset origin/destination display names when city switches (or apply explicit route preset)
  useEffect(() => {
    const originHub = cityStations[0];
    const destHub = cityStations.find((s) => s.id !== originHub?.id) ?? cityStations[0];
    setOriginCoordsOverride(null);
    setDestCoordsOverride(null);
    setOriginOsmSuggestions([]);
    setDestOsmSuggestions([]);
    if (routePresetNonce > 0 && (initialOriginName || initialDestName)) {
      const matchedOrig = cityStations.find((s) =>
        initialOriginName?.toLowerCase().includes(s.name.toLowerCase().split(' ')[0])
      );
      const matchedDest = cityStations.find(
        (s) =>
          s.id !== matchedOrig?.id &&
          initialDestName?.toLowerCase().includes(s.name.toLowerCase().split(' ')[0])
      );
      const resolvedOrig = matchedOrig ?? originHub;
      const resolvedDest =
        matchedDest ??
        cityStations.find((s) => s.id !== resolvedOrig?.id) ??
        destHub;

      setOriginText(initialOriginName || resolvedOrig?.name || `${activeCity.name.split(' ')[0]} Central`);
      setDestText(initialDestName || resolvedDest?.name || `${activeCity.name.split(' ')[0]} Interchange`);
      if (resolvedOrig) setSelectedOriginStationId(resolvedOrig.id);
      if (resolvedDest) setSelectedDestStationId(resolvedDest.id);
      setSelectedRouteId('recommended-hybrid');
      setActiveFilter('all');
      return;
    }
    setOriginText(originHub ? originHub.name : `${activeCity.name.split(' ')[0]} Central Station`);
    setDestText(destHub ? destHub.name : `${activeCity.name.split(' ')[0]} Interchange`);
    setSelectedOriginStationId(originHub?.id || 'station-origin');
    setSelectedDestStationId(destHub?.id || 'station-dest');
    setSelectedRouteId('recommended-hybrid');
    setActiveFilter('all');
    setNavActive(false);
  }, [activeCity.id, activeCity.name, cityStations, initialOriginName, initialDestName, routePresetNonce]);

  // Debounced free Photon / OpenStreetMap All-India autocomplete for Origin
  useEffect(() => {
    if (!showOriginMenu) return;
    const trimmed = originText.trim();
    if (trimmed.length < 2 || trimmed.startsWith('Current Location')) {
      setOriginOsmSuggestions([]);
      setOriginSearching(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setOriginSearching(true);
      try {
        const res = await fetch(
          `/api/free-live/geocode?q=${encodeURIComponent(trimmed)}&lat=${activeCity.coordinates[0]}&lng=${activeCity.coordinates[1]}`
        );
        const body = (await res.json()) as { results?: FreeGeocodeResult[] };
        if (!cancelled && res.ok && Array.isArray(body.results)) {
          setOriginOsmSuggestions(body.results);
        }
      } catch {
        if (!cancelled) setOriginOsmSuggestions([]);
      } finally {
        if (!cancelled) setOriginSearching(false);
      }
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [originText, showOriginMenu, activeCity.coordinates]);

  // Debounced free Photon / OpenStreetMap All-India autocomplete for Destination
  useEffect(() => {
    if (!showDestMenu) return;
    const trimmed = destText.trim();
    if (trimmed.length < 2 || trimmed.startsWith('Work (')) {
      setDestOsmSuggestions([]);
      setDestSearching(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setDestSearching(true);
      try {
        const res = await fetch(
          `/api/free-live/geocode?q=${encodeURIComponent(trimmed)}&lat=${activeCity.coordinates[0]}&lng=${activeCity.coordinates[1]}`
        );
        const body = (await res.json()) as { results?: FreeGeocodeResult[] };
        if (!cancelled && res.ok && Array.isArray(body.results)) {
          setDestOsmSuggestions(body.results);
        }
      } catch {
        if (!cancelled) setDestOsmSuggestions([]);
      } finally {
        if (!cancelled) setDestSearching(false);
      }
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [destText, showDestMenu, activeCity.coordinates]);

  // Fetch live vehicles (including real Delhi OTD GTFS-RT buses when configured) & alerts for the active city
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/live-transit?cityId=${encodeURIComponent(activeCity.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { vehicles?: LiveTransitVehicle[]; gtfsRtLiveCount?: number } | null) => {
        if (!cancelled && data?.vehicles) {
          setLiveVehicles(data.vehicles);
          setGtfsRtLiveCount(data.gtfsRtLiveCount ?? 0);
        }
      })
      .catch(() => {});

    fetch('/api/network-status/alerts')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { alerts?: AlertSummary[] } | null) => {
        if (!cancelled && data?.alerts) {
          const matched =
            data.alerts.find((a) =>
              a.cityName.toLowerCase().includes(activeCity.name.split(' ')[0].toLowerCase())
            ) ?? data.alerts[0] ?? null;
          setCityAlert(matched);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [activeCity.id, activeCity.name]);

  // Derive realistic, stable coordinates for origin, metro boarding, optional interchange, metro alighting, and final destination
  const routeGeometry = useMemo(() => {
    const cityLat = activeCity.coordinates[0];
    const cityLng = activeCity.coordinates[1];

    const topOriginOsmPt: [number, number] | null =
      originOsmSuggestions[0] &&
      Number.isFinite(originOsmSuggestions[0].lat) &&
      Number.isFinite(originOsmSuggestions[0].lng)
        ? [originOsmSuggestions[0].lat, originOsmSuggestions[0].lng]
        : null;

    const topDestOsmPt: [number, number] | null =
      destOsmSuggestions[0] &&
      Number.isFinite(destOsmSuggestions[0].lat) &&
      Number.isFinite(destOsmSuggestions[0].lng)
        ? [destOsmSuggestions[0].lat, destOsmSuggestions[0].lng]
        : null;

    const resolvedOrigin = resolveEndpointPlace({
      cityId: activeCity.id,
      cityCenter: [cityLat, cityLng],
      rawText: originText,
      selectedStationId: selectedOriginStationId,
      coordsOverride: originCoordsOverride,
      topOsmSuggestionCoords: topOriginOsmPt,
      userGpsCoords: userCoords,
      cityStations,
      cityHotels,
      fallbackIndex: 0,
    });

    const resolvedDest = resolveEndpointPlace({
      cityId: activeCity.id,
      cityCenter: [cityLat, cityLng],
      rawText: destText,
      selectedStationId: selectedDestStationId,
      coordsOverride: destCoordsOverride,
      topOsmSuggestionCoords: topDestOsmPt,
      userGpsCoords: null,
      cityStations,
      cityHotels,
      excludeStationId: resolvedOrigin.station?.id,
      fallbackIndex: 1,
    });

    const stationA = resolvedOrigin.station;
    const stationB = resolvedDest.station;

    // Anchor metro start & end strictly to stationA and stationB so OSM async load never shifts endpoints
    const metroStart: [number, number] = stationA
      ? [stationA.latitude, stationA.longitude]
      : [cityLat - 0.022, cityLng - 0.018];

    const metroEnd: [number, number] =
      stationB && stationB.id !== stationA?.id
        ? [stationB.latitude, stationB.longitude]
        : [metroStart[0] + 0.036, metroStart[1] + 0.029];

    // Check if stationA and stationB require an interchange transfer (e.g. Swargate -> Vanaz via District Court)
    const interchangeInfo = resolveInterchangeTransfer(stationA, stationB, cityStations, cityLines);
    const interchangeStation = interchangeInfo
      ? cityStations.find((s) => s.id === interchangeInfo.stationId)
      : undefined;

    const primaryLine =
      (stationA?.lineIds[0] ? cityLines.find((l) => l.id === stationA.lineIds[0]) : undefined) ??
      cityLines[0];

    let metroCoords: [number, number][];
    let tracedOsmLineName: string | undefined;
    let tracedOsmLineCode: string | undefined;
    let tracedOsmLineColor: string | undefined;
    let isOsmTrackSnapped = false;

    if (interchangeStation) {
      const hubPt: [number, number] = [interchangeStation.latitude, interchangeStation.longitude];
      const leg1Traced = traceRealOsmMetroLeg(osmMetro.lines, metroStart, hubPt);
      const leg2Traced = traceRealOsmMetroLeg(osmMetro.lines, hubPt, metroEnd);
      const part1 = leg1Traced ? leg1Traced.coordinates : [metroStart, hubPt];
      const part2 = leg2Traced ? leg2Traced.coordinates : [hubPt, metroEnd];
      metroCoords = [...part1, ...part2.slice(1)];
      isOsmTrackSnapped = Boolean(leg1Traced || leg2Traced);
    } else {
      const tracedOsm = traceRealOsmMetroLeg(osmMetro.lines, metroStart, metroEnd);
      metroCoords = tracedOsm ? tracedOsm.coordinates : [metroStart, metroEnd];
      tracedOsmLineName = tracedOsm?.line.name;
      tracedOsmLineCode = tracedOsm?.line.shortCode;
      tracedOsmLineColor = tracedOsm?.line.colorHex;
      isOsmTrackSnapped = Boolean(tracedOsm);
    }

    const actualOrigin: [number, number] = resolvedOrigin.coords;
    const actualDest: [number, number] = resolvedDest.coords;

    const accessStraightKm = haversineKm(
      actualOrigin[0],
      actualOrigin[1],
      metroStart[0],
      metroStart[1]
    );
    const egressStraightKm = haversineKm(
      metroEnd[0],
      metroEnd[1],
      actualDest[0],
      actualDest[1]
    );
    const metroStraightKm = interchangeStation
      ? haversineKm(metroStart[0], metroStart[1], interchangeStation.latitude, interchangeStation.longitude) +
        haversineKm(interchangeStation.latitude, interchangeStation.longitude, metroEnd[0], metroEnd[1])
      : haversineKm(metroStart[0], metroStart[1], metroEnd[0], metroEnd[1]);

    const metroTrackKm = Number(Math.max(1.2, metroStraightKm * 1.22).toFixed(1));
    const accessKm = resolvedOrigin.isNonStationPlace
      ? resolvedOrigin.lastMileDistanceKm
      : Number((accessStraightKm * 1.25).toFixed(2));
    const egressKm = resolvedDest.isNonStationPlace
      ? resolvedDest.lastMileDistanceKm
      : Number((egressStraightKm * 1.25).toFixed(2));

    const distKm = Math.max(
      1.2,
      Number((accessKm + metroTrackKm + egressKm).toFixed(1))
    );

    const boardStationName = stationA?.name || primaryLine?.startStation || 'Central Metro Station';
    const alightStationName = stationB?.name || primaryLine?.terminalStation || 'Downtown Interchange';

    const firstMilePlan: EndpointLastMilePlan = {
      legType: 'first-mile',
      placeLabel: resolvedOrigin.resolvedPlaceLabel,
      stationName: boardStationName,
      stationId: stationA?.id || 'origin-station',
      isNonStationPlace: resolvedOrigin.isNonStationPlace,
      distanceKm: resolvedOrigin.lastMileDistanceKm,
      distanceSourceLabel: resolvedOrigin.distanceSourceLabel,
      options: calculateLastMileOptions(resolvedOrigin.lastMileDistanceKm),
    };

    const lastMilePlan: EndpointLastMilePlan = {
      legType: 'last-mile',
      placeLabel: resolvedDest.resolvedPlaceLabel,
      stationName: alightStationName,
      stationId: stationB?.id || 'dest-station',
      isNonStationPlace: resolvedDest.isNonStationPlace,
      distanceKm: resolvedDest.lastMileDistanceKm,
      distanceSourceLabel: resolvedDest.distanceSourceLabel,
      options: calculateLastMileOptions(resolvedDest.lastMileDistanceKm),
    };

    const metroLineName = interchangeInfo
      ? `${interchangeInfo.fromLineName} → ${interchangeInfo.toLineName}`
      : tracedOsmLineName || primaryLine?.name || `${activeCity.name.split(' ')[0]} Metro Line 1`;
    const metroLineCode = interchangeInfo
      ? `${interchangeInfo.fromLineCode}→${interchangeInfo.toLineCode}`
      : tracedOsmLineCode || primaryLine?.lineCode || 'M1';
    const metroLineColor = interchangeInfo
      ? interchangeInfo.fromLineColor
      : tracedOsmLineColor || primaryLine?.colorHex || '#1D4ED8';

    return {
      originPt: actualOrigin,
      metroStart,
      metroEnd,
      destPt: actualDest,
      metroCoords,
      metroLineName,
      metroLineCode,
      metroLineColor,
      isOsmTrackSnapped,
      boardStationName,
      alightStationName,
      accessKm,
      egressKm,
      metroTrackKm,
      distKm,
      needsFirstMileWalk: resolvedOrigin.isNonStationPlace || accessStraightKm > 0.15,
      needsLastMileScooter: resolvedDest.isNonStationPlace && resolvedDest.lastMileDistanceKm > 0.8,
      interchangeInfo,
      interchangeStation,
      firstMilePlan,
      lastMilePlan,
    };
  }, [
    activeCity,
    cityStations,
    cityLines,
    cityHotels,
    osmMetro.lines,
    originText,
    destText,
    selectedOriginStationId,
    selectedDestStationId,
    originCoordsOverride,
    destCoordsOverride,
    originOsmSuggestions,
    destOsmSuggestions,
    userCoords,
  ]);

  // Fetch real ₹0 street-level OSRM turn-by-turn geometry & ETAs for walk, scooter/bike & drive legs
  useEffect(() => {
    let cancelled = false;
    const fetchLeg = async (
      from: [number, number],
      to: [number, number],
      profile: 'driving' | 'cycling' | 'foot'
    ): Promise<FreeOsrmRoute | null> => {
      try {
        const res = await fetch(
          `/api/free-live/route?fromLat=${from[0].toFixed(5)}&fromLng=${from[1].toFixed(
            5
          )}&toLat=${to[0].toFixed(5)}&toLng=${to[1].toFixed(5)}&profile=${profile}`
        );
        if (!res.ok) return null;
        return (await res.json()) as FreeOsrmRoute;
      } catch {
        return null;
      }
    };

    const loadAllOsrm = async () => {
      setOsrmLoading(true);
      const [walkAccess, scooterLastMile, directDrive, directBike] = await Promise.all([
        fetchLeg(routeGeometry.originPt, routeGeometry.metroStart, 'foot'),
        fetchLeg(routeGeometry.metroEnd, routeGeometry.destPt, 'cycling'),
        fetchLeg(routeGeometry.originPt, routeGeometry.destPt, 'driving'),
        fetchLeg(routeGeometry.originPt, routeGeometry.destPt, 'cycling'),
      ]);
      if (!cancelled) {
        setOsrmBundle({ walkAccess, scooterLastMile, directDrive, directBike });
        setOsrmLoading(false);
      }
    };

    loadAllOsrm();
    return () => {
      cancelled = true;
    };
  }, [
    routeGeometry.originPt[0],
    routeGeometry.originPt[1],
    routeGeometry.metroStart[0],
    routeGeometry.metroStart[1],
    routeGeometry.metroEnd[0],
    routeGeometry.metroEnd[1],
    routeGeometry.destPt[0],
    routeGeometry.destPt[1],
  ]);

  // Build deterministic multi-modal itineraries anchored strictly to route geometry (OSRM used for polyline shape only)
  const routes: RouteOption[] = useMemo(() => {
    const start = nowTick;
    const effectiveDistKm = routeGeometry.distKm;

    // Deterministic distance-based fare lookup from official city slabs
    const slabIdx =
      routeGeometry.metroTrackKm <= 2
        ? 0
        : routeGeometry.metroTrackKm <= 5
        ? 1
        : routeGeometry.metroTrackKm <= 12
        ? 2
        : 3;
    const slabList = primaryTicket?.fareSlabs ?? [];
    const chosenSlab = slabList[Math.min(slabIdx, Math.max(0, slabList.length - 1))];
    const baseMetroFare = chosenSlab?.standardInr ?? primaryTicket?.minFareInr ?? 20;
    const busFare = Math.max(10, Math.round((baseMetroFare * 0.5) / 5) * 5);
    const directCabOption = calculateLastMileOptions(effectiveDistKm)[2];
    const rideshareFare = directCabOption.fareMinInr;

    // Deterministic leg times based strictly on fixed distances & speeds (zero OSRM latency jitter)
    const walkMin1 = routeGeometry.needsFirstMileWalk
      ? Math.max(3, Math.min(25, Math.round(routeGeometry.accessKm * 12)))
      : 2;
    const interchangeWalkAdd = routeGeometry.interchangeInfo ? routeGeometry.interchangeInfo.walkAvgMin : 0;
    const metroMin = Math.max(
      6,
      Math.min(48, Math.round((routeGeometry.metroTrackKm / 32) * 60 + 3 + interchangeWalkAdd))
    );
    const egressMin = routeGeometry.needsLastMileScooter
      ? Math.max(3, Math.min(25, Math.round(routeGeometry.egressKm * 12)))
      : 2;
    const recTotal = walkMin1 + metroMin + egressMin;

    const walkStreetHint = routeGeometry.needsFirstMileWalk
      ? `First mile: ${routeGeometry.accessKm.toFixed(1)} km to ${routeGeometry.boardStationName} (compare Walk / Auto / Cab below).`
      : `Enter ${routeGeometry.boardStationName} concourse and tap NCMC / QR at Gate 2.`;
    const egressStreetHint = routeGeometry.needsLastMileScooter
      ? `Last mile: ${routeGeometry.egressKm.toFixed(1)} km from ${routeGeometry.alightStationName} to ${routeGeometry.lastMilePlan.placeLabel} (compare Walk / Auto / Cab below).`
      : `Exit ${routeGeometry.alightStationName} via concourse escalator to street plaza.`;
    const driveStreetHint = `Direct pickup via arterial corridor (${effectiveDistKm.toFixed(1)} km estimated road distance).`;
    const bikeStreetHint = `Direct cycle corridor along urban avenues (${effectiveDistKm.toFixed(1)} km estimated distance).`;

    const t0 = formatIstClock(start);
    const t1 = formatIstClock(addMinutes(start, walkMin1));
    const t2 = formatIstClock(addMinutes(start, walkMin1 + metroMin));
    const t3 = formatIstClock(addMinutes(start, recTotal));

    const transferCount =
      (routeGeometry.interchangeInfo ? 1 : 0) + (routeGeometry.needsLastMileScooter ? 1 : 0);

    const metroInstruction = routeGeometry.interchangeInfo
      ? `Board ${routeGeometry.interchangeInfo.fromLineName} at ${routeGeometry.boardStationName} → change at ${routeGeometry.interchangeInfo.stationName} (${routeGeometry.interchangeInfo.walkRangeLabel} walk between lines) → ${routeGeometry.interchangeInfo.toLineName} to ${routeGeometry.alightStationName} (${routeGeometry.metroTrackKm} km).`
      : `Board ${routeGeometry.metroLineCode} Platform 1 · ${routeGeometry.metroTrackKm} km ride to ${routeGeometry.alightStationName}.`;

    const recommended: RouteOption = {
      id: 'recommended-hybrid',
      title: `${routeGeometry.metroLineCode} • ${routeGeometry.metroLineName}`,
      subtitle: routeGeometry.interchangeInfo
        ? `Via ${routeGeometry.interchangeInfo.stationName} (${routeGeometry.interchangeInfo.walkRangeLabel} line transfer)`
        : routeGeometry.needsLastMileScooter
        ? 'Metro + First/Last Mile Options'
        : 'Direct Metro Corridor (One-Way)',
      modes: routeGeometry.needsLastMileScooter ? ['all', 'metro', 'scooter'] : ['all', 'metro'],
      isRecommended: true,
      totalMin: recTotal,
      departureWindow: `${t0} – ${t3}`,
      fareInr: baseMetroFare,
      transfers: transferCount,
      ticketLabel: 'Unified NCMC / ONDC Ticket Active',
      telemetryLine: routeGeometry.interchangeInfo
        ? `${routeGeometry.metroTrackKm} km rail · ${routeGeometry.interchangeInfo.walkRangeLabel} walk inside ${routeGeometry.interchangeInfo.stationName}`
        : routeGeometry.needsLastMileScooter
        ? `${routeGeometry.metroTrackKm} km rail · Next train in 3 min · Last-mile options below`
        : `${routeGeometry.metroTrackKm} km direct rail · Next train in 3 min · 0 transfers`,
      co2SavedKg: Number((effectiveDistKm * 0.14).toFixed(1)),
      interchangeNote: routeGeometry.interchangeInfo,
      legs: [
        {
          id: 'leg-walk-access',
          mode: 'walk',
          label: routeGeometry.needsFirstMileWalk ? 'First mile to station' : 'Station entry',
          durationMin: walkMin1,
          startTime: t0,
          endTime: t1,
          fromName: originText,
          toName: `${routeGeometry.boardStationName} (Gate 2)`,
          instruction: walkStreetHint,
          color: '#64748B',
          dashArray: '2 7',
          weight: 3.5,
          coordinates:
            routeGeometry.needsFirstMileWalk &&
            osrmBundle.walkAccess?.coordinates &&
            osrmBundle.walkAccess.coordinates.length >= 2
              ? osrmBundle.walkAccess.coordinates
              : [routeGeometry.originPt, routeGeometry.metroStart],
        },
        {
          id: 'leg-metro-main',
          mode: 'metro',
          label: routeGeometry.metroLineName,
          code: routeGeometry.metroLineCode,
          durationMin: metroMin,
          startTime: t1,
          endTime: t2,
          fromName: routeGeometry.boardStationName,
          toName: routeGeometry.alightStationName,
          instruction: metroInstruction,
          color: routeGeometry.metroLineColor,
          weight: 5.5,
          coordinates: routeGeometry.metroCoords,
        },
        {
          id: 'leg-scooter-lastmile',
          mode: 'walk',
          label: routeGeometry.needsLastMileScooter ? 'Last mile from station' : 'Station exit walk',
          durationMin: egressMin,
          startTime: t2,
          endTime: t3,
          fromName: `${routeGeometry.alightStationName} Exit B`,
          toName: destText,
          instruction: egressStreetHint,
          color: '#64748B',
          dashArray: '2 7',
          weight: 3.5,
          coordinates:
            routeGeometry.needsLastMileScooter &&
            osrmBundle.scooterLastMile?.coordinates &&
            osrmBundle.scooterLastMile.coordinates.length >= 2
              ? osrmBundle.scooterLastMile.coordinates
              : [routeGeometry.metroEnd, routeGeometry.destPt],
        },
      ],
      transferPoints: [
        {
          lat: routeGeometry.metroStart[0],
          lng: routeGeometry.metroStart[1],
          name: `Board ${routeGeometry.metroLineCode} · ${routeGeometry.boardStationName}`,
          color: routeGeometry.metroLineColor,
        },
        ...(routeGeometry.interchangeStation && routeGeometry.interchangeInfo
          ? [
              {
                lat: routeGeometry.interchangeStation.latitude,
                lng: routeGeometry.interchangeStation.longitude,
                name: `Interchange · ${routeGeometry.interchangeInfo.stationName} (${routeGeometry.interchangeInfo.walkRangeLabel} walk)`,
                color: routeGeometry.interchangeInfo.toLineColor,
              },
            ]
          : []),
        {
          lat: routeGeometry.metroEnd[0],
          lng: routeGeometry.metroEnd[1],
          name: routeGeometry.needsLastMileScooter
            ? `Last Mile · ${routeGeometry.alightStationName} → ${routeGeometry.lastMilePlan.placeLabel}`
            : `Alight ${routeGeometry.metroLineCode} · ${routeGeometry.alightStationName}`,
          color: routeGeometry.needsLastMileScooter ? '#14B8A6' : routeGeometry.metroLineColor,
        },
      ],
    };

    const busTotal = Math.max(12, Math.round((effectiveDistKm / 17) * 60 + 8));
    const busOption: RouteOption = {
      id: 'alt-bus-walk',
      title: 'Bus & Walk',
      subtitle: 'AC Electric City Bus + Last-Mile Walk',
      modes: ['all', 'bus'],
      totalMin: busTotal,
      departureWindow: `${formatIstClock(addMinutes(start, 4))} – ${formatIstClock(addMinutes(start, busTotal + 4))}`,
      fareInr: busFare,
      transfers: 0,
      ticketLabel: 'UPI QR / Chalo Pass',
      telemetryLine: 'Bus arrives in 4 min · Low occupancy',
      co2SavedKg: Number((effectiveDistKm * 0.11).toFixed(1)),
      legs: [
        {
          id: 'bus-walk-1',
          mode: 'walk',
          label: 'Walk to bus bay',
          durationMin: 3,
          startTime: t0,
          endTime: formatIstClock(addMinutes(start, 3)),
          fromName: originText,
          toName: `${routeGeometry.boardStationName} Bus Bay`,
          instruction: 'Walk 250m to the dedicated curb bus shelter.',
          color: '#64748B',
          dashArray: '2 7',
          weight: 3.5,
          coordinates: [routeGeometry.originPt, routeGeometry.metroStart],
        },
        {
          id: 'bus-main',
          mode: 'bus',
          label: 'AC Electric Express Bus',
          code: 'E-24',
          durationMin: Math.max(6, busTotal - 6),
          startTime: formatIstClock(addMinutes(start, 3)),
          endTime: formatIstClock(addMinutes(start, busTotal - 3)),
          fromName: `${routeGeometry.boardStationName} Bus Bay`,
          toName: `${routeGeometry.alightStationName} Bus Bay`,
          instruction: 'Stay on Express Route E-24 (tap NCMC or scan onboard UPI QR).',
          color: '#F59E0B',
          weight: 4.5,
          coordinates: interpolatePath(routeGeometry.metroStart, routeGeometry.metroEnd, -0.0045, 0.0035),
        },
        {
          id: 'bus-walk-2',
          mode: 'walk',
          label: 'Walk to destination',
          durationMin: 3,
          startTime: formatIstClock(addMinutes(start, busTotal - 3)),
          endTime: formatIstClock(addMinutes(start, busTotal)),
          fromName: `${routeGeometry.alightStationName} Bus Bay`,
          toName: destText,
          instruction: 'Cross at signalized plaza into destination entrance.',
          color: '#64748B',
          dashArray: '2 7',
          weight: 3.5,
          coordinates: [routeGeometry.metroEnd, routeGeometry.destPt],
        },
      ],
      transferPoints: [
        {
          lat: routeGeometry.metroStart[0],
          lng: routeGeometry.metroStart[1],
          name: 'Board Bus E-24',
          color: '#F59E0B',
        },
      ],
    };

    const bikeTotal = Math.max(10, Math.round((effectiveDistKm / 15) * 60 + 2));
    const bikeOption: RouteOption = {
      id: 'alt-bike-direct',
      title: 'Bike Share (Direct)',
      subtitle: 'Zero-Transfer E-Bike / Cycle Lane',
      modes: ['all', 'scooter'],
      totalMin: bikeTotal,
      departureWindow: `${t0} – ${formatIstClock(addMinutes(start, bikeTotal))}`,
      fareInr: 25,
      transfers: 0,
      ticketLabel: 'Pay-per-minute QR Unlock',
      telemetryLine: '9 e-bikes docked 120m away · Zero emissions',
      co2SavedKg: Number((effectiveDistKm * 0.16).toFixed(1)),
      legs: [
        {
          id: 'bike-direct-leg',
          mode: 'scooter',
          label: 'Direct E-Bike Corridor',
          durationMin: bikeTotal,
          startTime: t0,
          endTime: formatIstClock(addMinutes(start, bikeTotal)),
          fromName: originText,
          toName: destText,
          instruction: bikeStreetHint,
          color: '#14B8A6',
          dashArray: '8 8',
          weight: 4.5,
          coordinates:
            osrmBundle.directBike?.coordinates && osrmBundle.directBike.coordinates.length >= 2
              ? osrmBundle.directBike.coordinates
              : interpolatePath(routeGeometry.originPt, routeGeometry.destPt, 0.004, -0.003),
        },
      ],
      transferPoints: [],
    };

    const rideTotal = Math.max(10, Math.round((effectiveDistKm / 24) * 60 + 5));
    const rideshareOption: RouteOption = {
      id: 'alt-rideshare',
      title: 'Rideshare (Auto / Cab)',
      subtitle: 'Door-to-Door Uber / Ola / Namma Yatri',
      modes: ['all', 'rideshare'],
      totalMin: rideTotal,
      departureWindow: `${formatIstClock(addMinutes(start, 3))} – ${formatIstClock(addMinutes(start, rideTotal + 3))}`,
      fareInr: rideshareFare,
      fareDisplay: `${directCabOption.fareText} · Indicative`,
      transfers: 0,
      ticketLabel: 'Indicative, not a live fare',
      telemetryLine: `Indicative, not a live fare · ${effectiveDistKm.toFixed(1)} km street route`,
      co2SavedKg: 0,
      legs: [
        {
          id: 'ride-direct-leg',
          mode: 'rideshare',
          label: 'Rideshare Auto / Cab',
          durationMin: rideTotal,
          startTime: formatIstClock(addMinutes(start, 3)),
          endTime: formatIstClock(addMinutes(start, rideTotal + 3)),
          fromName: originText,
          toName: destText,
          instruction: driveStreetHint,
          color: '#818CF8',
          weight: 4.5,
          coordinates:
            osrmBundle.directDrive?.coordinates && osrmBundle.directDrive.coordinates.length >= 2
              ? osrmBundle.directDrive.coordinates
              : interpolatePath(routeGeometry.originPt, routeGeometry.destPt, -0.0035, -0.004),
        },
      ],
      transferPoints: [],
    };

    const railTotal = recTotal + 2;
    const railOption: RouteOption = {
      id: 'alt-rail-metro',
      title: 'Commuter Rail & Metro',
      subtitle: 'Suburban EMU / RRTS + Metro Interchange',
      modes: ['all', 'train', 'metro'],
      totalMin: railTotal,
      departureWindow: `${formatIstClock(addMinutes(start, 5))} – ${formatIstClock(addMinutes(start, railTotal + 5))}`,
      fareInr: Math.max(25, baseMetroFare),
      transfers: 1,
      ticketLabel: 'UTS Mobile + NCMC Interchange',
      telemetryLine: 'Fast EMU / RRTS in 5 min · Platform 2',
      co2SavedKg: Number((routeGeometry.distKm * 0.15).toFixed(1)),
      legs: [
        {
          id: 'rail-leg-1',
          mode: 'train',
          label: 'Suburban Rail / RRTS Trunk',
          code: 'EMU',
          durationMin: Math.round(railTotal * 0.55),
          startTime: formatIstClock(addMinutes(start, 5)),
          endTime: formatIstClock(addMinutes(start, 5 + Math.round(railTotal * 0.55))),
          fromName: `${routeGeometry.boardStationName} Rail Junction`,
          toName: routeGeometry.alightStationName,
          instruction: 'Board fast suburban / regional service from Platform 2.',
          color: '#38BDF8',
          weight: 5,
          coordinates: interpolatePath(routeGeometry.originPt, routeGeometry.metroEnd, 0.004, 0.005),
        },
        {
          id: 'rail-leg-2',
          mode: 'walk',
          label: 'Interchange Skywalk',
          durationMin: 6,
          startTime: formatIstClock(addMinutes(start, 5 + Math.round(railTotal * 0.55))),
          endTime: formatIstClock(addMinutes(start, railTotal + 5)),
          fromName: routeGeometry.alightStationName,
          toName: destText,
          instruction: 'Take covered concourse bridge directly to destination block.',
          color: '#F8FAFC',
          dashArray: '2 7',
          weight: 3.5,
          coordinates: [routeGeometry.metroEnd, routeGeometry.destPt],
        },
      ],
      transferPoints: [
        {
          lat: routeGeometry.metroEnd[0],
          lng: routeGeometry.metroEnd[1],
          name: `Rail Interchange · ${routeGeometry.alightStationName}`,
          color: '#38BDF8',
        },
      ],
    };

    const ferryTotal = recTotal + 9;
    const ferryOption: RouteOption = {
      id: 'alt-water-ferry',
      title: 'Water Metro / Ferry + Walk',
      subtitle: 'Electric Harbour / River Jetty Corridor',
      modes: ['all', 'ferry'],
      totalMin: ferryTotal,
      departureWindow: `${formatIstClock(addMinutes(start, 8))} – ${formatIstClock(addMinutes(start, ferryTotal + 8))}`,
      fareInr: 40,
      transfers: 1,
      ticketLabel: 'Kochi 1 / Harbour Ferry QR',
      telemetryLine: 'Electric vessel departs in 8 min · AC cabin',
      co2SavedKg: Number((routeGeometry.distKm * 0.14).toFixed(1)),
      legs: [
        {
          id: 'ferry-leg-1',
          mode: 'ferry',
          label: 'Electric Water Metro / Ferry',
          code: 'W1',
          durationMin: ferryTotal - 6,
          startTime: formatIstClock(addMinutes(start, 8)),
          endTime: formatIstClock(addMinutes(start, ferryTotal + 2)),
          fromName: 'Waterfront Terminal Jetty',
          toName: 'Downtown Ferry Pier',
          instruction: 'Board zero-emission electric ferry at Berth 2.',
          color: '#06B6D4',
          dashArray: '10 6',
          weight: 4.5,
          coordinates: interpolatePath(routeGeometry.originPt, routeGeometry.metroEnd, -0.008, 0.007),
        },
        {
          id: 'ferry-leg-2',
          mode: 'walk',
          label: 'Promenade Walk',
          durationMin: 6,
          startTime: formatIstClock(addMinutes(start, ferryTotal + 2)),
          endTime: formatIstClock(addMinutes(start, ferryTotal + 8)),
          fromName: 'Downtown Ferry Pier',
          toName: destText,
          instruction: 'Walk along the waterfront promenade to destination.',
          color: '#F8FAFC',
          dashArray: '2 7',
          weight: 3.5,
          coordinates: [routeGeometry.metroEnd, routeGeometry.destPt],
        },
      ],
      transferPoints: [
        {
          lat: routeGeometry.metroEnd[0],
          lng: routeGeometry.metroEnd[1],
          name: 'Downtown Ferry Pier',
          color: '#06B6D4',
        },
      ],
    };

    const showFerry = activeCity.id === 'kochi' || activeCity.id === 'mumbai' || activeCity.id === 'kolkata';
    return showFerry
      ? [recommended, busOption, bikeOption, rideshareOption, railOption, ferryOption]
      : [recommended, busOption, bikeOption, rideshareOption, railOption, ferryOption];
  }, [nowTick, primaryTicket, routeGeometry, originText, destText, activeCity.id, osrmBundle]);

  const visibleRoutes = useMemo(() => {
    if (activeFilter === 'all') {
      // Keep the core 5 cards crisp unless Ferry is explicitly filtered or water-transit city
      const hasWater = activeCity.id === 'kochi' || activeCity.id === 'mumbai' || activeCity.id === 'kolkata';
      return hasWater ? routes : routes.filter((r) => r.id !== 'alt-water-ferry');
    }
    return routes.filter((r) => r.modes.includes(activeFilter));
  }, [routes, activeFilter, activeCity.id]);

  const activeRoute = useMemo(() => {
    return (
      visibleRoutes.find((r) => r.id === selectedRouteId) ??
      visibleRoutes[0] ??
      routes[0]
    );
  }, [visibleRoutes, selectedRouteId, routes]);

  const driveCompareMin =
    osrmBundle.directDrive?.durationMin ??
    Math.max(activeRoute.totalMin + 4, Math.round(routeGeometry.distKm * 3.1));
  const displayedDistKm = osrmBundle.directDrive?.distanceKm ?? routeGeometry.distKm;
  const isLiveOsrmActive =
    osrmBundle.directDrive?.source === 'osrm-live' ||
    osrmBundle.walkAccess?.source === 'osrm-live';

  // Build Accurate OpenStreetMap Metro Network Tracks + Active Trip Legs
  const mapPolylines: OpenMapPolyline[] = useMemo(() => {
    const bgLines: OpenMapPolyline[] = [];

    if (trackerLayers.metro) {
      if (osmMetro.lines.length > 0) {
        for (const line of osmMetro.lines) {
          const isHighlighted = highlightedLineId === line.id;
          const isDimmed = Boolean(highlightedLineId && !isHighlighted);
          bgLines.push({
            id: `osm-${line.id}`,
            segments: line.segments,
            color: line.colorHex,
            weight: isHighlighted ? 6 : 3.8,
            dashArray: line.status === 'Under Construction' ? '8 6' : undefined,
            opacity: isDimmed ? 0.28 : isHighlighted ? 0.98 : 0.86,
            layerRole: 'network',
            label: `${line.shortCode} • ${line.name}`,
            sublabel: `${line.operator ? `${line.operator} · ` : ''}${line.status} · OpenStreetMap track geometry`,
            onClick: () => setHighlightedLineId((prev) => (prev === line.id ? null : line.id)),
          });
        }
      } else {
        for (const l of cityLines) {
          bgLines.push({
            id: `bg-${l.id}`,
            coordinates: l.coordinatesPath,
            color: l.colorHex,
            weight: 3.2,
            opacity: 0.45,
            layerRole: 'network',
            label: l.name,
            sublabel: `${l.startStation} → ${l.terminalStation}`,
          });
        }
      }
    }

    const activeLegs: OpenMapPolyline[] = activeRoute.legs.map((leg) => ({
      id: `active-${leg.id}`,
      coordinates: leg.coordinates,
      color: leg.color,
      weight: leg.weight ?? 5,
      dashArray: leg.dashArray,
      opacity: highlightedLineId ? 0.55 : 0.98,
      layerRole: 'route',
      label: leg.code ? `${leg.code} • ${leg.label}` : leg.label,
      sublabel: `${leg.durationMin} min · ${leg.startTime} – ${leg.endTime}`,
    }));

    return [...bgLines, ...activeLegs];
  }, [trackerLayers.metro, osmMetro.lines, highlightedLineId, cityLines, activeRoute]);

  const mapMarkers: OpenMapMarker[] = useMemo(() => {
    const markers: OpenMapMarker[] = [
      {
        id: 'route-origin',
        lat: routeGeometry.originPt[0],
        lng: routeGeometry.originPt[1],
        title: originText,
        subtitle: `Origin · Depart ${activeRoute.legs[0]?.startTime || ''}`,
        color: '#38BDF8',
        kind: 'origin',
      },
      {
        id: 'route-dest',
        lat: routeGeometry.destPt[0],
        lng: routeGeometry.destPt[1],
        title: destText,
        subtitle: `Destination · Arrive ${activeRoute.legs[activeRoute.legs.length - 1]?.endTime || ''}`,
        color: '#A855F7',
        kind: 'destination',
      },
    ];

    for (const tp of activeRoute.transferPoints) {
      markers.push({
        id: `tp-${tp.name}`,
        lat: tp.lat,
        lng: tp.lng,
        title: tp.name,
        subtitle: 'Transfer Node · Step-free concourse',
        color: tp.color,
        kind: 'transfer',
      });
    }

    // Live backend Metro & Bus telemetry markers
    for (const v of liveVehicles) {
      if (v.mode === 'metro' && !trackerLayers.metro) continue;
      if (v.mode === 'bus' && !trackerLayers.bus) continue;
      markers.push({
        id: `live-${v.id}`,
        lat: v.lat,
        lng: v.lng,
        title: `${v.routeLabel} (${v.headsign})`,
        subtitle: `${v.statusText} · Crowd: ${v.occupancy} · ${v.speedKmh} km/h`,
        color: v.mode === 'metro' ? '#A855F7' : '#F59E0B',
        kind: v.mode === 'metro' ? 'live-metro' : 'live-bus',
        badgeText: v.mode === 'metro' ? 'M' : 'B',
      });
    }

    // Station-exit Micromobility / Scooter docks when Micromobility layer is enabled
    if (trackerLayers.micromobility) {
      markers.push(
        {
          id: 'micro-exit-1',
          lat: routeGeometry.metroEnd[0] + 0.0018,
          lng: routeGeometry.metroEnd[1] - 0.0014,
          title: `${routeGeometry.alightStationName} Exit B Scooter Hub`,
          subtitle: '14 charged e-scooters available · ₹15 unlock + ride',
          color: '#14B8A6',
          kind: 'live-scooter',
          badgeText: 'S',
        },
        {
          id: 'micro-exit-2',
          lat: routeGeometry.metroStart[0] - 0.0016,
          lng: routeGeometry.metroStart[1] + 0.0021,
          title: `${routeGeometry.boardStationName} Bike Dock`,
          subtitle: '9 e-bikes docked · QR instant unlock',
          color: '#14B8A6',
          kind: 'live-scooter',
          badgeText: 'S',
        }
      );
    }

    return markers;
  }, [routeGeometry, originText, destText, activeRoute, liveVehicles, trackerLayers]);

  const fitBoundsPoints = useMemo<[number, number][]>(() => {
    const pts: [number, number][] = [routeGeometry.originPt, routeGeometry.destPt];
    for (const leg of activeRoute.legs) {
      for (const c of leg.coordinates) pts.push(c);
    }
    return pts;
  }, [routeGeometry, activeRoute]);

  const handleSwapEndpoints = () => {
    setOriginText(destText);
    setDestText(originText);
    setSelectedOriginStationId(selectedDestStationId);
    setSelectedDestStationId(selectedOriginStationId);
    setOriginCoordsOverride(destCoordsOverride);
    setDestCoordsOverride(originCoordsOverride);
  };

  const handleStartNavigation = () => {
    setNavActive(true);
    setSentToast(true);
    const summary = `TransitGo Route (${activeCity.name}): ${originText} → ${destText} | ${activeRoute.title} | ${activeRoute.totalMin} min (${activeRoute.departureWindow}) | ₹${activeRoute.fareInr}`;
    navigator.clipboard?.writeText(summary).catch(() => {});
    window.setTimeout(() => setSentToast(false), 3200);
  };

  const osrmDirectionsUrl = `https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=${routeGeometry.originPt[0].toFixed(5)}%2C${routeGeometry.originPt[1].toFixed(5)}%3B${routeGeometry.destPt[0].toFixed(5)}%2C${routeGeometry.destPt[1].toFixed(5)}`;

  const recommendedCard = visibleRoutes.find((r) => r.isRecommended) ?? visibleRoutes[0];
  const alternativeCards = visibleRoutes.filter((r) => r.id !== recommendedCard?.id);

  return (
    <div className="flex flex-col lg:flex-row w-full lg:h-screen lg:overflow-hidden bg-[#F8F7F4] text-[#141821]">
      {/* CENTER-LEFT: High-Density Trip Planning Panel */}
      <section
        aria-label="Trip planning panel"
        className="w-full lg:w-[420px] xl:w-[448px] shrink-0 bg-[#F8F7F4] border-b lg:border-b-0 lg:border-r border-[#E2E0DA] lg:h-screen lg:overflow-y-auto dark-scroll p-4 sm:p-5 space-y-4"
      >
        {/* Origin & Destination Block ("Where to?") */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-serif font-semibold tracking-tight text-[#141821]">
                Where to?
              </h1>
              <p className="text-xs text-[#525866]">
                {activeCity.name} · Live IST Multi-Modal Planner
              </p>
            </div>
            <button
              type="button"
              onClick={onRequestLocate}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white hover:bg-[#EFF6FF] border border-[#E2E0DA] hover:border-[#BFDBFE] text-xs font-semibold text-[#1D4ED8] transition-colors whitespace-nowrap"
            >
              <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
              <span>GPS</span>
            </button>
          </div>

          <div className="relative bg-white border border-[#E2E0DA] rounded-lg p-2.5 space-y-2 shadow-xs">
            {/* Origin Input */}
            <div className="relative flex items-center gap-2.5 pr-10">
              <span className="w-2.5 h-2.5 rounded-full bg-[#1D4ED8] ring-4 ring-[#1D4ED8]/15 shrink-0 ml-1" />
              <input
                type="text"
                value={originText}
                onFocus={() => {
                  setShowOriginMenu(true);
                  setShowDestMenu(false);
                }}
                onChange={(e) => {
                  setOriginText(e.target.value);
                  setOriginCoordsOverride(null);
                  setShowOriginMenu(true);
                }}
                placeholder="Type any Indian landmark, street, or metro station..."
                aria-label="Origin location"
                className="w-full min-h-[38px] bg-[#F8F7F4] border border-[#E2E0DA] focus:border-[#1D4ED8] focus:bg-white rounded-md px-3 text-xs font-medium text-[#141821] placeholder:text-[#6B7280] focus:outline-none"
              />
              {showOriginMenu && (
                <div className="absolute left-5 right-10 top-full mt-1 z-30 bg-white border border-[#E2E0DA] rounded-lg shadow-lg overflow-hidden max-h-[260px] overflow-y-auto dark-scroll divide-y divide-[#E2E0DA]/70">
                  <button
                    type="button"
                    onClick={() => {
                      setOriginText('Current GPS Location');
                      setSelectedOriginStationId('gps');
                      setOriginCoordsOverride(null);
                      setShowOriginMenu(false);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-[#1D4ED8] hover:bg-[#EFF6FF]"
                  >
                    Current GPS Location
                  </button>
                  {originSearching && (
                    <div className="px-3 py-2 text-[11px] font-mono text-[#525866]">
                      Searching OpenStreetMap India...
                    </div>
                  )}
                  {originOsmSuggestions.map((place) => (
                    <button
                      key={place.id}
                      type="button"
                      onClick={() => {
                        setOriginText(place.name);
                        setOriginCoordsOverride([place.lat, place.lng]);
                        setShowOriginMenu(false);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[#F8F7F4]"
                    >
                      <div className="text-xs font-semibold text-[#141821] truncate">{place.name}</div>
                      <div className="text-[10px] text-[#0F766E] truncate">
                        {place.subtitle} · OSM Live
                      </div>
                    </button>
                  ))}
                  {findKnownPlacesForCity(activeCity.id, originText).map((place) => (
                    <button
                      key={place.id}
                      type="button"
                      onClick={() => {
                        setOriginText(place.name);
                        setSelectedOriginStationId('landmark');
                        setOriginCoordsOverride([place.latitude, place.longitude]);
                        setShowOriginMenu(false);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[#F8F7F4]"
                    >
                      <div className="text-xs font-semibold text-[#141821] truncate">{place.name}</div>
                      <div className="text-[10px] text-[#0F766E] truncate">
                        {place.category} · Nearest station with first-mile options
                      </div>
                    </button>
                  ))}
                  {cityStations
                    .filter((st) => {
                      const q = originText.trim().toLowerCase();
                      return !q || st.name.toLowerCase().includes(q) || cityStations.length <= 8;
                    })
                    .slice(0, 8)
                    .map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setOriginText(st.name);
                          setSelectedOriginStationId(st.id);
                          setOriginCoordsOverride([st.latitude, st.longitude]);
                          setShowOriginMenu(false);
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-[#141821] hover:bg-[#F8F7F4] truncate"
                      >
                        {st.name}
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Destination Input */}
            <div className="relative flex items-center gap-2.5 pr-10">
              <span className="w-2.5 h-2.5 rounded-full bg-[#7E22CE] ring-4 ring-[#7E22CE]/15 shrink-0 ml-1" />
              <input
                type="text"
                value={destText}
                onFocus={() => {
                  setShowDestMenu(true);
                  setShowOriginMenu(false);
                }}
                onChange={(e) => {
                  setDestText(e.target.value);
                  setDestCoordsOverride(null);
                  setShowDestMenu(true);
                }}
                placeholder="Type any Indian landmark, airport, office, or station..."
                aria-label="Destination location"
                className="w-full min-h-[38px] bg-[#F8F7F4] border border-[#E2E0DA] focus:border-[#7E22CE] focus:bg-white rounded-md px-3 text-xs font-medium text-[#141821] placeholder:text-[#6B7280] focus:outline-none"
              />
              {showDestMenu && (
                <div className="absolute left-5 right-10 top-full mt-1 z-30 bg-white border border-[#E2E0DA] rounded-lg shadow-lg overflow-hidden max-h-[260px] overflow-y-auto dark-scroll divide-y divide-[#E2E0DA]/70">
                  {destSearching && (
                    <div className="px-3 py-2 text-[11px] font-mono text-[#525866]">
                      Searching OpenStreetMap India...
                    </div>
                  )}
                  {destOsmSuggestions.map((place) => (
                    <button
                      key={place.id}
                      type="button"
                      onClick={() => {
                        setDestText(place.name);
                        setDestCoordsOverride([place.lat, place.lng]);
                        setShowDestMenu(false);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[#F8F7F4]"
                    >
                      <div className="text-xs font-semibold text-[#141821] truncate">{place.name}</div>
                      <div className="text-[10px] text-[#0F766E] truncate">
                        {place.subtitle} · OSM Live
                      </div>
                    </button>
                  ))}
                  {findKnownPlacesForCity(activeCity.id, destText).map((place) => (
                    <button
                      key={place.id}
                      type="button"
                      onClick={() => {
                        setDestText(place.name);
                        setSelectedDestStationId('landmark');
                        setDestCoordsOverride([place.latitude, place.longitude]);
                        setShowDestMenu(false);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[#F8F7F4]"
                    >
                      <div className="text-xs font-semibold text-[#141821] truncate">{place.name}</div>
                      <div className="text-[10px] text-[#0F766E] truncate">
                        {place.category} · Nearest station with last-mile options
                      </div>
                    </button>
                  ))}
                  {cityStations
                    .filter((st) => {
                      const q = destText.trim().toLowerCase();
                      return !q || st.name.toLowerCase().includes(q) || cityStations.length <= 8;
                    })
                    .slice(0, 8)
                    .map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setDestText(st.name);
                          setSelectedDestStationId(st.id);
                          setDestCoordsOverride([st.latitude, st.longitude]);
                          setShowDestMenu(false);
                        }}
                        className="w-full px-3 py-2 text-left text-xs text-[#141821] hover:bg-[#F8F7F4] truncate"
                      >
                        {st.name}
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Swap Button */}
            <button
              type="button"
              onClick={handleSwapEndpoints}
              aria-label="Swap origin and destination"
              title="Swap origin and destination"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#F8F7F4] hover:bg-[#EFF6FF] border border-[#E2E0DA] hover:border-[#1D4ED8] text-[#525866] hover:text-[#1D4ED8] flex items-center justify-center transition-colors"
            >
              <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Comparative Drive vs Transit Summary */}
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-[#525866] px-0.5 tabular-nums">
            <span>
              <span className="text-[#141821] font-medium">{driveCompareMin} min drive</span>
              <span className="mx-1.5 text-[#9CA3AF]">/</span>
              <span className="text-[#0F766E] font-semibold">{activeRoute.totalMin} min transit</span>
            </span>
            <span className="font-mono text-[11px] text-[#525866]">
              {displayedDistKm} km · {osrmLoading ? 'Routing streets...' : isLiveOsrmActive ? 'OSRM Live Streets' : `Save ${activeRoute.co2SavedKg} kg CO₂`}
            </span>
          </div>
        </div>

        {/* Multi-Modal Filter Bar */}
        <div
          role="tablist"
          aria-label="Filter by transport mode"
          className="flex items-center gap-1.5 overflow-x-auto dark-scroll pb-1"
        >
          {MODAL_FILTERS.map((f) => {
            const Icon = f.icon;
            const selected = activeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveFilter(f.id)}
                className={`min-h-[36px] px-2.5 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  selected
                    ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white font-semibold'
                    : 'bg-white border-[#E2E0DA] text-[#525866] hover:text-[#141821] hover:border-[#141821]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{f.label}</span>
              </button>
            );
          })}
        </div>

        {/* Recommended Route Card */}
        {recommendedCard && (
          <div
            onClick={() => setSelectedRouteId(recommendedCard.id)}
            className={`rounded-lg p-4 space-y-3.5 border transition-colors cursor-pointer bg-white ${
              activeRoute.id === recommendedCard.id
                ? 'border-[#1D4ED8] ring-1 ring-[#1D4ED8]/20'
                : 'border-[#E2E0DA] hover:border-[#141821]'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[#1D4ED8] font-medium">
                  Recommended · Fastest Multi-Modal
                </div>
                <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                  <span className="text-2xl font-serif font-semibold text-[#141821]">
                    {recommendedCard.totalMin} min
                  </span>
                  <span className="text-xs font-mono text-[#525866]">
                    · {recommendedCard.departureWindow}
                  </span>
                </div>
              </div>
              <div className="text-right tabular-nums">
                <div className="text-lg font-mono font-semibold text-[#141821]">
                  ₹{recommendedCard.fareInr}
                </div>
                <div className="text-[11px] font-medium text-[#0F766E]">
                  {recommendedCard.transfers === 0
                    ? 'Direct'
                    : `${recommendedCard.transfers} Transfer`}
                </div>
              </div>
            </div>

            {/* Multi-Leg Visual Breakdown */}
            <div className="flex flex-wrap items-center gap-y-1.5 gap-x-1.5 text-xs text-[#141821] pt-1">
              {recommendedCard.legs.map((leg, idx) => (
                <React.Fragment key={leg.id}>
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    {leg.mode === 'metro' && (
                      <TrainFront className="w-3.5 h-3.5 text-[#7E22CE] shrink-0" aria-hidden="true" />
                    )}
                    {leg.mode === 'scooter' && (
                      <Bike className="w-3.5 h-3.5 text-[#0F766E] shrink-0" aria-hidden="true" />
                    )}
                    {leg.mode === 'walk' && (
                      <Footprints className="w-3.5 h-3.5 text-[#525866] shrink-0" aria-hidden="true" />
                    )}
                    {leg.mode === 'bus' && (
                      <Bus className="w-3.5 h-3.5 text-[#B45309] shrink-0" aria-hidden="true" />
                    )}
                    {leg.mode === 'train' && (
                      <Train className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                    )}
                    {leg.mode === 'rideshare' && (
                      <Car className="w-3.5 h-3.5 text-[#4338CA] shrink-0" aria-hidden="true" />
                    )}
                    {leg.mode === 'ferry' && (
                      <Ship className="w-3.5 h-3.5 text-[#0284C7] shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {leg.code ? `${leg.code} ` : ''}
                      {leg.mode === 'metro'
                        ? 'Metro'
                        : leg.mode === 'scooter'
                        ? 'Shared Scooter'
                        : leg.mode === 'walk'
                        ? 'Walk'
                        : leg.label}{' '}
                      <span className="text-[#525866] font-mono tabular-nums">({leg.durationMin}m)</span>
                    </span>
                  </span>
                  {idx < recommendedCard.legs.length - 1 && (
                    <span className="text-[#9CA3AF] mx-0.5" aria-hidden="true">
                      →
                    </span>
                  )}
                </React.Fragment>
              ))}
            </div>

            {/* Inline Interchange Platform Walk Time (part of route, not a separate leg) */}
            {recommendedCard.interchangeNote && (
              <div className="px-2.5 py-2 rounded-md bg-[#F8F7F4] border border-[#E2E0DA] flex items-start gap-2 text-[11px] text-[#141821]">
                <Footprints className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong className="font-semibold">
                    {recommendedCard.interchangeNote.walkRangeLabel} interchange walk
                  </strong>{' '}
                  inside {recommendedCard.interchangeNote.stationName} (
                  {recommendedCard.interchangeNote.fromLineName} ↔{' '}
                  {recommendedCard.interchangeNote.toLineName})
                </span>
              </div>
            )}

            {/* Fare & Live Availability Telemetry */}
            <div className="pt-2.5 border-t border-[#E2E0DA] space-y-1 text-xs">
              <div className="text-[#141821] font-medium tabular-nums">
                ₹{recommendedCard.fareInr} total · {recommendedCard.transfers} Transfer{recommendedCard.transfers === 1 ? '' : 's'} ·{' '}
                <span className="text-[#0F766E]">{recommendedCard.ticketLabel}</span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#525866]">
                <Zap className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                <span>{recommendedCard.telemetryLine}</span>
              </div>
            </div>

            {/* Primary & Secondary Actions */}
            <div className="pt-1 flex flex-col sm:flex-row items-stretch gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleStartNavigation();
                }}
                className="flex-1 min-h-[40px] px-3.5 py-2 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {sentToast ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Route Copied · Guidance Live</span>
                  </>
                ) : (
                  <>
                    <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Start Navigation / Send to Phone</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenBooking(activeCity.id, primaryMetroSystem?.id);
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-md bg-[#F8F7F4] hover:bg-white border border-[#E2E0DA] hover:border-[#141821] text-[#141821] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Ticket className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                <span>Buy / View Pass</span>
              </button>
            </div>

            {navActive && (
              <div className="p-2.5 rounded-md bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-between gap-2 text-[11px] text-[#1E3A8A]">
                <span className="inline-flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Live step-by-step guidance active on OpenStreetMap.</span>
                </span>
                <a
                  href={osrmDirectionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
                >
                  Open OSRM ↗
                </a>
              </div>
            )}
          </div>
        )}

        {/* First Mile / Last Mile Connectivity Options (Walk · Auto-rickshaw · Cab) */}
        <FirstLastMilePanel
          firstMile={routeGeometry.firstMilePlan}
          lastMile={routeGeometry.lastMilePlan}
        />

        {/* Alternative Routes & Services List */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between text-xs">
            <h2 className="font-semibold text-[#141821]">Alternative Routes &amp; Services</h2>
            <span className="text-[11px] font-mono text-[#525866] tabular-nums">
              {alternativeCards.length} options
            </span>
          </div>

          <div className="space-y-2">
            {alternativeCards.map((route) => {
              const isSelected = activeRoute.id === route.id;
              return (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => setSelectedRouteId(route.id)}
                  className={`w-full text-left p-3.5 rounded-lg border transition-colors space-y-1.5 bg-white ${
                    isSelected
                      ? 'border-[#1D4ED8] ring-1 ring-[#1D4ED8]/20'
                      : 'border-[#E2E0DA] hover:border-[#141821]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#141821] truncate">
                        {route.title}
                      </div>
                      <div className="text-[11px] text-[#525866] truncate">
                        {route.subtitle}
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-sm font-mono font-semibold text-[#141821]">
                        {route.totalMin} min
                      </div>
                      <div className="text-xs font-mono font-medium text-[#1D4ED8]">
                        {route.fareDisplay ?? `₹${route.fareInr}`}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#525866] pt-1.5 border-t border-[#E2E0DA]/80">
                    <span className="truncate">{route.telemetryLine}</span>
                    <span className="shrink-0 text-[#525866]">{route.departureWindow}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* RIGHT: Full-Height OpenStreetMap Canvas + Floating Editorial Overlays */}
      <section
        aria-label="Interactive OpenStreetMap transit map"
        className="flex-1 relative min-h-[520px] lg:min-h-0 lg:h-screen bg-[#EAE8E3]"
      >
        <OpenSourceMap
          center={activeCity.coordinates}
          zoom={12}
          polylines={mapPolylines}
          markers={mapMarkers}
          fitBoundsPoints={fitBoundsPoints}
          heightClass="h-[520px] lg:h-full"
          defaultTileStyle="osm-standard"
          darkMode={false}
          showTileSwitcher={false}
          externalRailOverlay={trackerLayers.traffic}
        />

        {/* TOP-RIGHT OVERLAYS: System Status Alert + Collapsible Live Vehicle Tracker */}
        <div className="absolute top-3.5 right-3.5 z-[35] flex flex-col items-end gap-2.5 max-w-[calc(100%-56px)] sm:max-w-[310px]">
          {/* System Status Strip */}
          <button
            type="button"
            onClick={onOpenDisruptions}
            className="w-full px-3.5 py-2 rounded-lg bg-white/95 hover:bg-white backdrop-blur-md border border-[#E2E0DA] shadow-md flex items-center gap-2.5 text-left transition-colors"
          >
            <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold text-[#141821] truncate">
                {cityAlert && (cityAlert.affectedCorridor || cityAlert.corridor)
                  ? 'System Status · Normal / 1 minor advisory'
                  : 'System Status · Normal Operations'}
              </div>
              <div className="text-[10px] text-[#525866] truncate">
                {(() => {
                  const corridorLabel = cityAlert?.affectedCorridor || cityAlert?.corridor || '';
                  const detailLabel =
                    cityAlert?.statusWindow || cityAlert?.headline || cityAlert?.summary || '';
                  if (corridorLabel && detailLabel) return `${corridorLabel} — ${detailLabel}`;
                  if (corridorLabel) return corridorLabel;
                  if (detailLabel) return detailLabel;
                  return 'All trunk metro corridors operating on schedule';
                })()}
              </div>
            </div>
          </button>

          {/* Collapsible Multi-Modal Live Vehicle Tracker Panel */}
          <div className="w-full bg-white/95 backdrop-blur-md border border-[#E2E0DA] rounded-lg shadow-md overflow-hidden">
            <button
              type="button"
              onClick={() => setTrackerExpanded((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[#141821] hover:bg-[#F8F7F4] transition-colors"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Layers className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  Live Vehicle Tracker{gtfsRtLiveCount > 0 ? ` · OTD GPS (${gtfsRtLiveCount})` : ''}
                </span>
              </span>
              {trackerExpanded ? (
                <ChevronUp className="w-4 h-4 text-[#525866]" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#525866]" aria-hidden="true" />
              )}
            </button>

            {trackerExpanded && (
              <div className="px-3.5 pb-3 pt-1.5 border-t border-[#E2E0DA] grid grid-cols-2 gap-1.5">
                {(
                  [
                    { key: 'metro', label: 'Metro', dot: 'bg-[#7E22CE]' },
                    { key: 'bus', label: 'Bus', dot: 'bg-[#B45309]' },
                    { key: 'micromobility', label: 'Micromobility', dot: 'bg-[#0F766E]' },
                    { key: 'traffic', label: 'Rail / Traffic', dot: 'bg-[#1D4ED8]' },
                  ] as const
                ).map((layer) => {
                  const active = trackerLayers[layer.key];
                  return (
                    <button
                      key={layer.key}
                      type="button"
                      onClick={() =>
                        setTrackerLayers((prev) => ({
                          ...prev,
                          [layer.key]: !prev[layer.key],
                        }))
                      }
                      className={`min-h-[34px] px-2.5 py-1.5 rounded-md border text-[11px] font-medium flex items-center justify-between gap-1.5 transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#141821] font-semibold'
                          : 'bg-[#F8F7F4] border-[#E2E0DA] text-[#525866] hover:text-[#141821]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <span className={`w-2 h-2 rounded-full ${layer.dot} shrink-0`} />
                        <span className="truncate">{layer.label}</span>
                      </span>
                      <span className="font-mono text-[10px]">
                        {active ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* BOTTOM-LEFT OVERLAY: Official Metro Lines Color Legend (Accurate OSM Tracks) */}
        {trackerLayers.metro && (osmMetro.lines.length > 0 || osmMetro.loading) && (
          <div className="hidden sm:block absolute bottom-11 left-3.5 z-[35] max-w-[300px] bg-white/95 backdrop-blur-md border border-[#E2E0DA] rounded-lg shadow-md overflow-hidden">
            <button
              type="button"
              onClick={() => setLegendExpanded((v) => !v)}
              className="w-full px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#141821] hover:bg-[#F8F7F4] transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <TrainFront className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {activeCity.name.split(' ')[0]} Metro Lines
                  {osmMetro.lines.length > 0 ? ` (${osmMetro.lines.length})` : ''}
                </span>
              </span>
              {legendExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-[#525866] shrink-0" aria-hidden="true" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5 text-[#525866] shrink-0" aria-hidden="true" />
              )}
            </button>

            {legendExpanded && (
              <div className="px-2.5 pb-2.5 pt-1.5 border-t border-[#E2E0DA] max-h-[180px] overflow-y-auto space-y-1">
                {osmMetro.loading && osmMetro.lines.length === 0 ? (
                  <div className="text-[11px] text-[#525866] py-1">
                    Aligning live OpenStreetMap tracks…
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-1">
                      {osmMetro.lines.map((line) => {
                        const isSelected = highlightedLineId === line.id;
                        return (
                          <button
                            key={line.id}
                            type="button"
                            onClick={() =>
                              setHighlightedLineId((prev) => (prev === line.id ? null : line.id))
                            }
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[10px] transition-colors ${
                              isSelected
                                ? 'bg-[#141821] text-white border-[#141821] font-semibold'
                                : 'bg-[#F8F7F4] text-[#141821] border-[#E2E0DA] hover:border-[#141821]'
                            }`}
                            title={line.name}
                          >
                            <span
                              className="w-2.5 h-1.5 rounded-sm shrink-0"
                              style={{ backgroundColor: line.colorHex }}
                            />
                            <span className="truncate max-w-[120px]">
                              {line.name.replace(/\s*\([^)]*\)$/, '')}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {highlightedLineId && (
                      <button
                        type="button"
                        onClick={() => setHighlightedLineId(null)}
                        className="text-[10px] font-medium text-[#1D4ED8] hover:underline pt-0.5"
                      >
                        Reset line highlight
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* BOTTOM-RIGHT OVERLAY: Step-by-Step Vertical Route Itinerary Card */}
        <div className="absolute bottom-3.5 right-3.5 z-[35] w-[calc(100%-28px)] sm:w-[348px] bg-white/95 backdrop-blur-md border border-[#E2E0DA] rounded-lg shadow-lg overflow-hidden">
          <button
            type="button"
            onClick={() => setItineraryExpanded((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 border-b border-[#E2E0DA] hover:bg-[#F8F7F4] transition-colors"
          >
            <div className="text-left min-w-0">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#1D4ED8] font-medium">
                Route Itinerary · {activeRoute.totalMin} min
              </div>
              <div className="text-xs font-semibold text-[#141821] truncate mt-0.5 tabular-nums">
                {activeRoute.departureWindow} · ₹{activeRoute.fareInr}
              </div>
            </div>
            {itineraryExpanded ? (
              <ChevronDown className="w-4 h-4 text-[#525866] shrink-0" aria-hidden="true" />
            ) : (
              <ChevronUp className="w-4 h-4 text-[#525866] shrink-0" aria-hidden="true" />
            )}
          </button>

          {itineraryExpanded && (
            <div className="p-4 space-y-3 max-h-[260px] overflow-y-auto dark-scroll">
              {activeRoute.legs.map((leg) => {
                const spineColor =
                  leg.color.toUpperCase() === '#F8FAFC' || leg.color.toUpperCase() === '#FFFFFF'
                    ? '#475569'
                    : leg.color;
                return (
                  <div key={leg.id} className="flex items-start gap-3">
                    {/* Timestamp Column */}
                    <div className="w-[62px] shrink-0 text-[11px] font-mono text-[#525866] tabular-nums pt-0.5">
                      {leg.startTime}
                    </div>

                    {/* Color-coded Vertical Timeline Spine */}
                    <div className="flex flex-col items-center self-stretch pt-1">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: spineColor }}
                      />
                      <span
                        className="w-0.5 flex-1 my-1 rounded-full opacity-75"
                        style={{ backgroundColor: spineColor }}
                      />
                    </div>

                    {/* Step Details */}
                    <div className="min-w-0 flex-1 pb-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#141821] truncate">
                          {leg.code ? `${leg.code} • ` : ''}
                          {leg.label}
                        </span>
                        <span className="text-[11px] font-mono text-[#525866] tabular-nums shrink-0">
                          {leg.durationMin}m
                        </span>
                      </div>
                      <div className="text-[11px] text-[#141821] mt-0.5 truncate">
                        {leg.fromName} → {leg.toName}
                      </div>
                      <p className="text-[11px] text-[#525866] mt-0.5 leading-snug">
                        {leg.instruction}
                      </p>
                    </div>
                  </div>
                );
              })}

              {/* Final Arrival Row */}
              <div className="flex items-center gap-3 pt-2 border-t border-[#E2E0DA]">
                <div className="w-[62px] shrink-0 text-[11px] font-mono font-semibold text-[#0F766E] tabular-nums">
                  {activeRoute.legs[activeRoute.legs.length - 1]?.endTime}
                </div>
                <Clock className="w-3.5 h-3.5 text-[#0F766E] shrink-0" aria-hidden="true" />
                <div className="text-xs font-semibold text-[#141821] truncate">
                  Arrive at {destText}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
