import { City, ComingSoonCity, Station, TransitLine, TransitSystem } from '../types/transit';

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function triggerFileDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Generates an RFC 7946 GeoJSON FeatureCollection containing all transit corridor
 * LineStrings, verified Station Points, and Future Pipeline markers.
 * Note: GeoJSON coordinate order is strictly [longitude, latitude].
 */
export function buildAtlasGeoJson(params: {
  cities: City[];
  comingSoonCities: ComingSoonCity[];
  systems: TransitSystem[];
  lines: TransitLine[];
  stations: Station[];
}) {
  const cityById = new Map(params.cities.map((c) => [c.id, c]));
  const systemById = new Map(params.systems.map((s) => [s.id, s]));

  const features: Array<{
    type: 'Feature';
    geometry: {
      type: 'LineString' | 'Point';
      coordinates: number[] | number[][];
    };
    properties: Record<string, unknown>;
  }> = [];

  for (const line of params.lines) {
    if (line.coordinatesPath.length < 2) continue;
    const city = cityById.get(line.cityId);
    const sys = systemById.get(line.systemId);
    features.push({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: line.coordinatesPath.map(([lat, lng]) => [lng, lat]),
      },
      properties: {
        featureType: 'transit_line',
        id: line.id,
        name: line.name,
        lineCode: line.lineCode,
        city: city?.name ?? line.cityId,
        system: sys?.name ?? line.systemId,
        status: line.status,
        lengthKm: line.lengthKm,
        stationCount: line.stationCount,
        startStation: line.startStation,
        terminalStation: line.terminalStation,
        colorHex: line.colorHex,
        openingDate: line.openingDate,
      },
    });
  }

  for (const st of params.stations) {
    const city = cityById.get(st.cityId);
    const sys = systemById.get(st.systemId);
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [st.longitude, st.latitude],
      },
      properties: {
        featureType: 'station',
        id: st.id,
        name: st.name,
        city: city?.name ?? st.cityId,
        system: sys?.name ?? st.systemId,
        stationType: st.stationType,
        isInterchange: st.isInterchange,
        interchangeModes: st.interchangeModes,
        openedYear: st.openedYear,
        status: st.status,
      },
    });
  }

  for (const cs of params.comingSoonCities) {
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [cs.coordinates[1], cs.coordinates[0]],
      },
      properties: {
        featureType: 'future_pipeline',
        id: cs.id,
        name: cs.name,
        state: cs.state,
        systemName: cs.systemName,
        phase1Km: cs.phase1Km,
        stationsPlanned: cs.stationsPlanned,
        expectedLaunch: cs.expectedLaunch,
        currentStage: cs.currentStage,
      },
    });
  }

  return {
    type: 'FeatureCollection',
    name: 'India_Transit_Atlas_2026',
    generatedAt: new Date().toISOString(),
    features,
  };
}

export function buildSystemsCsv(systems: TransitSystem[], cities: City[]): string {
  const cityMap = new Map(cities.map((c) => [c.id, c]));
  const headers = [
    'id',
    'name',
    'city',
    'state',
    'mode_id',
    'operator',
    'status',
    'operational_km',
    'under_construction_km',
    'total_stations',
    'fare_range_inr',
    'daily_ridership_avg',
    'ridership_date',
    'data_as_of',
  ];

  const rows = systems.map((s) => {
    const city = cityMap.get(s.cityId);
    return [
      s.id,
      s.name,
      city?.name ?? s.cityId,
      city?.state ?? '',
      s.modeId,
      s.operator,
      s.status,
      s.operationalLengthKm,
      s.underConstructionKm,
      s.totalStations,
      s.fareRangeInr,
      s.dailyRidershipAvg ?? '',
      s.ridershipDate,
      s.dataAsOf,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

export function buildStationsCsv(stations: Station[], cities: City[], systems: TransitSystem[]): string {
  const cityMap = new Map(cities.map((c) => [c.id, c]));
  const sysMap = new Map(systems.map((s) => [s.id, s]));
  const headers = [
    'id',
    'name',
    'city',
    'system',
    'latitude',
    'longitude',
    'station_type',
    'is_interchange',
    'interchange_modes',
    'opened_year',
    'status',
  ];

  const rows = stations.map((st) => {
    const city = cityMap.get(st.cityId);
    const sys = sysMap.get(st.systemId);
    return [
      st.id,
      st.name,
      city?.name ?? st.cityId,
      sys?.name ?? st.systemId,
      st.latitude,
      st.longitude,
      st.stationType,
      st.isInterchange,
      st.interchangeModes.join('; '),
      st.openedYear,
      st.status,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}
