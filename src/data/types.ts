import type { LngLat } from "@/lib/geo";

export type Locale = "ru" | "uz" | "en";
export type Loc = Record<Locale, string>;

export type IncidentType = "FIRE" | "FLOOD" | "SAR" | "ROAD" | "GAS" | "COLLAPSE";
export type Severity = "CRITICAL" | "HIGH" | "MEDIUM";
export type IncidentStatus = "NEW" | "RECON" | "CONFIRMED" | "RESPONSE" | "MONITORING" | "CLOSED";
export type SiteKind = "fire" | "flood" | "sar";

export type UnitKind = "FIRE" | "RESCUE" | "SAR" | "UAV";
export interface Unit {
  id: string;
  kind: UnitKind;
  name: Loc;
  base: LngLat;
}

export interface DroneDef {
  id: string;
  name: string;
  unitId: string;
  base: LngLat;
}

/** An incident site with a 3D model for the drone video feed. */
export interface SiteDef {
  id: string;
  kind: SiteKind;
  center: LngLat;
  place: Loc;
  report: Loc;
  type: IncidentType;
  severity: Severity;
  responders: string[]; // unit ids to alert
}

export type DetectionKind = "FIRE" | "SMOKE" | "PERSON" | "HEAT" | "FLOODED_ROAD" | "BRIDGE" | "FLOOD_ZONE";
export type DetectionStatus = "PENDING" | "CONFIRMED" | "REJECTED";
