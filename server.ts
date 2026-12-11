import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  INDIAN_RAILWAY_CORRIDORS,
  RAILWAY_CATEGORY_ORDER,
  RAILWAY_ZONES,
  filterIndianRailways,
  resolveCoachComposition,
  resolveTrainStops,
} from './src/data/indianRailwaysCatalog';
import { createUnifiedTransitRouter } from './src/server/unifiedTransitGateway';
import {
  createFreeOpenTransitRouter,
  fetchDelhiOtdGtfsRtVehicles,
} from './src/server/freeOpenTransitRouter';

dotenv.config();

const GEMINI_FALLBACK_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;

async function generateContentWithFallback(
  ai: GoogleGenAI,
  contents: string,
  config?: Record<string, unknown>
) {
  let lastError: unknown;
  for (const model of GEMINI_FALLBACK_MODELS) {
    try {
      return await ai.models.generateContent({
        model,
        contents,
        config,
      });
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Gemini generation failed.');
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface NetworkAlertItem {
  id: string;
  systemId: string;
  cityId: string;
  cityName: string;
  systemName: string;
  affectedCorridor: string;
  severity: 'Service Disruption' | 'Ongoing Maintenance' | 'Partial Operation' | 'Advisory';
  statusWindow: string;
  summary: string;
  sourceAgency: string;
  sourceUrl: string;
  updatedAt: string;
  coordinates: { lat: number; lng: number };
}

const KNOWN_NETWORK_ALERTS: NetworkAlertItem[] = [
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

interface CorridorSeed {
  id: string;
  cityId: string;
  systemId: string;
  systemName: string;
  mode: 'metro' | 'bus' | 'rail';
  routeLabel: string;
  lineColor: string;
  headsignA: string;
  headsignB: string;
  headwayMin: number;
  speedKmh: number;
  stops: { name: string; lat: number; lng: number }[];
}

const LIVE_CORRIDOR_SEEDS: CorridorSeed[] = [
  {
    id: 'del-yellow',
    cityId: 'delhi',
    systemId: 'sys-delhi-metro',
    systemName: 'Delhi Metro Yellow Line',
    mode: 'metro',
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
    mode: 'metro',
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
    mode: 'bus',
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
    mode: 'metro',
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
    mode: 'rail',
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
    id: 'mum-best-a1',
    cityId: 'mumbai',
    systemId: 'sys-mumbai-best',
    systemName: 'BEST Electric Double-Decker A-1',
    mode: 'bus',
    routeLabel: 'BEST A-1 Electric',
    lineColor: '#DC2626',
    headsignA: 'Colaba Electric House',
    headsignB: 'Bandra Reclamation',
    headwayMin: 10,
    speedKmh: 20,
    stops: [
      { name: 'Colaba', lat: 18.9217, lng: 72.8332 },
      { name: 'CSMT Bus Bay', lat: 18.9401, lng: 72.8354 },
      { name: 'Worli Sea Face', lat: 19.0098, lng: 72.8156 },
      { name: 'Bandra West', lat: 19.0544, lng: 72.8335 },
    ],
  },
  {
    id: 'blr-purple',
    cityId: 'bengaluru',
    systemId: 'sys-bengaluru-metro',
    systemName: 'Namma Metro Purple Line',
    mode: 'metro',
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
    id: 'blr-yellow',
    cityId: 'bengaluru',
    systemId: 'sys-bengaluru-metro',
    systemName: 'Namma Metro Yellow Line',
    mode: 'metro',
    routeLabel: 'Yellow Line',
    lineColor: '#CA8A04',
    headsignA: 'Bommasandra',
    headsignB: 'RV Road Interchange',
    headwayMin: 10,
    speedKmh: 36,
    stops: [
      { name: 'RV Road', lat: 12.9214, lng: 77.5801 },
      { name: 'Jayadeva Hospital', lat: 12.917, lng: 77.6001 },
      { name: 'Central Silk Board', lat: 12.9177, lng: 77.6238 },
      { name: 'Electronic City', lat: 12.8452, lng: 77.6602 },
      { name: 'Bommasandra', lat: 12.8169, lng: 77.6941 },
    ],
  },
  {
    id: 'blr-bmtc-kia7',
    cityId: 'bengaluru',
    systemId: 'sys-bengaluru-bmtc',
    systemName: 'BMTC Vayu Vajra KIA-7A / 500CA',
    mode: 'bus',
    routeLabel: 'BMTC AC Electric / KIA',
    lineColor: '#0D9488',
    headsignA: 'Kempegowda Int’l Airport',
    headsignB: 'HSR / Majestic',
    headwayMin: 12,
    speedKmh: 26,
    stops: [
      { name: 'Majestic BMTC Bay', lat: 12.9776, lng: 77.5718 },
      { name: 'Hebbal Flyover', lat: 13.0358, lng: 77.597 },
      { name: 'Yelahanka', lat: 13.1007, lng: 77.5963 },
      { name: 'KIA Terminal 1/2', lat: 13.1986, lng: 77.7066 },
    ],
  },
  {
    id: 'kol-green',
    cityId: 'kolkata',
    systemId: 'sys-kolkata-metro',
    systemName: 'Kolkata Metro Green Line',
    mode: 'metro',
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
    mode: 'metro',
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
    mode: 'metro',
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
  {
    id: 'koc-water',
    cityId: 'kochi',
    systemId: 'sys-kochi-water',
    systemName: 'Kochi Water Metro & Metro L1',
    mode: 'metro',
    routeLabel: 'Aluva – Thrippunithura & Ferry',
    lineColor: '#0F766E',
    headsignA: 'Thrippunithura / Fort Kochi',
    headsignB: 'Aluva / High Court',
    headwayMin: 8,
    speedKmh: 34,
    stops: [
      { name: 'Aluva', lat: 10.1098, lng: 76.3496 },
      { name: 'Edappally', lat: 10.0252, lng: 76.3084 },
      { name: 'MG Road', lat: 9.9838, lng: 76.2821 },
      { name: 'Vyttila Mobility Hub', lat: 9.9675, lng: 76.3186 },
    ],
  },
  {
    id: 'adi-brts',
    cityId: 'ahmedabad',
    systemId: 'sys-ahmedabad-brts',
    systemName: 'Ahmedabad Janmarg Electric BRTS',
    mode: 'bus',
    routeLabel: 'Janmarg Trunk 101',
    lineColor: '#EA580C',
    headsignA: 'RTO Circle / Sabarmati',
    headsignB: 'Nehrunagar / Maninagar',
    headwayMin: 5,
    speedKmh: 26,
    stops: [
      { name: 'RTO Circle', lat: 23.0631, lng: 72.573 },
      { name: 'Shivranjani', lat: 23.0241, lng: 72.532 },
      { name: 'Kalupur Rail', lat: 23.0268, lng: 72.6012 },
      { name: 'Maninagar', lat: 22.9964, lng: 72.6032 },
    ],
  },
  {
    id: 'pun-aqua',
    cityId: 'pune',
    systemId: 'sys-pune-metro',
    systemName: 'Pune Metro Aqua Line',
    mode: 'metro',
    routeLabel: 'Aqua Line (Vanaz – Ramwadi)',
    lineColor: '#0284C7',
    headsignA: 'Ramwadi',
    headsignB: 'Vanaz',
    headwayMin: 8,
    speedKmh: 35,
    stops: [
      { name: 'Vanaz', lat: 18.5106, lng: 73.8065 },
      { name: 'Civil Court', lat: 18.5305, lng: 73.8543 },
      { name: 'Pune Railway Station', lat: 18.5289, lng: 73.8745 },
      { name: 'Ramwadi', lat: 18.5535, lng: 73.9135 },
    ],
  },
];

function computeLiveVehiclesForCity(cityId?: string) {
  const nowSec = Math.floor(Date.now() / 1000);
  const istHour = Number(
    new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false })
  );
  const isNightWindow = istHour >= 0 && istHour < 5;

  const seeds = cityId
    ? LIVE_CORRIDOR_SEEDS.filter((s) => s.cityId === cityId)
    : LIVE_CORRIDOR_SEEDS;

  const targetSeeds = seeds.length > 0 ? seeds : LIVE_CORRIDOR_SEEDS.slice(0, 6);
  const vehicles = [];

  for (const seed of targetSeeds) {
    // Emit two opposing vehicles per corridor smoothly progressing along stops
    for (let dirIdx = 0; dirIdx < 2; dirIdx++) {
      const forward = dirIdx === 0;
      const orderedStops = forward ? seed.stops : [...seed.stops].reverse();
      const segCount = orderedStops.length - 1;
      if (segCount < 1) continue;

      const cycleDurationSec = seed.headwayMin * 60 * segCount;
      const offset = (nowSec + dirIdx * Math.floor(cycleDurationSec / 2) + seed.id.length * 37) % cycleDurationSec;
      const progressTotal = (offset / cycleDurationSec) * segCount;
      const segIndex = Math.min(segCount - 1, Math.floor(progressTotal));
      const t = progressTotal - segIndex;

      const a = orderedStops[segIndex];
      const b = orderedStops[segIndex + 1];
      const lat = a.lat + (b.lat - a.lat) * t;
      const lng = a.lng + (b.lng - a.lng) * t;
      const etaNextStopMin = Math.max(1, Math.round((1 - t) * seed.headwayMin + 1));

      const occupancyCycle = (istHour >= 8 && istHour <= 11) || (istHour >= 17 && istHour <= 20)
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
        occupancy: occupancyCycle as 'Low' | 'Moderate' | 'High',
        speedKmh: isNightWindow ? 0 : seed.speedKmh,
        statusText: isNightWindow
          ? 'Night maintenance window · First morning departure at 05:30 IST'
          : `On Time · ${etaNextStopMin} min to ${b.name}`,
      });
    }
  }

  return vehicles;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Unified In-App Transit & Railways Control API (ONDC/Beckn QR, Rail Availability, PNR, Booking & Cancel)
  app.use('/api/unified', createUnifiedTransitRouter());

  // ₹0 Free Open Transit Live API (Photon OSM All-India Geocoder, OSRM Street Router, GTFS-RT Protobuf Decoder)
  app.use('/api/free-live', createFreeOpenTransitRouter());

  app.get('/api/network-status/alerts', (_req, res) => {
    res.json({
      alerts: KNOWN_NETWORK_ALERTS,
      generatedAt: new Date().toISOString(),
    });
  });

  app.get('/api/live-transit', async (req, res) => {
    const cityId = typeof req.query.cityId === 'string' && req.query.cityId !== 'all' ? req.query.cityId : undefined;
    const vehicles = computeLiveVehiclesForCity(cityId);
    let gtfsRtLiveCount = 0;

    // Automatically blend real live Delhi OTD GTFS-RT buses when the free key is configured
    if (!cityId || cityId === 'delhi') {
      const gtfs = await fetchDelhiOtdGtfsRtVehicles();
      if (gtfs.live && gtfs.vehicles.length > 0) {
        gtfsRtLiveCount = gtfs.vehicles.length;
        for (const bv of gtfs.vehicles.slice(0, 24)) {
          vehicles.push({
            id: `otd-${bv.id}`,
            cityId: 'delhi',
            systemId: 'sys-delhi-dtc',
            systemName: 'Delhi DTC / Cluster (Live OTD GTFS-RT)',
            mode: 'bus',
            routeLabel: `Bus ${bv.routeId}`,
            lineColor: '#F59E0B',
            headsign: `Live GPS · ${bv.vehicleLabel}`,
            lat: bv.lat,
            lng: bv.lng,
            nextStopName: 'Live Delhi OTD GPS',
            etaNextStopMin: 2,
            headwayMin: 8,
            occupancy: 'Moderate',
            speedKmh: bv.speedKmh,
            statusText: `Live OTD GPS · ${bv.speedKmh} km/h`,
          });
        }
      }
    }

    res.json({
      vehicles,
      gtfsRtLiveCount,
      timestampIst: new Date().toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }),
    });
  });

  // Live GTFS-style Platform Departure Board (Suburban EMU, Namo Bharat RRTS & Trunk Metro)
  app.get('/api/gtfs/departures', (req, res) => {
    const cityId = typeof req.query.cityId === 'string' ? req.query.cityId.trim().toLowerCase() : 'mumbai';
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
        serviceType: 'Fast EMU' | 'Slow EMU' | 'AC Local' | 'Namo Bharat RRTS' | 'Airport Express' | 'Metro';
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
        { serviceCode: 'HR-98221', operator: 'Central Railway', corridor: 'Harbour Line', serviceType: 'Slow EMU', originHub: 'CSMT / Wadala', destination: 'Panvel (via Vashi)', platform: 'PF 1', headwayMin: 9, offsetMin: 6, coaches: '12-Car', crowd: 'Moderate' },
        { serviceCode: 'M3-AQ11', operator: 'MMRCL', corridor: 'Aqua Line 3', serviceType: 'Metro', originHub: 'BKC / Worli', destination: 'Cuffe Parade', platform: 'PF 2', headwayMin: 6, offsetMin: 3, coaches: '8-Car', crowd: 'Low' },
      ],
      delhi: [
        { serviceCode: 'RRTS-104', operator: 'NCRTC', corridor: 'Delhi–Meerut RRTS', serviceType: 'Namo Bharat RRTS', originHub: 'Anand Vihar / New Ashok Nagar', destination: 'Meerut South / Modipuram', platform: 'PF 1', headwayMin: 15, offsetMin: 4, coaches: '6-Car (1 Premium)', crowd: 'Low' },
        { serviceCode: 'DMRC-AE08', operator: 'DMRC', corridor: 'Airport Express (Orange)', serviceType: 'Airport Express', originHub: 'New Delhi', destination: 'IGI Airport T3 / Yashobhoomi', platform: 'PF 2', headwayMin: 10, offsetMin: 3, coaches: '6-Car High-Speed', crowd: 'Low' },
        { serviceCode: 'DMRC-YL42', operator: 'DMRC', corridor: 'Yellow Line', serviceType: 'Metro', originHub: 'Rajiv Chowk', destination: 'Millennium City Centre Gurugram', platform: 'PF 1', headwayMin: 3, offsetMin: 1, coaches: '8-Car', crowd: 'High' },
        { serviceCode: 'DMRC-BL19', operator: 'DMRC', corridor: 'Blue Line', serviceType: 'Metro', originHub: 'Rajiv Chowk', destination: 'Noida Electronic City', platform: 'PF 3', headwayMin: 4, offsetMin: 2, coaches: '8-Car', crowd: 'Moderate' },
      ],
      kolkata: [
        { serviceCode: 'ER-37819', operator: 'Eastern Railway', corridor: 'Howrah Main', serviceType: 'Fast EMU', originHub: 'Howrah Junction', destination: 'Barddhaman (via Bandel)', platform: 'PF 7', headwayMin: 14, offsetMin: 4, coaches: '12-Car', crowd: 'High' },
        { serviceCode: 'ER-31422', operator: 'Eastern Railway', corridor: 'Sealdah North', serviceType: 'Slow EMU', originHub: 'Sealdah', destination: 'Naihati / Ranaghat', platform: 'PF 3', headwayMin: 10, offsetMin: 3, coaches: '12-Car', crowd: 'High' },
        { serviceCode: 'KM-GR09', operator: 'Kolkata Metro', corridor: 'Green Line (East-West)', serviceType: 'Metro', originHub: 'Howrah Maidan (Underwater)', destination: 'Salt Lake Sector V', platform: 'PF 1', headwayMin: 8, offsetMin: 2, coaches: '6-Car', crowd: 'Moderate' },
        { serviceCode: 'KM-BL21', operator: 'Kolkata Metro', corridor: 'Blue Line (N-S)', serviceType: 'Metro', originHub: 'Esplanade', destination: 'Dakshineswar', platform: 'PF 2', headwayMin: 6, offsetMin: 4, coaches: '8-Car', crowd: 'Moderate' },
      ],
      chennai: [
        { serviceCode: 'SR-40112', operator: 'Southern Railway', corridor: 'Beach – Tambaram Suburban', serviceType: 'Slow EMU', originHub: 'Chennai Beach / Park', destination: 'Tambaram / Chengalpattu', platform: 'PF 2', headwayMin: 8, offsetMin: 3, coaches: '12-Car', crowd: 'High' },
        { serviceCode: 'SR-41008', operator: 'Southern Railway', corridor: 'MRTS Elevated', serviceType: 'Slow EMU', originHub: 'Chennai Beach', destination: 'Velachery', platform: 'PF 1', headwayMin: 15, offsetMin: 6, coaches: '9-Car', crowd: 'Moderate' },
        { serviceCode: 'CMRL-BL14', operator: 'CMRL', corridor: 'Blue Line', serviceType: 'Metro', originHub: 'Chennai Central', destination: 'Chennai Airport (MAA)', platform: 'PF 2', headwayMin: 6, offsetMin: 2, coaches: '4-Car', crowd: 'Low' },
      ],
      hyderabad: [
        { serviceCode: 'SCR-47154', operator: 'South Central Railway', corridor: 'MMTS Phase 2', serviceType: 'Slow EMU', originHub: 'Secunderabad / Lingampally', destination: 'Falaknuma / Umdanagar', platform: 'PF 6', headwayMin: 20, offsetMin: 7, coaches: '9-Car', crowd: 'Moderate' },
        { serviceCode: 'HMRL-BL07', operator: 'HMRL', corridor: 'Blue Line', serviceType: 'Metro', originHub: 'Ameerpet', destination: 'Raidurg (HITEC City)', platform: 'PF 1', headwayMin: 4, offsetMin: 2, coaches: '3-Car', crowd: 'High' },
        { serviceCode: 'HMRL-RD11', operator: 'HMRL', corridor: 'Red Line', serviceType: 'Metro', originHub: 'Ameerpet', destination: 'LB Nagar', platform: 'PF 2', headwayMin: 5, offsetMin: 3, coaches: '3-Car', crowd: 'Moderate' },
      ],
      bengaluru: [
        { serviceCode: 'BMRCL-PL22', operator: 'BMRCL', corridor: 'Purple Line', serviceType: 'Metro', originHub: 'Majestic (Nadaprabhu Kempegowda)', destination: 'Whitefield (Kadugodi)', platform: 'PF 1', headwayMin: 4, offsetMin: 2, coaches: '6-Car', crowd: 'High' },
        { serviceCode: 'BMRCL-GL15', operator: 'BMRCL', corridor: 'Green Line', serviceType: 'Metro', originHub: 'Majestic', destination: 'Madavara / Silk Institute', platform: 'PF 3', headwayMin: 5, offsetMin: 3, coaches: '6-Car', crowd: 'Moderate' },
        { serviceCode: 'BMRCL-YL05', operator: 'BMRCL', corridor: 'Yellow Line', serviceType: 'Metro', originHub: 'RV Road', destination: 'Bommasandra (Electronic City)', platform: 'PF 1', headwayMin: 12, offsetMin: 6, coaches: '6-Car CBTC', crowd: 'Moderate' },
      ],
    };

    const chosen = TEMPLATES[cityId] ?? [
      { serviceCode: `${cityId.slice(0, 3).toUpperCase()}-M01`, operator: 'City Metro Corp.', corridor: 'Line 1 Trunk', serviceType: 'Metro' as const, originHub: 'Central Interchange', destination: 'North / Airport Terminal', platform: 'PF 1', headwayMin: 7, offsetMin: 2, coaches: '3-Car', crowd: 'Moderate' as const },
      { serviceCode: `${cityId.slice(0, 3).toUpperCase()}-M02`, operator: 'City Metro Corp.', corridor: 'Line 2 Trunk', serviceType: 'Metro' as const, originHub: 'Central Interchange', destination: 'East / IT Park Terminal', platform: 'PF 2', headwayMin: 8, offsetMin: 5, coaches: '3-Car', crowd: 'Low' as const },
    ];

    const minutePhase = now.getMinutes();
    const departures = chosen.map((item) => {
      const rem = item.headwayMin - ((minutePhase + item.offsetMin) % item.headwayMin);
      const etaMin = rem === 0 ? item.headwayMin : rem;
      const depDate = new Date(now.getTime() + etaMin * 60_000);
      return {
        ...item,
        etaMin,
        departureIst: formatIst(depDate),
        status: etaMin <= 2 ? 'Boarding / Approaching' : 'On Time',
      };
    });

    res.json({
      cityId,
      feedFormat: 'GTFS-RT-Compatible Schedule Projection',
      generatedAtIst: formatIst(now),
      departures: departures.sort((a, b) => a.etaMin - b.etaMin),
    });
  });

  // Crowdsourced Station Accessibility & Coach Crowding Audits
  interface StationAuditEntry {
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

  const stationAuditsStore: StationAuditEntry[] = [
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

  app.get('/api/station-audits', (req, res) => {
    const stationId = typeof req.query.stationId === 'string' ? req.query.stationId.trim() : '';
    const cityId = typeof req.query.cityId === 'string' ? req.query.cityId.trim() : '';
    const filtered = stationAuditsStore.filter((a) => {
      if (stationId && a.stationId !== stationId) return false;
      if (cityId && a.cityId !== cityId) return false;
      return true;
    });
    res.json({ audits: filtered.slice(0, 20) });
  });

  app.post('/api/station-audits', (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const stationId = typeof body.stationId === 'string' ? body.stationId.trim() : '';
    const stationName = typeof body.stationName === 'string' ? body.stationName.trim() : '';
    const cityId = typeof body.cityId === 'string' ? body.cityId.trim() : '';

    if (!stationId || !stationName || !cityId) {
      res.status(400).json({ error: 'stationId, stationName, and cityId are required.' });
      return;
    }

    const validElevators = ['Working', 'Out of Service', 'Not Available'] as const;
    const validEscalators = ['Working', 'Under Maintenance'] as const;
    const validWashrooms = ['Clean', 'Average', 'Needs Attention'] as const;
    const validLastMile = ['Available', 'Limited'] as const;
    const validCrowd = ['Low', 'Moderate', 'High'] as const;

    const elevatorStatus = validElevators.includes(body.elevatorStatus as (typeof validElevators)[number])
      ? (body.elevatorStatus as (typeof validElevators)[number])
      : 'Working';
    const escalatorStatus = validEscalators.includes(body.escalatorStatus as (typeof validEscalators)[number])
      ? (body.escalatorStatus as (typeof validEscalators)[number])
      : 'Working';
    const washroomCleanliness = validWashrooms.includes(body.washroomCleanliness as (typeof validWashrooms)[number])
      ? (body.washroomCleanliness as (typeof validWashrooms)[number])
      : 'Clean';
    const lastMileStand = validLastMile.includes(body.lastMileStand as (typeof validLastMile)[number])
      ? (body.lastMileStand as (typeof validLastMile)[number])
      : 'Available';
    const crowdLevel = validCrowd.includes(body.crowdLevel as (typeof validCrowd)[number])
      ? (body.crowdLevel as (typeof validCrowd)[number])
      : 'Moderate';
    const note =
      typeof body.note === 'string'
        ? body.note.replace(/[<>]/g, '').trim().slice(0, 220)
        : '';

    const entry: StationAuditEntry = {
      id: `audit-${Date.now()}`,
      stationId,
      stationName: stationName.replace(/[<>]/g, '').slice(0, 100),
      cityId,
      elevatorStatus,
      escalatorStatus,
      washroomCleanliness,
      lastMileStand,
      crowdLevel,
      note: note || 'Commuter field verification logged.',
      reportedAt: new Date().toISOString(),
    };

    stationAuditsStore.unshift(entry);
    if (stationAuditsStore.length > 100) {
      stationAuditsStore.length = 100;
    }

    res.status(201).json({ audit: entry });
  });

  // Search & Filter full Indian Railways catalog (all categories, zones, station codes & numbers)
  app.get('/api/railways/trains', (req, res) => {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const rawCategory =
      typeof req.query.category === 'string' ? req.query.category.trim().slice(0, 40) : 'ALL';
    const rawZone =
      typeof req.query.zone === 'string' ? req.query.zone.trim().toUpperCase().slice(0, 12) : 'ALL';
    const rawCityId =
      typeof req.query.cityId === 'string' ? req.query.cityId.trim().toLowerCase().slice(0, 32) : 'ALL';

    if (rawQuery && !/^[a-zA-Z0-9\s\-–().'/]+$/.test(rawQuery)) {
      res.status(400).json({ error: 'Invalid search characters in query parameter.' });
      return;
    }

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

    res.json({
      totalCatalog: INDIAN_RAILWAY_CORRIDORS.length,
      matchCount: matches.length,
      categories: categoryCounts,
      zones: zoneCounts,
      trains: matches,
    });
  });

  // Live Indian Railways & Namo Bharat RRTS Running Status, Platform Prediction & Coach Composition
  const FEATURED_TRAIN_NUMBERS = ['22436', '12952', '20608', '82502', '12050', '12302', '12622', '22504', '52451', 'RRTS-01'];

  app.get('/api/railways/running-status', (req, res) => {
    const rawTrain = typeof req.query.trainNumber === 'string' ? req.query.trainNumber.trim().toUpperCase() : '22436';
    if (!/^[A-Z0-9-]{2,12}$/.test(rawTrain)) {
      res.status(400).json({ error: 'Invalid train number format. Enter a 5-digit Indian Railways train number or RRTS-01.' });
      return;
    }

    const istClock = new Date().toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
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
      res.json({
        foundInLiveSchedule: false,
        trainNumber: rawTrain,
        generatedAtIst: istClock,
        totalCatalog: INDIAN_RAILWAY_CORRIDORS.length,
        message: `Train #${rawTrain} is outside our ${INDIAN_RAILWAY_CORRIDORS.length}-train curated national directory. Launch official Indian Railways NTES or run a live web verification lookup.`,
        ntesUrl: 'https://enquiry.indianrail.gov.in/mntes/',
        pnrUrl: 'https://www.indianrail.gov.in/enquiry/PNR/PnrEnquiry.html',
        featuredTrainNumbers: featuredTrainOptions,
      });
      return;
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

    res.json({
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
  });

  // Optional live lookup via Gemini Search grounding for any 5-digit Indian Railways train number
  app.post('/api/railways/live-lookup', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'Live railway web lookup requires GEMINI_API_KEY on the server. Use the official NTES link instead.',
      });
      return;
    }

    const body = (req.body ?? {}) as { trainNumber?: string };
    const rawTrain = typeof body.trainNumber === 'string' ? body.trainNumber.trim().toUpperCase() : '';
    if (!/^[A-Z0-9-]{2,12}$/.test(rawTrain)) {
      res.status(400).json({ error: 'Invalid train number format.' });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    try {
      const response = await generateContentWithFallback(
        ai,
        `Look up Indian Railways train number ${rawTrain}. Provide the official train name, category (e.g., Vande Bharat, Rajdhani, Shatabdi, Superfast, Mail/Express, Passenger), origin and destination stations with codes, zone, key intermediate stops, scheduled departure/arrival IST times, and typical coach classes. Keep it concise and factual.`,
        { tools: [{ googleSearch: {} }] }
      );
      res.json({
        trainNumber: rawTrain,
        summary: response.text ?? 'No schedule details found for this train number.',
      });
    } catch {
      res.status(500).json({ error: 'Live Indian Railways lookup temporarily unavailable.' });
    }
  });

  // Live 2026 transit & fare verification via Gemini + Google Search grounding
  app.post('/api/network-status/verify', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'Live search verification requires GEMINI_API_KEY in server secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as { cityName?: string; topic?: string };
    const cityName = body.cityName?.trim() || 'Delhi NCR';
    const topic = body.topic?.trim() || 'latest metro rail operational lines, ticket prices, suburban trains, and service updates';

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    try {
      const response = await generateContentWithFallback(
        ai,
        `Check the latest 2026 public transport information for ${cityName}, India, focusing on: ${topic}. Provide exact current INR ticket fare slabs, newly opened lines or Indian Railways trains (like Vande Bharat/Namo Bharat), and any major maintenance or route updates. Keep it concise, factual, and organized with bullet points.`,
        { tools: [{ googleSearch: {} }] }
      );

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources: Array<{ title: string; uri: string }> = [];
      for (const ch of chunks) {
        const web = (ch as { web?: { title?: string; uri?: string } }).web;
        if (web?.uri) {
          sources.push({ title: web.title || web.uri, uri: web.uri });
        }
      }

      res.json({
        cityName,
        topic,
        summaryMarkdown: response.text || 'No live updates returned.',
        sources: sources.slice(0, 8),
        queriedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Live verification request failed.';
      res.status(500).json({ error: message });
    }
  });

  // Mindtrip.ai-style Itinerary, Transit & Hotel Planner with real INR pricing & Search Grounding
  app.post('/api/travel-planner/mindtrip', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    const body = (req.body ?? {}) as {
      cityName?: string;
      days?: number;
      budgetTier?: string;
      interests?: string;
      originCity?: string;
    };

    const cityName = body.cityName?.trim() || 'Delhi (NCR)';
    const days = Math.min(5, Math.max(1, Number(body.days) || 2));
    const budgetTier = body.budgetTier || 'Mid-Range';
    const interests = body.interests?.trim() || 'heritage landmarks, local food, metro-connected neighborhoods';
    const originCity = body.originCity?.trim() || '';

    if (!apiKey) {
      res.status(503).json({
        error: 'Live Mindtrip AI planning requires GEMINI_API_KEY; use the curated instant itinerary below.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const prompt = [
      `Create a detailed ${days}-day transit-first travel & hotel itinerary for ${cityName}, India${originCity ? ` (travelling from ${originCity})` : ''}.`,
      `Budget preference: ${budgetTier}. Focus: ${interests}.`,
      `Use 2026 Indian pricing in INR (₹) for every item: Metro/Bus/Water Metro/Suburban rail ticket fares, Indian Railways Vande Bharat/Express options if intercity applies, transit-adjacent hotel nightly rates, and monument/attraction entry fees.`,
      `Return ONLY valid raw JSON (no markdown fences) matching this shape:`,
      `{`,
      `  "tripTitle": "string",`,
      `  "overview": "string",`,
      `  "estimatedTotalInr": number,`,
      `  "costBreakdown": { "transitInr": number, "stayInr": number, "activitiesAndFoodInr": number },`,
      `  "recommendedHotels": [{ "name": "string", "neighborhood": "string", "pricePerNightInr": number, "nearestStation": "string", "walkMinutes": number, "lat": number, "lng": number }],`,
      `  "days": [{ "dayNumber": number, "theme": "string", "stops": [{ "time": "string", "placeName": "string", "transitMode": "string", "nearestStation": "string", "ticketFareInr": number, "entryOrFoodInr": number, "notes": "string", "lat": number, "lng": number }] }]`,
      `}`,
    ].join('\n');

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const rawText = (response.text || '').trim();
      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      let parsed: unknown = null;
      try {
        parsed = JSON.parse(cleaned);
      } catch {
        const match = cleaned.match(/\{[\s\S]*\}/);
        if (match) {
          parsed = JSON.parse(match[0]);
        }
      }

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources: Array<{ title: string; uri: string }> = [];
      for (const ch of chunks) {
        const web = (ch as { web?: { title?: string; uri?: string } }).web;
        if (web?.uri) {
          sources.push({ title: web.title || web.uri, uri: web.uri });
        }
      }

      res.json({
        plan: parsed,
        rawText: parsed ? undefined : rawText,
        sources: sources.slice(0, 8),
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate itinerary.';
      res.status(500).json({ error: message });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';

    // When HMR is disabled in AI Studio preview, serve a WebSocket-free Vite client shim
    // that preserves CSS injection (updateStyle/removeStyle) and import.meta.hot without opening a WebSocket.
    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`India Transit Atlas server listening on port ${PORT}`);
  });
}

createApp();
