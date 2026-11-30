/**
 * The drone's camera feed: a live 3D rendering of the incident site from the gimbal of the simulated
 * DJI Matrice 4T, in RGB or thermal (white-hot / ironbow). The simulated detector projects the site's
 * candidates to the screen and reports boxes; every box is a candidate for the operator to check.
 */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import type { SiteKind } from "@/data/types";
import type { XY } from "@/lib/geo";
import type { Pose } from "@/sim/flight";
import { fireCandidates, fireState } from "./fire";
import { SITE_SIZE, siteModel, type Candidate, type SiteModel } from "./model";

export type FeedMode = "rgb" | "thermal";
export type Palette = "white" | "iron";

export interface Box {
  cand: Candidate;
  x: number; // 0..1 of the frame
  y: number;
  w: number;
  h: number;
  dist: number;
}

export interface FrameInfo {
  boxes: Box[];
  spotTemp: number;
  aglReal: number;
}

export interface SiteFeedProps {
  kind: SiteKind;
  mode: FeedMode;
  palette: Palette;
  /** Read every frame: the drone pose in the site frame, and the fire clock. */
  pose: MutableRefObject<Pose | null>;
  fireT?: MutableRefObject<number>;
  zoom?: number;
  onFrame?: (info: FrameInfo, canvas: HTMLCanvasElement) => void;
}

// --- thermal palettes --------------------------------------------------------------------------

const IRON: [number, [number, number, number]][] = [
  [0, [0, 0, 0.05]],
  [0.25, [0.35, 0.02, 0.5]],
  [0.5, [0.85, 0.15, 0.25]],
  [0.72, [0.98, 0.55, 0.05]],
  [0.88, [1, 0.88, 0.2]],
  [1, [1, 1, 0.92]],
];
export function thermalColor(temp: number, range: [number, number], palette: Palette): THREE.Color {
  const t = Math.max(0, Math.min(1, (temp - range[0]) / (range[1] - range[0])));
  if (palette === "white") {
    const g = Math.pow(t, 0.75) * 0.92 + 0.04;
    return new THREE.Color(g, g, g);
  }
  for (let i = 1; i < IRON.length; i++)
    if (t <= IRON[i][0]) {
      const [t0, c0] = IRON[i - 1];
      const [t1, c1] = IRON[i];
      const k = (t - t0) / (t1 - t0);
      return new THREE.Color(c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k);
    }
  return new THREE.Color(1, 1, 1);
}

const sc = (p: XY, h: number) => new THREE.Vector3(p[0], h, -p[1]);

// --- ground texture (cached per site) ----------------------------------------------------------

const textures = new Map<SiteKind, HTMLCanvasElement>();
function groundCanvas(m: SiteModel): HTMLCanvasElement {
  if (textures.has(m.kind)) return textures.get(m.kind)!;
  const n = 640;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(n, n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1) - 0.5) * SITE_SIZE;
      const y = (0.5 - j / (n - 1)) * SITE_SIZE;
      const [r, g, b] = m.groundColor(x, y);
      const k = (j * n + i) * 4;
      const jitter = ((i * 73856093) ^ (j * 19349663)) % 13 / 255 - 0.025;
      img.data[k] = (r + jitter) * 255;
      img.data[k + 1] = (g + jitter) * 255;
      img.data[k + 2] = (b + jitter) * 255;
      img.data[k + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  textures.set(m.kind, c);
  return c;
}

const thermalTextures = new Map<string, HTMLCanvasElement>();
function thermalCanvas(m: SiteModel, palette: Palette): HTMLCanvasElement {
  const key = m.kind + palette;
  if (thermalTextures.has(key)) return thermalTextures.get(key)!;
  const n = 512;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(n, n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1) - 0.5) * SITE_SIZE;
      const y = (0.5 - j / (n - 1)) * SITE_SIZE;
      const col = thermalColor(m.groundTemp(x, y), m.thermalRange, palette);
      const k = (j * n + i) * 4;
      img.data[k] = col.r * 255;
      img.data[k + 1] = col.g * 255;
      img.data[k + 2] = col.b * 255;
      img.data[k + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  thermalTextures.set(key, c);
  return c;
}

