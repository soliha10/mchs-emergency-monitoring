# AI EMERGENCY MONITORING (MVP)

Situation-centre platform for emergency monitoring and response with drones, direction 5 of the Uzinfocom drone
program. It follows the storyboard `Сценарий_видеопрезентации_проекта_МЧС_2_минуты_с_таймлайнами_платформы.docx`,
including its list of platform screens to prepare. The МЧС of Uzbekistan is the intended customer; this demo is
**not** an official system and uses no МЧС branding.

| Storyboard frame | Platform screen in the MVP |
|---|---|
| 02 Solution (00:18-00:27) | Situation centre: GIS map with drones, status panel, active tasks; drone card and live video |
| 03 How it works (00:27-00:42) | Incoming report → incident card → drone task (nearest ready aircraft) → route on the map → onboard video → AI mark for the operator |
| 04 Fire (00:42-01:04) | RGB and thermal feed (or split), AI boxes "fire hotspot / heat zone / smoke" marked "needs operator confirmation", perimeter and spread direction on the map, incident card, unit alerts |
| 05 Flood (01:04-01:25) | Flood zone contour, flooded road sections, possible bridge damage, a **preliminary** access route, materials, alert status |
| 06 Search and rescue (01:25-01:46) | Night thermal search grid; the AI flags two heat signatures, the operator rejects the animals and confirms the person; coordinates go to the search group |
| 07 Result (01:46-02:00) | Dashboard with map, active incidents, video, drone statuses and the event log |

Other screens: incident journal and archive (~50 synthetic incidents), AI analytics queue, drone fleet, alerts with
acknowledgement, reports (print to PDF).

## Run

```bash
npm install
npm run dev        # http://localhost:5195
```

Demo accounts (one password for all): `admin123`

| Account | Role |
|---|---|
| operator@emergency.demo | Situation centre operator |
| duty@emergency.demo | Duty officer |
| pilot@emergency.demo | Drone pilot |

**Demo mode** (top bar, ~2 min) plays the storyboard on live screens: centre → how it works → fire → flood →
search and rescue → result. Each screen is held long enough to read, flights run at 1.25-1.5x (transit itself is
accelerated, see below), and the caption shows "step n / 6" and a live "Now:" line from the store (report registered,
drone tasked with distance and ETA, camera mode, AI candidates waiting for the operator, the decision, alerts and
acknowledgements). The reset button (↺) restores the seed data. UI languages: Russian, Uzbek, English.

## What is real and what is simulated

- **Video feeds**: rendered live in the browser (three.js) from procedural 3D models of the three incident sites
  (foothill wildfire, river village flood, night mountain gorge), seen from the gimbal of a simulated
  DJI Matrice 4T. Thermal is a simulated camera with auto-gain and White-hot / Ironbow palettes; temperatures are
  scene values, not measurements.
- **AI**: simulated. The detector projects predefined candidates of each site to the screen; every box says
  "needs operator confirmation". "Confidence" is the demo model's output, not accuracy. The SAR site contains a
  deliberate false candidate (animals).
- **Limits shown honestly** (storyboard section "important restrictions"): no detection through walls or under
  rubble, the drone is for reconnaissance only (no delivery or firefighting), routes and zones are aids for the
  specialist, the system takes no response decisions.
- **Region and data**: Tashkent region; units, drones, incidents and the 90-day archive are synthetic (ДЕМО).
  Unit names are descriptive, not real unit numbers. Base map: OpenFreeMap / OpenStreetMap.
- **Time**: transit and on-scene patterns run faster than real time (shown on screen); the fire spread model is
  accelerated.
- **Backend**: none. A client-side store (`src/store/app.ts`, localStorage) plays the API; unit acknowledgements
  are simulated.

## Structure

```
src/
  data/       region.ts (units, drones, sites, archive), types.ts, accounts.ts
  sites/      model.ts (3 procedural sites), fire.ts (spread model), zones.ts (flood, search area, route),
              SiteFeed.tsx (RGB / thermal camera feed and the simulated detector)
  sim/        flight.ts (transit and on-scene patterns), pose.ts (drone pose), Runner.tsx (simulation clock)
  store/      app.ts (reports, incidents, fleet, detections, alerts, events)
  map/        SituationMap.tsx (MapLibre GIS)
  components/ VideoPanel (HUD + AI boxes), DispatchDialog, DetectionItem, ...
  pages/      Dashboard, Incidents (+ card), Video, Ai, Fleet, Alerts, Reports, Login
  demo/       demo script and captions
  i18n/       ru.ts, uz.ts, en.ts
```

## Tests and build

```bash
npm test           # vitest: report → drone → AI → operator → alert → ack; rejection; site models
npm run typecheck
npm run build      # static site in dist/ (SPA fallback to index.html)
```
