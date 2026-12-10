# India Transit Atlas

**An independent urban mobility research platform, geographic atlas, and digital encyclopedia documenting public transportation networks across India.**

India Transit Atlas brings together structured, verifiable transit infrastructure research and practical commuter tools in one unified application. It catalogs **metro rail, suburban railways, city bus networks, Bus Rapid Transit Systems (BRTS), tramways, monorails, water-based urban transit, and intercity Indian Railways corridors**—combining 15-section encyclopedic city profiles with open-source OpenStreetMap cartography, 2026 tariff schedules, GPS departure countdowns, and transit-connected travel planning.

---

## Table of Contents

- [Project Overview & Research Mission](#project-overview--research-mission)
- [Key Features](#key-features)
- [Technical Stack](#technical-stack)
- [Project Structure](#project-structure)
- [Installation & Local Development](#installation--local-development)
- [API Endpoints](#api-endpoints)
- [Data Classification & Verification Methodology](#data-classification--verification-methodology)
- [Deploy Live to GitHub Pages (₹0 Static Hosting)](#deploy-live-to-github-pages-0-static-hosting)
- [Deployment to Google Cloud Run](#deployment-to-google-cloud-run)
- [Open Data & Map Attribution](#open-data--map-attribution)
- [License](#license)

---

## Project Overview & Research Mission

Public transportation data in India is often fragmented across dozens of state metro corporations, municipal bus undertakings, port authorities, and zonal railway abstracts. **India Transit Atlas** addresses this gap by acting as an independent digital encyclopedia and open-map reference that:

- **Standardizes urban transit reporting** into uniform 15-section city profiles covering demographics, history, route geometry, rolling stock, signalling, ticketing, ridership, intermodal connectivity, expansion pipelines, and primary source citations.
- **Maintains strict statistical discipline** by separating *Operational*, *Partially Operational*, *Under Construction*, *Approved*, *Proposed*, and *Suspended / Dismantled* corridors—never inflating operational network totals with unbuilt or planned track length.
- **Bridges research with everyday utility** so commuters, researchers, urban planners, and travelers can inspect corridor maps, calculate real 2026 INR fares, check live service advisories, estimate station access time from GPS, and book directly on official operator portals.

---

## Key Features

### 1. Standardized 15-Section City Profiles & Future Pipeline
- Comprehensive profiles across **15 operational metropolitan regions** (Delhi NCR, Mumbai MMR, Kolkata, Bengaluru, Chennai, Hyderabad, Kochi, Ahmedabad, Pune, Nagpur, Lucknow, Jaipur, **Kanpur**, **Agra**, and **Indore**) spanning **8 transport modes**.
- Dedicated **Future Pipeline** directory on the Cities view tracking upcoming expansions and greenfield networks—including **Pune Metro Phase 2**, **Noida–Greater Noida Extension**, **Kochi Metro Phase 2**, Patna, Bhopal, Surat, Bhubaneswar, Guwahati, and Visakhapatnam—with filterable tabs (*All Upcoming*, *Phase 2 & Extensions*, *New City Metros*).

### 2. 100% Open-Source Interactive Cartography
- Built entirely on **Leaflet** and open map data with **zero proprietary map API keys**.
- Includes a live base-layer switcher across **OpenStreetMap (Standard)**, **Atlas Clean (CARTO Positron)**, **Transit Relief (OSM Humanitarian)**, and **Topo (OpenTopoMap)**.
- Features an **OpenRailwayMap** track overlay toggle to inspect physical rail and metro alignments, plus direct **Open in OpenStreetMap** and **OSRM turn-by-turn routing** links.

### 3. Live Transit Helper & "Time to Leave Now" Countdown
- Uses browser GPS geolocation (with graceful manual city-hub fallback) to rank nearby stations and calculate **Distance to Station** and **Time to Reach Station** across *Walk*, *Cycle / E-Rickshaw*, and *Auto / Cab* speeds plus configurable security/gate buffer minutes.
- Anchors against live IST departure slots and displays a ticking `MM:SS` countdown with an urgent **"Time to leave now"** alert banner when planning a trip.

### 4. Real-Time Network Status & Live IST Vehicle Telemetry
- Tracks known service disruptions, engineering mega blocks, and maintenance windows across Indian transit networks on an interactive Leaflet map.
- Plots IST timetable-interpolated **Metro (`M`)** and **Bus (`B`)** positions with next-stop ETA, headway, speed, and crowd levels, alongside optional live web-grounded verification for 2026 fare updates and corridor openings.

### 5. Customer-First 2026 Ticketing & Indian Railways Integration
- Accurate slab-wise INR fares across major metro, suburban, bus, and water transit networks (including Smart Card / NCMC discounts, day passes, and WhatsApp QR ticket numbers).
- Direct handoffs to official booking channels (**DMRC**, **BMRCL**, **MMRDA / MMMOCL**, **CMRL**, **KMRL**, **Chalo**, **IRCTC**, and **Indian Railways UTS Mobile**).
- Comprehensive **Indian Railways** directory covering all 18 zones & NCRTC/KRCL across **Vande Bharat**, **Vande Bharat Sleeper**, **Namo Bharat RRTS / Rapid Rail**, **Rajdhani**, **Shatabdi**, **Gatimaan**, **Tejas**, **Duronto**, **Garib Rath**, **Humsafar**, **Double Decker**, **Sampark Kranti**, **Amrit Bharat**, **Jan Shatabdi**, **Superfast / Mail Express**, **UNESCO Heritage Mountain Railways**, and **Suburban MEMU** routes with class-wise fares (`2S`, `SL`, `CC`, `3AC`, `2AC`, `1AC`, `EC`, `EV`, `FC`).

### 6. Transit-Connected Travel & Stay Planner
- Interactive multi-day itinerary and commute planner pairing metro/rail routes with verified hotels within walking distance of major stations, complete with transparent INR budget breakdowns and split-view OpenStreetMap visualization.

### 7. Analytics, Historical Timeline & Research Registry
- Interactive **Recharts** visualizations comparing operational vs. under-construction metro lengths and historical milestones.
- Built-in **Research Registry** allowing researchers to audit primary government/operator citations and append custom local systems, lines, stations, or sources (persisted in `localStorage` with one-click reset).

### 8. Responsive Desktop & Mobile-First Layout
- Full multi-column desktop workspace (`1360px` max width) that adapts cleanly to mobile screens with `44px+` touch targets and a fixed thumb-zone bottom navigation bar (*Home*, *Plan*, *Map*, *Tickets*, *Cities*).

---

## Technical Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend Framework** | React 19, TypeScript, Vite 8 |
| **Styling & Design System** | Tailwind CSS v4 (`@tailwindcss/vite`), Fraunces (Editorial Serif), Plus Jakarta Sans, IBM Plex Mono |
| **Mapping & Geospatial** | Leaflet (`leaflet`), OpenStreetMap, CARTO Positron, OpenTopoMap, OpenRailwayMap, Haversine & OSRM routing |
| **Data Visualization & UI** | Recharts, Lucide React, Motion |
| **Backend & API Proxy** | Node.js, Express 4, `tsx`, `dotenv` |
| **AI Grounding (Optional)** | `@google/genai` (server-side proxy routes for live 2026 web search verification & dynamic itineraries) |

---

## Project Structure

```text
india-transit-atlas/
├── index.html                        # HTML entry point, fonts, and meta tags
├── metadata.json                     # Application metadata
├── package.json                      # Dependencies and npm scripts
├── server.ts                         # Express server, API routes, and Vite dev middleware
├── tsconfig.json                     # TypeScript compiler configuration
├── vite.config.ts                    # Vite + React + Tailwind v4 configuration
├── .env.example                      # Environment variable template
└── src/
    ├── main.tsx                      # React root mount
    ├── App.tsx                       # App shell, navigation state, GPS detection, modals
    ├── index.css                     # Tailwind CSS v4 + Leaflet layer & popup styles
    ├── types/
    │   └── transit.ts                # TypeScript domain models (Cities, Systems, Lines, Fares, Rail, Hotels)
    ├── context/
    │   └── TransitDataContext.tsx    # Central data provider, national metrics, comingSoonCities & registry state
    ├── data/
    │   ├── transitDatabase.ts        # Verified 12-city transit database, lines, stations, milestones, sources
    │   ├── consumerTravelData.ts     # 2026 fare profiles, Indian Railways corridors, Coming Soon pipeline, hotels
    │   └── indiaGeography.ts         # Geographic helpers and India bounds
    ├── utils/
    │   └── geoLocation.ts            # Haversine distance, nearest city/station lookup, IST departure math
    └── components/
        ├── TopNav.tsx                # 3-zone desktop header + mobile bottom tab bar
        ├── HomePage.tsx              # Editorial landing, location bar, fare strip, rail & pipeline showcase
        ├── LiveTransitHelper.tsx     # GPS station access calculator & "Time to leave now" countdown alert
        ├── RealTimeNetworkStatus.tsx # Service advisories, live vehicle pins, and 2026 web verification
        ├── OpenSourceMap.tsx         # Reusable Leaflet map with OSM/CARTO/Topo/OpenRailwayMap layers
        ├── InteractiveMapView.tsx    # Full-screen multi-layer Atlas Map with inspector sidebar
        ├── CitiesDirectoryView.tsx   # 15-section city profiles & filterable Future Pipeline section
        ├── SystemsDirectoryView.tsx  # 8-mode transit system directory & technical spec sheets
        ├── TripPlannerView.tsx       # Multi-day itinerary, transit-walkable stays & INR budget planner
        ├── TicketBookingModal.tsx    # Interactive slab fare calculator & official booking portal launcher
        ├── AnalyticsTechExpansionView.tsx # Comparative network analytics and expansion pipeline charts
        ├── ResearchHistoryRegistryView.tsx # Historical timeline, citations & custom registry manager
        ├── SearchModal.tsx           # Global search across cities, systems, modes, and stations
        ├── StatusText.tsx            # Semantic status typography labels
        └── ImageWithFallback.tsx     # Resilient documentary media frame with fallback UI
```

---

## Installation & Local Development

### Prerequisites
- **Node.js** `v20+` (recommended `v22`)
- **npm** `v10+`
- Optional: A **Gemini API key** if you want to enable server-side live 2026 web search verification (`/api/network-status/verify`) and AI-assisted custom itineraries (`/api/travel-planner/mindtrip`). All encyclopedic profiles, open-source maps, fare calculators, live countdowns, and curated itineraries work out of the box without any API key.

### 1. Clone the Repository
```bash
git clone https://github.com/<your-username>/india-transit-atlas.git
cd india-transit-atlas
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and populate values as needed:
```bash
cp .env.example .env
```

```env
# Optional: Enables server-side live 2026 web verification & custom trip generation
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"

# Base URL where the app is served (defaults to http://localhost:3000 in dev)
APP_URL="http://localhost:3000"
```

> **Security Note:** Never commit `.env` files or hardcode API keys in client-side source files. All AI requests are proxied strictly through `server.ts`.

### 4. Start the Development Server
```bash
npm run dev
```
The unified Express + Vite server runs on **[http://localhost:3000](http://localhost:3000)**.

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Express backend with Vite middleware on port `3000` (`tsx server.ts`) |
| `npm run build` | Builds the optimized production frontend bundle into `dist/` |
| `npm run build:pages` | Builds the 100% static GitHub Pages bundle with subpath-safe assets and browser runtime |
| `npm run start` | Runs the production Node.js server (`node server.ts`) |
| `npm run lint` | Runs strict TypeScript type-checking (`tsc --noEmit`) |
| `npm run preview` | Previews the static Vite production bundle |
| `npm run clean` | Removes build artifacts (`dist` and `server.js`) |

---

## API Endpoints

The Express server (`server.ts`) exposes the following routes:

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/network-status/alerts` | Returns structured service disruption, engineering block, and maintenance advisories across Indian transit networks. |
| `GET` | `/api/live-transit?cityId=<id>` | Returns IST timetable-interpolated live Metro, Suburban Rail, and City Bus positions, next-stop ETAs, and occupancy indicators. |
| `GET` | `/api/gtfs/departures?cityId=<id>` | Returns GTFS-compatible live IST platform departure boards for Suburban EMU (Mumbai, Kolkata, Chennai, Hyderabad), Namo Bharat RRTS, and trunk metro hubs. |
| `GET` | `/api/station-audits?stationId=<id>` | Retrieves seeded and crowdsourced station accessibility (lift, escalator, washroom, tactile paving) and live coach-crowding reports. |
| `POST` | `/api/station-audits` | Validates and records a new commuter accessibility & crowding report for a specific transit station. |
| `GET` | `/api/railways/trains?q=&category=&zone=` | Searches and filters the full curated all-India Indian Railways catalog by train number, name, station code, category, or railway zone. |
| `GET` | `/api/railways/running-status?trainNumber=<id>` | Returns live IST corridor progress, predicted platform assignments, coach rake composition, fares, and official NTES/PNR handoffs for trains across the catalog. |
| `POST` | `/api/railways/live-lookup` | Optional server-side Google Search grounding fallback for any 5-digit Indian Railways train number outside the curated catalog (`GEMINI_API_KEY`). |
| `GET` | `/api/unified/gateway-status` | Returns read-only readiness for ONDC Mobility, Indian Railways, GTFS-RT, and Search Grounding adapters (`live-partner` vs `beckn-sandbox`). |
| `POST` | `/api/unified/ondc/quote` | Generates an in-app ONDC Beckn `search/select` fare quote with NCMC 10% savings and 10-minute quote expiry. |
| `GET` | `/api/unified/railways/availability` | Checks class-wise Indian Railways seat availability (`AVAILABLE`, `RAC`, `GNWL`) and itemized GST fare breakup (supports optional `IRCTC_RAPIDAPI_KEY`). |
| `GET` | `/api/unified/railways/pnr/:pnr` | Resolves 10-digit Indian Railways PNR status in-app for bookings made inside TransitGo or via configured live rail partner APIs. |
| `GET` | `/api/unified/tickets` | Lists all active and cancelled in-app issued Metro/ONDC QR passes and Indian Railways PNR bookings. |
| `POST` | `/api/unified/tickets/book` | Issues AFC/ONDC QR passes or confirms Indian Railways bookings (returning a 10-digit PNR & coach/berth) without leaving the app. |
| `POST` | `/api/unified/tickets/:id/refresh-qr` | Rotates the dynamic AFC gate QR token and extends validity for an active in-app pass. |
| `POST` | `/api/unified/tickets/:id/cancel` | Cancels an active in-app pass or railway PNR and calculates instant refund amounts. |
| `GET` | `/api/free-live/status` | Reports active status of the ₹0 open-source live stack (Photon OSM geocoder, OSRM router, OpenRailwayMap, and GTFS-RT Protobuf decoder). |
| `GET` | `/api/free-live/geocode?q=&lat=&lng=` | Proxies free all-India address & landmark autocomplete via OpenStreetMap Photon bounded to India. |
| `GET` | `/api/free-live/route?fromLat=&fromLng=&toLat=&toLng=&profile=` | Returns real street-level GeoJSON polylines, road distance, duration, and turn-by-turn street instructions via OSRM (`driving`, `cycling`, `foot`). |
| `GET` | `/api/free-live/gtfs-rt` | Decodes real-time GTFS-RT Protobuf `VehiclePositions.pb` streams (ready for free Delhi OTD `GTFS_RT_API_KEY`). |
| `POST` | `/api/network-status/verify` | Uses server-side Google Search grounding (via `GEMINI_API_KEY`) to verify current 2026 fares and recent corridor inaugurations. |
| `POST` | `/api/travel-planner/mindtrip` | Generates structured multi-day itineraries, hotel recommendations, and INR budget breakdowns grounded in live web data. |

---

## Data Classification & Verification Methodology

India Transit Atlas enforces consistent research rules across all datasets:
1. **Strict Lifecycle Separation:** Operational route kilometers (`Operational` / `Partially Operational`) are never combined with `Under Construction`, `Approved`, or `Proposed` corridors in national totals or charts.
2. **Dated & Attributed Figures:** Every city profile, ridership snapshot, and fare schedule carries an explicit reporting period and references primary official sources (DMRC, BMRCL, MMRDA, MMMOCL, CMRL, KMRL, HMRL, MahaMetro, UPMRC, MoHUA compendiums, and Indian Railways).
3. **Direct Official Ticketing:** Ticket calculations serve as transparent guidance; actual ticket purchases are handed off directly to official operator portals, IRCTC, UTS Mobile, or operator WhatsApp QR channels.

---

## Deploy Live to GitHub Pages (₹0 Static Hosting)

This repository includes an automated GitHub Actions workflow (`.github/workflows/deploy-pages.yml`) and a zero-key browser static runtime (`src/utils/staticPagesRuntime.ts`) so **every interactive feature works live on GitHub Pages** without needing a backend server or third-party API keys:

- **15 Operational Indian Cities & 103 Indian Railways Trains** (live IST running status, coach layouts, and class-wise seat availability)
- **Live OpenStreetMap Photon Geocoder & OSRM Turn-by-Turn Street Routing** directly from the browser
- **In-App Metro/ONDC QR Passes, 10-Digit PNR Booking & Station Audits** saved locally in `localStorage`
- **Zero Secrets Exposed:** `GEMINI_API_KEY` is never bundled into the static site

### Publish in 3 Steps
1. **Push this project to a GitHub repository** on the `main` branch.
2. In GitHub, open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. Push any commit to `main` (or click **Actions → Deploy TransitGo to GitHub Pages → Run workflow**). Your live site will publish at `https://<your-username>.github.io/<repo-name>/`.

---

## Deployment to Google Cloud Run

### Prerequisites
- Install the [Google Cloud SDK (`gcloud` CLI)](https://cloud.google.com/sdk/docs/install) and authenticate:
  ```bash
  gcloud auth login
  gcloud config set project YOUR_PROJECT_ID
  ```
- Enable required Google Cloud APIs:
  ```bash
  gcloud services enable \
    run.googleapis.com \
    secretmanager.googleapis.com \
    cloudbuild.googleapis.com \
    firestore.googleapis.com
  ```

### 1. Store Secrets in Google Cloud Secret Manager
Keep operational credentials out of source control and inject `GEMINI_API_KEY` securely at runtime:

```bash
# Create and populate the secret
gcloud secrets create GEMINI_API_KEY --replication-policy="automatic"
echo -n "YOUR_API_KEY" | gcloud secrets versions add GEMINI_API_KEY --data-file=-

# Grant the default Cloud Run service account access to read the secret
gcloud secrets add-iam-policy-binding GEMINI_API_KEY \
  --member="serviceAccount:YOUR_PROJECT_NUMBER-compute@developer.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"
```

### 2. Optional Cloud Firestore Security Rules
If you extend the application with Firebase Authentication and Cloud Firestore persistence for saved trips or user interactions, enforce strict owner-bound access control in `firestore.rules` (never use open read/write defaults):

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/interactions/{interactionId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

### 3. Deploy to Cloud Run
Build the application and deploy directly from source on port `3000`:

```bash
npm run build

gcloud run deploy india-transit-atlas \
  --source . \
  --region asia-south1 \
  --port 3000 \
  --allow-unauthenticated \
  --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest" \
  --set-env-vars="NODE_ENV=production"
```

### 4. Apply Verification Label (Optional Campaign Binding)
```bash
gcloud run services update india-transit-atlas \
  --update-labels=dev-tutorial=cloud-run-ai-challenge \
  --region=asia-south1
```

---

## Future Roadmap

### Phase 1 — Commuter Utility & Offline Accessibility
- [x] **Offline-First PWA Support:** Web App Manifest, Workbox service worker caching OpenStreetMap tiles & alerts, in-app install prompt (Chromium & iOS), and offline connectivity banner.
- [x] **Regional Indian Languages (i18n):** Live switcher across English, Hindi, Marathi, Kannada, Tamil, Bengali, Telugu, and Malayalam.
- [x] **Multi-Modal Door-to-Door Routing:** Step-by-step access + transit + last-mile routing with interchange detection, 2026 NCMC/QR fare lookup, and live Leaflet route overlays.
- [x] **GTFS-Compatible Live Departure Boards:** IST-computed platform departure boards for Suburban EMU, Namo Bharat RRTS, and trunk metro corridors (`/api/gtfs/departures`), ready for operator GTFS-RT swap-in.

### Phase 2 — Ticketing & Native Mobile Experience
- [x] **ONDC Mobility & Direct UPI Ticketing Handoff:** Dedicated ONDC Beckn QR & UPI tab inside the Ticket Calculator with zero-markup summaries and verified ONDC buyer app launchers (Namma Yatri, redBus Metro QR, official operator portals).
- [ ] **Native Android & iOS Packaging:** Wrap the mobile-ready interface with Capacitor / React Native for lock-screen departure countdowns and push disruption alerts.
- [x] **Saved Commutes & NCMC Smart Card Vault (Local-First):** One-tap Home/Work route cards, NCMC balance tracker with low-balance alerts, quick fare deductions & top-ups (optional Firebase cloud sync available on request).
- [x] **Crowdsourced Station Accessibility & Crowd Audits:** Commuter reporting for elevators, escalators, washrooms, tactile paving, and live coach crowding inside the Interactive Map station inspector (`/api/station-audits`).

### Phase 3 — Open Research & National Scale
- [x] **Open Research Dataset Exports:** One-click RFC 7946 **GeoJSON** (corridor `LineString` + station `Point` features) and **CSV** exports in the Data Registry Workbench.
- [x] **Sustainability & Carbon Impact Tracker:** Per-trip and monthly `CO₂` and `₹` savings comparisons across Transit vs. Two-Wheeler vs. Car/Cab.
- [x] **Tier-2 & Tier-3 City Graduation:** Promoted **Kanpur**, **Agra**, and **Indore** from Future Pipeline into full operational 15-section city profiles (15 operational cities total) with lines, stations, 2026 fares, and transit-walkable hotels.
- [x] **Live IRCTC Running Status, Coach Composition & PNR Lookup:** Interactive intercity train tracker (`/api/railways/running-status`) with predicted platforms, engine-to-tail coach rake diagrams, and in-app 10-digit PNR booking & lookup.
- [x] **₹0 Zero-Key Live Open Transit Stack:** All-India OpenStreetMap Photon address autocomplete (`/api/free-live/geocode`), real street-level OSRM turn-by-turn routing (`/api/free-live/route`), OpenRailwayMap track overlays, and built-in GTFS-RT Protobuf decoding—running 100% free with only the built-in `GEMINI_API_KEY`.

### Phase 4 — Future Milestone: Third-Party Operator & B2B Partner API Keys
- [ ] **IRCTC Authorized B2B PSP Integration:** Plug production IRCTC partner credentials into the existing `/api/unified/railways/*` adapters for live external PNR & production ticket issuance.
- [ ] **ONDC Production Mobility BAP Onboarding:** Connect a registered ONDC Buyer App gateway (`ONDC_BAP_URI` / `ONDC_BAP_API_KEY`) for gate-scannable production Metro & Bus QR tickets.
- [ ] **Regional Live GTFS-RT Bus & Metro GPS Keys:** Connect regional open-data agency keys (e.g., Delhi OTD `GTFS_RT_API_KEY`, BMRCL, KMRL) directly into the built-in Protobuf vehicle decoder.

---

## Open Data & Map Attribution

- Map data &copy; [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL)
- Clean basemap tiles &copy; [CARTO](https://carto.com/attributions)
- Topographic tiles &copy; [OpenTopoMap](https://opentopomap.org) (CC-BY-SA)
- Rail infrastructure overlay &copy; [OpenRailwayMap](https://www.openrailwaymap.org) contributors
- Turn-by-turn station access directions via [OpenStreetMap / FOSSGIS OSRM](https://www.openstreetmap.org/directions)

---

## License

This project is licensed under the **Apache License 2.0**.
