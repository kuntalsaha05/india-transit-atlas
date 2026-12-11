import {
  INDIAN_RAILWAY_CORRIDORS,
  RAILWAY_CATEGORY_ORDER,
  RAILWAY_ZONES,
  filterIndianRailways,
  resolveCoachComposition,
  resolveTrainStops,
} from '../data/indianRailwaysCatalog';
import type { UnifiedIssuedTicket, UnifiedTicketCategory } from '../types/unifiedGateway';
import {
  OSM_METRO_CITY_BBOXES,
  fetchOsmMetroLinesForCity,
} from './osmMetroLines';

const PHOTON_ENDPOINT = 'https://photon.komoot.io/api';
const OSRM_BASE = 'https://router.project-osrm.org/route/v1';

const INDIA_LAT_MIN = 5.0;
const INDIA_LAT_MAX = 38.0;
const INDIA_LNG_MIN = 67.0;
const INDIA_LNG_MAX = 99.0;

const TICKETS_STORAGE_KEY = 'transitgo_static_tickets_v1';
const AUDITS_STORAGE_KEY = 'transitgo_static_audits_v1';

interface StaticStationAudit {
  id: string;
  stationId: string;
  stationName: string;
  cityId: string;
  elevatorStatus: 'Working' | 'Out of Service' | 'Not Available';
  escalatorStatus: 'Working' | 'Under Maintenance';
  washroomCleanliness: 'Clean' | 'Average' | 'Needs Attention';
  lastMileStand: 'Available' | 'Limited';
  crowdLevel: 'Low' | 'Moderate' | 'High';
  note: string;
  reportedAt: string;
}

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function sanitizeText(raw: unknown, maxLen = 80): string {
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

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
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

function formatIstNow(withSeconds = false): string {
  return new Date().toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
    hour12: false,
  });
}

function formatIstOffsetMinutes(offsetMin: number): string {
  return new Date(Date.now() + offsetMin * 60_000).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function randomInt(min: number, maxExclusive: number): number {
  const span = Math.max(1, maxExclusive - min);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return min + (arr[0] % span);
  }
  return min + Math.floor(Math.random() * span);
}

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteCount; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

function generateNumericPnr(): string {
  const prefix = ['24', '45', '61', '82', '27'][randomInt(0, 5)];
  const suffix = String(randomInt(10000000, 99999999));
  return `${prefix}${suffix}`;
}

function assignCoachAndBerth(coachClass: string): string {
  const upper = coachClass.toUpperCase();
  if (upper.includes('EC') || upper.includes('EXECUTIVE')) {
    return `EC1 / ${randomInt(1, 53)} (WS)`;
  }
  if (upper.includes('CC') || upper.includes('CHAIR') || upper.includes('2S')) {
    return `C${randomInt(2, 11)} / ${randomInt(1, 73)} (WS)`;
  }
  if (upper.includes('1A')) {
    return `H1 / Cabin ${['A', 'B', 'C', 'D'][randomInt(0, 4)]} (LB)`;
  }
  if (upper.includes('2A')) {
    return `A${randomInt(1, 4)} / ${randomInt(1, 47)} (LB)`;
  }
  if (upper.includes('3A') || upper.includes('3E') || upper.includes('GARIB')) {
    return `B${randomInt(1, 7)} / ${randomInt(1, 65)} (SL)`;
  }
  if (upper.includes('SL') || upper.includes('SLEEPER')) {
    return `S${randomInt(1, 9)} / ${randomInt(1, 73)} (LB)`;
  }
  return `STD-2 / ${randomInt(1, 49)}`;
}

function computeRailFareBreakdown(baseUnitFare: number, passengers: number, coachClass: string) {
  const isAc = /AC|CC|EC|1A|2A|3A|3E|EV|FC|RAPID|PREMIUM/i.test(coachClass);
  const reservationPerPax = isAc ? 40 : 20;
  const superfastPerPax = isAc ? 45 : 30;
  const baseFareInr = Math.round(baseUnitFare * passengers);
  const ancillary = (reservationPerPax + superfastPerPax) * passengers;
  const gst = isAc ? Math.round((baseFareInr + ancillary) * 0.05) : 0;
  const taxesAndChargesInr = ancillary + gst;
  return {
    baseFareInr,
    reservationChargeInr: reservationPerPax * passengers,
    superfastChargeInr: superfastPerPax * passengers,
    gstInr: gst,
    taxesAndChargesInr,
    discountInr: 0,
    totalInr: baseFareInr + taxesAndChargesInr,
  };
}

function createStarterTickets(): UnifiedIssuedTicket[] {
  return [
    {
      id: 'TG-MTR-849201',
      orderId: 'BECKN-DMRC-849201',
      category: 'ondc-qr',
      status: 'CONFIRMED',
      providerMode: 'beckn-sandbox',
      cityId: 'delhi',
      systemName: 'Delhi Metro (DMRC) · ONDC QR',
      origin: 'Rajiv Chowk Metro',
      destination: 'Hauz Khas Interchange',
      passengers: 1,
      passengerName: 'Alex',
      fareBreakdown: {
        baseFareInr: 40,
        taxesAndChargesInr: 0,
        discountInr: 4,
        totalInr: 36,
      },
      paymentMethod: 'NCMC / UPI QR',
      qrPayload: 'ONDC:BECKN:DMRC:TG-MTR-849201:36INR',
      qrToken: 'TG-QR-8492',
      qrExpiresAtIst: formatIstOffsetMinutes(120),
      issuedAtIst: formatIstNow(),
      issuedAtIso: new Date().toISOString(),
    },
    {
      id: 'TG-IR-224361',
      orderId: 'IR-API-224361',
      category: 'railways',
      status: 'CONFIRMED',
      providerMode: 'beckn-sandbox',
      cityId: 'delhi',
      systemName: 'Indian Railways · Vande Bharat',
      origin: 'New Delhi (NDLS)',
      destination: 'Varanasi Junction (BSB)',
      passengers: 1,
      passengerName: 'Alex',
      fareBreakdown: {
        baseFareInr: 1750,
        taxesAndChargesInr: 177,
        discountInr: 0,
        totalInr: 1927,
      },
      paymentMethod: 'UPI AutoPay',
      qrPayload: 'IRCTC:PNR:2418905632:22436:C7-44',
      qrToken: 'PNR-2418905632',
      qrExpiresAtIst: '14:00',
      issuedAtIst: formatIstNow(),
      issuedAtIso: new Date().toISOString(),
      pnrNumber: '2418905632',
      trainNumber: '22436',
      trainName: 'New Delhi – Varanasi Vande Bharat Express',
      coachClass: 'AC Chair Car (CC)',
      travelDate: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
      coachBerth: 'C7 / 44 (WS)',
      chartStatus: 'Chart Not Prepared · CNF',
    },
  ];
}

function loadTickets(): UnifiedIssuedTicket[] {
  try {
    const raw = window.localStorage.getItem(TICKETS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as UnifiedIssuedTicket[];
      }
    }
  } catch {
    // Fallback to in-memory seed if storage is unavailable
  }
  const seeded = createStarterTickets();
  saveTickets(seeded);
  return seeded;
}

