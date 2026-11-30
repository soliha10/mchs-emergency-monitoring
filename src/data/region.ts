/**
 * Demo region: Tashkent region. Units, drone crews and incidents are synthetic (ДЕМО); unit names are
 * descriptive, not real unit numbers. Coordinates are public places used only to position the demo.
 */
import { mulberry32, pick, weighted } from "@/lib/rng";
import type { LngLat } from "@/lib/geo";
import type { DroneDef, IncidentType, Loc, Severity, SiteDef, Unit } from "./types";

const L = (ru: string, uz: string, en: string): Loc => ({ ru, uz, en });

export const CENTER: LngLat = [69.279, 41.311]; // situation centre (demo), Tashkent

export const UNITS: Unit[] = [
  { id: "U-SC", kind: "UAV", base: CENTER, name: L("Ситуационный центр (демо)", "Vaziyat markazi (demo)", "Situation centre (demo)") },
  { id: "U-UAV-E", kind: "UAV", base: [69.771, 41.559], name: L("Группа БПЛА «Восток», Газалкент", "«Sharq» PUA guruhi, G'azalkent", "UAV group East, Gazalkent") },
  { id: "U-UAV-N", kind: "UAV", base: [69.583, 41.469], name: L("Группа БПЛА «Север», Чирчик", "«Shimol» PUA guruhi, Chirchiq", "UAV group North, Chirchiq") },
  { id: "U-UAV-S", kind: "UAV", base: [69.062, 41.117], name: L("Группа БПЛА «Юг», Янгиюль", "«Janub» PUA guruhi, Yangiyo'l", "UAV group South, Yangiyul") },
  { id: "U-FIRE-G", kind: "FIRE", base: [69.776, 41.553], name: L("Пожарно-спасательное подразделение «Газалкент»", "«G'azalkent» yong'in-qutqaruv bo'linmasi", "Gazalkent fire and rescue unit") },
  { id: "U-FIRE-P", kind: "FIRE", base: [69.676, 41.294], name: L("Пожарно-спасательное подразделение «Паркент»", "«Parkent» yong'in-qutqaruv bo'linmasi", "Parkent fire and rescue unit") },
  { id: "U-RESC-Y", kind: "RESCUE", base: [69.047, 41.112], name: L("Аварийно-спасательный отряд «Янгиюль»", "«Yangiyo'l» avariya-qutqaruv otryadi", "Yangiyul emergency rescue team") },
  { id: "U-SAR-C", kind: "SAR", base: [70.016, 41.553], name: L("Поисково-спасательная группа «Чимган»", "«Chimyon» qidiruv-qutqaruv guruhi", "Chimgan search and rescue group") },
];

export const DRONES: DroneDef[] = [
  { id: "d1", name: "M4T-01", unitId: "U-UAV-E", base: [69.771, 41.559] },
  { id: "d2", name: "M4T-02", unitId: "U-UAV-E", base: [69.771, 41.559] },
  { id: "d3", name: "M4T-03", unitId: "U-UAV-E", base: [69.771, 41.559] },
  { id: "d4", name: "M4T-04", unitId: "U-UAV-N", base: [69.583, 41.469] },
  { id: "d5", name: "M4T-05", unitId: "U-UAV-N", base: [69.583, 41.469] },
  { id: "d6", name: "M4T-06", unitId: "U-UAV-S", base: [69.062, 41.117] },
  { id: "d7", name: "M4T-07", unitId: "U-UAV-S", base: [69.062, 41.117] },
  { id: "d8", name: "M4T-08", unitId: "U-SC", base: CENTER },
  { id: "d9", name: "M4T-09", unitId: "U-SC", base: CENTER },
];
/** Drones that start the demo unavailable (to make the fleet board realistic). */
export const INITIAL_UNAVAILABLE: Record<string, "CHARGING" | "MAINTENANCE"> = { d3: "MAINTENANCE", d5: "CHARGING", d9: "CHARGING" };

