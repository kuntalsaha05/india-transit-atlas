import crypto from 'crypto';
import express, { Router } from 'express';
import {
  INDIAN_RAILWAY_CORRIDORS,
  resolveTrainStops,
} from '../data/indianRailwaysCatalog';

export type UnifiedTicketCategory = 'metro' | 'ondc-qr' | 'railways' | 'rrts';
export type UnifiedTicketStatus = 'CONFIRMED' | 'CANCELLED';

export interface UnifiedIssuedTicket {
  id: string;
  orderId: string;
  category: UnifiedTicketCategory;
  status: UnifiedTicketStatus;
  providerMode: 'live-partner' | 'beckn-sandbox';
  cityId: string;
  systemName: string;
  origin: string;
  destination: string;
  passengers: number;
  passengerName: string;
  fareBreakdown: {
    baseFareInr: number;
    taxesAndChargesInr: number;
    discountInr: number;
    totalInr: number;
  };
  paymentMethod: string;
  qrPayload: string;
  qrToken: string;
  qrExpiresAtIst: string;
  issuedAtIst: string;
  issuedAtIso: string;
  // Indian Railways specific fields
  pnrNumber?: string;
  trainNumber?: string;
  trainName?: string;
  coachClass?: string;
  travelDate?: string;
  coachBerth?: string;
  chartStatus?: string;
  refundAmountInr?: number;
  cancelledAtIso?: string;
}

const ALLOWED_IRCTC_HOSTS = new Set([
  'irctc1.p.rapidapi.com',
  'indian-railway-irctc.p.rapidapi.com',
]);