function saveTickets(tickets: UnifiedIssuedTicket[]) {
  try {
    window.localStorage.setItem(TICKETS_STORAGE_KEY, JSON.stringify(stripUndefined(tickets)));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

function createStarterAudits(): StaticStationAudit[] {
  return [
    {
      id: 'audit-seed-1',
      stationId: 'st-del-rajiv-chowk',
      stationName: 'Rajiv Chowk',
      cityId: 'delhi',
      elevatorStatus: 'Working',
      escalatorStatus: 'Working',
      washroomCleanliness: 'Clean',
      lastMileStand: 'Available',
      crowdLevel: 'High',
      note: 'Gate 6 lift operational; heavy Yellow-to-Blue transfer volume during peak evening hours.',
      reportedAt: new Date(Date.now() - 25 * 60_000).toISOString(),
    },
    {
      id: 'audit-seed-2',
      stationId: 'st-blr-majestic',
      stationName: 'Nadaprabhu Kempegowda Station (Majestic)',
      cityId: 'bengaluru',
      elevatorStatus: 'Working',
      escalatorStatus: 'Working',
      washroomCleanliness: 'Clean',
      lastMileStand: 'Available',
      crowdLevel: 'Moderate',
      note: 'Direct subway link to KSR Bengaluru Railway Station & BMTC bus bay clear and well lit.',
      reportedAt: new Date(Date.now() - 48 * 60_000).toISOString(),
    },
    {
      id: 'audit-seed-3',
      stationId: 'st-mum-dadar',
      stationName: 'Dadar (WR / CR Interchange)',
      cityId: 'mumbai',
      elevatorStatus: 'Working',
      escalatorStatus: 'Under Maintenance',
      washroomCleanliness: 'Average',
      lastMileStand: 'Available',
      crowdLevel: 'High',
      note: 'Central-side north foot-over-bridge escalator closed for servicing; south lift functioning.',
      reportedAt: new Date(Date.now() - 70 * 60_000).toISOString(),
    },
  ];
}

function loadAudits(): StaticStationAudit[] {
  try {
    const raw = window.localStorage.getItem(AUDITS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as StaticStationAudit[];
    }
  } catch {
    // Ignore storage access errors
  }
  const seeded = createStarterAudits();
  saveAudits(seeded);
  return seeded;
}

function saveAudits(audits: StaticStationAudit[]) {
  try {
    window.localStorage.setItem(AUDITS_STORAGE_KEY, JSON.stringify(stripUndefined(audits)));
  } catch {
    // Ignore storage quota errors
  }
}

const KNOWN_NETWORK_ALERTS = [
  {
    id: 'alert-mum-sub-megablock',
    systemId: 'sys-mumbai-suburban',
    cityId: 'mumbai',
    cityName: 'Mumbai (MMR)',
    systemName: 'Mumbai Suburban Railway',
    affectedCorridor: 'Central Main & Harbour Lines (CSMT – Thane / Vashi)',
    severity: 'Ongoing Maintenance',
    statusWindow: 'Scheduled Sunday Engineering Mega Blocks (10:30 – 15:30 IST)',
    summary:
      'Daytime engineering, overhead equipment (OHE), and track-renewal mega blocks divert fast-line suburban services onto slow tracks between Matunga–Mulund and Mankhurd–Nerul.',
    sourceAgency: 'Central Railway / Western Railway Bulletins',
    sourceUrl: 'https://mrvc.indianrailways.gov.in',
    updatedAt: 'Sample · 2026 Ref.',
    coordinates: { lat: 19.0178, lng: 72.8432 },
  },
  {
    id: 'alert-del-p4-interface',
    systemId: 'sys-delhi-metro',
    cityId: 'delhi',
    cityName: 'Delhi (NCR)',
    systemName: 'Delhi Metro & Namo Bharat',
    affectedCorridor: 'Magenta & Pink Line Phase-IV Integration Works',
    severity: 'Ongoing Maintenance',
    statusWindow: 'Planned Night & Off-Peak Signalling Windows',
    summary:
      'Temporary speed restrictions and brief off-peak headway adjustments occur near Janakpuri West and Majlis Park–Maujpur Phase-IV turnout tie-ins during CBTC signalling integration.',
    sourceAgency: 'DMRC Service Advisories',
    sourceUrl: 'https://www.delhimetrorail.com',
    updatedAt: 'Sample · 2026 Ref.',
    coordinates: { lat: 28.6289, lng: 77.0778 },
  },
  {
    id: 'alert-kol-green-partial',
    systemId: 'sys-kolkata-metro',
    cityId: 'kolkata',
    cityName: 'Kolkata',
    systemName: 'Kolkata Metro',
    affectedCorridor: 'Green Line (Esplanade – Sealdah Bowbazar Link) & Tram Routes',
    severity: 'Partial Operation',
    statusWindow: 'Active Corridor Trials / Heritage Tram Diversions',
    summary:
      'Bowbazar crossover safety upgrades and Yellow/Orange Line airport extension commissioning cause periodic off-peak headway variations; select streetcar tram corridors remain suspended.',
    sourceAgency: 'Metro Railway, Kolkata & WBTC',
    sourceUrl: 'https://mtp.indianrailways.gov.in',
    updatedAt: 'Sample · 2026 Ref.',
    coordinates: { lat: 22.5646, lng: 88.3516 },
  },
  {
    id: 'alert-blr-purple-yellow',
    systemId: 'sys-bengaluru-metro',
    cityId: 'bengaluru',
    cityName: 'Bengaluru',
    systemName: 'Namma Metro',
    affectedCorridor: 'RV Road – Electronic City Yellow Line & Pink Line Interface',
    severity: 'Advisory',
    statusWindow: 'Weekend CBTC Headway Optimization & Airport Line Pier Works',
    summary:
      'Outer Ring Road / Silk Board Blue Line viaduct launching restricts arterial bus lanes overnight while Yellow Line (RV Road–Bommasandra) continues rolling-stock headway ramp-up.',
    sourceAgency: 'BMRCL Operations Notices',
    sourceUrl: 'https://english.bmrc.co.in',
    updatedAt: 'Sample · 2026 Ref.',
    coordinates: { lat: 12.9177, lng: 77.6238 },
  },
  {
    id: 'alert-chn-phase2-diversions',
    systemId: 'sys-chennai-metro',
    cityId: 'chennai',
    cityName: 'Chennai',
    systemName: 'Chennai Metro & MRTS',
    affectedCorridor: 'Velachery – St. Thomas Mount MRTS & OMR Phase-II',
    severity: 'Service Disruption',
    statusWindow: 'Ongoing Civil Viaduct & Arterial Traffic Diversions',
    summary:
      'Surface MTC bus route diversions remain active along OMR/Arcot Road Phase-II viaduct zones; Poonamallee–Porur priority test runs operate on intermittent daytime blocks.',
    sourceAgency: 'CMRL & Southern Railway',
    sourceUrl: 'https://chennaimetrorail.org',
    updatedAt: 'Sample · 2026 Ref.',
    coordinates: { lat: 13.0042, lng: 80.2015 },
  },
  {
    id: 'alert-koc-water-tidal',
    systemId: 'sys-kochi-water',
    cityId: 'kochi',
    cityName: 'Kochi',
    systemName: 'Kochi Water Metro',
    affectedCorridor: 'High Court – Vypin – Fort Kochi & Vyttila Backwater Channels',
    severity: 'Advisory',
    statusWindow: 'Tidal & Backwater Channel Speed Advisories',
    summary:
      'Occasional 5–10 minute headway adjustments along Vyttila–Kakkanad and Fort Kochi channels during peak tidal currents and floating water-hyacinth clearance operations.',
    sourceAgency: 'Kochi Water Metro Ltd. (KWML)',
    sourceUrl: 'https://kochimetro.org',
    updatedAt: 'Sample · 2026 Ref.',
    coordinates: { lat: 9.9772, lng: 76.2747 },
  },
  {
    id: 'alert-ir-fog-winter',
    systemId: 'sys-delhi-metro',
    cityId: 'delhi',
    cityName: 'North India Rail Grid',
    systemName: 'Indian Railways (Northern / NCR Zone)',
    affectedCorridor: 'Delhi – Agra – Kanpur – Lucknow – Varanasi Mainline',
    severity: 'Advisory',
    statusWindow: 'Winter Fog Safety Speed Regulation (Nov–Feb)',
    summary:
      'Fog-safety devices deployed on Vande Bharat, Rajdhani, and Shatabdi rakes; overnight express arrivals into New Delhi / Anand Vihar may carry 15–45 min buffer delays.',
    sourceAgency: 'Indian Railways NTES / IRCTC',
    sourceUrl: 'https://enquiry.indianrail.gov.in',
    updatedAt: 'Sample · 2026 Ref.',
    coordinates: { lat: 28.6419, lng: 77.2194 },
  },
];

const LIVE_CORRIDOR_SEEDS = [
  {
    id: 'del-yellow',
    cityId: 'delhi',
    systemId: 'sys-delhi-metro',
    systemName: 'Delhi Metro Yellow Line',
    mode: 'metro' as const,
    routeLabel: 'Yellow Line (Line 2)',
    lineColor: '#EAB308',
    headsignA: 'Millennium City Centre Gurugram',
    headsignB: 'Samaypur Badli',
    headwayMin: 3,
    speedKmh: 38,
    stops: [
      { name: 'Kashmere Gate', lat: 28.6675, lng: 77.2282 },
      { name: 'New Delhi', lat: 28.6419, lng: 77.2194 },
      { name: 'Rajiv Chowk', lat: 28.6328, lng: 77.2197 },
      { name: 'Hauz Khas', lat: 28.5434, lng: 77.2067 },
      { name: 'Millennium City Centre', lat: 28.4595, lng: 77.0724 },
    ],
  },
  {
    id: 'del-blue',
    cityId: 'delhi',
    systemId: 'sys-delhi-metro',
    systemName: 'Delhi Metro Blue Line',
    mode: 'metro' as const,
    routeLabel: 'Blue Line (Line 3)',
    lineColor: '#2563EB',
    headsignA: 'Noida Electronic City',
    headsignB: 'Dwarka Sec-21',
    headwayMin: 4,
    speedKmh: 36,
    stops: [
      { name: 'Dwarka Sec-21', lat: 28.5522, lng: 77.0583 },
      { name: 'Janakpuri West', lat: 28.6295, lng: 77.0777 },
      { name: 'Rajiv Chowk', lat: 28.6328, lng: 77.2197 },
      { name: 'Mandi House', lat: 28.6259, lng: 77.2341 },
      { name: 'Noida Electronic City', lat: 28.6288, lng: 77.3725 },
    ],
  },
  {
    id: 'del-dtc-e44',
    cityId: 'delhi',
    systemId: 'sys-delhi-dtc',
    systemName: 'DTC Electric Route E-44',
    mode: 'bus' as const,
    routeLabel: 'DTC AC Electric Ring Shuttle',
    lineColor: '#0F766E',
    headsignA: 'ISBT Kashmere Gate',
    headsignB: 'AIIMS / Nehru Place',
    headwayMin: 9,
    speedKmh: 22,
    stops: [
      { name: 'Kashmere Gate ISBT', lat: 28.6675, lng: 77.2282 },
      { name: 'ITO Metro', lat: 28.6284, lng: 77.241 },
      { name: 'India Gate', lat: 28.6129, lng: 77.2295 },
      { name: 'AIIMS Ring Road', lat: 28.5672, lng: 77.21 },
    ],
  },
  {
    id: 'mum-aqua3',
    cityId: 'mumbai',
    systemId: 'sys-mumbai-metro',
    systemName: 'Mumbai Metro Aqua Line 3',
    mode: 'metro' as const,
    routeLabel: 'Aqua Line 3',
    lineColor: '#0284C7',
    headsignA: 'Cuffe Parade / CSMT',
    headsignB: 'Aarey JVLR',
    headwayMin: 5,
    speedKmh: 40,
    stops: [
      { name: 'Aarey JVLR', lat: 19.1436, lng: 72.8788 },
      { name: 'CSMIA T2 Airport', lat: 19.0994, lng: 72.8744 },
      { name: 'BKC Metro', lat: 19.0653, lng: 72.8624 },
      { name: 'Dadar Metro', lat: 19.0178, lng: 72.8432 },
      { name: 'CSMT / Cuffe Parade', lat: 18.9398, lng: 72.8355 },
    ],
  },
  {
    id: 'mum-wr-local',
    cityId: 'mumbai',
    systemId: 'sys-mumbai-suburban',
    systemName: 'Mumbai Western Suburban AC/Fast',
    mode: 'rail' as const,
    routeLabel: 'Western Fast EMU',
    lineColor: '#B91C1C',
    headsignA: 'Churchgate',
    headsignB: 'Borivali / Virar',
    headwayMin: 4,
    speedKmh: 46,
    stops: [
      { name: 'Churchgate', lat: 18.9322, lng: 72.8264 },
      { name: 'Dadar Western', lat: 19.0185, lng: 72.8431 },
      { name: 'Bandra', lat: 19.0544, lng: 72.8402 },
      { name: 'Andheri', lat: 19.1197, lng: 72.8464 },
      { name: 'Borivali', lat: 19.2291, lng: 72.8573 },
    ],
  },
  {
    id: 'blr-purple',
    cityId: 'bengaluru',
    systemId: 'sys-bengaluru-metro',
    systemName: 'Namma Metro Purple Line',
    mode: 'metro' as const,
    routeLabel: 'Purple Line',
    lineColor: '#7E22CE',
    headsignA: 'Whitefield (Kadugodi)',
    headsignB: 'Challaghatta',
    headwayMin: 5,
    speedKmh: 38,
    stops: [
      { name: 'Whitefield (Kadugodi)', lat: 12.9958, lng: 77.7575 },
      { name: 'KR Pura', lat: 13.0001, lng: 77.6776 },
      { name: 'MG Road', lat: 12.9756, lng: 77.6066 },
      { name: 'Majestic', lat: 12.9756, lng: 77.5728 },
      { name: 'Kengeri / Challaghatta', lat: 12.9078, lng: 77.4823 },
    ],
  },
  {
    id: 'kol-green',
    cityId: 'kolkata',
    systemId: 'sys-kolkata-metro',
    systemName: 'Kolkata Metro Green Line',
    mode: 'metro' as const,
    routeLabel: 'Green Line Underwater',
    lineColor: '#15803D',
    headsignA: 'Salt Lake Sector V',
    headsignB: 'Howrah Maidan',
    headwayMin: 8,
    speedKmh: 35,
    stops: [
      { name: 'Howrah Maidan', lat: 22.583, lng: 88.3328 },
      { name: 'Howrah Rail', lat: 22.5839, lng: 88.3426 },
      { name: 'Esplanade', lat: 22.5646, lng: 88.3516 },
      { name: 'Sealdah', lat: 22.5673, lng: 88.3705 },
      { name: 'Salt Lake Sector V', lat: 22.5797, lng: 88.4319 },
    ],
  },
  {
    id: 'chn-blue',
    cityId: 'chennai',
    systemId: 'sys-chennai-metro',
    systemName: 'Chennai Metro Blue Line',
    mode: 'metro' as const,
    routeLabel: 'Blue Line (Airport – Wimco Nagar)',
    lineColor: '#1D4ED8',
    headsignA: 'Chennai Int’l Airport',
    headsignB: 'Wimco Nagar',
    headwayMin: 5,
    speedKmh: 37,
    stops: [
      { name: 'Chennai Airport', lat: 12.9809, lng: 80.1636 },
      { name: 'Guindy', lat: 13.0089, lng: 80.2128 },
      { name: 'Thousand Lights', lat: 13.0583, lng: 80.2581 },
      { name: 'Chennai Central', lat: 13.0818, lng: 80.2755 },
    ],
  },
  {
    id: 'hyd-blue',
    cityId: 'hyderabad',
    systemId: 'sys-hyderabad-metro',
    systemName: 'Hyderabad Metro Blue Line',
    mode: 'metro' as const,
    routeLabel: 'Blue Line (Nagole – Raidurg)',
    lineColor: '#2563EB',
    headsignA: 'Raidurg (HITEC)',
    headsignB: 'Nagole',
    headwayMin: 4,
    speedKmh: 36,
    stops: [
      { name: 'Raidurg', lat: 17.4422, lng: 78.3772 },
      { name: 'Ameerpet', lat: 17.4357, lng: 78.4446 },
      { name: 'Secunderabad East', lat: 17.4359, lng: 78.5015 },
      { name: 'Nagole', lat: 17.3908, lng: 78.5587 },
    ],
  },
];

const FEATURED_TRAIN_NUMBERS = [
  '22436',
  '12952',
  '20608',
  '82502',
  '12050',
  '12302',
  '12622',
  '22504',
  '52451',
  'RRTS-01',
];

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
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

async function parseRequestBody(input: RequestInfo | URL, init?: RequestInit): Promise<Record<string, unknown>> {
  try {
    if (init && typeof init.body === 'string' && init.body.trim()) {
      const parsed = JSON.parse(init.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    }
    if (input instanceof Request) {
      const text = await input.clone().text();
      if (text.trim()) {
        const parsed = JSON.parse(text);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
      }
    }
  } catch {
    // Return empty object on malformed JSON
  }
  return {};
}

async function handleStaticApiRequest(
  apiPath: string,
  searchParams: URLSearchParams,
  method: string,
  body: Record<string, unknown>,
  origFetch: typeof window.fetch
): Promise<Response> {
  // 1. ₹0 Free Open Transit Stack
  if (apiPath === '/api/free-live/status' && method === 'GET') {
    return jsonResponse({
      costInr: 0,
      generatedAtIst: formatIstNow(),
      services: [
        {
          id: 'photon-osm',
          name: 'All-India Address & Landmark Search (Photon / OpenStreetMap)',
          active: true,
          requiresKey: false,
          statusLabel: 'Live · ₹0 OpenStreetMap Geocoder (Direct Browser)',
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
          name: 'IST Vehicle Telemetry & Static Pages Runtime',
          active: true,
          requiresKey: false,
          statusLabel: 'Live · ₹0 GitHub Pages Static Telemetry Engine',
        },
      ],
    });
  }

  if (apiPath === '/api/free-live/geocode' && method === 'GET') {
    const q = sanitizeText(searchParams.get('q'), 90);
    if (q.length < 2) {
      return jsonResponse({ error: 'Query q must be at least 2 characters.', results: [] }, 400);
    }
    const latRaw = searchParams.get('lat') !== null ? Number(searchParams.get('lat')) : undefined;
    const lngRaw = searchParams.get('lng') !== null ? Number(searchParams.get('lng')) : undefined;
    const hasBias = latRaw !== undefined && lngRaw !== undefined && isIndiaCoord(latRaw, lngRaw);

    try {
      const url = new URL(PHOTON_ENDPOINT);
      url.searchParams.set('q', q);
      url.searchParams.set('limit', '6');
      url.searchParams.set('lang', 'en');
      url.searchParams.set('bbox', '68.1,6.5,97.4,37.1');
      if (hasBias) {
        url.searchParams.set('lat', latRaw!.toFixed(4));
        url.searchParams.set('lon', lngRaw!.toFixed(4));
      }

      const upstream = await origFetch(url.toString(), { signal: AbortSignal.timeout(5000) });
      if (!upstream.ok) {
        return jsonResponse({ error: `Photon returned HTTP ${upstream.status}`, results: [] }, 502);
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
      const results = [];
      for (const feat of payload.features ?? []) {
        const coords = feat.geometry?.coordinates;
        if (!coords || coords.length < 2) continue;
        const lng = Number(coords[0]);
        const lat = Number(coords[1]);
        if (!isIndiaCoord(lat, lng)) continue;

        const p = feat.properties ?? {};
        const name = sanitizeText(p.name || p.street || p.locality || p.city || q, 80);
        if (!name) continue;

        const city = sanitizeText(p.city || p.district || p.locality || '', 48);
        const state = sanitizeText(p.state || '', 48);
        const subParts = [p.street, p.locality, city, state]
          .map((s) => sanitizeText(s, 48))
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
          osmType: sanitizeText(p.osm_value || '', 24) || undefined,
          source: 'photon-osm',
        });
      }

      return jsonResponse({ source: 'photon-osm', cached: false, results });
    } catch {
      return jsonResponse({ error: 'OpenStreetMap Photon search unavailable.', results: [] }, 503);
    }
  }

  if (apiPath === '/api/free-live/route' && method === 'GET') {
    const fromLat = Number(searchParams.get('fromLat'));
    const fromLng = Number(searchParams.get('fromLng'));
    const toLat = Number(searchParams.get('toLat'));
    const toLng = Number(searchParams.get('toLng'));
    const profileRaw = sanitizeText(searchParams.get('profile'), 16).toLowerCase() || 'driving';
    const allowed = new Set(['driving', 'cycling', 'foot']);
    if (!allowed.has(profileRaw)) {
      return jsonResponse({ error: 'profile must be driving, cycling, or foot.' }, 400);
    }
    if (!isIndiaCoord(fromLat, fromLng) || !isIndiaCoord(toLat, toLng)) {
      return jsonResponse({ error: 'Valid India coordinates are required.' }, 400);
    }
    const profile = profileRaw as 'driving' | 'cycling' | 'foot';

    const fallbackRoute = () => {
      const straightKm = Math.max(0.3, haversineKm(fromLat, fromLng, toLat, toLng) * 1.22);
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

      const upstream = await origFetch(url.toString(), { signal: AbortSignal.timeout(5000) });
      if (!upstream.ok) return jsonResponse(fallbackRoute());

      const data = (await upstream.json()) as {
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
      if (!route || !route.geometry?.coordinates?.length) return jsonResponse(fallbackRoute());

      const rawCoords = route.geometry.coordinates;
      const stride = rawCoords.length > 90 ? Math.ceil(rawCoords.length / 90) : 1;
      const coordinates: [number, number][] = [];
      for (let i = 0; i < rawCoords.length; i += stride) {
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
      const steps = rawSteps.slice(0, 12).map((s) => {
        const roadName = sanitizeText(s.name || '', 60);
        return {
          instruction: formatOsrmStepInstruction(s.maneuver?.type, s.maneuver?.modifier, roadName),
          roadName,
          distanceMeters: Math.round(s.distance ?? 0),
          durationSec: Math.round(s.duration ?? 0),
        };
      });

      const distanceKm = Number(((route.distance ?? 0) / 1000).toFixed(2));
      const baseMin = Math.round((route.duration ?? 0) / 60);
      const realisticMin =
        profile === 'driving'
          ? Math.max(3, Math.round(baseMin * 1.25))
          : profile === 'cycling'
          ? Math.max(2, Math.round((distanceKm / 14.5) * 60))
          : Math.max(1, Math.round((distanceKm / 4.8) * 60));

      return jsonResponse({
        profile,
        source: 'osrm-live',
        distanceKm,
        durationMin: realisticMin,
        coordinates,
        steps,
        cached: false,
      });
    } catch {
      return jsonResponse(fallbackRoute());
    }
  }

  if (apiPath === '/api/free-live/gtfs-rt' && method === 'GET') {
    return jsonResponse({
      generatedAtIst: formatIstNow(true),
      live: false,
      count: 0,
      reason: 'IST timetable telemetry active in static GitHub Pages mode.',
      vehicles: [],
    });
  }

  if (apiPath === '/api/free-live/osm-metro-lines' && method === 'GET') {
    const cityId = sanitizeText(searchParams.get('cityId'), 32).toLowerCase();
    if (!cityId || !Object.prototype.hasOwnProperty.call(OSM_METRO_CITY_BBOXES, cityId)) {
      return jsonResponse(
        {
          error: 'Valid allowlisted Indian metro cityId is required.',
          allowedCities: Object.keys(OSM_METRO_CITY_BBOXES),
        },
        400
      );
    }
    const result = await fetchOsmMetroLinesForCity(cityId, origFetch);
    return jsonResponse(result);
  }

  // 2. Unified In-App Transit & Railways Control API
  if (apiPath === '/api/unified/gateway-status' && method === 'GET') {
    const tickets = loadTickets();
    return jsonResponse({
      generatedAtIst: formatIstNow(),
      activeTicketsCount: tickets.filter((t) => t.status === 'CONFIRMED').length,
      providers: [
        {
          id: 'ondc-mobility',
          name: 'In-App Metro, Bus & Water QR Ticketing',
          mode: 'beckn-sandbox',
          statusLabel: 'Active · ₹0 Built-In Beckn Engine (GitHub Pages Local Vault)',
          capabilities: ['Fare Quote', 'In-App AFC QR Issue', 'Dynamic QR Refresh', 'In-App Cancel'],
          envVarsRequiredForLive: ['Future Milestone: ONDC Production BAP'],
        },
        {
          id: 'indian-railways',
          name: 'Indian Railways Unified Control (103 Trains, PNR & Booking)',
          mode: 'beckn-sandbox',
          statusLabel: 'Active · ₹0 Built-In Rail Schedule & PNR Engine',
          capabilities: ['Seat Availability', 'Itemized GST Fare', 'In-App PNR Status', 'In-App Booking & Cancel'],
          envVarsRequiredForLive: ['Future Milestone: IRCTC B2B PSP'],
        },
        {
          id: 'gtfs-rt',
          name: 'Live IST Vehicle Telemetry & Platform Boards',
          mode: 'beckn-sandbox',
          statusLabel: 'Active · ₹0 IST Timetable & Suburban EMU Engine',
          capabilities: ['Live Vehicle Positions', 'Suburban EMU & RRTS Boards', 'Service Alerts'],
          envVarsRequiredForLive: ['Future Milestone: Regional GTFS-RT Keys'],
        },
        {
          id: 'live-grounding',
          name: 'All-India OpenStreetMap & Curated 2026 Tariff Engine',
          mode: 'beckn-sandbox',
          statusLabel: 'Active · Static GitHub Pages Mode (100% Zero-Key)',
          capabilities: ['103-Train Catalog', 'Live OSM Geocoder', 'OSRM Turn-by-Turn Routing'],
          envVarsRequiredForLive: ['Optional Cloud Run Deployment for Gemini Grounding'],
        },
      ],
    });
  }

  if (apiPath === '/api/unified/ondc/quote' && method === 'POST') {
    const systemName = sanitizeText(body.systemName, 90);
    const cityId = sanitizeText(body.cityId, 32) || 'delhi';
    const baseUnitFare = Number(body.unitFareInr);
    const passengers = Math.floor(Number(body.passengers ?? 1));
    const paymentMode = sanitizeText(body.paymentMode, 24) || 'smartcard';

    if (!systemName || !Number.isFinite(baseUnitFare) || baseUnitFare < 5 || baseUnitFare > 5000) {
      return jsonResponse({ error: 'Valid systemName and unitFareInr (₹5–₹5,000) are required.' }, 400);
    }
    if (!Number.isFinite(passengers) || passengers < 1 || passengers > 6) {
      return jsonResponse({ error: 'Passengers must be between 1 and 6.' }, 400);
    }

    const baseTotal = Math.round(baseUnitFare * passengers);
    const discountInr = paymentMode === 'smartcard' ? Math.round(baseTotal * 0.1) : 0;
    const totalInr = Math.max(5, baseTotal - discountInr);

    return jsonResponse({
      transactionId: `BECKN-TXN-${randomHex(4)}`,
      providerMode: 'beckn-sandbox',
      cityId,
      systemName,
      passengers,
      fareBreakdown: {
        baseFareInr: baseTotal,
        taxesAndChargesInr: 0,
        discountInr,
        totalInr,
      },
      quoteExpiresAtIst: formatIstOffsetMinutes(10),
    });
  }

  if (apiPath === '/api/unified/railways/availability' && method === 'GET') {
    const trainNumber = sanitizeText(searchParams.get('trainNumber'), 12).toUpperCase();
    const travelDate =
      sanitizeText(searchParams.get('date'), 16) ||
      new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

    if (!/^[A-Z0-9-]{2,12}$/.test(trainNumber)) {
      return jsonResponse({ error: 'Invalid train number format.' }, 400);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(travelDate)) {
      return jsonResponse({ error: 'Invalid date format. Use YYYY-MM-DD.' }, 400);
    }

    const train = INDIAN_RAILWAY_CORRIDORS.find((t) => t.trainNumber.toUpperCase() === trainNumber);
    if (!train) {
      return jsonResponse(
        { error: `Train #${trainNumber} was not found in the curated 103-train catalog.` },
        404
      );
    }

    const daySeed = Number(travelDate.replace(/-/g, '')) + train.trainNumber.charCodeAt(0);
    const classes = train.faresInr.map((fare, idx) => {
      const bucket = (daySeed + idx * 11) % 10;
      let availabilityStatus: string;
      let seatsAvailable: number;
      let confirmProbabilityPct: number;

      if (train.trainType === 'Namo Bharat RRTS' || train.trainType === 'Passenger / MEMU') {
        availabilityStatus = 'OPEN UNRESERVED / AFC';
        seatsAvailable = 180;
        confirmProbabilityPct = 100;
      } else if (bucket <= 6) {
        seatsAvailable = 8 + ((daySeed + idx * 17) % 68);
        availabilityStatus = `AVAILABLE-${String(seatsAvailable).padStart(4, '0')}`;
        confirmProbabilityPct = 100;
      } else if (bucket <= 8) {
        const rac = 4 + ((daySeed + idx * 7) % 18);
        seatsAvailable = 0;
        availabilityStatus = `RAC ${rac}`;
        confirmProbabilityPct = 88;
      } else {
        const wl = 3 + ((daySeed + idx * 5) % 14);
        seatsAvailable = 0;
        availabilityStatus = `GNWL ${wl}`;
        confirmProbabilityPct = 71;
      }

      return {
        className: fare.className,
        availabilityStatus,
        seatsAvailable,
        confirmProbabilityPct,
        fareBreakdown: computeRailFareBreakdown(fare.priceInr, 1, fare.className),
      };
    });

    return jsonResponse({
      providerMode: 'beckn-sandbox',
      generatedAtIst: formatIstNow(),
      trainNumber: train.trainNumber,
      trainName: train.trainName,
      fromStation: train.fromStation,
      toStation: train.toStation,
      travelDate,
      classes,
    });
  }

  const pnrMatch = apiPath.match(/^\/api\/unified\/railways\/pnr\/([^/]+)$/);
  if (pnrMatch && method === 'GET') {
    const pnr = sanitizeText(decodeURIComponent(pnrMatch[1]), 12).replace(/\D/g, '');
    if (!/^\d{10}$/.test(pnr)) {
      return jsonResponse({ error: 'PNR must be exactly 10 digits.' }, 400);
    }

    const tickets = loadTickets();
    const localTicket = tickets.find((t) => t.pnrNumber === pnr);
    if (localTicket) {
      const matchedTrain = INDIAN_RAILWAY_CORRIDORS.find(
        (t) => t.trainNumber === localTicket.trainNumber
      );
      const stops = matchedTrain ? resolveTrainStops(matchedTrain) : [];
      return jsonResponse({
        found: true,
        source: 'in-app-booking',
        providerMode: localTicket.providerMode,
        generatedAtIst: formatIstNow(),
        pnrNumber: pnr,
        ticketId: localTicket.id,
        bookingStatus: localTicket.status,
        trainNumber: localTicket.trainNumber,
        trainName: localTicket.trainName,
        origin: localTicket.origin,
        destination: localTicket.destination,
        travelDate: localTicket.travelDate,
        coachClass: localTicket.coachClass,
        passengerName: localTicket.passengerName,
        passengers: localTicket.passengers,
        currentStatus:
          localTicket.status === 'CANCELLED'
            ? 'CAN / MOD (Cancelled via Unified API)'
            : `CNF · ${localTicket.coachBerth || 'Confirmed'}`,
        chartStatus:
          localTicket.status === 'CANCELLED'
            ? 'Ticket Cancelled · Refund Processed'
            : localTicket.chartStatus || 'Chart Not Prepared',
        totalFareInr: localTicket.fareBreakdown.totalInr,
        boardingPlatform: stops[0]?.predictedPlatform || 'PF 1',
      });
    }

    return jsonResponse({
      found: false,
      source: 'unconfigured-external-pnr',
      providerMode: 'beckn-sandbox',
      generatedAtIst: formatIstNow(),
      pnrNumber: pnr,
      message: `PNR ${pnr} is a valid 10-digit Indian Railways PNR not booked inside this browser session. Try sample Vande Bharat PNR 2418905632 or book any train in-app to inspect its live PNR immediately.`,
      sampleBookedPnr: '2418905632',
    });
  }

  if (apiPath === '/api/unified/tickets' && method === 'GET') {
    return jsonResponse({
      generatedAtIst: formatIstNow(),
      tickets: loadTickets(),
    });
  }

  if (apiPath === '/api/unified/tickets/book' && method === 'POST') {
    const categoryRaw = sanitizeText(body.category, 20) as UnifiedTicketCategory;
    const validCategories: UnifiedTicketCategory[] = ['metro', 'ondc-qr', 'railways', 'rrts'];
    if (!validCategories.includes(categoryRaw)) {
      return jsonResponse({ error: 'Invalid booking category.' }, 400);
    }

    const cityId = sanitizeText(body.cityId, 32) || 'delhi';
    const systemName = sanitizeText(body.systemName, 100);
    const origin = sanitizeText(body.origin, 100);
    const destination = sanitizeText(body.destination, 100);
    const passengerName = sanitizeText(body.passengerName, 60) || 'Alex';
    const paymentMethod = sanitizeText(body.paymentMethod, 40) || 'UPI / NCMC Wallet';
    const passengers = Math.floor(Number(body.passengers ?? 1));

    if (!systemName || !origin || !destination) {
      return jsonResponse({ error: 'systemName, origin, and destination are required.' }, 400);
    }
    if (!Number.isFinite(passengers) || passengers < 1 || passengers > 6) {
      return jsonResponse({ error: 'Passenger count must be between 1 and 6.' }, 400);
    }

    const randomCode = randomHex(3);
    const idPrefix =
      categoryRaw === 'railways' ? 'TG-IR' : categoryRaw === 'rrts' ? 'TG-RRTS' : 'TG-MTR';
    const ticketId = `${idPrefix}-${randomCode}`;

    let fareBreakdown: UnifiedIssuedTicket['fareBreakdown'];
    let pnrNumber: string | undefined;
    let trainNumber: string | undefined;
    let trainName: string | undefined;
    let coachClass: string | undefined;
    let travelDate: string | undefined;
    let coachBerth: string | undefined;
    let chartStatus: string | undefined;

    if (categoryRaw === 'railways') {
      trainNumber = sanitizeText(body.trainNumber, 12).toUpperCase();
      coachClass = sanitizeText(body.coachClass, 40) || 'AC Chair Car (CC)';
      travelDate =
        sanitizeText(body.travelDate, 16) ||
        new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

      const matchedTrain = INDIAN_RAILWAY_CORRIDORS.find(
        (t) => t.trainNumber.toUpperCase() === trainNumber
      );
      if (!matchedTrain) {
        return jsonResponse({ error: 'Selected trainNumber was not found in the catalog.' }, 400);
      }

      const matchedFare =
        matchedTrain.faresInr.find((f) => f.className === coachClass) || matchedTrain.faresInr[0];
      const breakdown = computeRailFareBreakdown(
        matchedFare.priceInr,
        passengers,
        matchedFare.className
      );

      fareBreakdown = {
        baseFareInr: breakdown.baseFareInr,
        taxesAndChargesInr: breakdown.taxesAndChargesInr,
        discountInr: 0,
        totalInr: breakdown.totalInr,
      };
      trainName = matchedTrain.trainName;
      pnrNumber = generateNumericPnr();
      coachBerth = assignCoachAndBerth(matchedFare.className);
      chartStatus = 'Chart Not Prepared · CNF';
    } else {
      const unitFare = Number(body.fareInr);
      const discountInr = Math.max(0, Math.round(Number(body.discountInr ?? 0)));
      if (!Number.isFinite(unitFare) || unitFare < 5 || unitFare > 20000) {
        return jsonResponse({ error: 'Valid fareInr (₹5–₹20,000) is required.' }, 400);
      }
      const total = Math.max(5, Math.round(unitFare));
      fareBreakdown = {
        baseFareInr: total + discountInr,
        taxesAndChargesInr: 0,
        discountInr,
        totalInr: total,
      };
    }

    const qrToken = pnrNumber ? `PNR-${pnrNumber}` : `TG-QR-${randomInt(1000, 9999)}`;
    const qrPayload = pnrNumber
      ? `IRCTC:PNR:${pnrNumber}:${trainNumber}:${coachBerth}`
      : `ONDC:BECKN:${cityId.toUpperCase()}:${ticketId}:${fareBreakdown.totalInr}INR`;

    const issuedTicket: UnifiedIssuedTicket = stripUndefined({
      id: ticketId,
      orderId:
        categoryRaw === 'railways'
          ? `IR-ORD-${randomCode}`
          : `BECKN-${cityId.toUpperCase()}-${randomCode}`,
      category: categoryRaw,
      status: 'CONFIRMED',
      providerMode: 'beckn-sandbox',
      cityId,
      systemName,
      origin,
      destination,
      passengers,
      passengerName,
      fareBreakdown,
      paymentMethod,
      qrPayload,
      qrToken,
      qrExpiresAtIst: formatIstOffsetMinutes(180),
      issuedAtIst: formatIstNow(),
      issuedAtIso: new Date().toISOString(),
      pnrNumber,
      trainNumber,
      trainName,
      coachClass,
      travelDate,
      coachBerth,
      chartStatus,
    });

    const tickets = loadTickets();
    tickets.unshift(issuedTicket);
    if (tickets.length > 60) tickets.length = 60;
    saveTickets(tickets);

    return jsonResponse(
      {
        ticket: issuedTicket,
        message: pnrNumber
          ? `Confirmed in-app Indian Railways booking · PNR ${pnrNumber} (${coachBerth})`
          : `Issued active AFC/ONDC QR pass · ${qrToken}`,
      },
      201
    );
  }

  const refreshMatch = apiPath.match(/^\/api\/unified\/tickets\/([^/]+)\/refresh-qr$/);
  if (refreshMatch && method === 'POST') {
    const id = sanitizeText(decodeURIComponent(refreshMatch[1]), 30).toUpperCase();
    const tickets = loadTickets();
    const ticket = tickets.find((t) => t.id === id);
    if (!ticket) return jsonResponse({ error: 'Ticket not found.' }, 404);
    if (ticket.status !== 'CONFIRMED') {
      return jsonResponse({ error: 'Cannot refresh QR for a cancelled ticket.' }, 409);
    }

    const nextCode = randomInt(1000, 9999);
    ticket.qrToken = ticket.pnrNumber ? `PNR-${ticket.pnrNumber}` : `TG-QR-${nextCode}`;
    ticket.qrPayload = `${ticket.qrPayload.split(':TS')[0]}:TS${Date.now()}`;
    ticket.qrExpiresAtIst = formatIstOffsetMinutes(180);
    saveTickets(tickets);
    return jsonResponse({ ticket });
  }

  const cancelMatch = apiPath.match(/^\/api\/unified\/tickets\/([^/]+)\/cancel$/);
  if (cancelMatch && method === 'POST') {
    const id = sanitizeText(decodeURIComponent(cancelMatch[1]), 30).toUpperCase();
    const tickets = loadTickets();
    const ticket = tickets.find((t) => t.id === id);
    if (!ticket) return jsonResponse({ error: 'Ticket not found.' }, 404);
    if (ticket.status === 'CANCELLED') {
      return jsonResponse({ error: 'Ticket is already cancelled.' }, 409);
    }

    const deduction =
      ticket.category === 'railways'
        ? Math.min(ticket.fareBreakdown.totalInr, 120 * ticket.passengers)
        : 0;
    const refundAmountInr = Math.max(0, ticket.fareBreakdown.totalInr - deduction);
    ticket.status = 'CANCELLED';
    ticket.refundAmountInr = refundAmountInr;
    ticket.cancelledAtIso = new Date().toISOString();
    if (ticket.chartStatus) {
      ticket.chartStatus = 'Cancelled · Refund Initiated';
    }
    saveTickets(tickets);

    return jsonResponse({
      ticket,
      refundAmountInr,
      message: `Ticket ${ticket.id} cancelled in-app. ₹${refundAmountInr.toLocaleString('en-IN')} queued for instant refund.`,
    });
  }

  // 3. Indian Railways Catalog & Live IST Running Status
  if (apiPath === '/api/railways/trains' && method === 'GET') {
    const rawQuery = sanitizeText(searchParams.get('q'), 80);
    const rawCategory = sanitizeText(searchParams.get('category'), 40) || 'ALL';
    const rawZone = sanitizeText(searchParams.get('zone'), 12).toUpperCase() || 'ALL';
    const rawCityId = sanitizeText(searchParams.get('cityId'), 32).toLowerCase() || 'ALL';

    const matches = filterIndianRailways(INDIAN_RAILWAY_CORRIDORS, {
      query: rawQuery,
      category: rawCategory,
      zone: rawZone,
      cityId: rawCityId,
    });

    const categoryCounts = RAILWAY_CATEGORY_ORDER.map((cat) => ({
      category: cat,
      count: INDIAN_RAILWAY_CORRIDORS.filter((t) => t.trainType === cat).length,
    })).filter((item) => item.count > 0);

    const zoneCounts = RAILWAY_ZONES.map((z) => ({
      ...z,
      count: INDIAN_RAILWAY_CORRIDORS.filter((t) => (t.zone ?? '').toUpperCase() === z.code.toUpperCase()).length,
    })).filter((z) => z.count > 0);

    return jsonResponse({
      totalCatalog: INDIAN_RAILWAY_CORRIDORS.length,
      matchCount: matches.length,
      categories: categoryCounts,
      zones: zoneCounts,
      trains: matches,
    });
  }

  if (apiPath === '/api/railways/running-status' && method === 'GET') {
    const rawTrain = (sanitizeText(searchParams.get('trainNumber'), 12) || '22436').toUpperCase();
    if (!/^[A-Z0-9-]{2,12}$/.test(rawTrain)) {
      return jsonResponse({ error: 'Invalid train number format.' }, 400);
    }

    const istClock = formatIstNow();
    const minuteSeed = Math.floor(Date.now() / 60_000);
    const matchedTrain = INDIAN_RAILWAY_CORRIDORS.find(
      (t) => t.trainNumber.toUpperCase() === rawTrain
    );

    const featuredTrainOptions = FEATURED_TRAIN_NUMBERS.map((num) => {
      const found = INDIAN_RAILWAY_CORRIDORS.find((t) => t.trainNumber === num);
      return found
        ? { trainNumber: found.trainNumber, trainName: found.trainName }
        : { trainNumber: num, trainName: num };
    });

    if (!matchedTrain) {
      return jsonResponse({
        foundInLiveSchedule: false,
        trainNumber: rawTrain,
        generatedAtIst: istClock,
        totalCatalog: INDIAN_RAILWAY_CORRIDORS.length,
        message: `Train #${rawTrain} is outside our ${INDIAN_RAILWAY_CORRIDORS.length}-train curated national directory. Launch official Indian Railways NTES below.`,
        ntesUrl: 'https://enquiry.indianrail.gov.in/mntes/',
        pnrUrl: 'https://www.indianrail.gov.in/enquiry/PNR/PnrEnquiry.html',
        featuredTrainNumbers: featuredTrainOptions,
      });
    }

    const stops = resolveTrainStops(matchedTrain);
    const coachComposition = resolveCoachComposition(matchedTrain);
    const stopCount = stops.length;
    const progressIndex = (minuteSeed + matchedTrain.trainNumber.charCodeAt(0)) % stopCount;
    const delayMin =
      matchedTrain.trainNumber === 'RRTS-01'
        ? 0
        : (minuteSeed + matchedTrain.trainNumber.charCodeAt(2)) % 4 === 0
        ? 5
        : 0;
    const currentStop = stops[progressIndex];
    const nextStop = stops[Math.min(stopCount - 1, progressIndex + 1)];

    return jsonResponse({
      foundInLiveSchedule: true,
      generatedAtIst: istClock,
      totalCatalog: INDIAN_RAILWAY_CORRIDORS.length,
      trainNumber: matchedTrain.trainNumber,
      trainName: matchedTrain.trainName,
      trainType: matchedTrain.trainType,
      zone: matchedTrain.zoneName
        ? `${matchedTrain.zone} · ${matchedTrain.zoneName}`
        : matchedTrain.zone || 'Indian Railways',
      origin: matchedTrain.fromStation,
      destination: matchedTrain.toStation,
      distanceKm: matchedTrain.distanceKm,
      durationLabel: matchedTrain.durationLabel,
      frequency: matchedTrain.frequency,
      routeHighlight: matchedTrain.routeHighlight,
      faresInr: matchedTrain.faresInr,
      utsAvailable: Boolean(matchedTrain.utsAvailable),
      delayMin,
      statusLabel:
        delayMin === 0 ? 'Right Time (On Schedule)' : `Running ${delayMin} min late · Recoverable`,
      currentStopCode: currentStop.stationCode,
      currentStopName: currentStop.stationName,
      nextStopName: nextStop.stationName,
      nextStopPlatform: nextStop.predictedPlatform,
      progressPct: Math.round(((progressIndex + 0.5) / stopCount) * 100),
      coachComposition,
      stops: stops.map((s, idx) => ({
        ...s,
        state: idx < progressIndex ? 'departed' : idx === progressIndex ? 'current' : 'upcoming',
      })),
      ntesUrl: 'https://enquiry.indianrail.gov.in/mntes/',
      pnrUrl: 'https://www.indianrail.gov.in/enquiry/PNR/PnrEnquiry.html',
      irctcUrl: matchedTrain.irctcUrl,
      featuredTrainNumbers: featuredTrainOptions,
    });
  }

  // 4. Network Alerts, Live IST Vehicles, GTFS Departures & Station Audits
  if (apiPath === '/api/network-status/alerts' && method === 'GET') {
    return jsonResponse({
      alerts: KNOWN_NETWORK_ALERTS,
      generatedAt: new Date().toISOString(),
    });
  }

  if (apiPath === '/api/live-transit' && method === 'GET') {
    const rawCity = sanitizeText(searchParams.get('cityId'), 32).toLowerCase();
    const cityId = rawCity && rawCity !== 'all' ? rawCity : undefined;
    const nowSec = Math.floor(Date.now() / 1000);
    const istHour = Number(
      new Date().toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        hour12: false,
      })
    );
    const isNightWindow = istHour >= 0 && istHour < 5;
    const seeds = cityId
      ? LIVE_CORRIDOR_SEEDS.filter((s) => s.cityId === cityId)
      : LIVE_CORRIDOR_SEEDS;
    const targetSeeds = seeds.length > 0 ? seeds : LIVE_CORRIDOR_SEEDS.slice(0, 6);
    const vehicles = [];

    for (const seed of targetSeeds) {
      for (let dirIdx = 0; dirIdx < 2; dirIdx++) {
        const forward = dirIdx === 0;
        const orderedStops = forward ? seed.stops : [...seed.stops].reverse();
        const segCount = orderedStops.length - 1;
        if (segCount < 1) continue;
        const cycleDurationSec = seed.headwayMin * 60 * segCount;
        const offset =
          (nowSec + dirIdx * Math.floor(cycleDurationSec / 2) + seed.id.length * 37) %
          cycleDurationSec;
        const progressTotal = (offset / cycleDurationSec) * segCount;
        const segIndex = Math.min(segCount - 1, Math.floor(progressTotal));
        const t = progressTotal - segIndex;
        const a = orderedStops[segIndex];
        const b = orderedStops[segIndex + 1];
        const lat = a.lat + (b.lat - a.lat) * t;
        const lng = a.lng + (b.lng - a.lng) * t;
        const etaNextStopMin = Math.max(1, Math.round((1 - t) * seed.headwayMin + 1));
        const occupancy =
          (istHour >= 8 && istHour <= 11) || (istHour >= 17 && istHour <= 20)
            ? 'High'
            : dirIdx === 0
            ? 'Moderate'
            : 'Low';

        vehicles.push({
          id: `${seed.id}-veh-${dirIdx}`,
          cityId: seed.cityId,
          systemId: seed.systemId,
          systemName: seed.systemName,
          mode: seed.mode,
          routeLabel: seed.routeLabel,
          lineColor: seed.lineColor,
          headsign: forward ? seed.headsignA : seed.headsignB,
          lat: Number(lat.toFixed(5)),
          lng: Number(lng.toFixed(5)),
          nextStopName: b.name,
          etaNextStopMin: isNightWindow ? 25 : etaNextStopMin,
          headwayMin: seed.headwayMin,
          occupancy,
          speedKmh: isNightWindow ? 0 : seed.speedKmh,
          statusText: isNightWindow
            ? 'Night maintenance window · First morning departure at 05:30 IST'
            : `On Time · ${etaNextStopMin} min to ${b.name}`,
        });
      }
    }

    return jsonResponse({
      vehicles,
      gtfsRtLiveCount: 0,
      timestampIst: formatIstNow(true),
    });
  }

  if (apiPath === '/api/gtfs/departures' && method === 'GET') {
    const cityId = sanitizeText(searchParams.get('cityId'), 32).toLowerCase() || 'mumbai';
    const now = new Date();
    const formatIst = (d: Date) =>
      d.toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });

    const TEMPLATES: Record<
      string,
      Array<{
        serviceCode: string;
        operator: string;
        corridor: string;
        serviceType: string;
        originHub: string;
        destination: string;
        platform: string;
        headwayMin: number;
        offsetMin: number;
        coaches: string;
        crowd: 'Low' | 'Moderate' | 'High';
      }>
    > = {
      mumbai: [
        { serviceCode: 'WR-90214', operator: 'Western Railway', corridor: 'Western Line', serviceType: 'Fast EMU', originHub: 'Churchgate / Dadar', destination: 'Virar', platform: 'PF 4', headwayMin: 6, offsetMin: 2, coaches: '15-Car', crowd: 'High' },
        { serviceCode: 'WR-94018', operator: 'Western Railway', corridor: 'Western Line', serviceType: 'AC Local', originHub: 'Churchgate / Andheri', destination: 'Borivali', platform: 'PF 2', headwayMin: 18, offsetMin: 5, coaches: '12-Car AC', crowd: 'Moderate' },
        { serviceCode: 'CR-95106', operator: 'Central Railway', corridor: 'Central Main Line', serviceType: 'Fast EMU', originHub: 'Mumbai CSMT / Dadar', destination: 'Kalyan / Kasara', platform: 'PF 5', headwayMin: 7, offsetMin: 4, coaches: '12-Car', crowd: 'High' },
        { serviceCode: 'CR-98210', operator: 'Central Railway', corridor: 'Harbour Line', serviceType: 'Slow EMU', originHub: 'Mumbai CSMT / Wadala', destination: 'Panvel (Navi Mumbai)', platform: 'PF 1', headwayMin: 8, offsetMin: 6, coaches: '12-Car', crowd: 'Moderate' },
        { serviceCode: 'M3-AQ11', operator: 'MMRCL', corridor: 'Aqua Line 3', serviceType: 'Metro', originHub: 'BKC / Worli', destination: 'Cuffe Parade', platform: 'PF 2', headwayMin: 6, offsetMin: 3, coaches: '8-Car', crowd: 'Low' },
        { serviceCode: 'M1-BL04', operator: 'MMOPL', corridor: 'Blue Line 1', serviceType: 'Metro', originHub: 'Ghatkopar', destination: 'Versova', platform: 'PF 1', headwayMin: 4, offsetMin: 1, coaches: '4-Car', crowd: 'High' },
      ],
      delhi: [
        { serviceCode: 'RRTS-104', operator: 'NCRTC', corridor: 'Delhi–Meerut RRTS', serviceType: 'Namo Bharat RRTS', originHub: 'Anand Vihar / New Ashok Nagar', destination: 'Meerut South / Modipuram', platform: 'PF 1', headwayMin: 15, offsetMin: 4, coaches: '6-Car (1 Premium)', crowd: 'Low' },
        { serviceCode: 'DMRC-AE08', operator: 'DMRC', corridor: 'Airport Express (Orange)', serviceType: 'Airport Express', originHub: 'New Delhi', destination: 'IGI Airport T3 / Yashobhoomi', platform: 'PF 2', headwayMin: 10, offsetMin: 3, coaches: '6-Car High-Speed', crowd: 'Low' },
        { serviceCode: 'DMRC-YL42', operator: 'DMRC', corridor: 'Yellow Line', serviceType: 'Metro', originHub: 'Rajiv Chowk', destination: 'Millennium City Centre Gurugram', platform: 'PF 1', headwayMin: 3, offsetMin: 1, coaches: '8-Car', crowd: 'High' },
        { serviceCode: 'DMRC-BL19', operator: 'DMRC', corridor: 'Blue Line', serviceType: 'Metro', originHub: 'Rajiv Chowk', destination: 'Noida Electronic City', platform: 'PF 3', headwayMin: 4, offsetMin: 2, coaches: '8-Car', crowd: 'Moderate' },
        { serviceCode: 'DMRC-MG11', operator: 'DMRC', corridor: 'Magenta Line', serviceType: 'Metro (GoA 4)', originHub: 'Hauz Khas', destination: 'Botanical Garden', platform: 'PF 2', headwayMin: 5, offsetMin: 3, coaches: '6-Car Driverless', crowd: 'Moderate' },
        { serviceCode: 'DMRC-VL27', operator: 'DMRC', corridor: 'Violet Line', serviceType: 'Metro', originHub: 'Kashmere Gate', destination: 'Raja Nahar Singh (Ballabhgarh)', platform: 'PF 4', headwayMin: 5, offsetMin: 4, coaches: '6-Car', crowd: 'Moderate' },
      ],
      bengaluru: [
        { serviceCode: 'BMRCL-PL22', operator: 'BMRCL', corridor: 'Purple Line', serviceType: 'Metro', originHub: 'Majestic', destination: 'Whitefield (Kadugodi)', platform: 'PF 1', headwayMin: 4, offsetMin: 2, coaches: '6-Car', crowd: 'High' },
        { serviceCode: 'BMRCL-PL29', operator: 'BMRCL', corridor: 'Purple Line', serviceType: 'Metro', originHub: 'MG Road', destination: 'Challaghatta', platform: 'PF 2', headwayMin: 4, offsetMin: 1, coaches: '6-Car', crowd: 'Moderate' },
        { serviceCode: 'BMRCL-GL15', operator: 'BMRCL', corridor: 'Green Line', serviceType: 'Metro', originHub: 'Majestic', destination: 'Madavara / Silk Institute', platform: 'PF 3', headwayMin: 5, offsetMin: 3, coaches: '6-Car', crowd: 'Moderate' },
        { serviceCode: 'BMRCL-YL05', operator: 'BMRCL', corridor: 'Yellow Line', serviceType: 'Metro', originHub: 'RV Road', destination: 'Bommasandra (Electronic City)', platform: 'PF 1', headwayMin: 12, offsetMin: 6, coaches: '6-Car CBTC', crowd: 'Moderate' },
        { serviceCode: 'BMTC-KIA7', operator: 'BMTC Vayu Vajra', corridor: 'Airport Express Bus', serviceType: 'AC Volvo EV', originHub: 'Majestic / Hebbal', destination: 'Kempegowda Int’l Airport (BLR)', platform: 'Bay 14', headwayMin: 15, offsetMin: 5, coaches: 'AC Electric', crowd: 'Low' },
        { serviceCode: 'SWR-06521', operator: 'South Western Railway', corridor: 'Bengaluru MEMU', serviceType: 'Suburban MEMU', originHub: 'KSR Bengaluru', destination: 'Whitefield / Bangarapet', platform: 'PF 6', headwayMin: 25, offsetMin: 9, coaches: '12-Car MEMU', crowd: 'Moderate' },
      ],
      kolkata: [
        { serviceCode: 'ER-37819', operator: 'Eastern Railway', corridor: 'Howrah Main', serviceType: 'Fast EMU', originHub: 'Howrah Junction', destination: 'Barddhaman', platform: 'PF 7', headwayMin: 14, offsetMin: 4, coaches: '12-Car', crowd: 'High' },
        { serviceCode: 'ER-31315', operator: 'Eastern Railway', corridor: 'Sealdah North', serviceType: 'Slow EMU', originHub: 'Sealdah', destination: 'Kalyani Simanta', platform: 'PF 3', headwayMin: 10, offsetMin: 3, coaches: '12-Car', crowd: 'High' },
        { serviceCode: 'KM-GR09', operator: 'Kolkata Metro', corridor: 'Green Line', serviceType: 'Metro', originHub: 'Howrah Maidan', destination: 'Salt Lake Sector V', platform: 'PF 1', headwayMin: 8, offsetMin: 2, coaches: '6-Car', crowd: 'Moderate' },
        { serviceCode: 'KM-BL14', operator: 'Kolkata Metro', corridor: 'Blue Line', serviceType: 'Metro', originHub: 'Esplanade', destination: 'Dakshineswar / Kavi Subhash', platform: 'PF 2', headwayMin: 5, offsetMin: 1, coaches: '8-Car AC', crowd: 'High' },
        { serviceCode: 'KM-OR03', operator: 'Kolkata Metro', corridor: 'Orange Line', serviceType: 'Metro', originHub: 'Kavi Subhash', destination: 'Hemanta Mukhopadhyay (Ruby)', platform: 'PF 1', headwayMin: 15, offsetMin: 6, coaches: '6-Car', crowd: 'Low' },
        { serviceCode: 'SER-38411', operator: 'South Eastern Railway', corridor: 'Howrah – Kharagpur', serviceType: 'Fast EMU', originHub: 'Howrah', destination: 'Panskura / Kharagpur', platform: 'PF 19', headwayMin: 18, offsetMin: 7, coaches: '12-Car', crowd: 'Moderate' },
      ],
      chennai: [
        { serviceCode: 'SR-40112', operator: 'Southern Railway', corridor: 'Beach – Tambaram', serviceType: 'Slow EMU', originHub: 'Chennai Beach', destination: 'Tambaram', platform: 'PF 2', headwayMin: 8, offsetMin: 3, coaches: '12-Car', crowd: 'High' },
        { serviceCode: 'SR-41008', operator: 'Southern Railway', corridor: 'MRTS Elevated', serviceType: 'MRTS EMU', originHub: 'Chennai Beach', destination: 'Velachery', platform: 'PF 4', headwayMin: 12, offsetMin: 5, coaches: '9-Car', crowd: 'Moderate' },
        { serviceCode: 'CMRL-BL14', operator: 'CMRL', corridor: 'Blue Line', serviceType: 'Metro', originHub: 'Chennai Central', destination: 'Chennai Airport (MAA)', platform: 'PF 2', headwayMin: 6, offsetMin: 2, coaches: '4-Car', crowd: 'Low' },
        { serviceCode: 'CMRL-GL08', operator: 'CMRL', corridor: 'Green Line', serviceType: 'Metro', originHub: 'Chennai Central', destination: 'St. Thomas Mount', platform: 'PF 1', headwayMin: 7, offsetMin: 4, coaches: '4-Car', crowd: 'Moderate' },
        { serviceCode: 'SR-43105', operator: 'Southern Railway', corridor: 'West Line', serviceType: 'Fast EMU', originHub: 'MMC (Moore Market)', destination: 'Avadi / Arakkonam', platform: 'PF 5', headwayMin: 15, offsetMin: 6, coaches: '12-Car', crowd: 'Moderate' },
        { serviceCode: 'MTC-21G', operator: 'MTC Chennai', corridor: 'Anna Salai Arterial', serviceType: 'Low-Floor Bus', originHub: 'Broadway', destination: 'Tambaram / Guindy', platform: 'Bay 4', headwayMin: 9, offsetMin: 1, coaches: 'AC Electric', crowd: 'Moderate' },
      ],
      hyderabad: [
        { serviceCode: 'HMRL-BL07', operator: 'HMRL', corridor: 'Blue Line', serviceType: 'Metro', originHub: 'Ameerpet', destination: 'Raidurg (HITEC City)', platform: 'PF 1', headwayMin: 4, offsetMin: 2, coaches: '3-Car', crowd: 'High' },
        { serviceCode: 'HMRL-BL12', operator: 'HMRL', corridor: 'Blue Line', serviceType: 'Metro', originHub: 'Ameerpet', destination: 'Nagole', platform: 'PF 2', headwayMin: 5, offsetMin: 4, coaches: '3-Car', crowd: 'Moderate' },
        { serviceCode: 'HMRL-RD11', operator: 'HMRL', corridor: 'Red Line', serviceType: 'Metro', originHub: 'Ameerpet', destination: 'LB Nagar', platform: 'PF 3', headwayMin: 5, offsetMin: 3, coaches: '3-Car', crowd: 'Moderate' },
        { serviceCode: 'HMRL-GR04', operator: 'HMRL', corridor: 'Green Line', serviceType: 'Metro', originHub: 'JBS Parade Ground', destination: 'MG Bus Station (MGBS)', platform: 'PF 1', headwayMin: 7, offsetMin: 1, coaches: '3-Car', crowd: 'Low' },
        { serviceCode: 'SCR-47119', operator: 'South Central Railway', corridor: 'MMTS Phase II', serviceType: 'Suburban MMTS', originHub: 'Secunderabad', destination: 'Lingampalli / Falaknuma', platform: 'PF 6', headwayMin: 20, offsetMin: 8, coaches: '9-Car EMU', crowd: 'Moderate' },
        { serviceCode: 'TGSRTC-AJ1', operator: 'TGSRTC Pushpak', corridor: 'Airport Liner', serviceType: 'AC Airport Bus', originHub: 'Gachibowli / JBS', destination: 'RGIA Shamshabad Airport', platform: 'Bay 2', headwayMin: 20, offsetMin: 5, coaches: 'AC Coach', crowd: 'Low' },
      ],
    };

    const chosen = TEMPLATES[cityId] ?? [
      { serviceCode: `${cityId.slice(0, 3).toUpperCase()}-M01`, operator: 'City Metro Corp.', corridor: 'Line 1 Trunk (Northbound)', serviceType: 'Metro', originHub: 'Central Interchange', destination: 'North / Airport Terminal', platform: 'PF 1', headwayMin: 7, offsetMin: 2, coaches: '3-Car', crowd: 'Moderate' as const },
      { serviceCode: `${cityId.slice(0, 3).toUpperCase()}-M02`, operator: 'City Metro Corp.', corridor: 'Line 1 Trunk (Southbound)', serviceType: 'Metro', originHub: 'Central Interchange', destination: 'South / Civic Hub', platform: 'PF 2', headwayMin: 7, offsetMin: 5, coaches: '3-Car', crowd: 'Low' as const },
      { serviceCode: `${cityId.slice(0, 3).toUpperCase()}-M03`, operator: 'City Metro Corp.', corridor: 'Line 2 East–West', serviceType: 'Metro', originHub: 'Central Interchange', destination: 'IT Park / Industrial Zone', platform: 'PF 3', headwayMin: 8, offsetMin: 3, coaches: '3-Car', crowd: 'Moderate' as const },
      { serviceCode: `${cityId.slice(0, 3).toUpperCase()}-B04`, operator: 'City Bus / Feeder Corp.', corridor: 'AC Express Feeder', serviceType: 'Electric Bus', originHub: 'Metro Plaza', destination: 'Railway Junction / Bus Stand', platform: 'Bay 1', headwayMin: 10, offsetMin: 4, coaches: 'Low-Floor EV', crowd: 'Low' as const },
    ];

    const minutePhase = now.getMinutes();
    const departures = chosen
      .map((item) => {
        const rem = item.headwayMin - ((minutePhase + item.offsetMin) % item.headwayMin);
        const etaMin = rem === 0 ? item.headwayMin : rem;
        const depDate = new Date(now.getTime() + etaMin * 60_000);
        return {
          ...item,
          etaMin,
          departureIst: formatIst(depDate),
          status: etaMin <= 2 ? 'Boarding / Approaching' : 'On Time',
        };
      })
      .sort((a, b) => a.etaMin - b.etaMin);

    return jsonResponse({
      cityId,
      feedFormat: 'GTFS-RT-Compatible Schedule Projection',
      generatedAtIst: formatIst(now),
      departures,
    });
  }

  if (apiPath === '/api/station-audits' && method === 'GET') {
    const stationId = sanitizeText(searchParams.get('stationId'), 60);
    const cityId = sanitizeText(searchParams.get('cityId'), 32);
    const filtered = loadAudits().filter((a) => {
      if (stationId && a.stationId !== stationId) return false;
      if (cityId && a.cityId !== cityId) return false;
      return true;
    });
    return jsonResponse({ audits: filtered.slice(0, 20) });
  }

  if (apiPath === '/api/station-audits' && method === 'POST') {
    const stationId = sanitizeText(body.stationId, 60);
    const stationName = sanitizeText(body.stationName, 100);
    const cityId = sanitizeText(body.cityId, 32);
    if (!stationId || !stationName || !cityId) {
      return jsonResponse({ error: 'stationId, stationName, and cityId are required.' }, 400);
    }

    const entry: StaticStationAudit = {
      id: `audit-${Date.now()}`,
      stationId,
      stationName,
      cityId,
      elevatorStatus:
        body.elevatorStatus === 'Out of Service' || body.elevatorStatus === 'Not Available'
          ? body.elevatorStatus
          : 'Working',
      escalatorStatus: body.escalatorStatus === 'Under Maintenance' ? 'Under Maintenance' : 'Working',
      washroomCleanliness:
        body.washroomCleanliness === 'Average' || body.washroomCleanliness === 'Needs Attention'
          ? body.washroomCleanliness
          : 'Clean',
      lastMileStand: body.lastMileStand === 'Limited' ? 'Limited' : 'Available',
      crowdLevel:
        body.crowdLevel === 'Low' || body.crowdLevel === 'High' ? body.crowdLevel : 'Moderate',
      note: sanitizeText(body.note, 220) || 'Commuter field verification logged.',
      reportedAt: new Date().toISOString(),
    };

    const audits = loadAudits();
    audits.unshift(entry);
    if (audits.length > 100) audits.length = 100;
    saveAudits(audits);
    return jsonResponse({ audit: entry }, 201);
  }

  // 5. Server-only Gemini web grounding endpoints gracefully explain static GitHub Pages mode
  if (
    apiPath === '/api/railways/live-lookup' ||
    apiPath === '/api/network-status/verify' ||
    apiPath === '/api/travel-planner/mindtrip'
  ) {
    return jsonResponse(
      {
        error:
          'This static GitHub Pages build runs 100% in your browser without exposing server API keys. All 103 trains, 15 cities, live OSM address search, OSRM routing, and in-app QR/PNR booking work directly here.',
      },
      503
    );
  }

  return jsonResponse({ error: `Unknown static API route: ${apiPath}` }, 404);
}

