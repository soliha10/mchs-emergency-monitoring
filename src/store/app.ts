/**
 * Client-side mock of the platform backend: incoming reports, incidents, the drone fleet, AI
 * detections with operator review, alerts with acknowledgement and the event log.
 * Persisted in localStorage; "reset" restores the seed. Every AI output waits for an operator.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { ACCOUNTS, DEMO_LOGIN, DEMO_PASSWORD, type Account } from "@/data/accounts";
import { DRONES, INITIAL_UNAVAILABLE, SITES, UNITS } from "@/data/region";
import type { DetectionKind, DetectionStatus, IncidentStatus, IncidentType, Loc, Severity } from "@/data/types";
import type { TKey } from "@/i18n";
import { distance, type LngLat } from "@/lib/geo";
import { CRUISE, SPEEDUP } from "@/sim/flight";
import { FIRE_SPEED, FIRE_START } from "@/sites/fire";

export type DroneStatus = "READY" | "FLYING" | "CHARGING" | "MAINTENANCE";
export type Phase = "TRANSIT" | "ON_SCENE" | "RETURN";

export interface DroneState {
  id: string;
  status: DroneStatus;
  battery: number;
  incidentId?: string;
  phase?: Phase;
  from?: LngLat;
  to?: LngLat;
  /** Transit progress 0..1. */
  t: number;
  /** Seconds on scene (simulation time). */
  sceneT: number;
  flightS: number;
}

export interface HistoryItem {
  at: string;
  key: TKey;
  params?: Record<string, string | number>;
  actor: string;
}

export interface Incident {
  id: string;
  code: string;
  siteId?: string;
  type: IncidentType;
  severity: Severity;
  status: IncidentStatus;
  at: LngLat;
  place: Loc;
  description: Loc;
  reportedAt: string;
  droneId?: string;
  unitIds: string[];
  history: HistoryItem[];
  /** Fire time (s) for the spread model. */
  fireT: number;
  zoneConfirmed: boolean;
  foundAt?: LngLat;
  foundSceneT?: number;
  closedAt?: string;
}

export interface Report {
  id: string;
  siteId: string;
  receivedAt: string;
  incidentId?: string;
}

export interface Detection {
  id: string;
  incidentId: string;
  candId: string;
  kind: DetectionKind;
  confidence: number;
  at: LngLat;
  status: DetectionStatus;
  createdAt: string;
  snapshot?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  droneId?: string;
}

export interface Alert {
  id: string;
  incidentId: string;
  unitId: string;
  key: TKey;
  sentAt: string;
  ackAt?: string;
  ackIn: number;
}

export interface EventItem {
  id: string;
  at: string;
  key: TKey;
  params?: Record<string, string | number>;
  tone?: "ai" | "ok" | "warn" | "info";
  link?: string;
}

const now = () => new Date().toISOString();
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
let uid = 0;
const id = (p: string) => `${p}${Date.now().toString(36)}${(uid++).toString(36)}`;

interface State {
  user: Account | null;
  reports: Report[];
  incidents: Incident[];
  drones: DroneState[];
  detections: Detection[];
  alerts: Alert[];
  events: EventItem[];
  seq: number;
  timeScale: number;
  setTimeScale: (v: number) => void;
  login: (username: string, email: string, password: string) => boolean;
  logout: () => void;
  registerReport: (reportId: string) => string | null;
  suggestDrone: (incidentId: string) => { droneId: string; km: number; etaMin: number } | null;
  dispatch: (incidentId: string, droneId: string) => void;
  detect: (d: Omit<Detection, "id" | "status" | "createdAt">) => void;
  review: (detectionId: string, result: "CONFIRMED" | "REJECTED") => void;
  alertUnits: (incidentId: string) => void;
  setStatus: (incidentId: string, status: IncidentStatus) => void;
  recall: (droneId: string) => void;
  close: (incidentId: string) => void;
  tick: (dt: number) => void;
  reset: () => void;
}