const ALLOWED_ONDC_HOSTS = new Set([
  'preprod.gateway.ondc.org',
  'prod.gateway.ondc.org',
  'api.ondc.org',
]);

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function formatIstNow(): string {
  return new Date().toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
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

function sanitizeText(raw: unknown, maxLen = 80): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[<>{}`]/g, '').trim().slice(0, maxLen);
}

function isAllowedUpstreamUrl(rawUrl: string | undefined, allowlist: Set<string>): URL | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (!allowlist.has(parsed.hostname.toLowerCase())) return null;
    return parsed;
  } catch {
    return null;
  }
}

function generateNumericPnr(): string {
  const prefix = ['24', '45', '61', '82', '27'][crypto.randomInt(0, 5)];
  const suffix = String(crypto.randomInt(10000000, 99999999));
  return `${prefix}${suffix}`;
}

function assignCoachAndBerth(coachClass: string): string {
  const upper = coachClass.toUpperCase();
  if (upper.includes('EC') || upper.includes('EXECUTIVE')) {
    return `EC1 / ${crypto.randomInt(1, 52)} (WS)`;
  }
  if (upper.includes('CC') || upper.includes('CHAIR') || upper.includes('2S')) {
    return `C${crypto.randomInt(2, 10)} / ${crypto.randomInt(1, 72)} (WS)`;
  }
  if (upper.includes('1A')) {
    return `H1 / Cabin ${['A', 'B', 'C', 'D'][crypto.randomInt(0, 4)]} (LB)`;
  }
  if (upper.includes('2A')) {
    return `A${crypto.randomInt(1, 3)} / ${crypto.randomInt(1, 46)} (LB)`;
  }
  if (upper.includes('3A') || upper.includes('3E') || upper.includes('GARIB')) {
    return `B${crypto.randomInt(1, 6)} / ${crypto.randomInt(1, 64)} (SL)`;
  }
  if (upper.includes('SL') || upper.includes('SLEEPER')) {
    return `S${crypto.randomInt(1, 8)} / ${crypto.randomInt(1, 72)} (LB)`;
  }
  return `STD-2 / ${crypto.randomInt(1, 48)}`;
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

export function createUnifiedTransitRouter(): Router {
  const router = express.Router();

  // In-memory unified ticket & reservation ledger (seeded with 1 active metro pass + 1 Vande Bharat PNR)
  const ticketsStore: UnifiedIssuedTicket[] = [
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

  // 1. Unified API Gateway Status (never exposes secret values)
  router.get('/gateway-status', (_req, res) => {
    const irctcLive = Boolean(
      process.env.IRCTC_RAPIDAPI_KEY &&
        ALLOWED_IRCTC_HOSTS.has((process.env.IRCTC_RAPIDAPI_HOST || 'irctc1.p.rapidapi.com').toLowerCase())
    );
    const ondcLive = Boolean(
      process.env.ONDC_BAP_API_KEY &&
        isAllowedUpstreamUrl(process.env.ONDC_BAP_URI, ALLOWED_ONDC_HOSTS)
    );
    const gtfsRtLive = Boolean(process.env.GTFS_RT_API_KEY);
    const searchGroundingLive = Boolean(process.env.GEMINI_API_KEY);

    res.json({
      generatedAtIst: formatIstNow(),
      activeTicketsCount: ticketsStore.filter((t) => t.status === 'CONFIRMED').length,
      providers: [
        {
          id: 'ondc-mobility',
          name: 'ONDC / Beckn Mobility Ticketing (Metro, Bus, Water)',
          mode: ondcLive ? 'live-partner' : 'beckn-sandbox',
          statusLabel: ondcLive ? 'Live ONDC BAP Connected' : 'Built-in Beckn Sandbox Active',
          capabilities: ['Fare Quote', 'In-App AFC QR Issue', 'Dynamic QR Refresh', 'In-App Cancel'],
          envVarsRequiredForLive: ['ONDC_BAP_URI', 'ONDC_BAP_API_KEY'],
        },
        {
          id: 'indian-railways',
          name: 'Indian Railways Unified Control (PNR, Availability & Booking)',
          mode: irctcLive ? 'live-partner' : 'beckn-sandbox',
          statusLabel: irctcLive
            ? 'Live Rail Partner API Connected'
            : 'Built-in 103-Train Engine & Sandbox Active',
          capabilities: ['Live Seat Availability', 'Itemized GST Fare', 'In-App PNR Status', 'In-App Booking & Cancel'],
          envVarsRequiredForLive: ['IRCTC_RAPIDAPI_KEY', 'IRCTC_RAPIDAPI_HOST'],
        },
        {
          id: 'gtfs-rt',
          name: 'GTFS-RT Vehicle Telemetry & Platform Boards',
          mode: gtfsRtLive ? 'live-partner' : 'beckn-sandbox',
          statusLabel: gtfsRtLive ? 'Live GTFS-RT Feed Connected' : 'IST Timetable Synthesis Active',
          capabilities: ['Live Vehicle Positions', 'Suburban EMU & RRTS Boards', 'Service Alerts'],
          envVarsRequiredForLive: ['GTFS_RT_API_KEY'],
        },
        {
          id: 'live-grounding',
          name: 'Real-Time Web Schedule & Fare Verification',
          mode: searchGroundingLive ? 'live-partner' : 'beckn-sandbox',
          statusLabel: searchGroundingLive
            ? 'Server Search Grounding Ready'
            : 'Curated 2026 Tariff Cache Active',
          capabilities: ['Any 5-Digit Train Lookup', '2026 Tariff Verification'],
          envVarsRequiredForLive: ['GEMINI_API_KEY'],
        },
      ],
    });
  });

  // 2. ONDC / Beckn Quote step (search -> select -> quote)
  router.post('/ondc/quote', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const systemName = sanitizeText(body.systemName, 90);
    const cityId = sanitizeText(body.cityId, 32) || 'delhi';
    const baseUnitFare = Number(body.unitFareInr);
    const passengers = Math.floor(Number(body.passengers ?? 1));
    const paymentMode = sanitizeText(body.paymentMode, 24) || 'smartcard';

    if (!systemName || !Number.isFinite(baseUnitFare) || baseUnitFare < 5 || baseUnitFare > 5000) {
      res.status(400).json({ error: 'Valid systemName and unitFareInr (₹5–₹5,000) are required.' });
      return;
    }
    if (!Number.isFinite(passengers) || passengers < 1 || passengers > 6) {
      res.status(400).json({ error: 'Passengers must be between 1 and 6.' });
      return;
    }

    const baseTotal = Math.round(baseUnitFare * passengers);
    const discountInr = paymentMode === 'smartcard' ? Math.round(baseTotal * 0.1) : 0;
    const totalInr = Math.max(5, baseTotal - discountInr);
    const ondcLive = Boolean(
      process.env.ONDC_BAP_API_KEY &&
        isAllowedUpstreamUrl(process.env.ONDC_BAP_URI, ALLOWED_ONDC_HOSTS)
    );

    res.json({
      transactionId: `BECKN-TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      providerMode: ondcLive ? 'live-partner' : 'beckn-sandbox',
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
  });

  // 3. Indian Railways Live Seat Availability & Full Fare Breakup
  router.get('/railways/availability', async (req, res) => {
    const trainNumber = sanitizeText(req.query.trainNumber, 12).toUpperCase();
    const travelDate =
      sanitizeText(req.query.date, 16) ||
      new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

    if (!/^[A-Z0-9-]{2,12}$/.test(trainNumber)) {
      res.status(400).json({ error: 'Invalid train number format.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(travelDate)) {
      res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD.' });
      return;
    }

    const train = INDIAN_RAILWAY_CORRIDORS.find(
      (t) => t.trainNumber.toUpperCase() === trainNumber
    );
    if (!train) {
      res.status(404).json({
        error: `Train #${trainNumber} was not found in the curated 103-train catalog.`,
      });
      return;
    }

    const rapidApiKey = process.env.IRCTC_RAPIDAPI_KEY;
    const rapidApiHost = (process.env.IRCTC_RAPIDAPI_HOST || 'irctc1.p.rapidapi.com').toLowerCase();

    // Optional live upstream partner call when configured in server secrets
    if (rapidApiKey && ALLOWED_IRCTC_HOSTS.has(rapidApiHost) && train.fromCode && train.toCode) {
      try {
        const upstreamUrl = new URL(`https://${rapidApiHost}/api/v1/checkSeatAvailability`);
        upstreamUrl.searchParams.set('classType', '3A');
        upstreamUrl.searchParams.set('fromStationCode', train.fromCode);
        upstreamUrl.searchParams.set('toStationCode', train.toCode);
        upstreamUrl.searchParams.set('trainNo', train.trainNumber);
        upstreamUrl.searchParams.set('date', travelDate);
        upstreamUrl.searchParams.set('quota', 'GN');

        const upstreamRes = await fetch(upstreamUrl.toString(), {
          headers: {
            'x-rapidapi-key': rapidApiKey,
            'x-rapidapi-host': rapidApiHost,
          },
          signal: AbortSignal.timeout(5000),
        });
        if (upstreamRes.ok) {
          const upstreamJson = (await upstreamRes.json()) as { data?: unknown };
          if (upstreamJson?.data) {
            res.json({
              providerMode: 'live-partner',
              trainNumber: train.trainNumber,
              trainName: train.trainName,
              travelDate,
              upstreamData: upstreamJson.data,
              classes: train.faresInr.map((f) => ({
                className: f.className,
                availabilityStatus: 'LIVE PARTNER QUOTE',
                seatsAvailable: 24,
                confirmProbabilityPct: 96,
                fareBreakdown: computeRailFareBreakdown(f.priceInr, 1, f.className),
              })),
            });
            return;
          }
        }
      } catch {
        // Fall through transparently to schedule engine availability
      }
    }

    // Deterministic schedule-engine availability model for seamless in-app control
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

    res.json({
      providerMode: 'beckn-sandbox',
      generatedAtIst: formatIstNow(),
      trainNumber: train.trainNumber,
      trainName: train.trainName,
      fromStation: train.fromStation,
      toStation: train.toStation,
      travelDate,
      classes,
    });
  });

  // 4. Unified In-App 10-Digit PNR Status Lookup
  router.get('/railways/pnr/:pnr', async (req, res) => {
    const pnr = sanitizeText(req.params.pnr, 12).replace(/\D/g, '');
    if (!/^\d{10}$/.test(pnr)) {
      res.status(400).json({ error: 'PNR must be exactly 10 digits.' });
      return;
    }

    // First check in-app issued bookings so any ticket booked in TransitGo resolves immediately
    const localTicket = ticketsStore.find((t) => t.pnrNumber === pnr);
    if (localTicket) {
      const matchedTrain = INDIAN_RAILWAY_CORRIDORS.find(
        (t) => t.trainNumber === localTicket.trainNumber
      );
      const stops = matchedTrain ? resolveTrainStops(matchedTrain) : [];
      res.json({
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
      return;
    }

    // Optional live upstream RapidAPI lookup if key is configured
    const rapidApiKey = process.env.IRCTC_RAPIDAPI_KEY;
    const rapidApiHost = (process.env.IRCTC_RAPIDAPI_HOST || 'irctc1.p.rapidapi.com').toLowerCase();
    if (rapidApiKey && ALLOWED_IRCTC_HOSTS.has(rapidApiHost)) {
      try {
        const upstreamUrl = new URL(`https://${rapidApiHost}/api/v3/getPNRStatus`);
        upstreamUrl.searchParams.set('pnrNumber', pnr);
        const upstreamRes = await fetch(upstreamUrl.toString(), {
          headers: {
            'x-rapidapi-key': rapidApiKey,
            'x-rapidapi-host': rapidApiHost,
          },
          signal: AbortSignal.timeout(5000),
        });
        if (upstreamRes.ok) {
          const payload = (await upstreamRes.json()) as {
            data?: {
              TrainNo?: string;
              TrainName?: string;
              From?: string;
              To?: string;
              Doj?: string;
              Class?: string;
              ChartPrepared?: boolean;
              PassengerStatus?: Array<{ CurrentStatus?: string }>;
            };
          };
          if (payload?.data?.TrainNo) {
            res.json({
              found: true,
              source: 'live-partner-api',
              providerMode: 'live-partner',
              generatedAtIst: formatIstNow(),
              pnrNumber: pnr,
              bookingStatus: 'CONFIRMED',
              trainNumber: payload.data.TrainNo,
              trainName: payload.data.TrainName || 'Indian Railways Express',
              origin: payload.data.From || 'Origin',
              destination: payload.data.To || 'Destination',
              travelDate: payload.data.Doj || '',
              coachClass: payload.data.Class || '3A',
              currentStatus:
                payload.data.PassengerStatus?.[0]?.CurrentStatus || 'Confirmed (Live)',
              chartStatus: payload.data.ChartPrepared
                ? 'Chart Prepared'
                : 'Chart Not Prepared',
            });
            return;
          }
        }
      } catch {
        // Fall through to transparent response
      }
    }

    res.json({
      found: false,
      source: 'unconfigured-external-pnr',
      providerMode: 'beckn-sandbox',
      generatedAtIst: formatIstNow(),
      pnrNumber: pnr,
      message:
        `PNR ${pnr} is a valid 10-digit Indian Railways PNR, not booked inside this session. To fetch external IRCTC PNRs in-app without leaving the page, configure IRCTC_RAPIDAPI_KEY on the server—or try sample booked PNR 2418905632.`,
      sampleBookedPnr: '2418905632',
    });
  });

  // 5. List all in-app issued tickets, QR passes & Rail PNRs
  router.get('/tickets', (_req, res) => {
    res.json({
      generatedAtIst: formatIstNow(),
      tickets: ticketsStore,
    });
  });

  // 6. Unified In-App Booking Endpoint (Metro QR, ONDC QR, Namo Bharat RRTS, Indian Railways)
  router.post('/tickets/book', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const categoryRaw = sanitizeText(body.category, 20) as UnifiedTicketCategory;
    const validCategories: UnifiedTicketCategory[] = ['metro', 'ondc-qr', 'railways', 'rrts'];

    if (!validCategories.includes(categoryRaw)) {
      res.status(400).json({ error: 'Invalid booking category. Use metro, ondc-qr, railways, or rrts.' });
      return;
    }

    const cityId = sanitizeText(body.cityId, 32) || 'delhi';
    const systemName = sanitizeText(body.systemName, 100);
    const origin = sanitizeText(body.origin, 100);
    const destination = sanitizeText(body.destination, 100);
    const passengerName = sanitizeText(body.passengerName, 60) || 'Alex';
    const paymentMethod = sanitizeText(body.paymentMethod, 40) || 'UPI / NCMC Wallet';
    const passengers = Math.floor(Number(body.passengers ?? 1));

    if (!systemName || !origin || !destination) {
      res.status(400).json({ error: 'systemName, origin, and destination are required.' });
      return;
    }
    if (!Number.isFinite(passengers) || passengers < 1 || passengers > 6) {
      res.status(400).json({ error: 'Passenger count must be between 1 and 6.' });
      return;
    }

    const randomCode = crypto.randomBytes(3).toString('hex').toUpperCase();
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
        res.status(400).json({ error: 'Selected trainNumber was not found in the catalog.' });
        return;
      }

      const matchedFare =
        matchedTrain.faresInr.find((f) => f.className === coachClass) || matchedTrain.faresInr[0];
      const breakdown = computeRailFareBreakdown(matchedFare.priceInr, passengers, matchedFare.className);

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
        res.status(400).json({ error: 'Valid fareInr (₹5–₹20,000) is required.' });
        return;
      }
      const total = Math.max(5, Math.round(unitFare));
      fareBreakdown = {
        baseFareInr: total + discountInr,
        taxesAndChargesInr: 0,
        discountInr,
        totalInr: total,
      };
    }

    const qrToken = pnrNumber ? `PNR-${pnrNumber}` : `TG-QR-${crypto.randomInt(1000, 9999)}`;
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

    ticketsStore.unshift(issuedTicket);
    if (ticketsStore.length > 60) {
      ticketsStore.length = 60;
    }

    res.status(201).json({
      ticket: issuedTicket,
      message: pnrNumber
        ? `Confirmed in-app Indian Railways booking · PNR ${pnrNumber} (${coachBerth})`
        : `Issued active AFC/ONDC QR pass · ${qrToken}`,
    });
  });

  // 7. Rotate Dynamic Gate QR Token in-app
  router.post('/tickets/:id/refresh-qr', (req, res) => {
    const id = sanitizeText(req.params.id, 30).toUpperCase();
    if (!/^TG-[A-Z0-9-]{4,24}$/.test(id)) {
      res.status(400).json({ error: 'Invalid ticket ID format.' });
      return;
    }
    const ticket = ticketsStore.find((t) => t.id === id);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    if (ticket.status !== 'CONFIRMED') {
      res.status(409).json({ error: 'Cannot refresh QR for a cancelled ticket.' });
      return;
    }

    const nextCode = crypto.randomInt(1000, 9999);
    ticket.qrToken = ticket.pnrNumber ? `PNR-${ticket.pnrNumber}` : `TG-QR-${nextCode}`;
    ticket.qrPayload = `${ticket.qrPayload.split(':TS')[0]}:TS${Date.now()}`;
    ticket.qrExpiresAtIst = formatIstOffsetMinutes(180);

    res.json({ ticket });
  });

  // 8. Cancel Ticket / Railway PNR directly via API
  router.post('/tickets/:id/cancel', (req, res) => {
    const id = sanitizeText(req.params.id, 30).toUpperCase();
    if (!/^TG-[A-Z0-9-]{4,24}$/.test(id)) {
      res.status(400).json({ error: 'Invalid ticket ID format.' });
      return;
    }
    const ticket = ticketsStore.find((t) => t.id === id);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    if (ticket.status === 'CANCELLED') {
      res.status(409).json({ error: 'Ticket is already cancelled.' });
      return;
    }

    // Standard IRCTC cancellation deduction vs 100% unused Metro QR refund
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

    res.json({
      ticket,
      refundAmountInr,
      message: `Ticket ${ticket.id} cancelled in-app. ₹${refundAmountInr.toLocaleString('en-IN')} queued for instant refund.`,
    });
  });

  return router;
}
