import { Car, Droplets, Flame, Mountain, Search, Wind, type LucideIcon } from "lucide-react";
import { UNITS } from "@/data/region";
import type { DetectionKind, IncidentStatus, IncidentType, Severity } from "@/data/types";
import { useL, useT, type TKey } from "@/i18n";
import type { DroneStatus } from "@/store/app";
import { Badge, type Tone } from "./ui";

export const SEVERITY_COLOR: Record<Severity, string> = { CRITICAL: "#ef4444", HIGH: "#f97316", MEDIUM: "#eab308" };
const SEV_TONE: Record<Severity, Tone> = { CRITICAL: "danger", HIGH: "warning", MEDIUM: "neutral" };
export function SeverityBadge({ s }: { s: Severity }) {
  const t = useT();
  return (
    <Badge tone={SEV_TONE[s]}>
      <span className="size-1.5 rounded-full" style={{ background: SEVERITY_COLOR[s] }} />
      {t(`sev.${s}` as TKey)}
    </Badge>
  );
}

// A confirmed emergency is red, work in progress amber / blue, a closed incident green.
const STATUS_TONE: Record<IncidentStatus, Tone> = { NEW: "ai", RECON: "info", CONFIRMED: "danger", RESPONSE: "warning", MONITORING: "primary", CLOSED: "ok" };
export function StatusBadge({ s }: { s: IncidentStatus }) {
  const t = useT();
  return <Badge tone={STATUS_TONE[s]}>{t(`ist.${s}` as TKey)}</Badge>;
}

const DRONE_TONE: Record<DroneStatus, Tone> = { READY: "ok", FLYING: "info", CHARGING: "warning", MAINTENANCE: "neutral" };
export function DroneBadge({ s }: { s: DroneStatus }) {
  const t = useT();
  return <Badge tone={DRONE_TONE[s]}>{t(`dst.${s}` as TKey)}</Badge>;
}

export const TYPE_ICON: Record<IncidentType, LucideIcon> = { FIRE: Flame, FLOOD: Droplets, SAR: Search, ROAD: Car, GAS: Wind, COLLAPSE: Mountain };
export function TypeIcon({ type, className }: { type: IncidentType; className?: string }) {
  const I = TYPE_ICON[type];
  return <I className={className ?? "size-4"} />;
}

export function useUnitName() {
  const l = useL();
  return (id: string) => {
    const u = UNITS.find((x) => x.id === id);
    return u ? l(u.name) : id;
  };
}

export const DETECTION_TONE: Record<DetectionKind, string> = {
  FIRE: "#ef4444", SMOKE: "#a3a3a3", HEAT: "#f97316", PERSON: "#22d3ee", FLOODED_ROAD: "#38bdf8", BRIDGE: "#facc15", FLOOD_ZONE: "#3b82f6",
};