function seed() {
  const drones: DroneState[] = DRONES.map((d, i) => ({
    id: d.id,
    status: INITIAL_UNAVAILABLE[d.id] ?? "READY",
    battery: INITIAL_UNAVAILABLE[d.id] === "CHARGING" ? 34 + i * 3 : 92 + (i % 3) * 3,
    t: 0,
    sceneT: 0,
    flightS: 0,
  }));
  const reports: Report[] = SITES.map((s, i) => ({ id: `r${i + 1}`, siteId: s.id, receivedAt: ago(3 - i) }));
  const L = (ru: string, uz: string, en: string): Loc => ({ ru, uz, en });
  const incidents: Incident[] = [
    {
      id: "i-road", code: "ЧС-0362", type: "ROAD", severity: "MEDIUM", status: "RESPONSE", at: [69.112, 41.198],
      place: L("Трасса Ташкент - Янгиюль, 18 км", "Toshkent - Yangiyo'l yo'li, 18-km", "Tashkent - Yangiyul road, km 18"),
      description: L("ДТП с участием двух автомобилей, пострадавшие переданы скорой помощи.", "Ikki avtomobil ishtirokidagi YTH, jabrlanganlar tez yordamga topshirildi.", "Two-car road accident; the injured were handed over to the ambulance."),
      reportedAt: ago(54), unitIds: ["U-RESC-Y"], history: [{ at: ago(54), key: "h.registered", actor: ACCOUNTS[0].name }, { at: ago(48), key: "h.response", actor: ACCOUNTS[0].name }],
      fireT: 0, zoneConfirmed: false,
    },
    {
      id: "i-gas", code: "ЧС-0363", type: "GAS", severity: "MEDIUM", status: "MONITORING", at: [69.468, 41.388],
      place: L("Кибрайский район, жилой дом", "Qibray tumani, turar-joy binosi", "Kibray district, residential building"),
      description: L("Запах газа в подъезде, подача газа перекрыта, ведётся контроль.", "Podyezdda gaz hidi, gaz berish to'xtatildi, nazorat olib borilmoqda.", "Gas smell in the stairwell; the supply is shut off, under monitoring."),
      reportedAt: ago(95), unitIds: [], history: [{ at: ago(95), key: "h.registered", actor: ACCOUNTS[0].name }, { at: ago(70), key: "h.monitoring", actor: ACCOUNTS[0].name }],
      fireT: 0, zoneConfirmed: false,
    },
  ];
  const events: EventItem[] = reports.map((r, i) => ({ id: `e${i}`, at: r.receivedAt, key: "ev.report", params: { place: SITES[i].id }, tone: "warn", link: "/" }));
  return { drones, reports, incidents, detections: [] as Detection[], alerts: [] as Alert[], events, seq: 364 };
}

const SEVERITY_UP: Record<Severity, Severity> = { MEDIUM: "HIGH", HIGH: "CRITICAL", CRITICAL: "CRITICAL" };

/** Evidence frames kept across reloads (newest detections first; ~15 KB each in localStorage). */
const SNAPSHOTS_KEPT = 40;

