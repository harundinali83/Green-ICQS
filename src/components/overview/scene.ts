import type { Severity } from "@/domain/enums";

// The 3D model on the overview (GI-38): a made-up border complex, projected
// and painted on a 2D canvas, so the page needs no 3D library. Illustrative
// only: no shape, height or position comes from a real building.
//
// Axes: x to the right, y up, z away from the viewer at angle 0.

export interface Beacon {
  label: string;
  severity: Severity;
}

interface Point {
  x: number;
  y: number;
  /** Distance from the camera. */
  depth: number;
}

interface Box {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  /** Height of its base: a canopy floats on its posts. */
  base?: number;
  floors?: number;
  solar?: boolean;
}

const BOXES: readonly Box[] = [
  { x: 0, z: 0, width: 5.6, depth: 2.6, height: 1.1, floors: 2, solar: true },
  { x: 0, z: 2.5, width: 2.2, depth: 1.7, height: 3.4, floors: 8 },
  { x: -3.7, z: 1.1, width: 1.3, depth: 2, height: 2, floors: 5 },
  { x: 3.7, z: 1.1, width: 1.3, depth: 2, height: 2, floors: 5 },
  { x: 0, z: -2.7, width: 6.4, depth: 1.1, height: 0.16, base: 0.85 },
];

const LANES = [-2.4, -0.8, 0.8, 2.4] as const;
const POSTS = [-3, -1.6, 0, 1.6, 3] as const;

/** Where each beacon stands, on the roofs, in the order of the Latest anomalies list. */
const BEACON_SPOTS = [
  { x: 0, y: 3.4, z: 2.5 },
  { x: -3.7, y: 2, z: 1.1 },
  { x: 3.7, y: 2, z: 1.1 },
  { x: -1.9, y: 1.1, z: -0.5 },
  { x: 1.9, y: 1.1, z: -0.5 },
] as const;

/** Lines and text on the white labels; the same hues as the severity badges. */
const SEVERITY_COLOR: Record<Severity, string> = {
  critical: "#b3203a",
  high: "#a84a00",
  medium: "#7a5c00",
  low: "#3d4a55",
};

const GROUND_RADIUS = 6.2;
const PITCH = 0.44;
const CAMERA = 17;

export type Project = (x: number, y: number, z: number) => Point;

/** A perspective camera circling the model at `angle`, looking down on it. */
export function camera(width: number, height: number, angle: number, pitch = PITCH): Project {
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  const sinP = Math.sin(pitch);
  const cosP = Math.cos(pitch);
  const scale = Math.min(width / 13.8, height / 10.2) * CAMERA;
  return (x, y, z) => {
    const across = x * cos - z * sin;
    const away = x * sin + z * cos;
    const depth = CAMERA + away * cosP - y * sinP;
    return {
      x: width / 2 + (across * scale) / depth,
      y: height * 0.6 - ((y * cosP + away * sinP) * scale) / depth,
      depth,
    };
  };
}

/** True when the corners run so that the face is turned toward the viewer. */
function facesViewer(points: readonly Point[]): boolean {
  const [a, b, c] = points;
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
}

function path(ctx: CanvasRenderingContext2D, points: readonly Point[], close = true) {
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  if (close) ctx.closePath();
}

function line(ctx: CanvasRenderingContext2D, a: Point, b: Point) {
  path(ctx, [a, b], false);
  ctx.stroke();
}

function drawGround(ctx: CanvasRenderingContext2D, project: Project, time: number) {
  const ring = (radius: number) =>
    path(
      ctx,
      Array.from({ length: 72 }, (_, i) => project(Math.cos((i / 36) * Math.PI) * radius, 0, Math.sin((i / 36) * Math.PI) * radius)),
    );
  ring(GROUND_RADIUS);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fill();

  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(36,88,214,0.16)";
  for (let i = -Math.floor(GROUND_RADIUS); i < GROUND_RADIUS; i++) {
    const half = Math.sqrt(GROUND_RADIUS ** 2 - i ** 2);
    line(ctx, project(i, 0, -half), project(i, 0, half));
    line(ctx, project(-half, 0, i), project(half, 0, i));
  }

  ring(GROUND_RADIUS);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(36,88,214,0.6)";
  ctx.stroke();

  // A survey wave that spreads from the building and fades at the edge.
  const wave = (time / 4.5) % 1;
  ring(Math.max(0.1, wave * GROUND_RADIUS));
  ctx.strokeStyle = `rgba(224,142,0,${(0.9 * (1 - wave)).toFixed(3)})`;
  ctx.stroke();
}