// --- scene ---------------------------------------------------------------------------------------

export const SiteFeed = memo(function SiteFeed(props: SiteFeedProps) {
  const m = siteModel(props.kind);
  return (
    <Canvas camera={{ fov: 55, near: 1, far: 9000 }} gl={{ antialias: true, preserveDrawingBuffer: true }} dpr={[1, 1.5]}>
      <Scene {...props} m={m} />
    </Canvas>
  );
});

function Scene({ m, mode, palette, pose, fireT, zoom = 1, onFrame }: SiteFeedProps & { m: SiteModel }) {
  const thermal = mode === "thermal";
  const range = m.thermalRange;
  const tc = useCallback((t: number) => thermalColor(t, range, palette), [range, palette]);
  const sky = thermal ? tc(m.night ? range[0] - 4 : range[0]) : new THREE.Color(m.night ? "#121c33" : "#b6cbe0");
  const { scene } = useThree();
  useEffect(() => {
    scene.background = sky;
    scene.fog = new THREE.Fog(sky, m.night && !thermal ? 1100 : 1600, m.night && !thermal ? 4200 : 5200);
  }, [scene, sky.getHexString(), thermal, m.night]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {m.night ? (
        <>
          {/* low-light RGB (the M4T night scene mode): dim moonlight, but the ground and people stay readable */}
          <hemisphereLight args={["#6f86b8", "#262a36", 1.5]} />
          <directionalLight position={[-800, 900, 300]} intensity={1.15} color="#c4d0ec" />
        </>
      ) : (
        <>
          <hemisphereLight args={["#eef4ff", "#6d5f45", 1.0]} />
          <directionalLight position={[600, 900, 400]} intensity={1.7} />
        </>
      )}
      <Terrain m={m} thermal={thermal} tc={tc} palette={palette} />
      <Trees m={m} thermal={thermal} tc={tc} />
      <Houses m={m} thermal={thermal} tc={tc} />
      {m.water && <Water m={m} thermal={thermal} tc={tc} />}
      {m.bridge && <Bridge m={m} thermal={thermal} tc={tc} />}
      {m.fire && fireT && <Fire m={m} fireT={fireT} thermal={thermal} tc={tc} />}
      <Bodies m={m} thermal={thermal} tc={tc} />
      <CameraRig m={m} pose={pose} fireT={fireT} zoom={zoom} onFrame={onFrame} mode={mode} />
    </>
  );
}

type Tc = (t: number) => THREE.Color;

