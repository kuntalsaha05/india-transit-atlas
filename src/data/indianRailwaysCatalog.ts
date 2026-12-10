import {
  IndianRailwayCategory,
  IndianRailwayCorridor,
  IndianRailwayStop,
} from '../types/transit';
import { EXPRESS_AND_REGIONAL_TRAINS } from './railways/expressAndRegionalTrains';
import { HERITAGE_AND_COMMUTER_TRAINS } from './railways/heritageAndCommuterTrains';
import { PREMIER_TRAINS } from './railways/premierTrains';
import { ZONAL_AND_REGIONAL_TRAINS } from './railways/zonalAndRegionalTrains';

export const INDIAN_RAILWAY_CORRIDORS: IndianRailwayCorridor[] = [
  ...PREMIER_TRAINS,
  ...EXPRESS_AND_REGIONAL_TRAINS,
  ...HERITAGE_AND_COMMUTER_TRAINS,
  ...ZONAL_AND_REGIONAL_TRAINS,
];

export const RAILWAY_CATEGORY_ORDER: IndianRailwayCategory[] = [
  'Vande Bharat',
  'Vande Bharat Sleeper',
  'Namo Bharat RRTS',
  'Rajdhani',
  'Gatimaan',
  'Shatabdi',
  'Tejas',
  'Duronto',
  'Garib Rath',
  'Humsafar',
  'Double Decker',
  'Sampark Kranti',
  'Amrit Bharat',
  'Jan Shatabdi',
  'Superfast Express',
  'Mail / Express',
  'Intercity Express',
  'Heritage Mountain Rail',
  'Passenger / MEMU',
];

export const RAILWAY_ZONES: { code: string; name: string }[] = [
  { code: 'NR', name: 'Northern Railway' },
  { code: 'WR', name: 'Western Railway' },
  { code: 'CR', name: 'Central Railway' },
  { code: 'SR', name: 'Southern Railway' },
  { code: 'ER', name: 'Eastern Railway' },
  { code: 'SCR', name: 'South Central Railway' },
  { code: 'SER', name: 'South Eastern Railway' },
  { code: 'SWR', name: 'South Western Railway' },
  { code: 'NWR', name: 'North Western Railway' },
  { code: 'NCR', name: 'North Central Railway' },
  { code: 'ECR', name: 'East Central Railway' },
  { code: 'ECoR', name: 'East Coast Railway' },
  { code: 'NFR', name: 'Northeast Frontier Railway' },
  { code: 'WCR', name: 'West Central Railway' },
  { code: 'SECR', name: 'South East Central Railway' },
  { code: 'NER', name: 'North Eastern Railway' },
  { code: 'KRCL', name: 'Konkan Railway' },
  { code: 'NCRTC', name: 'NCRTC (Namo Bharat RRTS)' },
];

export function filterIndianRailways(
  trains: IndianRailwayCorridor[],
  options: {
    query?: string;
    category?: string;
    zone?: string;
    cityId?: string;
  }
): IndianRailwayCorridor[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const cat = (options.category ?? 'ALL').trim().toLowerCase();
  const zone = (options.zone ?? 'ALL').trim().toUpperCase();
  const cityId = (options.cityId ?? 'ALL').trim().toLowerCase();

  return trains.filter((t) => {
    if (cat !== 'all' && t.trainType.toLowerCase() !== cat) return false;
    if (zone !== 'ALL' && (t.zone ?? '').toUpperCase() !== zone) return false;
    if (
      cityId !== 'all' &&
      t.fromCityId.toLowerCase() !== cityId &&
      t.toCityId.toLowerCase() !== cityId
    ) {
      return false;
    }
    if (!q) return true;

    const haystacks = [
      t.trainNumber,
      t.trainName,
      t.trainType,
      t.zone ?? '',
      t.zoneName ?? '',
      t.fromCode ?? '',
      t.toCode ?? '',
      t.fromStation,
      t.toStation,
      t.routeHighlight ?? '',
      ...(t.stops?.flatMap((s) => [s.stationCode, s.stationName]) ?? []),
    ];
    return haystacks.some((h) => h.toLowerCase().includes(q));
  });
}

export function resolveCoachComposition(train: IndianRailwayCorridor): string[] {
  if (train.coachComposition && train.coachComposition.length > 0) {
    return train.coachComposition;
  }
  switch (train.trainType) {
    case 'Vande Bharat':
      return ['DTC-C1', 'C2', 'C3', 'EC1', 'C4', 'C5', 'C6', 'DTC-C7'];
    case 'Shatabdi':
    case 'Tejas':
    case 'Gatimaan':
      return ['WAP-7', 'EOG', 'EC1', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'EOG'];
    case 'Rajdhani':
    case 'Duronto':
      return ['WAP-7', 'EOG', 'H1', 'A1', 'A2', 'PC', 'B1', 'B2', 'B3', 'B4', 'B5', 'EOG'];
    case 'Garib Rath':
      return ['WAP-7', 'EOG', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'EOG'];
    case 'Double Decker':
      return ['WAP-7', 'EOG', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'EOG'];
    case 'Passenger / MEMU':
      return ['MC-1', 'TC-2', 'TC-3', 'MC-4', 'TC-5', 'TC-6', 'TC-7', 'MC-8'];
    case 'Heritage Mountain Rail':
      return ['LOCO', 'FC-1', 'SL-2', 'SL-3', 'SLR'];
    default:
      return ['WAP-7', 'SLR', 'GS1', 'S1', 'S2', 'S3', 'S4', 'B1', 'B2', 'B3', 'A1', 'EOG'];
  }
}

export function resolveTrainStops(train: IndianRailwayCorridor): IndianRailwayStop[] {
  if (train.stops && train.stops.length > 0) {
    return train.stops;
  }
  const fromCode = train.fromCode || train.fromStation.slice(0, 4).toUpperCase();
  const toCode = train.toCode || train.toStation.slice(0, 4).toUpperCase();
  return [
    {
      stationCode: fromCode,
      stationName: train.fromStation.replace(/\s*\([^)]*\)/g, ''),
      scheduledTimeIst: train.departureTimeIst,
      distanceKm: 0,
      predictedPlatform: 'PF 1',
      haltMin: 0,
    },
    {
      stationCode: 'ENRT',
      stationName: 'En-route Major Junction',
      scheduledTimeIst: 'Mid-Run',
      distanceKm: Math.round(train.distanceKm * 0.5),
      predictedPlatform: 'PF 2',
      haltMin: 3,
    },
    {
      stationCode: toCode,
      stationName: train.toStation.replace(/\s*\([^)]*\)/g, ''),
      scheduledTimeIst: train.arrivalTimeIst,
      distanceKm: train.distanceKm,
      predictedPlatform: 'PF 1',
      haltMin: 0,
    },
  ];
}
