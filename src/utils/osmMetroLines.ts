export interface OsmMetroLine {
  id: string;
  cityId: string;
  name: string;
  shortCode: string;
  colorHex: string;
  status: 'Operational' | 'Under Construction';
  mode: 'metro' | 'monorail' | 'rrts' | 'light_rail';
  operator?: string;
  segments: [number, number][][];
  wayCount: number;
  pointCount: number;
  source: 'osm-overpass';
}

export interface OsmMetroLinesResponse {
  cityId: string;
  source: 'osm-overpass' | 'unavailable';
  cached?: boolean;
  mirror?: string;
  fetchedAt: string;
  lineCount: number;
  lines: OsmMetroLine[];
}

export interface CityBBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

// Strict allowlist of India metro city bounding boxes (prevents SSRF & Overpass injection)
export const OSM_METRO_CITY_BBOXES: Record<string, CityBBox> = {
  delhi: { south: 28.38, west: 76.95, north: 28.82, east: 77.56 },
  mumbai: { south: 18.88, west: 72.77, north: 19.32, east: 73.08 },
  bengaluru: { south: 12.78, west: 77.44, north: 13.12, east: 77.79 },
  kolkata: { south: 22.43, west: 88.28, north: 22.69, east: 88.50 },
  chennai: { south: 12.90, west: 80.08, north: 13.22, east: 80.34 },
  hyderabad: { south: 17.32, west: 78.34, north: 17.54, east: 78.60 },
  kochi: { south: 9.91, west: 76.23, north: 10.14, east: 76.40 },
  ahmedabad: { south: 22.95, west: 72.46, north: 23.27, east: 72.70 },
  pune: { south: 18.45, west: 73.71, north: 18.66, east: 73.96 },
  nagpur: { south: 21.04, west: 78.96, north: 21.24, east: 79.18 },
  lucknow: { south: 26.74, west: 80.84, north: 26.94, east: 81.03 },
  jaipur: { south: 26.85, west: 75.72, north: 26.96, east: 75.86 },
  kanpur: { south: 26.39, west: 80.20, north: 26.55, east: 80.42 },
  agra: { south: 27.14, west: 77.96, north: 27.22, east: 78.09 },
  indore: { south: 22.66, west: 75.78, north: 22.80, east: 75.94 },
  patna: { south: 25.55, west: 85.05, north: 25.65, east: 85.22 },
  bhopal: { south: 23.18, west: 77.36, north: 23.31, east: 77.49 },
};

// Strictly allowlisted ₹0 free public OpenStreetMap Overpass mirrors
export const OVERPASS_MIRRORS = [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
] as const;

interface MetroClassification {
  key: string;
  name: string;
  shortCode: string;
  colorHex: string;
  mode: 'metro' | 'monorail' | 'rrts' | 'light_rail';
}

const CSS_COLOR_TO_HEX: Record<string, string> = {
  red: '#DC2626',
  crimson: '#DC2626',
  yellow: '#EAB308',
  gold: '#EAB308',
  amber: '#D97706',
  blue: '#1D4ED8',
  darkblue: '#1E40AF',
  royalblue: '#2563EB',
  skyblue: '#0284C7',
  deepskyblue: '#0284C7',
  aqua: '#0891B2',
  cyan: '#0891B2',
  teal: '#0F766E',
  turquoise: '#0891B2',
  green: '#16A34A',
  darkgreen: '#15803D',
  lime: '#16A34A',
  purple: '#7E22CE',
  violet: '#7C3AED',
  indigo: '#4F46E5',
  magenta: '#C026D3',
  fuchsia: '#C026D3',
  pink: '#EC4899',
  hotpink: '#EC4899',
  deeppink: '#DB2777',
  orange: '#EA580C',
  darkorange: '#EA580C',
  grey: '#64748B',
  gray: '#64748B',
  silver: '#64748B',
  brown: '#92400E',
};

