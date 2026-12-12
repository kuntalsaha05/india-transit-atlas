import { HotelStay, Station, TransitLine } from '../types/transit';
import { haversineKm } from './geoLocation';

export type LastMileModeId = 'walk' | 'auto' | 'cab';

export interface LastMileOption {
  mode: LastMileModeId;
  label: string;
  distanceKm: number;
  durationMin: number;
  isFree: boolean;
  fareText: string;
  fareMinInr: number;
  fareMaxInr: number;
  fareDisclaimer: string;
  isCheapest: boolean;
  isFastest: boolean;
  speedNote: string;
}

export interface EndpointLastMilePlan {
  legType: 'first-mile' | 'last-mile';
  placeLabel: string;
  stationName: string;
  stationId: string;
  isNonStationPlace: boolean;
  distanceKm: number;
  distanceSourceLabel: string;
  options: [LastMileOption, LastMileOption, LastMileOption];
}

export interface InterchangeTransferInfo {
  stationId: string;
  stationName: string;
  fromLineName: string;
  fromLineCode: string;
  fromLineColor: string;
  toLineName: string;
  toLineCode: string;
  toLineColor: string;
  walkRangeLabel: string;
  walkAvgMin: number;
  summaryText: string;
}

export interface KnownLandmarkPlace {
  id: string;
  cityId: string;
  name: string;
  aliases: string[];
  category: string;
  latitude: number;
  longitude: number;
  preferredStationId?: string;
  knownRoadDistanceKm?: number;
}

/**
 * Default indicative rates (applied generically across all 17 cities unless city-specific rates exist in data):
 * - Walk: 5 km/h (12 min/km), Free
 * - Auto-rickshaw: ₹25 base + ₹17/km (Pune metered default), ~20 km/h in city traffic
 * - Cab: ₹70 base + ₹20/km, ~25 km/h in city traffic
 */
export const DEFAULT_LAST_MILE_RATES = {
  walkSpeedKmh: 5,
  autoBaseInr: 25,
  autoPerKmInr: 17,
  autoSpeedKmh: 20,
  cabBaseInr: 70,
  cabPerKmInr: 20,
  cabSpeedKmh: 25,
  defaultStationAreaKm: 0.8,
  defaultUnknownPlaceAreaKm: 1.8,
} as const;

export const INDICATIVE_FARE_LABEL = 'Indicative, not a live fare';