/** The three storyboard scenarios: each arrives as an incoming report. */
export const SITES: SiteDef[] = [
  {
    id: "S-FIRE", kind: "fire", type: "FIRE", severity: "HIGH", center: [69.905, 41.497], responders: ["U-FIRE-G", "U-FIRE-P"],
    place: L("Предгорья Бостанлыкского района, у дороги на Юсупхону", "Bo'stonliq tumani tog'oldi hududi, Yusufxona yo'li yonida", "Bostanliq district foothills, near the Yusupkhona road"),
    report: L("Звонок гражданина: густой дым над склоном, видно открытое пламя, ветер северо-восточный.", "Fuqaro qo'ng'irog'i: qiyalik ustida quyuq tutun, ochiq olov ko'rinmoqda, shamol shimoli-sharqiy.", "Citizen call: thick smoke over a slope, open flame visible, north-easterly wind."),
  },
  {
    id: "S-FLOOD", kind: "flood", type: "FLOOD", severity: "HIGH", center: [69.02, 41.135], responders: ["U-RESC-Y"],
    place: L("Жилой массив у реки Чирчик, Янгиюльский район", "Chirchiq daryosi yonidagi turar-joy massivi, Yangiyo'l tumani", "Residential area by the Chirchiq river, Yangiyul district"),
    report: L("Сообщение махаллинского комитета: вода вышла на улицы, затоплен подъезд к мосту.", "Mahalla qo'mitasi xabari: suv ko'chalarga chiqdi, ko'prikka kirish yo'lini suv bosdi.", "Mahalla committee report: water on the streets, the approach to the bridge is flooded."),
  },
  {
    id: "S-SAR", kind: "sar", type: "SAR", severity: "CRITICAL", center: [70.03, 41.535], responders: ["U-SAR-C"],
    place: L("Урочище в горах Чимгана, туристический маршрут", "Chimyon tog'laridagi soy, sayyohlik yo'nalishi", "Gorge in the Chimgan mountains, hiking trail"),
    report: L("Родственники сообщают: турист не вернулся с маршрута, связь потеряна после 18:00.", "Qarindoshlar xabari: sayyoh yo'nalishdan qaytmadi, 18:00 dan keyin aloqa uzildi.", "Relatives report: a hiker did not return from the trail, contact lost after 18:00."),
  },
];

const PLACES: [string, LngLat, Loc][] = [
  ["Chirchiq", [69.583, 41.469], L("г. Чирчик", "Chirchiq sh.", "Chirchiq")],
  ["Angren", [70.143, 41.017], L("г. Ангрен", "Angren sh.", "Angren")],
  ["Almalyk", [69.598, 40.844], L("г. Алмалык", "Olmaliq sh.", "Almalyk")],
  ["Bekabad", [69.27, 40.221], L("г. Бекабад", "Bekobod sh.", "Bekabad")],
  ["Parkent", [69.676, 41.294], L("Паркентский район", "Parkent tumani", "Parkent district")],
  ["Zangiata", [69.15, 41.19], L("Зангиатинский район", "Zangiota tumani", "Zangiata district")],
  ["Kibray", [69.465, 41.392], L("Кибрайский район", "Qibray tumani", "Kibray district")],
  ["Bostanliq", [69.77, 41.55], L("Бостанлыкский район", "Bo'stonliq tumani", "Bostanliq district")],
  ["Yangiyul", [69.047, 41.112], L("Янгиюльский район", "Yangiyo'l tumani", "Yangiyul district")],
  ["Chinaz", [68.763, 40.937], L("Чиназский район", "Chinoz tumani", "Chinaz district")],
];

export interface HistoricIncident {
  id: string;
  code: string;
  type: IncidentType;
  severity: Severity;
  at: LngLat;
  place: Loc;
  reportedAt: string;
  closedAt: string;
  droneUsed: boolean;
  responseMin: number;
}

/** ~50 closed incidents of the last 90 days for the archive and analytics (synthetic). */
export function historicIncidents(now = Date.parse("2026-11-29T12:00:00Z")): HistoricIncident[] {
  const rng = mulberry32(912);
  const list: HistoricIncident[] = [];
  for (let i = 0; i < 52; i++) {
    const [, p, place] = pick(rng, PLACES);
    const type = weighted<IncidentType>(rng, [["FIRE", 34], ["ROAD", 22], ["FLOOD", 10], ["SAR", 14], ["GAS", 10], ["COLLAPSE", 6]]);
    const severity = weighted<Severity>(rng, [["MEDIUM", 50], ["HIGH", 35], ["CRITICAL", 15]]);
    const t = now - (2 + rng() * 88) * 86_400_000;
    const dur = (40 + rng() * 300) * 60_000;
    const droneUsed = type === "FIRE" || type === "SAR" || type === "FLOOD" ? rng() < 0.85 : rng() < 0.3;
    list.push({
      id: `h${i}`,
      code: `ЧС-${String(310 + i).padStart(4, "0")}`,
      type,
      severity,
      at: [p[0] + (rng() - 0.5) * 0.12, p[1] + (rng() - 0.5) * 0.08],
      place,
      reportedAt: new Date(t).toISOString(),
      closedAt: new Date(t + dur).toISOString(),
      droneUsed,
      responseMin: Math.round(9 + rng() * 20),
    });
  }
  return list.sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt));
}