export function sanitizeOsmText(raw: unknown, maxLen = 84): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[<>{}`]/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function normalizeOsmColor(rawColour: string | undefined, fallbackHex: string): string {
  if (!rawColour) return fallbackHex;
  const cleaned = rawColour.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/i.test(cleaned)) {
    // Boost ultra-pale yellows/cyans slightly so they remain crisp over OpenStreetMap light tiles
    if (cleaned === '#ffff00' || cleaned === '#ffeb3b' || cleaned === '#ffd700' || cleaned === '#ffde00') {
      return '#EAB308';
    }
    if (cleaned === '#00ffff' || cleaned === '#00e5ff') {
      return '#0891B2';
    }
    return cleaned.toUpperCase();
  }
  if (/^#[0-9a-f]{3}$/i.test(cleaned)) {
    const r = cleaned[1];
    const g = cleaned[2];
    const b = cleaned[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const stripped = cleaned.replace(/[\s_-]+/g, '');
  if (CSS_COLOR_TO_HEX[stripped]) {
    return CSS_COLOR_TO_HEX[stripped];
  }
  for (const [k, hex] of Object.entries(CSS_COLOR_TO_HEX)) {
    if (stripped.includes(k)) return hex;
  }
  return fallbackHex;
}

interface CityLineRule {
  key: string;
  name: string;
  shortCode: string;
  colorHex: string;
  mode?: 'metro' | 'monorail' | 'rrts' | 'light_rail';
  match: RegExp;
}

const CITY_LINE_RULES: Record<string, CityLineRule[]> = {
  delhi: [
    { key: 'delhi-airport-orange', name: 'Airport Express (Orange Line)', shortCode: 'AE', colorHex: '#EA580C', match: /airport\s*express|orange\s*line|yashobhoomi|oel|\bael\b/i },
    { key: 'delhi-rapid-gurugram', name: 'Rapid Metro Gurugram', shortCode: 'RM', colorHex: '#0284C7', match: /rapid\s*metro|\brmgl\b|cyber\s*city|sector\s*55.*56|phase\s*3.*sikanderpur/i },
    { key: 'delhi-yellow', name: 'Yellow Line (Line 2)', shortCode: 'YL', colorHex: '#EAB308', match: /yellow\s*line|\bline\s*2\b|samaypur|millennium\s*city|huda\s*city|\byl\b/i },
    { key: 'delhi-blue', name: 'Blue Line (Line 3 / 4)', shortCode: 'BL', colorHex: '#1D4ED8', match: /blue\s*line|\bline\s*3\b|\bline\s*4\b|dwarka\s*sector\s*21|noida\s*electronic|vaishali|\bbl\b/i },
    { key: 'delhi-red', name: 'Red Line (Line 1)', shortCode: 'RD', colorHex: '#DC2626', match: /red\s*line|\bline\s*1\b|rithala|shaheed\s*sthal|dilshad\s*garden|\brl\b/i },
    { key: 'delhi-green', name: 'Green Line (Line 5)', shortCode: 'GN', colorHex: '#16A34A', match: /green\s*line|\bline\s*5\b|inderlok.*brigadier|brigadier\s*hoshiar|mundka|bahadurgarh/i },
    { key: 'delhi-violet', name: 'Violet Line (Line 6)', shortCode: 'VL', colorHex: '#7C3AED', match: /violet\s*line|\bline\s*6\b|raja\s*nahar|ballabhgarh|escorts\s*mujesar|badarpur/i },
    { key: 'delhi-pink', name: 'Pink Line (Line 7)', shortCode: 'PK', colorHex: '#EC4899', match: /pink\s*line|\bline\s*7\b|majlis\s*park|shiv\s*vihar|maujpur|yamuna\s*vihar|mukundpur/i },
    { key: 'delhi-magenta', name: 'Magenta Line (Line 8)', shortCode: 'MG', colorHex: '#C026D3', match: /magenta\s*line|\bline\s*8\b|janakpuri\s*west.*botanical|botanical.*janakpuri|krishna\s*park/i },
    { key: 'delhi-grey', name: 'Grey Line (Line 9)', shortCode: 'GY', colorHex: '#64748B', match: /grey\s*line|gray\s*line|\bline\s*9\b|dhansa|najafgarh/i },
  ],
  mumbai: [
    { key: 'mumbai-monorail', name: 'Mumbai Monorail (Line 1)', shortCode: 'MONO', colorHex: '#16A34A', mode: 'monorail', match: /monorail|chembur.*sant\s*gadge|jacob\s*circle|wadala\s*depot/i },
    { key: 'mumbai-navi-1', name: 'Navi Mumbai Metro Line 1', shortCode: 'NM1', colorHex: '#0D9488', match: /navi\s*mumbai|belapur.*pendhar|pendhar.*belapur|cidco/i },
    { key: 'mumbai-m3-aqua', name: 'Mumbai Metro Line 3 (Aqua Line)', shortCode: 'M3', colorHex: '#0891B2', match: /line\s*3\b|aqua\s*line|colaba|cuffe\s*parade|aarey\s*jvlr|seepz|bkc.*aarey|mmrcl/i },
    { key: 'mumbai-m2b-yellow', name: 'Mumbai Metro Line 2B (Yellow Line)', shortCode: '2B', colorHex: '#CA8A04', match: /line\s*2b\b|\b2b\b|mandale/i },
    { key: 'mumbai-m2a-yellow', name: 'Mumbai Metro Line 2A (Yellow Line)', shortCode: '2A', colorHex: '#EAB308', match: /line\s*2a?\b|\b2a\b|yellow\s*line|dahisar.*andheri\s*west|dn\s*nagar.*dahisar/i },
    { key: 'mumbai-m7-red', name: 'Mumbai Metro Line 7 (Red Line)', shortCode: 'M7', colorHex: '#DC2626', match: /line\s*7a?\b|red\s*line|gundavali|dahisar\s*east.*gundavali/i },
    { key: 'mumbai-m1-blue', name: 'Mumbai Metro Line 1 (Blue Line)', shortCode: 'M1', colorHex: '#0284C7', match: /line\s*1\b|blue\s*line|versova|ghatkopar|mmopl/i },
    { key: 'mumbai-m4-green', name: 'Mumbai Metro Line 4 (Green Line)', shortCode: 'M4', colorHex: '#15803D', match: /line\s*4\b|green\s*line|kasarvadavali|wadala.*thane/i },
    { key: 'mumbai-m6-pink', name: 'Mumbai Metro Line 6 (Pink Line)', shortCode: 'M6', colorHex: '#EC4899', match: /line\s*6\b|pink\s*line|swami\s*samarth|kanjurmarg/i },
    { key: 'mumbai-m9-red', name: 'Mumbai Metro Line 9 (Red Extension)', shortCode: 'M9', colorHex: '#B91C1C', match: /line\s*9\b|mira.*bhayandar/i },
  ],
  bengaluru: [
    { key: 'blr-purple', name: 'Namma Metro Purple Line', shortCode: 'PPL', colorHex: '#7E22CE', match: /purple|whitefield|challaghatta|kadugodi|kengeri|east.?west|reach\s*[12][ab]?|underground\s*ug1|\bug1\b/i },
    { key: 'blr-green', name: 'Namma Metro Green Line', shortCode: 'GRN', colorHex: '#15803D', match: /green|madavara|nagasandra|silk\s*institute|north.?south|reach\s*[34][ab]?|underground\s*ug2|\bug2\b/i },
    { key: 'blr-yellow', name: 'Namma Metro Yellow Line', shortCode: 'YLL', colorHex: '#EAB308', match: /yellow|bommasandra|rv\s*road.*bommasandra|electronic\s*city|\br5\b|reach\s*5/i },
    { key: 'blr-pink', name: 'Namma Metro Pink Line', shortCode: 'PNK', colorHex: '#EC4899', match: /pink|kalena\s*agrahara|nagawara|\br6\b|reach\s*6/i },
    { key: 'blr-blue', name: 'Namma Metro Blue Line (ORR–Airport)', shortCode: 'BLU', colorHex: '#1D4ED8', match: /blue|silk\s*board.*kr\s*pur|airport\s*line|hebbal.*kia|phase\s*2[ab]/i },
  ],
  kolkata: [
    { key: 'kol-blue', name: 'Kolkata Metro Blue Line (Line 1)', shortCode: 'KBL', colorHex: '#1D4ED8', match: /blue\s*line|\bline\s*1\b|dakshineswar|kavi\s*subhash|north.?south/i },
    { key: 'kol-green', name: 'Kolkata Metro Green Line (Line 2)', shortCode: 'KGL', colorHex: '#16A34A', match: /green\s*line|\bline\s*2\b|howrah\s*maidan|salt\s*lake|sector\s*v|east.?west/i },
    { key: 'kol-purple', name: 'Kolkata Metro Purple Line (Line 3)', shortCode: 'KPL', colorHex: '#7E22CE', match: /purple\s*line|\bline\s*3\b|joka|majerhat|taratala/i },
    { key: 'kol-yellow', name: 'Kolkata Metro Yellow Line (Line 4)', shortCode: 'KYL', colorHex: '#EAB308', match: /yellow\s*line|\bline\s*4\b|noapara.*barasat|biman\s*bandar|jessore/i },
    { key: 'kol-pink', name: 'Kolkata Metro Pink Line (Line 5)', shortCode: 'KPK', colorHex: '#EC4899', match: /pink\s*line|\bline\s*5\b|baranagar.*barrackpore/i },
    { key: 'kol-orange', name: 'Kolkata Metro Orange Line (Line 6)', shortCode: 'KOL', colorHex: '#EA580C', match: /orange\s*line|\bline\s*6\b|hemanta|ruby|beleghata|new\s*garia.*airport/i },
  ],
  chennai: [
    { key: 'chn-blue', name: 'Chennai Metro Blue Line (Line 1)', shortCode: 'CBL', colorHex: '#1D4ED8', match: /blue\s*line|\bline\s*1\b|wimco|airport|washermenpet|tiruvottiyur/i },
    { key: 'chn-green', name: 'Chennai Metro Green Line (Line 2)', shortCode: 'CGL', colorHex: '#16A34A', match: /green\s*line|\bline\s*2\b|st\.?\s*thomas|koyambedu|anna\s*nagar/i },
    { key: 'chn-purple', name: 'Chennai Metro Purple Line (Corridor 3)', shortCode: 'CPL', colorHex: '#7E22CE', match: /purple\s*line|corridor\s*3|\bline\s*3\b|madhavaram.*sipcot/i },
    { key: 'chn-orange', name: 'Chennai Metro Orange / Yellow Line (Corridor 4)', shortCode: 'COL', colorHex: '#EA580C', match: /orange\s*line|yellow\s*line|corridor\s*4|\bline\s*4\b|lighthouse.*poonamallee/i },
    { key: 'chn-red', name: 'Chennai Metro Red Line (Corridor 5)', shortCode: 'CRL', colorHex: '#DC2626', match: /red\s*line|corridor\s*5|\bline\s*5\b|sholinganallur/i },
  ],
  hyderabad: [
    { key: 'hyd-red', name: 'Hyderabad Metro Red Line (Corridor 1)', shortCode: 'HRL', colorHex: '#DC2626', match: /red\s*line|corridor\s*1|\bline\s*1\b|miyapur|l\.?b\.?\s*nagar/i },
    { key: 'hyd-green', name: 'Hyderabad Metro Green Line (Corridor 2)', shortCode: 'HGL', colorHex: '#15803D', match: /green\s*line|corridor\s*2|\bline\s*2\b|\bjbs\b|\bmgbs\b|falaknuma/i },
    { key: 'hyd-blue', name: 'Hyderabad Metro Blue Line (Corridor 3)', shortCode: 'HBL', colorHex: '#1D4ED8', match: /blue\s*line|corridor\s*3|\bline\s*3\b|nagole|raidurg|hitec/i },
  ],
  kochi: [
    { key: 'kochi-aqua', name: 'Kochi Metro Line 1 (Aqua / Blue)', shortCode: 'KM1', colorHex: '#0891B2', match: /line\s*1|aluva|thrippunithura|pettah|aqua|blue|kochi\s*metro/i },
    { key: 'kochi-pink', name: 'Kochi Metro Pink Line (Phase 2)', shortCode: 'KM2', colorHex: '#EC4899', match: /pink|line\s*2|kakkanad|infopark/i },
  ],
  ahmedabad: [
    { key: 'adi-blue', name: 'Ahmedabad Metro Blue Line (East–West)', shortCode: 'ABL', colorHex: '#1D4ED8', match: /blue\s*line|east.?west|thaltej|vastral/i },
    { key: 'adi-red', name: 'Ahmedabad Metro Red Line (North–South)', shortCode: 'ARL', colorHex: '#DC2626', match: /red\s*line|north.?south|\bapmc\b|motera|gandhinagar|gyaspur/i },
    { key: 'adi-yellow', name: 'Ahmedabad–Gandhinagar Yellow Line', shortCode: 'AYL', colorHex: '#EAB308', match: /yellow\s*line|mahatma\s*mandir|sector\s*1/i },
    { key: 'adi-violet', name: 'GIFT City Violet Spur', shortCode: 'AVL', colorHex: '#7C3AED', match: /violet|gift\s*city/i },
  ],
  pune: [
    { key: 'pune-purple', name: 'Pune Metro Purple Line (Line 1)', shortCode: 'PPL', colorHex: '#7E22CE', match: /purple|\bline\s*1\b|pcmc|pimpri|swargate|north.?south/i },
    { key: 'pune-aqua', name: 'Pune Metro Aqua Line (Line 2)', shortCode: 'PAQ', colorHex: '#0891B2', match: /aqua|\bline\s*2\b|vanaz|ramwadi|east.?west/i },
    { key: 'pune-red', name: 'Pune Metro Line 3 (Hinjewadi)', shortCode: 'PL3', colorHex: '#DC2626', match: /\bline\s*3\b|red|hinjewadi|puneri/i },
  ],
  nagpur: [
    { key: 'nag-orange', name: 'Nagpur Metro Orange Line (N–S)', shortCode: 'NOL', colorHex: '#EA580C', match: /orange|north.?south|automotive|khapri|\bline\s*1\b/i },
    { key: 'nag-aqua', name: 'Nagpur Metro Aqua Line (E–W)', shortCode: 'NAL', colorHex: '#0891B2', match: /aqua|east.?west|prajapati|lokmanya|\bline\s*2\b/i },
  ],
  lucknow: [
    { key: 'lko-red', name: 'Lucknow Metro Red Line (N–S)', shortCode: 'LRL', colorHex: '#DC2626', match: /red|north.?south|ccs|airport|munshipulia|charbagh|lucknow/i },
    { key: 'lko-blue', name: 'Lucknow Metro Blue Line (E–W)', shortCode: 'LBL', colorHex: '#1D4ED8', match: /blue|east.?west|vasant\s*kunj/i },
  ],
  jaipur: [
    { key: 'jpr-pink', name: 'Jaipur Metro Pink Line', shortCode: 'JPL', colorHex: '#EC4899', match: /pink|mansarovar|badi\s*chaupar|\bline\s*1\b|jaipur/i },
    { key: 'jpr-orange', name: 'Jaipur Metro Orange Line', shortCode: 'JOL', colorHex: '#EA580C', match: /orange|\bline\s*2\b|sitapura/i },
  ],
  kanpur: [
    { key: 'knp-orange', name: 'Kanpur Metro Orange Line', shortCode: 'KMO', colorHex: '#EA580C', match: /orange|corridor\s*1|\bline\s*1\b|iit\s*kanpur|motijheel|naubasta|kanpur/i },
    { key: 'knp-blue', name: 'Kanpur Metro Blue Line', shortCode: 'KMB', colorHex: '#1D4ED8', match: /blue|corridor\s*2|\bline\s*2\b|barra/i },
  ],
  agra: [
    { key: 'agr-yellow', name: 'Agra Metro Yellow Line', shortCode: 'AGY', colorHex: '#EAB308', match: /yellow|corridor\s*1|\bline\s*1\b|taj\s*east|sikandra|agra/i },
    { key: 'agr-blue', name: 'Agra Metro Blue Line', shortCode: 'AGB', colorHex: '#1D4ED8', match: /blue|corridor\s*2|\bline\s*2\b|kalindi/i },
  ],
  indore: [
    { key: 'ind-yellow', name: 'Indore Metro Yellow Line', shortCode: 'INY', colorHex: '#EAB308', match: /yellow|ring|super\s*corridor|gandhi\s*nagar|indore/i },
  ],
  patna: [
    { key: 'pat-blue', name: 'Patna Metro Blue Line', shortCode: 'PMB', colorHex: '#1D4ED8', match: /blue|isbt|malahi\s*pakri|patna/i },
  ],
  bhopal: [
    { key: 'bho-orange', name: 'Bhoj Metro Orange Line', shortCode: 'BMO', colorHex: '#EA580C', match: /orange|subhash\s*nagar|aiims|rani\s*kamalapati|bhopal|bhoj/i },
  ],
};

// Default primary line for single-line metro cities when OSM ways lack individual relation/name tags
const SINGLE_LINE_CITY_DEFAULTS: Record<string, MetroClassification> = {
  kochi: { key: 'kochi-aqua', name: 'Kochi Metro Line 1 (Aqua / Blue)', shortCode: 'KM1', colorHex: '#0891B2', mode: 'metro' },
  lucknow: { key: 'lko-red', name: 'Lucknow Metro Red Line (N–S)', shortCode: 'LRL', colorHex: '#DC2626', mode: 'metro' },
  jaipur: { key: 'jpr-pink', name: 'Jaipur Metro Pink Line', shortCode: 'JPL', colorHex: '#EC4899', mode: 'metro' },
  kanpur: { key: 'knp-orange', name: 'Kanpur Metro Orange Line', shortCode: 'KMO', colorHex: '#EA580C', mode: 'metro' },
  agra: { key: 'agr-yellow', name: 'Agra Metro Yellow Line', shortCode: 'AGY', colorHex: '#EAB308', mode: 'metro' },
  indore: { key: 'ind-yellow', name: 'Indore Metro Yellow Line', shortCode: 'INY', colorHex: '#EAB308', mode: 'metro' },
  patna: { key: 'pat-blue', name: 'Patna Metro Blue Line', shortCode: 'PMB', colorHex: '#1D4ED8', mode: 'metro' },
  bhopal: { key: 'bho-orange', name: 'Bhoj Metro Orange Line', shortCode: 'BMO', colorHex: '#EA580C', mode: 'metro' },
};

export function classifyIndianMetroLine(
  cityId: string,
  tags: Record<string, string | undefined>
): MetroClassification | null {
  const name = sanitizeOsmText(tags.name || tags['name:en'] || '', 96);
  const ref = sanitizeOsmText(tags.ref || '', 32);
  const colour = sanitizeOsmText(tags.colour || tags.color || '', 32);
  const from = sanitizeOsmText(tags.from || '', 48);
  const to = sanitizeOsmText(tags.to || '', 48);
  const network = sanitizeOsmText(tags.network || tags.operator || '', 64);
  const routeType = (tags.route || tags.railway || '').toLowerCase();

  const haystack = `${name} ${ref} ${colour} ${from} ${to} ${network}`.trim();

  // Exclude separate non-DMRC systems (Noida Aqua Line / NMRC, Namo Bharat RRTS / NCRTC) from Delhi Metro line lists
  if (
    cityId === 'delhi' &&
    /aqua\s*line|noida\s*metro|\bnmrc\b|sector\s*51.*depot|depot.*sector\s*51|rrts|namo\s*bharat|rapid\s*x|ncrtc|meerut/i.test(
      haystack
    )
  ) {
    return null;
  }

  const rules = CITY_LINE_RULES[cityId] ?? [];

  for (const rule of rules) {
    if (rule.match.test(haystack)) {
      return {
        key: rule.key,
        name: rule.name,
        shortCode: rule.shortCode,
        colorHex: rule.colorHex,
        mode: rule.mode ?? (routeType === 'monorail' ? 'monorail' : routeType === 'light_rail' ? 'light_rail' : 'metro'),
      };
    }
  }

  // Fallback for valid named OSM metro relations not matched by explicit rules
  if (name || ref) {
    // Strip direction suffix like ": Station A -> Station B" or "(Outbound)" to merge opposing route relations
    const baseName = (name || `Metro ${ref}`)
      .split(/\s*[:|–—]\s*|\s*->\s*|\s*→\s*|\s*\(/)[0]
      .trim() || name || `Metro ${ref}`;
    const slug = baseName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);
    if (!slug) return null;

    // Color-name fallback if baseName mentions a standard line color
    const colorFromText = normalizeOsmColor(colour || baseName, '#1D4ED8');
    const code = (ref || baseName.slice(0, 3)).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'M';
    return {
      key: `${cityId}-${slug}`,
      name: baseName,
      shortCode: code,
      colorHex: colorFromText,
      mode: routeType === 'monorail' ? 'monorail' : routeType === 'light_rail' ? 'light_rail' : 'metro',
    };
  }

  if (SINGLE_LINE_CITY_DEFAULTS[cityId]) {
    return SINGLE_LINE_CITY_DEFAULTS[cityId];
  }

  return null;
}

export function buildOverpassMetroQuery(cityId: string): string | null {
  const bbox = OSM_METRO_CITY_BBOXES[cityId];
  if (!bbox) return null;
  const b = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;
  // Fast exact-tag Overpass query (avoids slow regex scans) capturing all operational metro, light_rail, and monorail routes & tracks
  return `[out:json][timeout:18];(relation["route"="subway"](${b});relation["route"="metro"](${b});relation["route"="light_rail"](${b});relation["route"="monorail"](${b});way["railway"="subway"](${b});way["railway"="light_rail"](${b});way["railway"="monorail"](${b}););out tags geom;`;
}

interface OverpassGeomNode {
  lat: number;
  lon: number;
}

interface OverpassMember {
  type?: string;
  ref?: number;
  role?: string;
  geometry?: OverpassGeomNode[];
}

interface OverpassElement {
  type: 'relation' | 'way' | 'node';
  id: number;
  tags?: Record<string, string>;
  members?: OverpassMember[];
  geometry?: OverpassGeomNode[];
}

interface OverpassPayload {
  elements?: OverpassElement[];
}

function degDistSq(a: [number, number], b: [number, number]): number {
  const dLat = a[0] - b[0];
  const dLng = a[1] - b[1];
  return dLat * dLat + dLng * dLng;
}

/**
 * Light geometric thinning: removes redundant micro-nodes < ~14m apart along straight track segments
 * while ALWAYS preserving start, end, and curvature points so lines sit directly over OSM tracks.
 */
function thinSegment(raw: OverpassGeomNode[], bbox: CityBBox): [number, number][] {
  const pts: [number, number][] = [];
  const minStepSq = 0.00013 * 0.00013; // ~14m

  for (let i = 0; i < raw.length; i++) {
    const n = raw[i];
    if (!Number.isFinite(n.lat) || !Number.isFinite(n.lon)) continue;
    // Allow tiny margin beyond bbox for boundary-crossing ways
    if (
      n.lat < bbox.south - 0.08 ||
      n.lat > bbox.north + 0.08 ||
      n.lon < bbox.west - 0.08 ||
      n.lon > bbox.east + 0.08
    ) {
      continue;
    }
    const pair: [number, number] = [Number(n.lat.toFixed(5)), Number(n.lon.toFixed(5))];
    if (pts.length === 0 || i === raw.length - 1) {
      const prev = pts[pts.length - 1];
      if (!prev || prev[0] !== pair[0] || prev[1] !== pair[1]) {
        pts.push(pair);
      }
    } else {
      const prev = pts[pts.length - 1];
      if (degDistSq(prev, pair) >= minStepSq) {
        pts.push(pair);
      }
    }
  }
  return pts;
}

/**
 * Stitches touching OSM track ways into continuous polylines ONLY when endpoints touch within ~25m.
 * Disconnected segments remain separate sub-arrays so Leaflet NEVER draws cross-city jump lines.
 */
function stitchTrackSegments(segments: [number, number][][]): [number, number][][] {
  const remaining = segments.filter((s) => s.length >= 2).map((s) => [...s]);
  if (remaining.length <= 1) return remaining;

  const snapTolSq = 0.00025 * 0.00025; // ~28 meters
  const stitched: [number, number][][] = [];

  while (remaining.length > 0) {
    let current = remaining.shift()!;
    let merged = true;

    while (merged) {
      merged = false;
      const head = current[0];
      const tail = current[current.length - 1];

      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i];
        const cHead = cand[0];
        const cTail = cand[cand.length - 1];

        if (degDistSq(tail, cHead) <= snapTolSq) {
          current.push(...cand.slice(1));
          remaining.splice(i, 1);
          merged = true;
          break;
        }
        if (degDistSq(tail, cTail) <= snapTolSq) {
          current.push(...cand.slice(0, -1).reverse());
          remaining.splice(i, 1);
          merged = true;
          break;
        }
        if (degDistSq(head, cTail) <= snapTolSq) {
          current = [...cand.slice(0, -1), ...current];
          remaining.splice(i, 1);
          merged = true;
          break;
        }
        if (degDistSq(head, cHead) <= snapTolSq) {
          current = [...cand.slice(1).reverse(), ...current];
          remaining.splice(i, 1);
          merged = true;
          break;
        }
      }
    }

    stitched.push(current);
  }

  return stitched;
}

const EXCLUDED_MEMBER_ROLES = new Set([
  'platform',
  'platform_entry_only',
  'platform_exit_only',
  'stop',
  'stop_entry_only',
  'stop_exit_only',
  'station',
  'hail_and_ride',
]);

const EXCLUDED_WAY_SERVICES = new Set(['yard', 'siding', 'spur', 'crossover']);

export function parseOverpassMetroResponse(
  cityId: string,
  payload: OverpassPayload
): OsmMetroLine[] {
  const bbox = OSM_METRO_CITY_BBOXES[cityId];
  if (!bbox || !Array.isArray(payload?.elements)) return [];

  const elements = payload.elements;
  const wayLookup = new Map<number, OverpassElement>();
  for (const el of elements) {
    if (el.type === 'way') {
      wayLookup.set(el.id, el);
    }
  }

  interface LineBucket {
    meta: MetroClassification;
    status: 'Operational' | 'Under Construction';
    operator?: string;
    wayIds: Set<number>;
    rawSegments: [number, number][][];
  }

  const buckets = new Map<string, LineBucket>();
  const claimedWayIds = new Set<number>();

  const ensureBucket = (
    meta: MetroClassification,
    status: 'Operational' | 'Under Construction',
    operator?: string
  ): LineBucket => {
    const existing = buckets.get(meta.key);
    if (existing) {
      // Prefer Operational if any relation variant is operational
      if (status === 'Operational') existing.status = 'Operational';
      if (!existing.operator && operator) existing.operator = operator;
      return existing;
    }
    const created: LineBucket = {
      meta,
      status,
      operator,
      wayIds: new Set<number>(),
      rawSegments: [],
    };
    buckets.set(meta.key, created);
    return created;
  };

  // Pass 1: Process all route relations (authoritative line names, colours, and track member ways)
  for (const el of elements) {
    if (el.type !== 'relation' || !Array.isArray(el.members)) continue;
    const tags = el.tags ?? {};
    // Skip clearly proposed/abandoned/disused routes
    if (
      tags.state === 'proposed' ||
      tags.proposed ||
      tags.disused === 'yes' ||
      tags.abandoned === 'yes'
    ) {
      continue;
    }

    const isConstruction =
      tags.state === 'construction' ||
      tags.construction !== undefined ||
      (tags.name || '').toLowerCase().includes('under construction');

    const meta = classifyIndianMetroLine(cityId, tags);
    if (!meta) continue;

    const operator = sanitizeOsmText(tags.operator || tags.network || '', 64) || undefined;
    const bucket = ensureBucket(meta, isConstruction ? 'Under Construction' : 'Operational', operator);

    for (const member of el.members) {
      if (member.type !== 'way') continue;
      const role = (member.role || '').trim().toLowerCase();
      if (role && EXCLUDED_MEMBER_ROLES.has(role)) continue;

      const wayId = member.ref;
      if (wayId !== undefined) {
        // Check if corresponding standalone way is a depot/yard service track
        const standaloneWay = wayLookup.get(wayId);
        const wayTags = standaloneWay?.tags;
        if (wayTags?.service && EXCLUDED_WAY_SERVICES.has(wayTags.service.toLowerCase())) {
          continue;
        }
        if (wayTags?.railway === 'platform') continue;
        if (bucket.wayIds.has(wayId)) {
          claimedWayIds.add(wayId);
          continue;
        }
      }

      const geom = member.geometry;
      if (!Array.isArray(geom) || geom.length < 2) continue;

      const pts = thinSegment(geom, bbox);
      if (pts.length >= 2) {
        if (wayId !== undefined) {
          bucket.wayIds.add(wayId);
          claimedWayIds.add(wayId);
        }
        bucket.rawSegments.push(pts);
      }
    }
  }

  // Pass 2: Capture operational subway/monorail/light_rail ways not yet claimed by any route relation
  for (const el of elements) {
    if (el.type !== 'way' || claimedWayIds.has(el.id)) continue;
    if (!Array.isArray(el.geometry) || el.geometry.length < 2) continue;
    const tags = el.tags ?? {};
    if (tags.service && EXCLUDED_WAY_SERVICES.has(tags.service.toLowerCase())) continue;
    if (tags.usage === 'industrial' || tags.usage === 'military') continue;
    if (/\b(depot|yard|siding|workshop)\b/i.test(tags.name || '')) continue;

    // On multi-line cities, require a name/ref/colour tag on standalone ways so we never miscolor tracks
    const hasIdentity = Boolean(tags.name || tags['name:en'] || tags.ref || tags.colour || tags.color);
    if (!hasIdentity && !SINGLE_LINE_CITY_DEFAULTS[cityId]) continue;

    const meta = classifyIndianMetroLine(cityId, tags);
    if (!meta) continue;

    const pts = thinSegment(el.geometry, bbox);
    if (pts.length < 2) continue;

    const operator = sanitizeOsmText(tags.operator || tags.network || '', 64) || undefined;
    const bucket = ensureBucket(meta, 'Operational', operator);
    bucket.wayIds.add(el.id);
    bucket.rawSegments.push(pts);
  }

  const lines: OsmMetroLine[] = [];
  for (const bucket of buckets.values()) {
    if (bucket.rawSegments.length === 0) continue;
    const stitched = stitchTrackSegments(bucket.rawSegments);
    const pointCount = stitched.reduce((sum, seg) => sum + seg.length, 0);
    if (pointCount < 2) continue;

    lines.push({
      id: `osm-${bucket.meta.key}`,
      cityId,
      name: bucket.meta.name,
      shortCode: bucket.meta.shortCode,
      colorHex: bucket.meta.colorHex,
      status: bucket.status,
      mode: bucket.meta.mode,
      operator: bucket.operator,
      segments: stitched,
      wayCount: bucket.wayIds.size || stitched.length,
      pointCount,
      source: 'osm-overpass',
    });
  }

  // Sort operational lines first, then by total track density (major lines first)
  lines.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'Operational' ? -1 : 1;
    return b.pointCount - a.pointCount;
  });

  return lines;
}

/**
 * Fetches live OpenStreetMap metro tracks across allowlisted public Overpass mirrors with automatic failover.
 */
export async function fetchOsmMetroLinesForCity(
  cityId: string,
  fetchFn: typeof fetch = fetch
): Promise<OsmMetroLinesResponse> {
  const query = buildOverpassMetroQuery(cityId);
  if (!query) {
    return {
      cityId,
      source: 'unavailable',
      fetchedAt: new Date().toISOString(),
      lineCount: 0,
      lines: [],
    };
  }

  const body = `data=${encodeURIComponent(query)}`;

  for (const mirror of OVERPASS_MIRRORS) {
    try {
      const res = await fetchFn(mirror, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Accept: 'application/json',
        },
        body,
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('json')) continue;

      const json = (await res.json()) as OverpassPayload;
      const lines = parseOverpassMetroResponse(cityId, json);
      if (lines.length > 0) {
        return {
          cityId,
          source: 'osm-overpass',
          cached: false,
          mirror,
          fetchedAt: new Date().toISOString(),
          lineCount: lines.length,
          lines,
        };
      }
    } catch {
      // Try next public Overpass mirror
    }
  }

  return {
    cityId,
    source: 'unavailable',
    fetchedAt: new Date().toISOString(),
    lineCount: 0,
    lines: [],
  };
}

function haversineKmFast(lat1: number, lng1: number, lat2: number, lng2: number): number {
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

/**
 * Finds the best matching real OpenStreetMap metro line between two stations/points and traces
 * the actual OSM track geometry between them using Dijkstra shortest path over track vertices.
 */
export function traceRealOsmMetroLeg(
  osmLines: OsmMetroLine[],
  startPt: [number, number],
  endPt: [number, number]
): { coordinates: [number, number][]; line: OsmMetroLine } | null {
  if (!osmLines.length) return null;

  let bestLine: OsmMetroLine | null = null;
  let bestScore = Infinity;

  for (const line of osmLines) {
    let minStart = Infinity;
    let minEnd = Infinity;
    for (const seg of line.segments) {
      for (const pt of seg) {
        const ds = haversineKmFast(startPt[0], startPt[1], pt[0], pt[1]);
        if (ds < minStart) minStart = ds;
        const de = haversineKmFast(endPt[0], endPt[1], pt[0], pt[1]);
        if (de < minEnd) minEnd = de;
      }
    }
    // Require both endpoints reasonably close to this metro line (<= 2.2 km)
    if (minStart <= 2.2 && minEnd <= 2.2) {
      const score = minStart + minEnd;
      if (score < bestScore) {
        bestScore = score;
        bestLine = line;
      }
    }
  }

  if (!bestLine) return null;

  // Build compact track graph from all segments of the matched OSM metro line
  const nodes: [number, number][] = [];
  const adj: Array<Array<{ to: number; w: number }>> = [];
  const segEndpoints: Array<{ startIdx: number; endIdx: number }> = [];

  for (const seg of bestLine.segments) {
    if (seg.length < 2) continue;
    const baseIdx = nodes.length;
    for (let i = 0; i < seg.length; i++) {
      nodes.push(seg[i]);
      adj.push([]);
      if (i > 0) {
        const w = haversineKmFast(seg[i - 1][0], seg[i - 1][1], seg[i][0], seg[i][1]);
        adj[baseIdx + i - 1].push({ to: baseIdx + i, w });
        adj[baseIdx + i].push({ to: baseIdx + i - 1, w });
      }
    }
    segEndpoints.push({ startIdx: baseIdx, endIdx: baseIdx + seg.length - 1 });
  }

  if (nodes.length < 2 || nodes.length > 3500) return null;

  // Bridge small OSM track gaps (up to 350m, e.g. station crossovers or dual-track links)
  const bridgeMaxKm = 0.35;
  for (let i = 0; i < segEndpoints.length; i++) {
    const endsI = [segEndpoints[i].startIdx, segEndpoints[i].endIdx];
    for (let j = i + 1; j < segEndpoints.length; j++) {
      const endsJ = [segEndpoints[j].startIdx, segEndpoints[j].endIdx];
      for (const a of endsI) {
        for (const b of endsJ) {
          const d = haversineKmFast(nodes[a][0], nodes[a][1], nodes[b][0], nodes[b][1]);
          if (d <= bridgeMaxKm) {
            adj[a].push({ to: b, w: d + 0.02 });
            adj[b].push({ to: a, w: d + 0.02 });
          }
        }
      }
    }
  }

  // Locate nearest track nodes to startPt and endPt
  let startNode = 0;
  let endNode = 0;
  let bestStartDist = Infinity;
  let bestEndDist = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const ds = haversineKmFast(startPt[0], startPt[1], nodes[i][0], nodes[i][1]);
    if (ds < bestStartDist) {
      bestStartDist = ds;
      startNode = i;
    }
    const de = haversineKmFast(endPt[0], endPt[1], nodes[i][0], nodes[i][1]);
    if (de < bestEndDist) {
      bestEndDist = de;
      endNode = i;
    }
  }

  if (startNode === endNode) return null;

  // Run Dijkstra over the track graph
  const n = nodes.length;
  const dist = new Float64Array(n);
  const prev = new Int32Array(n);
  const visited = new Uint8Array(n);
  dist.fill(Infinity);
  prev.fill(-1);
  dist[startNode] = 0;

  for (let step = 0; step < n; step++) {
    let u = -1;
    let uDist = Infinity;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && dist[i] < uDist) {
        uDist = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === endNode) break;
    visited[u] = 1;
    for (const edge of adj[u]) {
      const nd = uDist + edge.w;
      if (nd < dist[edge.to]) {
        dist[edge.to] = nd;
        prev[edge.to] = u;
      }
    }
  }

  if (!Number.isFinite(dist[endNode])) return null;

  // Reject pathological detours (> 3x direct distance + 4 km)
  const directKm = haversineKmFast(startPt[0], startPt[1], endPt[0], endPt[1]);
  if (dist[endNode] > Math.max(directKm * 3.2 + 4, 8)) return null;

  const path: [number, number][] = [];
  let cur = endNode;
  while (cur !== -1) {
    path.push(nodes[cur]);
    cur = prev[cur];
  }
  path.reverse();

  return path.length >= 2 ? { coordinates: path, line: bestLine } : null;
}