function Terrain({ m, thermal, tc, palette }: { m: SiteModel; thermal: boolean; tc: Tc; palette: Palette }) {
  const seg = 200;
  const geom = useMemo(() => {
    const g = new THREE.PlaneGeometry(SITE_SIZE, SITE_SIZE, seg, seg);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) pos.setY(k, m.heightAt(pos.getX(k), -pos.getZ(k)));
    g.computeVertexNormals();
    return g;
  }, [m]);
  const tex = useMemo(() => {
    const t = new THREE.CanvasTexture(groundCanvas(m));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [m]);
  const ttex = useMemo(() => {
    if (!thermal) return null;
    const t = new THREE.CanvasTexture(thermalCanvas(m, palette));
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [m, palette, thermal]);
  const far = useMemo(() => new THREE.Color(...m.groundColor(SITE_SIZE, SITE_SIZE)), [m]);
  const edge = m.heightAt(SITE_SIZE / 2, 0);
  return (
    <>
      <mesh geometry={geom}>{thermal ? <meshBasicMaterial key={"t" + palette} map={ttex} /> : <meshStandardMaterial key="r" map={tex} roughness={1} />}</mesh>
      {/* land beyond the modelled square, so transit and wide shots have no edge */}
      <mesh rotation-x={-Math.PI / 2} position={[0, Math.min(edge, m.heightAt(0, 0)) - 30, 0]}>
        <ringGeometry args={[SITE_SIZE * 0.69, 40000, 64]} />
        {thermal ? <meshBasicMaterial key="t" color={tc(m.groundTemp(0, 0) - 1)} /> : <meshStandardMaterial key="r" color={far} roughness={1} />}
      </mesh>
    </>
  );
}

function Trees({ m, thermal, tc }: { m: SiteModel; thermal: boolean; tc: Tc }) {
  const crowns = useRef<THREE.InstancedMesh>(null);
  const trunks = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const c = crowns.current;
    const tr = trunks.current;
    if (!c || !tr) return;
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    m.trees.forEach((t, i) => {
      const g = m.heightAt(t.p[0], t.p[1]);
      o.position.copy(sc(t.p, g + t.h * 0.62));
      o.scale.set(t.r, t.h * 0.4, t.r);
      o.updateMatrix();
      c.setMatrixAt(i, o.matrix);
      c.setColorAt(i, thermal ? tc(t.temp) : col.setHSL(m.kind === "fire" ? 0.2 : 0.27, 0.35, m.night ? 0.17 : 0.22 + (i % 7) / 70));
      o.position.copy(sc(t.p, g + t.h * 0.2));
      o.scale.set(0.25, t.h * 0.4, 0.25);
      o.updateMatrix();
      tr.setMatrixAt(i, o.matrix);
    });
    c.instanceMatrix.needsUpdate = true;
    tr.instanceMatrix.needsUpdate = true;
    if (c.instanceColor) c.instanceColor.needsUpdate = true;
    // The shader must be rebuilt once the per-instance colours exist.
    (c.material as THREE.Material).needsUpdate = true;
  }, [m, thermal, tc]);
  return (
    <>
      <instancedMesh ref={crowns} args={[undefined, undefined, m.trees.length]}>
        <icosahedronGeometry args={[1, 1]} />
        {thermal ? <meshBasicMaterial key="t" /> : <meshStandardMaterial key="r" roughness={0.95} flatShading />}
      </instancedMesh>
      <instancedMesh ref={trunks} args={[undefined, undefined, m.trees.length]}>
        <cylinderGeometry args={[1, 1, 1, 5]} />
        {thermal ? <meshBasicMaterial key="t" color={tc(m.trees[0]?.temp ?? 10)} /> : <meshStandardMaterial key="r" color="#4d3b28" />}
      </instancedMesh>
    </>
  );
}

