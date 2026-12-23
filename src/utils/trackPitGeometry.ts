import * as THREE from 'three';
import { TrackPitConfig, wrapU } from '../data/customPitConfigs';
import { LoadedGlbTrack } from './glbTrackLoader';

export interface PitStallTransform {
  index: number; // 0..9 (team garages 1..10)
  u: number;
  position: THREE.Vector3; // includes +0.34 car ride height lift
  groundY: number;
  tangent: THREE.Vector3; // forward unit vector along pit lane
  right: THREE.Vector3; // +1 right perpendicular vector (XZ normalized)
}

export interface ComputedPitLayout {
  config: TrackPitConfig;
  entryStartU: number;
  pitStartU: number;
  pitEndU: number;
  exitEndU: number;
  halfLenU: number;
  totalSpanU: number;
  /** Polyline points (with Y lifted by yLift) for the Green entry ramp */
  entryPoints: THREE.Vector3[];
  /** Polyline points (with Y lifted by yLift) for the Yellow pit lane straight */
  pitPoints: THREE.Vector3[];
  /** Polyline points (with Y lifted by yLift) for the Red exit ramp */
  exitPoints: THREE.Vector3[];
  /** 10 equidistant team garage stalls distributed along the yellow pit segment */
  stalls: PitStallTransform[];
  /** World-space midpoint of the pit lane corridor */
  centerWorld: THREE.Vector3;
  /** Forward unit tangent at pitCenterU */
  centerForward: THREE.Vector3;
  /** True right unit vector at pitCenterU */
  centerRight: THREE.Vector3;
}

const smoothstep = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/**
 * Shared exact curve rotation used by BOTH RaceCircuit3D.tsx and TrackPitEditorModal.tsx
 * so u = 0 is mathematically identical between the editor and live sessions.
 */
export function rotateGlbCurveToLongestStraight(
  sourceCurve: THREE.CatmullRomCurve3,
  glb: LoadedGlbTrack,
  cacheKey?: string
): { rotatedCurve: THREE.CatmullRomCurve3; splinePoints: [number, number, number][] } {
  const N = 220;
  const pts: THREE.Vector3[] = [];
  const tans: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) {
    const u = i / N;
    pts.push(sourceCurve.getPointAt(u));
    const t = sourceCurve.getTangentAt(u);
    t.y = 0;
    if (t.lengthSq() < 1e-6) t.set(0, 0, 1);
    else t.normalize();
    tans.push(t);
  }

  const findBestRun = (dotThreshold: number) => {
    let bestStart = 0;
    let bestLen = 0;
    let curStart = 0;
    let curLen = 0;
    for (let i = 0; i < N * 2; i++) {
      const a = tans[i % N];
      const b = tans[(i + 1) % N];
      if (a.dot(b) > dotThreshold) {
        if (curLen === 0) curStart = i % N;
        curLen++;
        if (curLen > bestLen && curLen <= N) {
          bestLen = curLen;
          bestStart = curStart;
        }
      } else {
        curLen = 0;
      }
    }
    return { bestStart, bestLen };
  };

  let run = findBestRun(0.996);
  if (run.bestLen < 6) run = findBestRun(0.992);
  if (run.bestLen < 4) run = findBestRun(0.98);

  let midIdx = 0;
  if (run.bestLen >= 2) {
    midIdx = (run.bestStart + Math.floor(run.bestLen / 2)) % N;
  } else {
    let bestScore = -Infinity;
    for (let i = 0; i < N; i++) {
      let score = 0;
      for (let k = 0; k < 6; k++) {
        score += tans[(i + k) % N].dot(tans[(i + k + 1) % N]);
      }
      if (score > bestScore) {
        bestScore = score;
        midIdx = (i + 3) % N;
      }
    }
  }

  // Bake 3-point vertical raycast (center, nose +2.2, rear -2.2 -> maxHitY + 0.34) ONCE at load time
  const rawRotated: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) {
    const idx = (midIdx + i) % N;
    const p = pts[idx];
    const t = tans[idx];
    const hC = glb.sampleGroundYNear(p.x, p.y, p.z, p.y);
    const hF = glb.sampleGroundYNear(p.x + t.x * 2.2, p.y, p.z + t.z * 2.2, hC);
    const hR = glb.sampleGroundYNear(p.x - t.x * 2.2, p.y, p.z - t.z * 2.2, hC);
    const maxHitY = Math.max(hC, hF, hR);
    rawRotated.push(new THREE.Vector3(p.x, maxHitY + 0.34, p.z));
  }

  // Gentle 3-tap Y smoothing to eliminate single-triangle seam spikes
  const rotated = rawRotated.map((p, i) => {
    const prev = rawRotated[(i - 1 + N) % N];
    const next = rawRotated[(i + 1) % N];
    return new THREE.Vector3(p.x, prev.y * 0.2 + p.y * 0.6 + next.y * 0.2, p.z);
  });

  const rotatedCurve = new THREE.CatmullRomCurve3(rotated, true, 'catmullrom', 0.4);
  rotatedCurve.arcLengthDivisions = 4000;
  rotatedCurve.updateArcLengths();
  const splinePoints: [number, number, number][] = rotated.map((p) => [p.x, p.y, p.z]);

  if (cacheKey) {
    try {
      const storageKey = `apex_track_spline_v13_nativepit_${cacheKey}`;
      const prevRaw = localStorage.getItem(storageKey);
      const prev = prevRaw ? JSON.parse(prevRaw) : {};
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          ...prev,
          points: splinePoints.map(([x, y, z]) => [
            Number(x.toFixed(2)),
            Number(y.toFixed(2)),
            Number(z.toFixed(2)),
          ]),
          bakedHeights: true,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }

  return { rotatedCurve, splinePoints };
}