export const useApp = create<State>()(
  persist(
    (set, get) => ({
      user: null,
      ...seed(),
      timeScale: 1,
      setTimeScale: (timeScale) => set({ timeScale }),

      login: (username, email, password) => {
        const acc = ACCOUNTS.find((a) => a.email === email.trim().toLowerCase());
        if (!acc || username.trim() !== DEMO_LOGIN || password !== DEMO_PASSWORD) return false;
        set({ user: acc });
        return true;
      },
      logout: () => set({ user: null }),

      registerReport: (reportId) => {
        const r = get().reports.find((x) => x.id === reportId);
        if (!r || r.incidentId) return r?.incidentId ?? null;
        const site = SITES.find((s) => s.id === r.siteId)!;
        const seq = get().seq;
        const actor = get().user?.name ?? "system";
        const inc: Incident = {
          id: `i${seq}`, code: `ЧС-${String(seq).padStart(4, "0")}`, siteId: site.id, type: site.type, severity: site.severity, status: "NEW",
          at: site.center, place: site.place, description: site.report, reportedAt: r.receivedAt, unitIds: [],
          history: [{ at: now(), key: "h.registered", actor }], fireT: site.kind === "fire" ? FIRE_START : 0, zoneConfirmed: false,
        };
        set((s) => ({
          seq: seq + 1,
          incidents: [inc, ...s.incidents],
          reports: s.reports.map((x) => (x.id === reportId ? { ...x, incidentId: inc.id } : x)),
          events: [{ id: id("e"), at: now(), key: "ev.registered", params: { code: inc.code }, tone: "info", link: `/incidents?id=${inc.id}` }, ...s.events],
        }));
        return inc.id;
      },

      suggestDrone: (incidentId) => {
        const inc = get().incidents.find((i) => i.id === incidentId);
        if (!inc) return null;
        const ready = get().drones.filter((d) => d.status === "READY" && d.battery >= 40);
        const best = ready
          .map((d) => ({ d, km: distance(DRONES.find((x) => x.id === d.id)!.base, inc.at) / 1000 }))
          .sort((a, b) => a.km - b.km)[0];
        return best ? { droneId: best.d.id, km: best.km, etaMin: (best.km * 1000) / CRUISE / 60 } : null;
      },

      dispatch: (incidentId, droneId) => {
        const inc = get().incidents.find((i) => i.id === incidentId);
        const def = DRONES.find((d) => d.id === droneId);
        if (!inc || !def) return;
        const actor = get().user?.name ?? "system";
        set((s) => ({
          drones: s.drones.map((d) => (d.id === droneId ? { ...d, status: "FLYING", phase: "TRANSIT", incidentId, from: def.base, to: inc.at, t: 0, sceneT: 0, flightS: 0 } : d)),
          incidents: s.incidents.map((i) => (i.id === incidentId ? { ...i, status: i.status === "NEW" ? "RECON" : i.status, droneId, history: [...i.history, { at: now(), key: "h.dispatched", params: { drone: def.name }, actor }] } : i)),
          events: [{ id: id("e"), at: now(), key: "ev.dispatched", params: { code: inc.code, drone: def.name }, tone: "info", link: `/video?drone=${droneId}` }, ...s.events],
        }));
      },

      detect: (d) => {
        if (get().detections.some((x) => x.incidentId === d.incidentId && x.candId === d.candId)) return;
        const inc = get().incidents.find((i) => i.id === d.incidentId);
        set((s) => ({
          detections: [{ ...d, id: id("a"), status: "PENDING", createdAt: now() }, ...s.detections],
          events: [{ id: id("e"), at: now(), key: "ev.detected", params: { code: inc?.code ?? "", kind: d.kind, conf: Math.round(d.confidence * 100) }, tone: "ai", link: `/ai` }, ...s.events],
        }));
      },

      review: (detectionId, result) => {
        const det = get().detections.find((x) => x.id === detectionId);
        if (!det || det.status !== "PENDING") return;
        const actor = get().user?.name ?? "system";
        const inc = get().incidents.find((i) => i.id === det.incidentId)!;
        const drone = get().drones.find((d) => d.id === inc.droneId);
        set((s) => ({
          detections: s.detections.map((x) => (x.id === detectionId ? { ...x, status: result, reviewedBy: actor, reviewedAt: now() } : x)),
          incidents: s.incidents.map((i) => {
            if (i.id !== det.incidentId || result !== "CONFIRMED") return i;
            const h: HistoryItem[] = [...i.history, { at: now(), key: "h.confirmed", params: { kind: det.kind }, actor }];
            const upd: Partial<Incident> = { history: h, zoneConfirmed: true };
            if (i.status === "RECON" || i.status === "NEW") upd.status = "CONFIRMED";
            if (det.kind === "FIRE" && i.type === "FIRE") upd.severity = SEVERITY_UP[i.severity];
            if (det.kind === "PERSON") {
              upd.foundAt = det.at;
              upd.foundSceneT = drone?.sceneT ?? 0;
            }
            return { ...i, ...upd };
          }),
          events: [{ id: id("e"), at: now(), key: result === "CONFIRMED" ? "ev.confirmed" : "ev.rejected", params: { code: inc.code, kind: det.kind, by: actor }, tone: result !== "CONFIRMED" ? "info" : det.kind === "PERSON" ? "ok" : "warn", link: `/incidents?id=${inc.id}` }, ...s.events],
        }));
      },

      alertUnits: (incidentId) => {
        const inc = get().incidents.find((i) => i.id === incidentId);
        if (!inc) return;
        const site = SITES.find((s) => s.id === inc.siteId);
        const units = site?.responders ?? [];
        const actor = get().user?.name ?? "system";
        const key: TKey = inc.type === "SAR" ? "alert.sar" : inc.type === "FLOOD" ? "alert.flood" : "alert.fire";
        const fresh = units.filter((u) => !get().alerts.some((a) => a.incidentId === incidentId && a.unitId === u));
        set((s) => ({
          alerts: [...fresh.map((u, k) => ({ id: id("al"), incidentId, unitId: u, key, sentAt: now(), ackIn: 4 + k * 3 })), ...s.alerts],
          incidents: s.incidents.map((i) => (i.id === incidentId ? { ...i, status: "RESPONSE", unitIds: [...new Set([...i.unitIds, ...units])], history: [...i.history, { at: now(), key: "h.alerted", params: { n: units.length }, actor }] } : i)),
          events: [{ id: id("e"), at: now(), key: "ev.alerted", params: { code: inc.code, n: units.length }, tone: "warn", link: "/alerts" }, ...s.events],
        }));
      },

      setStatus: (incidentId, status) => {
        const actor = get().user?.name ?? "system";
        set((s) => ({
          incidents: s.incidents.map((i) => (i.id === incidentId ? { ...i, status, history: [...i.history, { at: now(), key: status === "MONITORING" ? "h.monitoring" : "h.response", actor }] } : i)),
        }));
      },

      recall: (droneId) =>
        set((s) => ({
          drones: s.drones.map((d) => {
            if (d.id !== droneId || d.status !== "FLYING") return d;
            const def = DRONES.find((x) => x.id === d.id)!;
            const inc = s.incidents.find((i) => i.id === d.incidentId);
            return { ...d, phase: "RETURN", from: inc?.at ?? d.to ?? def.base, to: def.base, t: 0 };
          }),
        })),

      close: (incidentId) => {
        const inc = get().incidents.find((i) => i.id === incidentId);
        if (!inc) return;
        if (inc.droneId) get().recall(inc.droneId);
        const actor = get().user?.name ?? "system";
        set((s) => ({
          incidents: s.incidents.map((i) => (i.id === incidentId ? { ...i, status: "CLOSED", closedAt: now(), history: [...i.history, { at: now(), key: "h.closed", actor }] } : i)),
          events: [{ id: id("e"), at: now(), key: "ev.closed", params: { code: inc.code }, tone: "ok", link: `/incidents?id=${inc.id}` }, ...s.events],
        }));
      },

      tick: (raw) => {
        const dt = raw * get().timeScale;
        const events: EventItem[] = [];
        const st = get();
        const drones = st.drones.map((d) => {
          if (d.status === "CHARGING") {
            const battery = Math.min(100, d.battery + dt * 0.6);
            return { ...d, battery, status: battery >= 99 ? ("READY" as const) : d.status };
          }
          if (d.status !== "FLYING" || !d.from || !d.to) return d;
          const battery = Math.max(5, d.battery - dt * 0.05);
          const flightS = d.flightS + dt;
          if (d.phase === "ON_SCENE") return { ...d, battery, flightS, sceneT: d.sceneT + dt };
          const len = distance(d.from, d.to) || 1;
          const t = Math.min(1, d.t + (dt * CRUISE * SPEEDUP) / len);
          if (t < 1) return { ...d, battery, flightS, t };
          const name = DRONES.find((x) => x.id === d.id)!.name;
          if (d.phase === "TRANSIT") {
            const inc = st.incidents.find((i) => i.id === d.incidentId);
            events.push({ id: id("e"), at: now(), key: "ev.onScene", params: { drone: name, code: inc?.code ?? "" }, tone: "info", link: `/video?drone=${d.id}` });
            return { ...d, battery, flightS, t: 1, phase: "ON_SCENE" as const, sceneT: 0 };
          }
          events.push({ id: id("e"), at: now(), key: "ev.returned", params: { drone: name }, tone: "ok" });
          return { ...d, battery, t: 0, status: battery < 60 ? ("CHARGING" as const) : ("READY" as const), phase: undefined, incidentId: undefined, from: undefined, to: undefined };
        });
        const incidents = st.incidents.map((i) => (i.type === "FIRE" && i.siteId && i.status !== "CLOSED" ? { ...i, fireT: i.fireT + dt * FIRE_SPEED } : i));
        let alerts = st.alerts;
        if (alerts.some((a) => !a.ackAt)) {
          alerts = alerts.map((a) => {
            if (a.ackAt) return a;
            const left = a.ackIn - dt;
            if (left > 0) return { ...a, ackIn: left };
            const inc = st.incidents.find((i) => i.id === a.incidentId);
            const unit = UNITS.find((u) => u.id === a.unitId)!;
            events.push({ id: id("e"), at: now(), key: "ev.ack", params: { code: inc?.code ?? "", unit: unit.id }, tone: "ok", link: "/alerts" });
            return { ...a, ackIn: 0, ackAt: now() };
          });
        }
        set({ drones, incidents, alerts, ...(events.length ? { events: [...events, ...st.events].slice(0, 300) } : {}) });
      },

      reset: () => set({ ...seed() }),
    }),
    {
      name: "mchs.state",
      version: 1,
      partialize: (s) => ({ user: s.user, reports: s.reports, incidents: s.incidents, drones: s.drones, detections: s.detections.map((d, i) => (i < SNAPSHOTS_KEPT ? d : { ...d, snapshot: undefined })), alerts: s.alerts, events: s.events, seq: s.seq }),
    },
  ),
);

export const activeIncidents = (list: Incident[]) => list.filter((i) => i.status !== "CLOSED");
export const droneDef = (id: string) => DRONES.find((d) => d.id === id)!;