function Houses({ m, thermal, tc }: { m: SiteModel; thermal: boolean; tc: Tc }) {
  return (
    <group>
      {m.houses.map((h, i) => {
        const g = m.heightAt(h.p[0], h.p[1]);
        return (
          <group key={i} position={sc(h.p, g)} rotation-y={h.rot}>
            <mesh position-y={h.h / 2}>
              <boxGeometry args={[h.w, h.h, h.d]} />
              {thermal ? <meshBasicMaterial key="t" color={tc(h.temp - 2)} /> : <meshStandardMaterial key="r" color="#d6cfbf" />}
            </mesh>
            <mesh position-y={h.h + 0.6} rotation-z={0}>
              <boxGeometry args={[h.w + 0.6, 1.2, h.d + 0.6]} />
              {thermal ? <meshBasicMaterial key="t" color={tc(h.temp)} /> : <meshStandardMaterial key="r" color={h.roof} />}
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** Muddy floodwater: silty brown-grey with drifting ripples, so it reads as water and not as a field. */
function useRipples() {
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d")!;
    g.fillStyle = "#8e8774";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const w = 10 + Math.random() * 34;
      g.strokeStyle = Math.random() < 0.5 ? "rgba(235,242,246,0.55)" : "rgba(96,84,60,0.35)";
      g.lineWidth = 1 + Math.random();
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + w / 2, y - 2, x + w, y);
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(28, 28);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useFrame((_, dt) => {
    // the flood current flows downstream (along +x)
    tex.offset.x += dt * 0.004;
  });
  return tex;
}

function Water({ m, thermal, tc }: { m: SiteModel; thermal: boolean; tc: Tc }) {
  const ripples = useRipples();
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={m.water!.level}>
      <planeGeometry args={[SITE_SIZE * 1.4, SITE_SIZE * 1.4]} />
      {thermal ? <meshBasicMaterial key="t" color={tc(12.5)} /> : <meshPhongMaterial key="r" map={ripples} color="#dcdcd2" emissive="#2f3436" specular="#ffffff" shininess={140} transparent opacity={0.9} />}
    </mesh>
  );
}

function Bridge({ m, thermal, tc }: { m: SiteModel; thermal: boolean; tc: Tc }) {
  const { a, b, gap } = m.bridge!;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const deckH = m.water!.level + 2.2;
  const part = (len - gap) / 2;
  const seg = (t0: number) => {
    const t = (t0 + part / 2) / len;
    return sc([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], deckH);
  };
  const mat = thermal ? <meshBasicMaterial key="t" color={tc(15)} /> : <meshStandardMaterial key="r" color="#9a968c" />;
  return (
    <group>
      {[0, part + gap].map((t0) => (
        <mesh key={t0} position={seg(t0)} rotation-y={ang}>
          <boxGeometry args={[part, 1.2, 8]} />
          {mat}
        </mesh>
      ))}
    </group>
  );
}

/** Burn scar, flame front and smoke column; the shape follows the spread model every half second. */
function Fire({ m, fireT, thermal, tc }: { m: SiteModel; fireT: MutableRefObject<number>; thermal: boolean; tc: Tc }) {
  const scar = useRef<THREE.Mesh>(null);
  const flames = useRef<THREE.InstancedMesh>(null);
  const smoke = useRef<THREE.Group>(null);
  const N = 260;
  const smokeTex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }, []);
  const flameTex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 128;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(32, 100, 2, 32, 82, 70);
    g.addColorStop(0, "rgba(255,250,220,1)");
    g.addColorStop(0.25, "rgba(255,200,70,0.95)");
    g.addColorStop(0.55, "rgba(255,110,20,0.75)");
    g.addColorStop(1, "rgba(200,40,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(32, 2);
    ctx.bezierCurveTo(58, 50, 64, 90, 32, 126);
    ctx.bezierCurveTo(0, 90, 6, 50, 32, 2);
    ctx.fill();
    return new THREE.CanvasTexture(c);
  }, []);
  const last = useRef(-1);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock, camera }) => {
    const t = fireT.current;
    const f = fireState(t);
    if (Math.abs(t - last.current) > 4 && scar.current) {
      last.current = t;
      // A disc of rings that follows the terrain, darker towards the old centre of the fire.
      const g = new THREE.BufferGeometry();
      const RINGS = 14;
      const SEGS = 64;
      const verts: number[] = [];
      const cols: number[] = [];
      const idx: number[] = [];
      for (let r = 0; r <= RINGS; r++) {
        const k = r / RINGS;
        for (let sgm = 0; sgm < SEGS; sgm++) {
          const a = (sgm / SEGS) * Math.PI * 2;
          const x0 = Math.cos(a) * f.a * k;
          const y0 = Math.sin(a) * f.b * k;
          const x = f.center[0] + x0 * Math.cos(f.rot) - y0 * Math.sin(f.rot);
          const y = f.center[1] + x0 * Math.sin(f.rot) + y0 * Math.cos(f.rot);
          verts.push(x, m.heightAt(x, y) + 1.6, -y);
          // charcoal at the old centre, grey ash and scorched grass towards the edge
          const n = 0.13 + 0.12 * k + 0.05 * Math.sin(x * 0.07 + y * 0.05) + 0.04 * Math.sin(x * 0.31 - y * 0.23);
          cols.push(n * 1.05, n * 0.95, n * 0.85);
          if (r > 0) {
            const i0 = (r - 1) * SEGS + sgm;
            const i1 = (r - 1) * SEGS + ((sgm + 1) % SEGS);
            const j0 = r * SEGS + sgm;
            const j1 = r * SEGS + ((sgm + 1) % SEGS);
            idx.push(i0, j0, j1, i0, j1, i1);
          }
        }
      }
      g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
      g.setIndex(idx);
      scar.current.geometry.dispose();
      scar.current.geometry = g;
    }
    const fl = flames.current;
    if (fl) {
      const time = clock.elapsedTime;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        // the head (downwind) burns hardest; the back of the fire is weak or out
        const head = Math.cos(a);
        const k = 0.35 + 0.65 * Math.max(0, head) + 0.15 * Math.sin(i * 12.9);
        const x0 = Math.cos(a) * f.a;
        const y0 = Math.sin(a) * f.b;
        const x = f.center[0] + x0 * Math.cos(f.rot) - y0 * Math.sin(f.rot);
        const y = f.center[1] + x0 * Math.sin(f.rot) + y0 * Math.cos(f.rot);
        const h = (6 + 18 * k) * (0.65 + 0.45 * Math.abs(Math.sin(time * 6 + i * 1.7)));
        o.position.set(x, m.heightAt(x, y) + h / 2, -y);
        o.quaternion.copy(camera.quaternion);
        o.scale.set(h * 0.55, h, 1);
        o.updateMatrix();
        fl.setMatrixAt(i, o.matrix);
      }
      fl.instanceMatrix.needsUpdate = true;
    }
    if (smoke.current) {
      smoke.current.children.forEach((s, i) => {
        const life = ((clock.elapsedTime * 0.06 + i / smoke.current!.children.length) % 1);
        const base = f.perimeter[(i * 7) % f.perimeter.length];
        const drift = life * 420;
        s.position.set(base[0] * 0.6 + f.center[0] * 0.4 + Math.cos(f.rot) * drift, m.heightAt(base[0], base[1]) + 15 + life * 340, -(base[1] * 0.6 + f.center[1] * 0.4 + Math.sin(f.rot) * drift));
        const size = 70 + life * 320;
        s.scale.set(size, size, 1);
        ((s as THREE.Sprite).material as THREE.SpriteMaterial).opacity = 0.55 * Math.min(1, life * 6) * (1 - life) * (thermal ? 0.06 : 1);
      });
    }
  });
  return (
    <>
      <mesh ref={scar}>
        <bufferGeometry />
        {thermal ? <meshBasicMaterial key="t" color={tc(62)} polygonOffset polygonOffsetFactor={-4} /> : <meshStandardMaterial key="r" vertexColors roughness={1} polygonOffset polygonOffsetFactor={-4} />}
      </mesh>
      <instancedMesh ref={flames} args={[undefined, undefined, N]}>
        <planeGeometry args={[1, 1]} />
        {thermal ? <meshBasicMaterial key="t" map={flameTex} color={tc(600)} transparent alphaTest={0.05} side={THREE.DoubleSide} depthWrite={false} /> : <meshBasicMaterial key="r" map={flameTex} transparent side={THREE.DoubleSide} blending={THREE.AdditiveBlending} depthWrite={false} />}
      </instancedMesh>
      <group ref={smoke}>
        {Array.from({ length: 60 }, (_, i) => (
          <sprite key={i}>
            <spriteMaterial map={smokeTex} color={thermal ? tc(40) : i % 3 ? "#77736e" : "#5a5652"} transparent depthWrite={false} />
          </sprite>
        ))}
      </group>
    </>
  );
}