let installed = false;

export function isStaticPagesDeployment(): boolean {
  const isStaticPagesBuild = import.meta.env.VITE_STATIC_PAGES === 'true';
  const isGitHubPagesHost =
    typeof window !== 'undefined' &&
    typeof window.location?.hostname === 'string' &&
    window.location.hostname.endsWith('.github.io');
  return isStaticPagesBuild || isGitHubPagesHost;
}

export function installStaticPagesApiFallback(): void {
  if (installed || typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return;
  }
  installed = true;

  // When served by the Express backend (AI Studio dev/preview, Cloud Run, localhost),
  // /api/* routes are handled natively on the server—never mutate window.fetch.
  if (!isStaticPagesDeployment()) {
    return;
  }

  const origFetch = window.fetch.bind(window);

  const wrappedFetch: typeof window.fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
        ? input.toString()
        : input.url;

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl, window.location.origin);
    } catch {
      return origFetch(input, init);
    }

    const isSameOrigin = parsedUrl.origin === window.location.origin;
    const apiIdx = parsedUrl.pathname.indexOf('/api/');
    const isApiRequest = isSameOrigin && apiIdx !== -1;

    if (!isApiRequest) {
      return origFetch(input, init);
    }

    const apiPath = parsedUrl.pathname.slice(apiIdx);
    const method = (
      init?.method ||
      (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();

    const body = method === 'POST' || method === 'PUT' ? await parseRequestBody(input, init) : {};
    return handleStaticApiRequest(apiPath, parsedUrl.searchParams, method, body, origFetch);
  };

  try {
    const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (desc && !desc.configurable && !desc.writable && !desc.set) {
      return;
    }
    Object.defineProperty(window, 'fetch', {
      value: wrappedFetch,
      configurable: true,
      writable: true,
    });
  } catch {
    // Gracefully skip if the host environment freezes window.fetch
  }
}