/**
 * Samples a world point + true-right horizontal basis on `curve` offset laterally by `signedOffset`.
 */
export function sampleCurveOffsetPoint(
  curve: THREE.CatmullRomCurve3,
  u: number,
  signedOffset: number,
  outPos: THREE.Vector3,
  outTan: THREE.Vector3,
  outRight: THREE.Vector3,
  sampleGroundY?: (x: number, refY: number, z: number, fallbackY: number) => number
): number {
  const wu = wrapU(u);
  curve.getPointAt(wu, outPos);
  curve.getTangentAt(wu, outTan);
  outTan.y = 0;
  if (outTan.lengthSq() < 1e-6) outTan.set(0, 0, 1);
  else outTan.normalize();
  // True right vector: cross(tan, up) = (-tan.z, 0, tan.x)
  outRight.set(-outTan.z, 0, outTan.x).normalize();

  const roadGroundY = outPos.y - 0.34;
  outPos.x += outRight.x * signedOffset;
  outPos.z += outRight.z * signedOffset;

  const groundY = sampleGroundY
    ? sampleGroundY(outPos.x, roadGroundY, outPos.z, roadGroundY)
    : roadGroundY;
  outPos.y = groundY + 0.34;
  return groundY;
}

/**
 * Evaluates a continuous point along the custom pit lane path for a normalized
 * local offset `s` spanning [-(halfLenU + rampLengthU), +(halfLenU + rampLengthU)].
 */
export function sampleCustomPitPathAtOffset(
  curve: THREE.CatmullRomCurve3,
  config: TrackPitConfig,
  s: number,
  outPos: THREE.Vector3,
  outTan: THREE.Vector3,
  outRight: THREE.Vector3,
  sampleGroundY?: (x: number, refY: number, z: number, fallbackY: number) => number
): { groundY: number; segment: 'ENTRY' | 'PIT' | 'EXIT'; latOffset: number } {
  const halfLenU = config.pitLengthU * 0.5;
  const rampU = config.rampLengthU;
  const fullOffset = config.pitSide * config.pitLateralDist;

  let latOffset = fullOffset;
  let segment: 'ENTRY' | 'PIT' | 'EXIT' = 'PIT';

  if (s < -halfLenU) {
    segment = 'ENTRY';
    const t = Math.max(0, Math.min(1, (s - (-halfLenU - rampU)) / Math.max(0.0001, rampU)));
    latOffset = fullOffset * smoothstep(t);
  } else if (s > halfLenU) {
    segment = 'EXIT';
    const t = Math.max(0, Math.min(1, (s - halfLenU) / Math.max(0.0001, rampU)));
    latOffset = fullOffset * (1 - smoothstep(t));
  }

  const u = wrapU(config.pitCenterU + s);
  const groundY = sampleCurveOffsetPoint(curve, u, latOffset, outPos, outTan, outRight, sampleGroundY);
  return { groundY, segment, latOffset };
}