function Bodies({ m, thermal, tc }: { m: SiteModel; thermal: boolean; tc: Tc }) {
  return (
    <group>
      {m.people.map((p, i) => (
        <group key={i} position={sc(p.p, m.heightAt(p.p[0], p.p[1]))} rotation-y={p.rot ?? 0}>
          <Person p={p} thermal={thermal} tc={tc} night={m.night} />
        </group>
      ))}
      {m.animals.map((a, i) => (
        <mesh key={`a${i}`} position={sc(a.p, m.heightAt(a.p[0], a.p[1]) + 0.5)} scale={[0.9, 0.5, 0.45]}>
          <sphereGeometry args={[1, 10, 8]} />
          {thermal ? <meshBasicMaterial key="t" color={tc(a.temp)} /> : <meshStandardMaterial key="r" color="#d8d2c2" />}
        </mesh>
      ))}
    </group>
  );
}

/** A ~1.75 m person in a bright jacket (readable in RGB), sitting on a rock or standing and waving. */
function Person({ p, thermal, tc, night }: { p: SiteModel["people"][number]; thermal: boolean; tc: Tc; night?: boolean }) {
  const waveArm = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (waveArm.current) waveArm.current.rotation.z = 2.6 + Math.sin(clock.elapsedTime * 6) * 0.45;
  });
  const mat = (rgb: string, dt = 0) => (thermal ? <meshBasicMaterial key="t" color={tc(p.temp + dt)} /> : <meshStandardMaterial key="r" color={rgb} roughness={0.8} />);
  const jacket = p.jacket ?? "#e8622a";
  const trousers = "#2c3442";
  // sitting: hips on a rock at 0.45 m, thighs forward; standing: hips at 0.9 m
  const hip = p.sitting ? 0.45 : 0.9;
  return (
    <group>
      {p.sitting && (
        <mesh position={[0, 0.22, 0]}>
          <dodecahedronGeometry args={[0.38, 0]} />
          {thermal ? <meshBasicMaterial key="t" color={tc(6)} /> : <meshStandardMaterial key="r" color="#77716a" flatShading />}
        </mesh>
      )}
      {/* legs */}
      {[-0.11, 0.11].map((x) =>
        p.sitting ? (
          <group key={x}>
            <mesh position={[x, hip, 0.22]} rotation-x={Math.PI / 2}>
              <capsuleGeometry args={[0.08, 0.36, 4, 8]} />
              {mat(trousers, -4)}
            </mesh>
            <mesh position={[x, hip / 2, 0.44]}>
              <capsuleGeometry args={[0.075, 0.34, 4, 8]} />
              {mat(trousers, -4)}
            </mesh>
          </group>
        ) : (
          <mesh key={x} position={[x, hip / 2, 0]}>
            <capsuleGeometry args={[0.08, hip - 0.16, 4, 8]} />
            {mat(trousers, -4)}
          </mesh>
        ),
      )}
      {/* torso, backpack, head */}
      <mesh position={[0, hip + 0.32, 0]}>
        <capsuleGeometry args={[0.19, 0.36, 4, 10]} />
        {mat(jacket)}
      </mesh>
      <mesh position={[0, hip + 0.36, -0.22]}>
        <boxGeometry args={[0.32, 0.42, 0.16]} />
        {mat("#2f6f4e", -10)}
      </mesh>
      <mesh position={[0, hip + 0.78, 0]}>
        <sphereGeometry args={[0.12, 12, 10]} />
        {mat("#c9a27e", 3)}
      </mesh>
      <mesh position={[0, hip + 0.85, 0]}>
        <sphereGeometry args={[0.125, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        {mat("#1f2937", -2)}
      </mesh>
      {/* arms: resting on the knees, or one raised and waving */}
      <mesh position={[-0.26, hip + 0.28, p.sitting ? 0.12 : 0]} rotation-x={p.sitting ? -0.9 : 0}>
        <capsuleGeometry args={[0.06, 0.42, 4, 8]} />
        {mat(jacket)}
      </mesh>
      {p.waving ? (
        <group ref={waveArm} position={[0.24, hip + 0.52, 0]}>
          <mesh position={[0, -0.26, 0]}>
            <capsuleGeometry args={[0.06, 0.42, 4, 8]} />
            {mat(jacket)}
          </mesh>
        </group>
      ) : (
        <mesh position={[0.26, hip + 0.28, p.sitting ? 0.12 : 0]} rotation-x={p.sitting ? -0.9 : 0}>
          <capsuleGeometry args={[0.06, 0.42, 4, 8]} />
          {mat(jacket)}
        </mesh>
      )}
      {/* head torch: the brightest thing on a dark slope, so the RGB camera sees them too */}
      {p.lamp && night && !thermal && (
        <>
          <mesh position={[0, hip + 0.8, 0.12]}>
            <sphereGeometry args={[0.05, 8, 6]} />
            <meshBasicMaterial color="#fff6d5" />
          </mesh>
          <pointLight position={[0, hip + 1.4, 1.2]} color="#ffe9b0" intensity={6} distance={6} decay={2} />
        </>
      )}
    </group>
  );
}

// --- camera and simulated detector ---------------------------------------------------------------

function CameraRig({ m, pose, fireT, zoom, onFrame, mode }: { m: SiteModel; pose: MutableRefObject<Pose | null>; fireT?: MutableRefObject<number>; zoom: number; onFrame?: SiteFeedProps["onFrame"]; mode: FeedMode }) {
  const { camera, gl } = useThree();
  const look = useRef(new THREE.Vector3());
  const lastReport = useRef(0);
  const yaw = useRef<number | null>(null);
  useFrame(({ clock }, dt) => {
    const p = pose.current;
    if (!p) return;
    const ground = m.heightAt(p.p[0], p.p[1]);
    const pos = sc(p.p, ground + p.agl);
    camera.position.lerp(pos, 1 - Math.exp(-dt * 6));
    if (yaw.current === null) yaw.current = p.heading;
    let d = p.heading - yaw.current;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    yaw.current += d * (1 - Math.exp(-dt * 2));
    const fwd = new THREE.Vector3(Math.cos(yaw.current), 0, -Math.sin(yaw.current));
    const target = p.look ? new THREE.Vector3(p.look[0], p.look[2], -p.look[1]) : pos.clone().addScaledVector(fwd, p.agl * 1.1).add(new THREE.Vector3(0, -p.agl, 0));
    look.current.lerp(target, 1 - Math.exp(-dt * 3));
    camera.lookAt(look.current);
    const cam = camera as THREE.PerspectiveCamera;
    const fov = 55 / (zoom * (p.zoom ?? 1));
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 5);
      cam.updateProjectionMatrix();
    }

    if (!onFrame || clock.elapsedTime - lastReport.current < 0.1) return;
    lastReport.current = clock.elapsedTime;
    const cands = m.kind === "fire" && fireT ? fireCandidates(fireT.current) : m.candidates;
    const boxes: Box[] = [];
    for (const c of cands) {
      if (c.mode !== "both" && c.mode !== mode) continue;
      const g = m.heightAt(c.p[0], c.p[1]);
      const w = sc(c.p, g + c.z);
      const dist = camera.position.distanceTo(w);
      if (dist > c.maxDistance) continue;
      const v = w.clone().project(camera);
      if (v.z > 1 || Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.95) continue;
      const edge = w.clone().add(new THREE.Vector3(c.radius, c.radius, 0).applyQuaternion(camera.quaternion)).project(camera);
      const hw = Math.max(0.018, Math.abs(edge.x - v.x));
      const hh = Math.max(0.024, Math.abs(edge.y - v.y));
      boxes.push({ cand: c, x: (v.x + 1) / 2 - hw / 2, y: (1 - v.y) / 2 - hh / 2, w: hw, h: hh, dist });
    }
    // Spot temperature under the reticle: march the centre ray to the ground.
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    let spot = m.groundTemp(p.p[0], p.p[1]);
    const q = camera.position.clone();
    for (let i = 0; i < 160; i++) {
      q.addScaledVector(dir, 15);
      if (q.y <= m.heightAt(q.x, -q.z)) {
        spot = m.groundTemp(q.x, -q.z);
        if (m.water && q.y < m.water.level) spot = 12.5;
        if (m.fire && fireT) {
          const f = fireState(fireT.current);
          const dx = q.x - f.center[0];
          const dy = -q.z - f.center[1];
          const u = (dx * Math.cos(f.rot) + dy * Math.sin(f.rot)) / f.a;
          const w2 = (-dx * Math.sin(f.rot) + dy * Math.cos(f.rot)) / f.b;
          const r = Math.hypot(u, w2);
          if (r < 1.05) spot = r > 0.92 ? 420 + 80 * Math.cos(Math.atan2(w2, u)) : 62;
        }
        for (const pp of [...m.people, ...m.animals]) if (Math.hypot(q.x - pp.p[0], -q.z - pp.p[1]) < 8) spot = Math.max(spot, pp.temp - 2);
        break;
      }
    }
    onFrame({ boxes, spotTemp: spot, aglReal: camera.position.y - m.heightAt(camera.position.x, -camera.position.z) }, gl.domElement);
  });
  return null;
}