/** Vehicles as streaks of light, through the lanes under the canopy. */
function drawTraffic(ctx: CanvasRenderingContext2D, project: Project, time: number, behind: (z: number) => boolean) {
  ctx.lineCap = "round";
  LANES.forEach((x, lane) => {
    for (let i = 0; i < 2; i++) {
      const progress = (time * (0.11 + lane * 0.013) + i / 2 + lane * 0.21) % 1;
      const z = -5.6 + progress * 4;
      if (!behind(z)) continue;
      const fade = Math.sin(progress * Math.PI);
      ctx.strokeStyle = lane % 2 === 0 ? `rgba(224,142,0,${fade})` : `rgba(36,88,214,${fade})`;
      ctx.lineWidth = 3;
      line(ctx, project(x, 0.08, z), project(x, 0.08, z + 0.45));
    }
  });
  ctx.lineCap = "butt";
}

function drawBox(ctx: CanvasRenderingContext2D, project: Project, box: Box, time: number, index: number) {
  const base = box.base ?? 0;
  const top = base + box.height;
  const x0 = box.x - box.width / 2;
  const x1 = box.x + box.width / 2;
  const z0 = box.z - box.depth / 2;
  const z1 = box.z + box.depth / 2;
  // Each wall runs bottom-left to bottom-right as seen from outside.
  const walls = [
    { from: [x0, z0], to: [x1, z0], fill: ["#5a93f2", "#2458d6"] },
    { from: [x1, z0], to: [x1, z1], fill: ["#3f78dc", "#1c47b0"] },
    { from: [x1, z1], to: [x0, z1], fill: ["#3a6fcd", "#1a42a3"] },
    { from: [x0, z1], to: [x0, z0], fill: ["#4a85e8", "#2050c4"] },
  ] as const;

  for (const [side, wall] of walls.entries()) {
    const [ax, az] = wall.from;
    const [bx, bz] = wall.to;
    const corners = [project(ax, top, az), project(bx, top, bz), project(bx, base, bz), project(ax, base, az)];
    if (!facesViewer(corners)) continue;
    const gradient = ctx.createLinearGradient(0, corners[0].y, 0, corners[3].y);
    gradient.addColorStop(0, wall.fill[0]);
    gradient.addColorStop(1, wall.fill[1]);
    path(ctx, corners);
    ctx.fillStyle = gradient;
    ctx.fill();

    if (box.floors) {
      const columns = Math.max(3, Math.round(Math.hypot(bx - ax, bz - az) * 3));
      const at = (u: number, v: number) => project(ax + (bx - ax) * u, base + box.height * v, az + (bz - az) * u);
      for (let floor = 0; floor < box.floors; floor++) {
        const low = (floor + 0.28) / box.floors;
        const high = (floor + 0.74) / box.floors;
        for (let column = 0; column < columns; column++) {
          // A fixed pattern of lit rooms, a few of which switch now and then.
          const seed = (index * 31 + side * 17 + floor * 7 + column * 13) % 11;
          const lit = seed < 4 || (seed === 5 && Math.sin(time * 0.6 + floor + column) > 0);
          const left = (column + 0.2) / columns;
          const right = (column + 0.8) / columns;
          path(ctx, [at(left, high), at(right, high), at(right, low), at(left, low)]);
          ctx.fillStyle = lit ? "rgba(255,222,150,0.98)" : "rgba(12,38,92,0.55)";
          ctx.fill();
        }
      }
    }
    path(ctx, corners);
    ctx.strokeStyle = "rgba(18,63,139,0.75)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  path(ctx, [project(x0, top, z1), project(x1, top, z1), project(x1, top, z0), project(x0, top, z0)]);
  ctx.fillStyle = "#a9c8fb";
  ctx.fill();
  ctx.strokeStyle = "#2f62c4";
  ctx.stroke();

  if (box.solar) drawSolar(ctx, project, box, top, time);
}

/** Two rows of roof panels with a glint that travels along them. */
function drawSolar(ctx: CanvasRenderingContext2D, project: Project, box: Box, top: number, time: number) {
  const count = 9;
  const size = (box.width - 0.6) / count;
  const glint = (time * 2.2) % (count + 6);
  for (const z of [box.z + 0.35, box.z - 0.95]) {
    for (let i = 0; i < count; i++) {
      const x = box.x - box.width / 2 + 0.3 + i * size;
      path(ctx, [
        project(x, top + 0.22, z + 0.6),
        project(x + size * 0.86, top + 0.22, z + 0.6),
        project(x + size * 0.86, top + 0.03, z),
        project(x, top + 0.03, z),
      ]);
      ctx.fillStyle = Math.abs(glint - i) < 0.9 ? "#ffe2a8" : "#0b2658";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,185,56,0.9)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}

function drawBeacon(ctx: CanvasRenderingContext2D, project: Project, beacon: Beacon, index: number, time: number, font: string) {
  const spot = BEACON_SPOTS[index];
  const color = SEVERITY_COLOR[beacon.severity];
  const foot = project(spot.x, spot.y, spot.z);
  const lift = 1.15 + Math.sin(time * 1.8 + index) * 0.07;
  const head = project(spot.x, spot.y + lift, spot.z);

  const beam = ctx.createLinearGradient(0, head.y, 0, foot.y);
  beam.addColorStop(0, color);
  beam.addColorStop(1, `${color}22`);
  ctx.strokeStyle = beam;
  ctx.lineWidth = 2.5;
  line(ctx, foot, head);

  const pulse = (time * 0.7 + index * 0.23) % 1;
  ctx.globalAlpha = 1 - pulse;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(foot.x, foot.y, 4 + pulse * 20, (4 + pulse * 20) * Math.sin(PITCH), 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.font = `600 13px ${font}`;
  const width = ctx.measureText(beacon.label).width + 16;
  ctx.beginPath();
  ctx.roundRect(head.x - width / 2, head.y - 22, width, 22, 6);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(beacon.label, head.x, head.y - 10.5);
}

export interface Frame {
  width: number;
  height: number;
  /** Seconds since the scene started; 0 draws the still picture. */
  time: number;
  /** Camera angle in radians. */
  angle: number;
  beacons: readonly Beacon[];
  font: string;
}

/** How many beacons the model has room for. */
export const MAX_BEACONS = BEACON_SPOTS.length;

export function drawScene(ctx: CanvasRenderingContext2D, { width, height, time, angle, beacons, font }: Frame) {
  const project = camera(width, height, angle);
  ctx.clearRect(0, 0, width, height);
  ctx.lineJoin = "round";
  drawGround(ctx, project, time);

  // Painted from the back to the front; the boxes never overlap on the ground.
  const order = BOXES.map((box, index) => ({ box, index, depth: project(box.x, 0, box.z).depth })).sort((a, b) => b.depth - a.depth);
  const viewedFromFront = Math.cos(angle) > 0;
  for (const { box, index } of order) {
    if (box.base) {
      // Traffic and posts are under the canopy, so they come just before it.
      drawTraffic(ctx, project, time, (z) => (viewedFromFront ? z > box.z - box.depth : z < box.z + box.depth));
      ctx.strokeStyle = "#2f62c4";
      ctx.lineWidth = 2;
      for (const x of POSTS) line(ctx, project(x, 0, box.z), project(x, box.base, box.z));
    }
    drawBox(ctx, project, box, time, index);
    if (box.base) {
      drawTraffic(ctx, project, time, (z) => (viewedFromFront ? z <= box.z - box.depth : z >= box.z + box.depth));
    }
  }

  beacons
    .slice(0, MAX_BEACONS)
    .map((beacon, index) => ({ beacon, index, depth: project(BEACON_SPOTS[index].x, 0, BEACON_SPOTS[index].z).depth }))
    .sort((a, b) => b.depth - a.depth)
    .forEach(({ beacon, index }) => drawBeacon(ctx, project, beacon, index, time, font));
}