/**
 * Computes the complete pit lane visualization & 10 equidistant team stalls directly from `config`.
 */
export function computePitLaneLayout(
  curve: THREE.CatmullRomCurve3,
  config: TrackPitConfig,
  sampleGroundY?: (x: number, refY: number, z: number, fallbackY: number) => number,
  lineLift = 0.22
): ComputedPitLayout {
  const halfLenU = config.pitLengthU * 0.5;
  const rampU = config.rampLengthU;
  const entryStartU = wrapU(config.pitCenterU - halfLenU - rampU);
  const pitStartU = wrapU(config.pitCenterU - halfLenU);
  const pitEndU = wrapU(config.pitCenterU + halfLenU);
  const exitEndU = wrapU(config.pitCenterU + halfLenU + rampU);

  const tmpPos = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();

  const buildSegment = (sFrom: number, sTo: number, steps: number): THREE.Vector3[] => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= steps; i++) {
      const s = sFrom + (sTo - sFrom) * (i / steps);
      const { groundY } = sampleCustomPitPathAtOffset(
        curve,
        config,
        s,
        tmpPos,
        tmpTan,
        tmpRight,
        sampleGroundY
      );
      pts.push(new THREE.Vector3(tmpPos.x, groundY + lineLift, tmpPos.z));
    }
    return pts;
  };

  const entryPoints = buildSegment(-halfLenU - rampU, -halfLenU, 18);
  const pitPoints = buildSegment(-halfLenU, halfLenU, 28);
  const exitPoints = buildSegment(halfLenU, halfLenU + rampU, 18);

  // 10 equidistant team garages distributed cleanly inside the yellow segment
  const padU = config.pitLengthU * 0.08;
  const stallSpanU = Math.max(0.008, config.pitLengthU - padU * 2);
  const stalls: PitStallTransform[] = [];
  for (let i = 0; i < 10; i++) {
    const frac = i / 9;
    const s = -stallSpanU * 0.5 + frac * stallSpanU;
    const u = wrapU(config.pitCenterU + s);
    const pos = new THREE.Vector3();
    const tan = new THREE.Vector3();
    const right = new THREE.Vector3();
    const groundY = sampleCurveOffsetPoint(
      curve,
      u,
      config.pitSide * config.pitLateralDist,
      pos,
      tan,
      right,
      sampleGroundY
    );
    stalls.push({ index: i, u, position: pos, groundY, tangent: tan, right });
  }

  const centerWorld = new THREE.Vector3();
  const centerForward = new THREE.Vector3();
  const centerRight = new THREE.Vector3();
  sampleCurveOffsetPoint(
    curve,
    config.pitCenterU,
    config.pitSide * config.pitLateralDist,
    centerWorld,
    centerForward,
    centerRight,
    sampleGroundY
  );

  return {
    config,
    entryStartU,
    pitStartU,
    pitEndU,
    exitEndU,
    halfLenU,
    totalSpanU: config.pitLengthU + rampU * 2,
    entryPoints,
    pitPoints,
    exitPoints,
    stalls,
    centerWorld,
    centerForward,
    centerRight,
  };
}

/**
 * Builds a stable mapping from the 10 teamIds on the grid to garage stall indices 0..9.
 * Places the player team in garage #5 (index 4, middle of pit lane) so it frames best on TV cams.
 */
export function buildTeamGarageIndexMap(
  cars: Array<{ teamId: string; isPlayer?: boolean }>
): Map<string, number> {
  const uniqueTeamIds: string[] = [];
  let playerTeamId: string | null = null;
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (c.isPlayer && !playerTeamId) playerTeamId = c.teamId;
    if (!uniqueTeamIds.includes(c.teamId)) uniqueTeamIds.push(c.teamId);
  }
  const map = new Map<string, number>();
  const otherTeams = uniqueTeamIds.filter((id) => id !== playerTeamId);
  if (playerTeamId) {
    map.set(playerTeamId, 4);
  }
  const slots = playerTeamId ? [0, 1, 2, 3, 5, 6, 7, 8, 9] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  otherTeams.forEach((id, i) => {
    map.set(id, slots[i % slots.length]);
  });
  return map;
}