export const KNOWN_CITY_PLACES: KnownLandmarkPlace[] = [
  // Pune
  {
    id: 'place-pune-mit-wpu',
    cityId: 'pune',
    name: 'MIT-WPU (Kothrud)',
    aliases: ['mit-wpu', 'mit wpu', 'mit world peace university', 'mit college kothrud', 'paud road mit'],
    category: 'University Campus',
    latitude: 18.5186,
    longitude: 73.8152,
    preferredStationId: 'st-pune-vanaz',
    knownRoadDistanceKm: 1.5,
  },
  {
    id: 'place-pune-nanded-city',
    cityId: 'pune',
    name: 'Nanded City (Sinhagad Rd)',
    aliases: ['nanded city', 'nanded', 'sinhagad road', 'dhayari'],
    category: 'Neighbourhood',
    latitude: 18.4596,
    longitude: 73.7889,
    preferredStationId: 'st-pune-anand-nagar',
    knownRoadDistanceKm: 6.8,
  },
  {
    id: 'place-pune-kothrud',
    cityId: 'pune',
    name: 'Kothrud Depot / Karve Statue',
    aliases: ['kothrud', 'karve statue', 'paud road'],
    category: 'Neighbourhood',
    latitude: 18.5074,
    longitude: 73.8077,
    preferredStationId: 'st-pune-vanaz',
    knownRoadDistanceKm: 1.2,
  },
  {
    id: 'place-pune-fc-road',
    cityId: 'pune',
    name: 'FC Road (Fergusson College)',
    aliases: ['fc road', 'fergusson college', 'deccan gymkhana', 'jm road'],
    category: 'College / Market',
    latitude: 18.5226,
    longitude: 73.8412,
    preferredStationId: 'st-pune-civil-court',
    knownRoadDistanceKm: 1.9,
  },
  {
    id: 'place-pune-koregaon-park',
    cityId: 'pune',
    name: 'Koregaon Park',
    aliases: ['koregaon park', 'kp pune', 'kalyani nagar'],
    category: 'Neighbourhood',
    latitude: 18.5362,
    longitude: 73.8939,
    preferredStationId: 'st-pune-rail-station',
    knownRoadDistanceKm: 2.6,
  },
  {
    id: 'place-pune-viman-nagar',
    cityId: 'pune',
    name: 'Viman Nagar / Pune Airport',
    aliases: ['viman nagar', 'pune airport', 'lohegaon', 'phoenix marketcity'],
    category: 'Airport / Hub',
    latitude: 18.5679,
    longitude: 73.9143,
    preferredStationId: 'st-pune-ramwadi',
    knownRoadDistanceKm: 2.8,
  },
  // Delhi NCR
  {
    id: 'place-delhi-india-gate',
    cityId: 'delhi',
    name: 'India Gate',
    aliases: ['india gate', 'kartavya path'],
    category: 'Landmark',
    latitude: 28.6129,
    longitude: 77.2295,
    preferredStationId: 'st-delhi-rajiv-chowk',
    knownRoadDistanceKm: 2.4,
  },
  {
    id: 'place-delhi-cp',
    cityId: 'delhi',
    name: 'Connaught Place (Inner Circle)',
    aliases: ['connaught place', 'cp delhi', 'janpath'],
    category: 'Commercial Hub',
    latitude: 28.6315,
    longitude: 77.2167,
    preferredStationId: 'st-delhi-rajiv-chowk',
    knownRoadDistanceKm: 0.4,
  },
  {
    id: 'place-delhi-iit',
    cityId: 'delhi',
    name: 'IIT Delhi Campus',
    aliases: ['iit delhi', 'iitd', 'hauz khas village'],
    category: 'University Campus',
    latitude: 28.5459,
    longitude: 77.1926,
    preferredStationId: 'st-delhi-hauz-khas',
    knownRoadDistanceKm: 1.3,
  },
  {
    id: 'place-delhi-red-fort',
    cityId: 'delhi',
    name: 'Red Fort (Lal Qila)',
    aliases: ['red fort', 'lal qila', 'chandni chowk'],
    category: 'Heritage Landmark',
    latitude: 28.6562,
    longitude: 77.2410,
    preferredStationId: 'st-delhi-kashmere-gate',
    knownRoadDistanceKm: 1.8,
  },
  // Mumbai
  {
    id: 'place-mumbai-gateway',
    cityId: 'mumbai',
    name: 'Gateway of India / Colaba',
    aliases: ['gateway of india', 'colaba', 'taj mahal palace'],
    category: 'Landmark',
    latitude: 18.9220,
    longitude: 72.8347,
    preferredStationId: 'st-mum-csmt',
    knownRoadDistanceKm: 2.6,
  },
  {
    id: 'place-mumbai-bkc',
    cityId: 'mumbai',
    name: 'Bandra Kurla Complex (BKC)',
    aliases: ['bkc', 'bandra kurla complex'],
    category: 'Business District',
    latitude: 19.0653,
    longitude: 72.8686,
    preferredStationId: 'st-mum-dadar',
    knownRoadDistanceKm: 4.5,
  },
  // Bengaluru
  {
    id: 'place-blr-cubbon',
    cityId: 'bengaluru',
    name: 'Cubbon Park / MG Road',
    aliases: ['cubbon park', 'mg road', 'brigade road', 'chinnaswamy'],
    category: 'Central Landmark',
    latitude: 12.9763,
    longitude: 77.5929,
    preferredStationId: 'st-blr-majestic',
    knownRoadDistanceKm: 2.3,
  },
  {
    id: 'place-blr-itpl',
    cityId: 'bengaluru',
    name: 'ITPL Whitefield',
    aliases: ['itpl', 'whitefield tech park', 'phoenix whitefield'],
    category: 'Tech Park',
    latitude: 12.9850,
    longitude: 77.7364,
    preferredStationId: 'st-blr-whitefield',
    knownRoadDistanceKm: 1.6,
  },
];

