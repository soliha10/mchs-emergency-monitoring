/**
 * GIS situation map: crew bases, live drones with their routes, incidents by severity, and the zones
 * from drone reconnaissance (fire perimeter, flood extent, search area, find point, preliminary route).
 * Zones appear after the operator confirms the corresponding AI detection.
 */
import maplibregl, { type GeoJSONSource, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { SEVERITY_COLOR } from "@/components/domain";
import { DRONES, UNITS } from "@/data/region";
import { fromLocal, type LngLat } from "@/lib/geo";
import { dronePose, siteOf } from "@/sim/pose";
import { fireState } from "@/sites/fire";
import { ACCESS_ROUTE, floodPolygon, searchArea, toLngLats } from "@/sites/zones";
import { useApp, type Incident } from "@/store/app";

const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
let stylePromise: Promise<StyleSpecification | string> | null = null;
function baseStyle() {
  stylePromise ??= fetch(STYLE_URL, { signal: AbortSignal.timeout(4000) })
    .then((r) => (r.ok ? (r.json() as Promise<StyleSpecification>) : Promise.reject()))
    .catch(() => ({ version: 8 as const, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", sources: {}, layers: [{ id: "bg", type: "background" as const, paint: { "background-color": "#0b1020" } }] }));
  return stylePromise;
}

export interface SituationMapProps {
  selectedIncidentId?: string | null;
  onSelectIncident?: (id: string) => void;
  focus?: { center: LngLat; zoom: number } | null;
  /** Without a focus: keep all these points in view (refitted when the set or the map size changes). */
  fit?: LngLat[] | null;
  showClosed?: boolean;
  className?: string;
  interactive?: boolean;
}

const FIT_PADDING = { top: 56, bottom: 36, left: 48, right: 48 };
const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });
const ring = (pts: LngLat[]) => [...pts, pts[0]];

/** Zones of an incident, as GeoJSON features with a "kind" property. */
export function incidentZones(inc: Incident): GeoJSON.Feature[] {
  const site = siteOf(inc);
  if (!site || !inc.zoneConfirmed) return [];
  const out: GeoJSON.Feature[] = [];
  if (site.kind === "fire") {
    const f = fireState(inc.fireT);
    out.push({ type: "Feature", properties: { kind: "fire" }, geometry: { type: "Polygon", coordinates: [ring(toLngLats(site.center, f.perimeter))] } });
    out.push({ type: "Feature", properties: { kind: "head" }, geometry: { type: "LineString", coordinates: [fromLocal(site.center, f.center), fromLocal(site.center, [f.head[0] + Math.cos(f.rot) * 220, f.head[1] + Math.sin(f.rot) * 220])] } });
  } else if (site.kind === "flood") {
    out.push({ type: "Feature", properties: { kind: "flood" }, geometry: { type: "Polygon", coordinates: [ring(toLngLats(site.center, floodPolygon()))] } });
    out.push({ type: "Feature", properties: { kind: "route" }, geometry: { type: "LineString", coordinates: toLngLats(site.center, ACCESS_ROUTE) } });
  }
  return out;
}

export function searchZone(inc: Incident): GeoJSON.Feature[] {
  const site = siteOf(inc);
  if (!site || site.kind !== "sar" || inc.status === "NEW") return [];
  const out: GeoJSON.Feature[] = [{ type: "Feature", properties: { kind: "search" }, geometry: { type: "Polygon", coordinates: [ring(toLngLats(site.center, searchArea()))] } }];
  if (inc.foundAt) out.push({ type: "Feature", properties: { kind: "found" }, geometry: { type: "Point", coordinates: inc.foundAt } });
  return out;
}

const DRONE_SVG = `<svg viewBox="0 0 40 40" width="30" height="30"><g stroke="#0b1020" stroke-width="5"><path d="M10 10L30 30M30 10L10 30"/></g><g stroke="#f8fafc" stroke-width="2.6"><path d="M10 10L30 30M30 10L10 30"/></g><g fill="#38bdf8" stroke="#0b1020" stroke-width="1.5"><circle cx="9" cy="9" r="5"/><circle cx="31" cy="9" r="5"/><circle cx="9" cy="31" r="5"/><circle cx="31" cy="31" r="5"/></g><rect x="15" y="14" width="10" height="12" rx="3" fill="#f8fafc" stroke="#0b1020" stroke-width="1.5"/><path d="M20 3l3.5 6h-7z" fill="#facc15"/></svg>`;

export function SituationMap(props: SituationMapProps) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    let disposed = false;
    baseStyle().then((style) => {
      if (disposed || !el.current) return;
      const map = new maplibregl.Map({ container: el.current, style, center: [69.55, 41.33], zoom: 8.6, attributionControl: { compact: true }, interactive: props.interactive !== false });
      mapRef.current = map;
      if (props.interactive !== false) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
      map.on("load", () => {
        if (disposed) return;
        map.addSource("zones", { type: "geojson", data: fc([]) });
        map.addLayer({ id: "zone-fill", type: "fill", source: "zones", filter: ["in", ["get", "kind"], ["literal", ["fire", "flood", "search"]]], paint: { "fill-color": ["match", ["get", "kind"], "fire", "#ef4444", "flood", "#3b82f6", "#22d3ee"], "fill-opacity": ["match", ["get", "kind"], "search", 0.06, 0.3] } });
        map.addLayer({ id: "zone-line", type: "line", source: "zones", filter: ["in", ["get", "kind"], ["literal", ["fire", "flood"]]], paint: { "line-color": ["match", ["get", "kind"], "fire", "#f87171", "#60a5fa"], "line-width": 2 } });
        map.addLayer({ id: "search-line", type: "line", source: "zones", filter: ["==", ["get", "kind"], "search"], paint: { "line-color": "#22d3ee", "line-width": 1.6, "line-dasharray": [2, 2] } });
        map.addLayer({ id: "zone-route", type: "line", source: "zones", filter: ["in", ["get", "kind"], ["literal", ["route", "head"]]], paint: { "line-color": ["match", ["get", "kind"], "head", "#fb923c", "#c084fc"], "line-width": 3, "line-dasharray": [2, 1.5] } });
        map.addLayer({ id: "zone-found", type: "circle", source: "zones", filter: ["==", ["get", "kind"], "found"], paint: { "circle-radius": 8, "circle-color": "#22d3ee", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
        map.addSource("routes", { type: "geojson", data: fc([]) });
        map.addLayer({ id: "routes", type: "line", source: "routes", paint: { "line-color": "#38bdf8", "line-width": 1.6, "line-dasharray": [1, 1.5], "line-opacity": 0.8 } });
        map.addSource("units", { type: "geojson", data: fc(UNITS.map((u) => ({ type: "Feature", properties: { id: u.id, kind: u.kind }, geometry: { type: "Point", coordinates: u.base } }))) });
        map.addLayer({ id: "units", type: "circle", source: "units", paint: { "circle-radius": 5, "circle-color": ["match", ["get", "kind"], "UAV", "#38bdf8", "FIRE", "#ef4444", "SAR", "#22d3ee", "#a3a3a3"], "circle-stroke-color": "#0b1020", "circle-stroke-width": 2 } });
        map.addSource("incidents", { type: "geojson", data: fc([]) });
        map.addLayer({ id: "inc-halo", type: "circle", source: "incidents", filter: ["==", ["get", "active"], 1], paint: { "circle-radius": ["case", ["==", ["get", "sel"], 1], 22, 15], "circle-color": ["get", "color"], "circle-opacity": 0.18 } });
        map.addLayer({ id: "inc", type: "circle", source: "incidents", paint: { "circle-radius": ["case", ["==", ["get", "active"], 1], 8, 4], "circle-color": ["get", "color"], "circle-stroke-color": ["case", ["==", ["get", "sel"], 1], "#fff", "#0b1020"], "circle-stroke-width": 2, "circle-opacity": ["case", ["==", ["get", "active"], 1], 1, 0.55] } });
        map.addLayer({ id: "inc-label", type: "symbol", source: "incidents", filter: ["==", ["get", "active"], 1], layout: { "text-field": ["get", "code"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1.5], "text-anchor": "top" }, paint: { "text-color": "#fde68a", "text-halo-color": "#0b1020", "text-halo-width": 1.4 } });
        map.on("click", "inc", (e) => {
          const f = e.features?.[0];
          if (f) propsRef.current.onSelectIncident?.(String(f.properties.id));
        });
        map.on("mouseenter", "inc", () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", "inc", () => (map.getCanvas().style.cursor = ""));
        setReady(true);
      });
    });
    return () => {
      disposed = true;
      markers.current.forEach((m) => m.remove());
      markers.current.clear();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Live layers, refreshed at 4 Hz from the store (cheap, and smooth enough for a regional map).
  useEffect(() => {
    if (!ready) return;
    const map = mapRef.current!;
    const update = () => {
      const st = useApp.getState();
      const p = propsRef.current;
      const incs = st.incidents.filter((i) => p.showClosed || i.status !== "CLOSED");
      (map.getSource("incidents") as GeoJSONSource).setData(
        fc(incs.map((i) => ({ type: "Feature", properties: { id: i.id, code: i.code, color: SEVERITY_COLOR[i.severity], active: i.status !== "CLOSED" ? 1 : 0, sel: i.id === p.selectedIncidentId ? 1 : 0 }, geometry: { type: "Point", coordinates: i.at } }))),
      );
      (map.getSource("zones") as GeoJSONSource).setData(fc(incs.filter((i) => i.status !== "CLOSED").flatMap((i) => [...incidentZones(i), ...searchZone(i)])));
      const flying = st.drones.filter((d) => d.status === "FLYING");
      (map.getSource("routes") as GeoJSONSource).setData(fc(flying.filter((d) => d.from && d.to && d.phase !== "ON_SCENE").map((d) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [d.from!, d.to!] } }))));
      const seen = new Set<string>();
      for (const d of flying) {
        const inc = st.incidents.find((i) => i.id === d.incidentId);
        const pose = dronePose(d, inc);
        seen.add(d.id);
        let mk = markers.current.get(d.id);
        if (!mk) {
          const div = document.createElement("div");
          div.innerHTML = `${DRONE_SVG}<div style="font:600 10px Inter,sans-serif;color:#e0f2fe;text-align:center;text-shadow:0 0 3px #000">${DRONES.find((x) => x.id === d.id)!.name}</div>`;
          div.style.filter = "drop-shadow(0 4px 4px rgba(0,0,0,.5))";
          mk = new maplibregl.Marker({ element: div, rotationAlignment: "map" }).setLngLat(pose.lngLat).addTo(map);
          markers.current.set(d.id, mk);
        }
        mk.setLngLat(pose.lngLat).setRotation(90 - (pose.heading * 180) / Math.PI);
      }
      for (const [id, mk] of markers.current) if (!seen.has(id)) (mk.remove(), markers.current.delete(id));
    };
    update();
    const t = setInterval(update, 250);
    return () => clearInterval(t);
  }, [ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !props.focus) return;
    map.flyTo({ center: props.focus.center, zoom: props.focus.zoom, duration: 1200 });
  }, [ready, props.focus?.center[0], props.focus?.center[1], props.focus?.zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  const fitKey = props.fit?.map((p) => p.join(",")).join(";") ?? "";
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || props.focus || !props.fit?.length || !el.current) return;
    const pts = props.fit;
    const fit = (duration: number) => {
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: FIT_PADDING, maxZoom: 11, duration });
    };
    fit(1200);
    const ro = new ResizeObserver(() => {
      map.resize();
      fit(0);
    });
    ro.observe(el.current);
    return () => ro.disconnect();
  }, [ready, fitKey, !!props.focus]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className={props.className ?? "h-full w-full"} />;
}