const INTERCHANGE_WALK_MINUTES: Record<string, { label: string; avgMin: number }> = {
  'st-pune-civil-court': { label: '3–5 min', avgMin: 4 },
  'st-delhi-rajiv-chowk': { label: '4–6 min', avgMin: 5 },
  'st-delhi-kashmere-gate': { label: '4–6 min', avgMin: 5 },
  'st-delhi-hauz-khas': { label: '5–7 min', avgMin: 6 },
  'st-delhi-janakpuri-west': { label: '3–5 min', avgMin: 4 },
  'st-delhi-botanical-garden': { label: '3–5 min', avgMin: 4 },
  'st-kol-esplanade': { label: '4–6 min', avgMin: 5 },
  'st-blr-majestic': { label: '3–5 min', avgMin: 4 },
  'st-chn-central': { label: '4–6 min', avgMin: 5 },
  'st-chn-alandur': { label: '3–5 min', avgMin: 4 },
  'st-hyd-ameerpet': { label: '3–4 min', avgMin: 4 },
  'st-ngp-sitabuldi': { label: '3–4 min', avgMin: 4 },
  'st-ahm-old-high-court': { label: '3–5 min', avgMin: 4 },
};

function sanitizePlaceQuery(raw: string): string {
  return raw.replace(/[<>{}`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 96);
}

function roundToFive(val: number): number {
  return Math.round(val / 5) * 5;
}

/**
 * Computes Walk, Auto-rickshaw, and Cab first/last-mile options for any distance in km.
 * Walking is always exact (5 km/h = 12 min/km) and free.
 * Auto & Cab fares are always indicative ranges labelled "Indicative, not a live fare".
 */
export function calculateLastMileOptions(rawDistanceKm: number): [LastMileOption, LastMileOption, LastMileOption] {
  const distanceKm = Number(Math.max(0.2, Math.min(35, Number.isFinite(rawDistanceKm) ? rawDistanceKm : 0.8)).toFixed(1));

  // 1. Walk: 5 km/h (12 min per km), free
  const walkExactMin = distanceKm * 12;
  const walkMin = Math.max(2, Math.round(walkExactMin));

  // 2. Auto-rickshaw: ₹25 base + ₹17/km, ~20 km/h in city traffic
  const autoExactMin = (distanceKm / DEFAULT_LAST_MILE_RATES.autoSpeedKmh) * 60;
  const autoMin = Math.max(2, Math.round(autoExactMin));
  const rawAutoFare = DEFAULT_LAST_MILE_RATES.autoBaseInr + distanceKm * DEFAULT_LAST_MILE_RATES.autoPerKmInr;
  const autoMinInr = Math.max(DEFAULT_LAST_MILE_RATES.autoBaseInr, roundToFive(rawAutoFare * 0.9));
  const autoMaxInr = Math.max(autoMinInr + 15, roundToFive(rawAutoFare * 1.18));

  // 3. Cab: ₹70 base + ₹20/km, ~25 km/h in city traffic
  const cabExactMin = (distanceKm / DEFAULT_LAST_MILE_RATES.cabSpeedKmh) * 60;
  const cabMin = Math.max(2, Math.round(cabExactMin));
  const rawCabFare = DEFAULT_LAST_MILE_RATES.cabBaseInr + distanceKm * DEFAULT_LAST_MILE_RATES.cabPerKmInr;
  const cabMinInr = Math.max(DEFAULT_LAST_MILE_RATES.cabBaseInr, roundToFive(rawCabFare * 0.9));
  const cabMaxInr = Math.max(cabMinInr + 20, roundToFive(rawCabFare * 1.18));

  // Fastest highlight: on very short distances (<= 0.3 km) walk is fastest (no pickup wait); otherwise Cab (25 km/h) is fastest
  const walkIsFastest = distanceKm <= 0.3 || walkMin < cabMin;
  const cabIsFastest = !walkIsFastest;

  const walkOption: LastMileOption = {
    mode: 'walk',
    label: 'Walk',
    distanceKm,
    durationMin: walkMin,
    isFree: true,
    fareText: 'Free',
    fareMinInr: 0,
    fareMaxInr: 0,
    fareDisclaimer: 'Free · 5 km/h (12 min/km)',
    isCheapest: true,
    isFastest: walkIsFastest,
    speedNote: '5 km/h',
  };

  const autoOption: LastMileOption = {
    mode: 'auto',
    label: 'Auto-rickshaw',
    distanceKm,
    durationMin: autoMin,
    isFree: false,
    fareText: `₹${autoMinInr}–₹${autoMaxInr}`,
    fareMinInr: autoMinInr,
    fareMaxInr: autoMaxInr,
    fareDisclaimer: INDICATIVE_FARE_LABEL,
    isCheapest: false,
    isFastest: false,
    speedNote: '~20 km/h',
  };

  const cabOption: LastMileOption = {
    mode: 'cab',
    label: 'Cab',
    distanceKm,
    durationMin: cabMin,
    isFree: false,
    fareText: `₹${cabMinInr}–₹${cabMaxInr}`,
    fareMinInr: cabMinInr,
    fareMaxInr: cabMaxInr,
    fareDisclaimer: INDICATIVE_FARE_LABEL,
    isCheapest: false,
    isFastest: cabIsFastest,
    speedNote: '~25 km/h',
  };

  return [walkOption, autoOption, cabOption];
}

export interface ResolvedEndpoint {
  station: Station | undefined;
  coords: [number, number];
  isNonStationPlace: boolean;
  resolvedPlaceLabel: string;
  lastMileDistanceKm: number;
  distanceSourceLabel: string;
}

export function findKnownPlacesForCity(cityId: string, query: string): KnownLandmarkPlace[] {
  const q = sanitizePlaceQuery(query).toLowerCase();
  const cityPlaces = KNOWN_CITY_PLACES.filter((p) => p.cityId === cityId);
  if (!q) return cityPlaces.slice(0, 4);
  return cityPlaces.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.aliases.some((alias) => alias.includes(q) || q.includes(alias))
  );
}

function matchStationByText(cityStations: Station[], rawText: string): Station | undefined {
  const cleaned = sanitizePlaceQuery(rawText)
    .toLowerCase()
    .replace(/^work\s*\((.+)\)$/i, '$1')
    .replace(/^home\s*\((.+)\)$/i, '$1')
    .trim();
  if (!cleaned || cleaned.includes('current gps') || cleaned.includes('current location')) {
    return undefined;
  }

  // 1. Exact or strong substring match against station name
  const exact = cityStations.find((s) => s.name.toLowerCase() === cleaned);
  if (exact) return exact;

  const contains = cityStations.find((s) => {
    const sLow = s.name.toLowerCase();
    const sBase = sLow.replace(/\s*\([^)]*\)/g, '').trim();
    return sLow.includes(cleaned) || cleaned.includes(sBase) || (cleaned.length >= 4 && sBase.includes(cleaned));
  });
  return contains;
}

function findNearestStationByCoords(
  cityStations: Station[],
  pt: [number, number],
  excludeStationId?: string
): Station | undefined {
  let best: Station | undefined;
  let bestDist = Infinity;
  for (const s of cityStations) {
    if (excludeStationId && s.id === excludeStationId) continue;
    const d = haversineKm(pt[0], pt[1], s.latitude, s.longitude);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return best ?? cityStations[0];
}

/**
 * Resolves any user-typed origin or destination (station, known landmark/college/neighbourhood,
 * hotel in dataset, live OSM coordinate, or free-typed neighbourhood) to its boarding/alighting station
 * and computes the first-mile / last-mile distance.
 */
export function resolveEndpointPlace(params: {
  cityId: string;
  cityCenter: [number, number];
  rawText: string;
  selectedStationId: string;
  coordsOverride: [number, number] | null;
  topOsmSuggestionCoords?: [number, number] | null;
  userGpsCoords?: [number, number] | null;
  cityStations: Station[];
  cityHotels: HotelStay[];
  excludeStationId?: string;
  fallbackIndex?: number;
}): ResolvedEndpoint {
  const {
    cityId,
    cityCenter,
    rawText,
    selectedStationId,
    coordsOverride,
    topOsmSuggestionCoords,
    userGpsCoords,
    cityStations,
    cityHotels,
    excludeStationId,
    fallbackIndex = 0,
  } = params;

  const cleanedLabel = sanitizePlaceQuery(rawText);
  const cleanedLower = cleanedLabel.toLowerCase();

  // 1. GPS origin
  if (
    !coordsOverride &&
    selectedStationId === 'gps' &&
    userGpsCoords &&
    haversineKm(userGpsCoords[0], userGpsCoords[1], cityCenter[0], cityCenter[1]) < 45
  ) {
    const nearest = findNearestStationByCoords(cityStations, userGpsCoords, excludeStationId);
    const roadKm = nearest
      ? Number(Math.max(0.3, haversineKm(userGpsCoords[0], userGpsCoords[1], nearest.latitude, nearest.longitude) * 1.25).toFixed(1))
      : DEFAULT_LAST_MILE_RATES.defaultStationAreaKm;
    return {
      station: nearest,
      coords: userGpsCoords,
      isNonStationPlace: true,
      resolvedPlaceLabel: 'Current GPS Location',
      lastMileDistanceKm: roadKm,
      distanceSourceLabel: 'GPS distance to nearest station',
    };
  }

  // 2. Known landmark / college / neighbourhood in data (e.g. MIT-WPU, Nanded City, India Gate, IIT Delhi)
  if (cleanedLower.length >= 2) {
    const matchedLandmark = KNOWN_CITY_PLACES.find(
      (p) =>
        p.cityId === cityId &&
        (p.name.toLowerCase() === cleanedLower ||
          p.name.toLowerCase().includes(cleanedLower) ||
          p.aliases.some((a) => cleanedLower.includes(a) || (cleanedLower.length >= 4 && a.includes(cleanedLower))))
    );
    if (matchedLandmark) {
      const preferred =
        matchedLandmark.preferredStationId && matchedLandmark.preferredStationId !== excludeStationId
          ? cityStations.find((s) => s.id === matchedLandmark.preferredStationId)
          : undefined;
      const nearest =
        preferred ??
        findNearestStationByCoords(cityStations, [matchedLandmark.latitude, matchedLandmark.longitude], excludeStationId);

      const usedPreferred = Boolean(preferred && nearest?.id === preferred.id);
      const roadKm =
        usedPreferred && matchedLandmark.knownRoadDistanceKm
          ? matchedLandmark.knownRoadDistanceKm
          : nearest
          ? Number(
              Math.max(
                0.4,
                haversineKm(matchedLandmark.latitude, matchedLandmark.longitude, nearest.latitude, nearest.longitude) * 1.25
              ).toFixed(1)
            )
          : DEFAULT_LAST_MILE_RATES.defaultUnknownPlaceAreaKm;

      return {
        station: nearest,
        coords: [matchedLandmark.latitude, matchedLandmark.longitude],
        isNonStationPlace: true,
        resolvedPlaceLabel: matchedLandmark.name,
        lastMileDistanceKm: roadKm,
        distanceSourceLabel: usedPreferred && matchedLandmark.knownRoadDistanceKm
          ? 'Known station-to-place distance'
          : 'Estimated road distance to nearest station',
      };
    }
  }

  // 3. Match against CITY_HOTELS data (already stores walkMinutes to nearest station!)
  if (cleanedLower.length >= 3) {
    const matchedHotel = cityHotels.find(
      (h) =>
        h.cityId === cityId &&
        (h.name.toLowerCase().includes(cleanedLower) || h.neighborhood.toLowerCase().includes(cleanedLower))
    );
    if (matchedHotel) {
      const nearest = findNearestStationByCoords(cityStations, matchedHotel.coordinates, excludeStationId);
      const kmFromWalk = Number(Math.max(0.3, (matchedHotel.walkMinutes / 12)).toFixed(1));
      return {
        station: nearest,
        coords: matchedHotel.coordinates,
        isNonStationPlace: true,
        resolvedPlaceLabel: matchedHotel.name,
        lastMileDistanceKm: kmFromWalk,
        distanceSourceLabel: 'Station-walk distance from atlas data',
      };
    }
  }

  // 4. Explicit station match by typed text or selected station ID
  const textStation = matchStationByText(cityStations, cleanedLabel);
  if (textStation && textStation.id !== excludeStationId) {
    return {
      station: textStation,
      coords: [textStation.latitude, textStation.longitude],
      isNonStationPlace: false,
      resolvedPlaceLabel: textStation.name,
      lastMileDistanceKm: DEFAULT_LAST_MILE_RATES.defaultStationAreaKm,
      distanceSourceLabel: 'Estimated from station area (~0.8 km)',
    };
  }

  // 5. Explicit OSM / geocoded coordinate override (non-station place chosen from Photon autocomplete)
  if (coordsOverride && Number.isFinite(coordsOverride[0]) && Number.isFinite(coordsOverride[1])) {
    const nearest = findNearestStationByCoords(cityStations, coordsOverride, excludeStationId);
    const straightKm = nearest
      ? haversineKm(coordsOverride[0], coordsOverride[1], nearest.latitude, nearest.longitude)
      : 0;
    const isActuallyStation = straightKm <= 0.15;
    const roadKm = isActuallyStation
      ? DEFAULT_LAST_MILE_RATES.defaultStationAreaKm
      : Number(Math.max(0.3, straightKm * 1.25).toFixed(1));
    return {
      station: nearest,
      coords: coordsOverride,
      isNonStationPlace: !isActuallyStation,
      resolvedPlaceLabel: cleanedLabel || nearest?.name || 'Selected Place',
      lastMileDistanceKm: roadKm,
      distanceSourceLabel: isActuallyStation
        ? 'Estimated from station area (~0.8 km)'
        : 'Road distance from OpenStreetMap coordinates',
    };
  }

  // 6. User typed a free-form non-station place (e.g. a college or neighbourhood) without clicking dropdown yet
  const selectedById = cityStations.find((s) => s.id === selectedStationId && s.id !== excludeStationId);
  const selectedNameMatches =
    selectedById &&
    cleanedLower.length > 0 &&
    (cleanedLower.includes(selectedById.name.toLowerCase().replace(/\s*\([^)]*\)/g, '').trim()) ||
      selectedById.name.toLowerCase().includes(cleanedLower));

  if (cleanedLower.length >= 2 && !selectedNameMatches && !textStation) {
    // If Photon OSM autocomplete already returned a live coordinate for what the user typed, use it!
    if (topOsmSuggestionCoords && Number.isFinite(topOsmSuggestionCoords[0]) && Number.isFinite(topOsmSuggestionCoords[1])) {
      const distFromCity = haversineKm(
        topOsmSuggestionCoords[0],
        topOsmSuggestionCoords[1],
        cityCenter[0],
        cityCenter[1]
      );
      if (distFromCity <= 45) {
        const nearest = findNearestStationByCoords(cityStations, topOsmSuggestionCoords, excludeStationId);
        const roadKm = nearest
          ? Number(
              Math.max(
                0.4,
                haversineKm(topOsmSuggestionCoords[0], topOsmSuggestionCoords[1], nearest.latitude, nearest.longitude) * 1.25
              ).toFixed(1)
            )
          : DEFAULT_LAST_MILE_RATES.defaultUnknownPlaceAreaKm;
        return {
          station: nearest,
          coords: topOsmSuggestionCoords,
          isNonStationPlace: true,
          resolvedPlaceLabel: cleanedLabel,
          lastMileDistanceKm: roadKm,
          distanceSourceLabel: 'Estimated via OpenStreetMap to nearest station',
        };
      }
    }

    // Deterministic offline fallback: suggest nearest available station in cityStations with area estimate
    const fallbackStation =
      selectedById ??
      cityStations.filter((s) => s.id !== excludeStationId)[fallbackIndex % Math.max(1, cityStations.length)] ??
      cityStations[0];
    const stationCoords: [number, number] = fallbackStation
      ? [fallbackStation.latitude, fallbackStation.longitude]
      : cityCenter;
    return {
      station: fallbackStation,
      coords: [stationCoords[0] + 0.011, stationCoords[1] + 0.009],
      isNonStationPlace: true,
      resolvedPlaceLabel: cleanedLabel,
      lastMileDistanceKm: DEFAULT_LAST_MILE_RATES.defaultUnknownPlaceAreaKm,
      distanceSourceLabel: 'Estimated from nearest station area',
    };
  }

  // 7. Default selected station in city
  const finalStation =
    selectedById ??
    cityStations.find((s) => s.id !== excludeStationId) ??
    cityStations[0];
  return {
    station: finalStation,
    coords: finalStation ? [finalStation.latitude, finalStation.longitude] : cityCenter,
    isNonStationPlace: false,
    resolvedPlaceLabel: finalStation?.name || cleanedLabel || 'Metro Station',
    lastMileDistanceKm: DEFAULT_LAST_MILE_RATES.defaultStationAreaKm,
    distanceSourceLabel: 'Estimated from station area (~0.8 km)',
  };
}

/**
 * Resolves whether travelling between stationA and stationB requires a line transfer
 * at an interchange hub, and returns the inline walking time between platforms (e.g.
 * "3–5 min inside District Court (Civil Court)").
 */
export function resolveInterchangeTransfer(
  stationA: Station | undefined,
  stationB: Station | undefined,
  cityStations: Station[],
  cityLines: TransitLine[]
): InterchangeTransferInfo | null {
  if (!stationA || !stationB || stationA.id === stationB.id) return null;

  const linesA = stationA.lineIds ?? [];
  const linesB = stationB.lineIds ?? [];
  if (linesA.length === 0 || linesB.length === 0) return null;

  // Direct ride if both stations share a line
  const sharedLineId = linesA.find((id) => linesB.includes(id));
  if (sharedLineId) return null;

  // Look for an interchange station in the same city connecting a line of A to a line of B
  const hub = cityStations.find((st) => {
    if (st.id === stationA.id || st.id === stationB.id) return false;
    const hasA = st.lineIds.some((id) => linesA.includes(id));
    const hasB = st.lineIds.some((id) => linesB.includes(id));
    return hasA && hasB;
  });

  if (!hub) return null;

  const fromLineId = linesA.find((id) => hub.lineIds.includes(id)) ?? linesA[0];
  const toLineId = linesB.find((id) => hub.lineIds.includes(id)) ?? linesB[0];
  const fromLine = cityLines.find((l) => l.id === fromLineId);
  const toLine = cityLines.find((l) => l.id === toLineId);
  if (!fromLine || !toLine) return null;

  const walkInfo = INTERCHANGE_WALK_MINUTES[hub.id] ?? { label: '3–5 min', avgMin: 4 };
  const cleanFrom = fromLine.name.replace(/\s*\([^)]*\)$/, '');
  const cleanTo = toLine.name.replace(/\s*\([^)]*\)$/, '');

  return {
    stationId: hub.id,
    stationName: hub.name,
    fromLineName: cleanFrom,
    fromLineCode: fromLine.lineCode,
    fromLineColor: fromLine.colorHex,
    toLineName: cleanTo,
    toLineCode: toLine.lineCode,
    toLineColor: toLine.colorHex,
    walkRangeLabel: walkInfo.label,
    walkAvgMin: walkInfo.avgMin,
    summaryText: `Interchange at ${hub.name}: ${walkInfo.label} walk between ${cleanFrom} & ${cleanTo} platforms`,
  };
}
