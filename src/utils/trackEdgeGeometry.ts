import * as THREE from 'three';
import { GlbTrackKey, GLB_TRACK_ORDER } from '../data/glbTracks';
import { DEFAULT_TRACK_PIT_CONFIGS } from '../data/customPitConfigs';

export const CUSTOM_TRACK_EDGES_STORAGE_KEY = 'apex_custom_track_edges';

export type EdgePointTuple = [number, number, number];
export type EdgeChannel = 'left' | 'right' | 'curb';

export interface TrackEdgesData {
  leftEdgePoints?: EdgePointTuple[];
  rightEdgePoints?: EdgePointTuple[];
  curbLimitPoints?: EdgePointTuple[];
  leftEdgeClosed?: boolean;
  rightEdgeClosed?: boolean;
  /** Optional stroke lengths for undo-stroke support on curb/edge freehand drawing */
  leftStrokeLengths?: number[];
  rightStrokeLengths?: number[];
  curbStrokeLengths?: number[];
}

export type TrackEdgesMap = Partial<Record<GlbTrackKey, TrackEdgesData>>;

export function isValidEdgeTuple(v: unknown): v is EdgePointTuple {
  return (
    Array.isArray(v) &&
    v.length === 3 &&
    typeof v[0] === 'number' &&
    typeof v[1] === 'number' &&
    typeof v[2] === 'number' &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1]) &&
    Number.isFinite(v[2])
  );
}

function roundTuple(p: EdgePointTuple): EdgePointTuple {
  return [
    Math.round(p[0] * 100) / 100,
    Math.round(p[1] * 100) / 100,
    Math.round(p[2] * 100) / 100,
  ];
}

export function sanitizeTrackEdges(raw: unknown): TrackEdgesData {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const parseList = (val: unknown): EdgePointTuple[] | undefined => {
    if (!Array.isArray(val)) return undefined;
    const out = val.filter(isValidEdgeTuple).map((p) => roundTuple([p[0], p[1], p[2]]));
    return out.length > 0 ? out : undefined;
  };
  const parseLengths = (val: unknown): number[] | undefined => {
    if (!Array.isArray(val)) return undefined;
    const out = val.filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0);
    return out.length > 0 ? out : undefined;
  };
  return {
    leftEdgePoints: parseList(obj.leftEdgePoints),
    rightEdgePoints: parseList(obj.rightEdgePoints),
    curbLimitPoints: parseList(obj.curbLimitPoints),
    leftEdgeClosed: Boolean(obj.leftEdgeClosed),
    rightEdgeClosed: Boolean(obj.rightEdgeClosed),
    leftStrokeLengths: parseLengths(obj.leftStrokeLengths),
    rightStrokeLengths: parseLengths(obj.rightStrokeLengths),
    curbStrokeLengths: parseLengths(obj.curbStrokeLengths),
  };
}

export function loadAllTrackEdges(): TrackEdgesMap {
  const out: TrackEdgesMap = {};
  for (const key of GLB_TRACK_ORDER) {
    const builtIn = DEFAULT_TRACK_PIT_CONFIGS[key];
    if (
      builtIn &&
      (builtIn.leftEdgePoints?.length ||
        builtIn.rightEdgePoints?.length ||
        builtIn.curbLimitPoints?.length)
    ) {
      out[key] = sanitizeTrackEdges(builtIn);
    }
  }
  if (typeof window === 'undefined') return out;
  try {
    const raw = window.localStorage.getItem(CUSTOM_TRACK_EDGES_STORAGE_KEY);
    if (!raw) return out;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return out;
    for (const key of GLB_TRACK_ORDER) {
      if (parsed[key] && typeof parsed[key] === 'object') {
        out[key] = sanitizeTrackEdges(parsed[key]);
      }
    }
  } catch {
    // ignore storage errors
  }
  return out;
}

export function saveTrackEdges(trackKey: GlbTrackKey, data: TrackEdgesData): TrackEdgesMap {
  const all = loadAllTrackEdges();
  const clean = sanitizeTrackEdges(data);
  if (
    (clean.leftEdgePoints?.length ?? 0) > 0 ||
    (clean.rightEdgePoints?.length ?? 0) > 0 ||
    (clean.curbLimitPoints?.length ?? 0) > 0
  ) {
    all[trackKey] = clean;
  } else {
    delete all[trackKey];
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_TRACK_EDGES_STORAGE_KEY, JSON.stringify(all));
    } catch {
      // ignore quota errors
    }
  }
  return all;
}

/**
 * 2-pass Chaikin corner-cutting smoothing to eliminate micro-jitter from freehand finger drawing.
 */
export function applyChaikinSmoothing(
  points: EdgePointTuple[],
  closed: boolean,
  passes = 2
): EdgePointTuple[] {
  if (points.length < 3 || passes <= 0) return points.map((p) => [p[0], p[1], p[2]]);
  let cur: EdgePointTuple[] = points.map((p) => [p[0], p[1], p[2]]);
  for (let pass = 0; pass < passes; pass++) {
    const next: EdgePointTuple[] = [];
    const n = cur.length;
    if (closed) {
      for (let i = 0; i < n; i++) {
        const a = cur[i];
        const b = cur[(i + 1) % n];
        next.push([
          0.75 * a[0] + 0.25 * b[0],
          0.75 * a[1] + 0.25 * b[1],
          0.75 * a[2] + 0.25 * b[2],
        ]);
        next.push([
          0.25 * a[0] + 0.75 * b[0],
          0.25 * a[1] + 0.75 * b[1],
          0.25 * a[2] + 0.75 * b[2],
        ]);
      }
    } else {
      next.push([cur[0][0], cur[0][1], cur[0][2]]);
      for (let i = 0; i < n - 1; i++) {
        const a = cur[i];
        const b = cur[i + 1];
        next.push([
          0.75 * a[0] + 0.25 * b[0],
          0.75 * a[1] + 0.25 * b[1],
          0.75 * a[2] + 0.25 * b[2],
        ]);
        next.push([
          0.25 * a[0] + 0.75 * b[0],
          0.25 * a[1] + 0.75 * b[1],
          0.25 * a[2] + 0.75 * b[2],
        ]);
      }
      next.push([cur[n - 1][0], cur[n - 1][1], cur[n - 1][2]]);
    }
    cur = next;
  }
  return cur;
}

/**
 * Splits a flat point array into individual strokes using strokeLengths metadata.
 */
export function splitIntoStrokes(
  points: EdgePointTuple[],
  strokeLengths?: number[]
): EdgePointTuple[][] {
  if (points.length === 0) return [];
  if (!strokeLengths || strokeLengths.length === 0) return [points];
  const strokes: EdgePointTuple[][] = [];
  let cursor = 0;
  for (let i = 0; i < strokeLengths.length && cursor < points.length; i++) {
    const len = Math.max(0, Math.floor(strokeLengths[i]));
    if (len === 0) continue;
    strokes.push(points.slice(cursor, cursor + len));
    cursor += len;
  }
  if (cursor < points.length) {
    strokes.push(points.slice(cursor));
  }
  return strokes;
}

/**
 * Applies 2 Chaikin smoothing passes, builds a centripetal CatmullRomCurve3,
 * subdivides every `stepMeters` (default 0.5m), and projects Y onto real asphalt + `yOffset`.
 */
export function buildSmoothEdgeSamples(
  points: EdgePointTuple[],
  closed: boolean,
  sampleYFn?: (x: number, refY: number, z: number, fallbackY: number) => number,
  stepMeters = 0.5,
  yOffset = 0.015
): THREE.Vector3[] {
  if (points.length < 2) return [];
  const smoothed = applyChaikinSmoothing(points, closed, 2);
  const vecs = smoothed.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  if (vecs.length < 2) return [];

  const curve = new THREE.CatmullRomCurve3(vecs, closed, 'centripetal');
  curve.arcLengthDivisions = Math.max(400, Math.min(4000, vecs.length * 16));
  curve.updateArcLengths();

  const totalLen = Math.max(1, curve.getLength());
  const divisions = Math.max(8, Math.min(18000, Math.ceil(totalLen / Math.max(0.25, stepMeters))));
  const out: THREE.Vector3[] = new Array(divisions + 1);
  const tmp = new THREE.Vector3();

  for (let i = 0; i <= divisions; i++) {
    const t = closed ? (i % divisions) / divisions : i / divisions;
    curve.getPointAt(t, tmp);
    const y = sampleYFn ? sampleYFn(tmp.x, tmp.y, tmp.z, tmp.y) + yOffset : tmp.y + yOffset;
    out[i] = new THREE.Vector3(tmp.x, y, tmp.z);
  }
  return out;
}

/**
 * Builds a continuous flat ribbon BufferGeometry centered on `samples` with width `ribbonWidth` (default 0.18m).
 */
export function buildEdgeRibbonGeometry(
  samples: THREE.Vector3[],
  closed: boolean,
  ribbonWidth = 0.18
): THREE.BufferGeometry | null {
  const n = samples.length;
  if (n < 2) return null;
  const halfW = ribbonWidth * 0.5;
  const positions = new Float32Array(n * 2 * 3);
  const uvs = new Float32Array(n * 2 * 2);
  const indices: number[] = [];

  let accumDist = 0;
  for (let i = 0; i < n; i++) {
    const prev = i > 0 ? samples[i - 1] : closed ? samples[n - 2] : samples[0];
    const next = i < n - 1 ? samples[i + 1] : closed ? samples[1] : samples[n - 1];
    if (i > 0) {
      accumDist += samples[i].distanceTo(samples[i - 1]);
    }
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tLen = Math.hypot(tx, tz) || 1;
    tx /= tLen;
    tz /= tLen;
    const rx = -tz;
    const rz = tx;

    const p = samples[i];
    const base = i * 6;
    positions[base] = p.x - rx * halfW;
    positions[base + 1] = p.y;
    positions[base + 2] = p.z - rz * halfW;
    positions[base + 3] = p.x + rx * halfW;
    positions[base + 4] = p.y;
    positions[base + 5] = p.z + rz * halfW;

    const uvBase = i * 4;
    uvs[uvBase] = 0;
    uvs[uvBase + 1] = accumDist * 0.5;
    uvs[uvBase + 2] = 1;
    uvs[uvBase + 3] = accumDist * 0.5;
  }

  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export interface TrackEdgeBoundaryLookup {
  /** Whether the circuit has saved left or right edge points */
  hasCustomEdges: boolean;
  /**
   * Returns signed lateral limits in RaceCircuit3D `_side = up × tan` convention:
   *  - `maxLeftLat` (> 0): left boundary limit (`+` along `_side`)
   *  - `maxRightLat` (< 0): right boundary limit (`-` along `_side`)
   */
  getBoundsAtU: (u: number) => { minLat: number; maxLat: number };
}

/**
 * Projects saved left/right white edge lines and optional curb extension zones onto
 * circular track centerline buckets so race cars stay strictly on asphalt (plus curbs where traced).
 */
export function createTrackEdgeBoundaryLookup(
  curve: THREE.CatmullRomCurve3,
  edges: TrackEdgesData | null | undefined,
  fallbackHalfWidth: number,
  carHalfWidth: number
): TrackEdgeBoundaryLookup {
  const hasLeft = (edges?.leftEdgePoints?.length ?? 0) >= 2;
  const hasRight = (edges?.rightEdgePoints?.length ?? 0) >= 2;
  if (!edges || (!hasLeft && !hasRight)) {
    const base = Math.max(0.95, fallbackHalfWidth - carHalfWidth);
    return {
      hasCustomEdges: false,
      getBoundsAtU: () => ({ minLat: -base, maxLat: base }),
    };
  }

  const BUCKETS = 720;
  const leftDist = new Float32Array(BUCKETS);
  const rightDist = new Float32Array(BUCKETS);
  const hasLeftHit = new Uint8Array(BUCKETS);
  const hasRightHit = new Uint8Array(BUCKETS);
  const curbLeftExt = new Float32Array(BUCKETS);
  const curbRightExt = new Float32Array(BUCKETS);

  const trackPts: THREE.Vector3[] = new Array(BUCKETS);
  const trackLeftX = new Float32Array(BUCKETS); // _side = up × tan = (tan.z, 0, -tan.x) -> LEFT!
  const trackLeftZ = new Float32Array(BUCKETS);
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();

  for (let i = 0; i < BUCKETS; i++) {
    const u = i / BUCKETS;
    curve.getPointAt(u, pt);
    curve.getTangentAt(u, tan);
    const lenXZ = Math.hypot(tan.x, tan.z) || 1;
    // up × tan = (0,1,0) × (tx,0,tz) = (tz, 0, -tx) -> matches RaceCircuit3D `_side.crossVectors(_up, _tan)`
    trackPts[i] = pt.clone();
    trackLeftX[i] = tan.z / lenXZ;
    trackLeftZ[i] = -tan.x / lenXZ;
    leftDist[i] = fallbackHalfWidth;
    rightDist[i] = fallbackHalfWidth;
  }

  const projectPointToBucket = (
    p: THREE.Vector3
  ): { idx: number; signedLeft: number; distXZ: number } => {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < BUCKETS; i++) {
      const dx = p.x - trackPts[i].x;
      const dz = p.z - trackPts[i].z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    const dx = p.x - trackPts[bestIdx].x;
    const dz = p.z - trackPts[bestIdx].z;
    const signedLeft = dx * trackLeftX[bestIdx] + dz * trackLeftZ[bestIdx];
    return { idx: bestIdx, signedLeft, distXZ: Math.sqrt(bestDistSq) };
  };

  const maxSearchDist = Math.max(18, fallbackHalfWidth * 2.6);

  if (hasLeft && edges.leftEdgePoints) {
    const isClosed = Boolean(edges.leftEdgeClosed);
    const leftStrokes = isClosed
      ? [edges.leftEdgePoints]
      : splitIntoStrokes(edges.leftEdgePoints, edges.leftStrokeLengths);
    for (const stroke of leftStrokes) {
      if (stroke.length < 2) continue;
      const samples = buildSmoothEdgeSamples(stroke, isClosed, undefined, 1.5, 0);
      for (let s = 0; s < samples.length; s++) {
        const hit = projectPointToBucket(samples[s]);
        if (hit.distXZ <= maxSearchDist && hit.signedLeft > 0.4) {
          if (!hasLeftHit[hit.idx] || hit.signedLeft < leftDist[hit.idx]) {
            leftDist[hit.idx] = hit.signedLeft;
            hasLeftHit[hit.idx] = 1;
          }
        }
      }
    }
  }

  if (hasRight && edges.rightEdgePoints) {
    const isClosed = Boolean(edges.rightEdgeClosed);
    const rightStrokes = isClosed
      ? [edges.rightEdgePoints]
      : splitIntoStrokes(edges.rightEdgePoints, edges.rightStrokeLengths);
    for (const stroke of rightStrokes) {
      if (stroke.length < 2) continue;
      const samples = buildSmoothEdgeSamples(stroke, isClosed, undefined, 1.5, 0);
      for (let s = 0; s < samples.length; s++) {
        const hit = projectPointToBucket(samples[s]);
        const mag = -hit.signedLeft;
        if (hit.distXZ <= maxSearchDist && mag > 0.4) {
          if (!hasRightHit[hit.idx] || mag < rightDist[hit.idx]) {
            rightDist[hit.idx] = mag;
            hasRightHit[hit.idx] = 1;
          }
        }
      }
    }
  }

  // Propagate nearby sampled edge widths across small un-sampled gaps (max ~12 buckets)
  const fillSmallGaps = (arr: Float32Array, hits: Uint8Array) => {
    const copy = new Float32Array(arr);
    for (let i = 0; i < BUCKETS; i++) {
      if (hits[i]) continue;
      let prev = -1;
      let next = -1;
      for (let d = 1; d <= 12; d++) {
        if (prev < 0 && hits[(i - d + BUCKETS) % BUCKETS]) prev = (i - d + BUCKETS) % BUCKETS;
        if (next < 0 && hits[(i + d) % BUCKETS]) next = (i + d) % BUCKETS;
      }
      if (prev >= 0 && next >= 0) {
        copy[i] = (arr[prev] + arr[next]) * 0.5;
      } else if (prev >= 0) {
        copy[i] = arr[prev];
      } else if (next >= 0) {
        copy[i] = arr[next];
      }
    }
    arr.set(copy);
  };
  if (hasLeft) fillSmallGaps(leftDist, hasLeftHit);
  if (hasRight) fillSmallGaps(rightDist, hasRightHit);

  // Project optional curb limit points to extend ONLY the side where a curb was traced
  if (edges.curbLimitPoints && edges.curbLimitPoints.length >= 2) {
    const curbStrokes = splitIntoStrokes(edges.curbLimitPoints, edges.curbStrokeLengths);
    for (const stroke of curbStrokes) {
      if (stroke.length < 2) continue;
      const samples = buildSmoothEdgeSamples(stroke, false, undefined, 1.0, 0);
      for (let s = 0; s < samples.length; s++) {
        const hit = projectPointToBucket(samples[s]);
        if (hit.distXZ > maxSearchDist + 4) continue;
        const absLat = Math.abs(hit.signedLeft);
        if (absLat < 0.8) continue;
        for (let d = -1; d <= 1; d++) {
          const b = (hit.idx + d + BUCKETS) % BUCKETS;
          if (hit.signedLeft >= 0) {
            if (absLat > curbLeftExt[b]) curbLeftExt[b] = absLat;
          } else {
            if (absLat > curbRightExt[b]) curbRightExt[b] = absLat;
          }
        }
      }
    }
  }

  return {
    hasCustomEdges: true,
    getBoundsAtU: (u: number) => {
      const nu = ((u % 1) + 1) % 1;
      const f = nu * BUCKETS;
      const i0 = Math.floor(f) % BUCKETS;
      const i1 = (i0 + 1) % BUCKETS;
      const a = f - Math.floor(f);

      const baseLeft = THREE.MathUtils.lerp(leftDist[i0], leftDist[i1], a);
      const baseRight = THREE.MathUtils.lerp(rightDist[i0], rightDist[i1], a);
      const cLeft = Math.max(curbLeftExt[i0], curbLeftExt[i1]);
      const cRight = Math.max(curbRightExt[i0], curbRightExt[i1]);

      // Strictly inside white line by carHalfWidth; extend to curb only where curb was traced
      const leftAllowed =
        cLeft > baseLeft
          ? Math.max(0.5, cLeft - carHalfWidth * 0.5)
          : Math.max(0.5, baseLeft - carHalfWidth);
      const rightAllowed =
        cRight > baseRight
          ? Math.max(0.5, cRight - carHalfWidth * 0.5)
          : Math.max(0.5, baseRight - carHalfWidth);

      return {
        minLat: -rightAllowed,
        maxLat: leftAllowed,
      };
    },
  };
}

export type StrokeEnd = 'start' | 'end';

export interface StrokeSplitResult {
  points: EdgePointTuple[] | undefined;
  strokeLengths: number[] | undefined;
  closed: boolean;
}

export interface StrokeEndpointSnapHit {
  ownStrokeIdx: number;
  ownEnd: StrokeEnd;
  targetStrokeIdx: number;
  targetEnd: StrokeEnd;
  snapPos: EdgePointTuple;
  distSq: number;
}

function flattenStrokes(strokes: EdgePointTuple[][]): {
  points: EdgePointTuple[] | undefined;
  strokeLengths: number[] | undefined;
} {
  const nonEmpty = strokes.filter((s) => s.length > 0);
  if (nonEmpty.length === 0) {
    return { points: undefined, strokeLengths: undefined };
  }
  const points: EdgePointTuple[] = [];
  const strokeLengths: number[] = [];
  for (const s of nonEmpty) {
    for (const p of s) points.push(p);
    strokeLengths.push(s.length);
  }
  return { points, strokeLengths };
}

/**
 * Deletes a control node and splits its stroke into two independent strokes
 * (or opens a closed loop right at the deleted node) so no line bridges the gap.
 */
export function deleteAndSplitEdgeNode(
  points: EdgePointTuple[],
  strokeLengths: number[] | undefined,
  closed: boolean,
  index: number
): StrokeSplitResult {
  if (index < 0 || index >= points.length) {
    return {
      points: points.length > 0 ? points : undefined,
      strokeLengths,
      closed,
    };
  }

  if (closed) {
    const rotated = [...points.slice(index + 1), ...points.slice(0, index)];
    return {
      points: rotated.length > 0 ? rotated : undefined,
      strokeLengths: rotated.length > 0 ? [rotated.length] : undefined,
      closed: false,
    };
  }

  const strokes = splitIntoStrokes(points, strokeLengths);
  const nextStrokes: EdgePointTuple[][] = [];
  let cursor = 0;

  for (let si = 0; si < strokes.length; si++) {
    const st = strokes[si];
    if (index >= cursor && index < cursor + st.length) {
      const localIdx = index - cursor;
      const before = st.slice(0, localIdx);
      const after = st.slice(localIdx + 1);
      if (before.length > 0) nextStrokes.push(before);
      if (after.length > 0) nextStrokes.push(after);
    } else if (st.length > 0) {
      nextStrokes.push(st);
    }
    cursor += st.length;
  }

  const flat = flattenStrokes(nextStrokes);
  return {
    points: flat.points,
    strokeLengths: flat.strokeLengths,
    closed: false,
  };
}

/**
 * Checks if `nodeIndex` is a start or end node of an open stroke and finds the closest
 * endpoint belonging to another stroke in the same channel within `maxDistM`.
 */
export function findStrokeEndpointSnap(
  points: EdgePointTuple[],
  strokeLengths: number[] | undefined,
  closed: boolean,
  nodeIndex: number,
  candidatePos: EdgePointTuple,
  maxDistM = 2.0
): StrokeEndpointSnapHit | null {
  if (closed) return null;
  const strokes = splitIntoStrokes(points, strokeLengths);
  if (strokes.length < 2) return null;

  let ownStrokeIdx = -1;
  let ownEnd: StrokeEnd | null = null;
  let cursor = 0;
  for (let si = 0; si < strokes.length; si++) {
    const st = strokes[si];
    if (nodeIndex >= cursor && nodeIndex < cursor + st.length) {
      const localIdx = nodeIndex - cursor;
      if (localIdx === 0) ownEnd = 'start';
      else if (localIdx === st.length - 1) ownEnd = 'end';
      ownStrokeIdx = si;
      break;
    }
    cursor += st.length;
  }
  if (ownStrokeIdx < 0 || !ownEnd) return null;

  let best: StrokeEndpointSnapHit | null = null;
  let bestDistSq = maxDistM * maxDistM;

  for (let si = 0; si < strokes.length; si++) {
    if (si === ownStrokeIdx) continue;
    const st = strokes[si];
    if (st.length === 0) continue;

    const candidates: Array<{ end: StrokeEnd; pt: EdgePointTuple }> = [
      { end: 'start', pt: st[0] },
    ];
    if (st.length > 1) {
      candidates.push({ end: 'end', pt: st[st.length - 1] });
    }

    for (const c of candidates) {
      const dx = candidatePos[0] - c.pt[0];
      const dz = candidatePos[2] - c.pt[2];
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = {
          ownStrokeIdx,
          ownEnd,
          targetStrokeIdx: si,
          targetEnd: c.end,
          snapPos: [c.pt[0], c.pt[1], c.pt[2]],
          distSq: dSq,
        };
      }
    }
  }

  return best;
}

/**
 * Merges two distinct strokes into a single continuous stroke at `snapPos`,
 * orienting both halves so there is no jump or duplicate overlapping vertex.
 */
export function mergeTwoEdgeStrokes(
  points: EdgePointTuple[],
  strokeLengths: number[] | undefined,
  siA: number,
  endA: StrokeEnd,
  siB: number,
  endB: StrokeEnd,
  snapPos: EdgePointTuple
): { points: EdgePointTuple[] | undefined; strokeLengths: number[] | undefined } | null {
  const strokes = splitIntoStrokes(points, strokeLengths);
  if (
    siA === siB ||
    siA < 0 ||
    siB < 0 ||
    siA >= strokes.length ||
    siB >= strokes.length
  ) {
    return null;
  }

  const stA = strokes[siA];
  const stB = strokes[siB];
  if (stA.length === 0 || stB.length === 0) return null;

  const orderedA = endA === 'end' ? stA.slice() : stA.slice().reverse();
  const orderedB = endB === 'start' ? stB.slice() : stB.slice().reverse();

  const merged: EdgePointTuple[] =
    orderedA.length === 1 && orderedB.length === 1
      ? [snapPos]
      : [...orderedA.slice(0, -1), snapPos, ...orderedB.slice(1)];

  const nextStrokes: EdgePointTuple[][] = [];
  for (let i = 0; i < strokes.length; i++) {
    if (i === siA) {
      nextStrokes.push(merged);
    } else if (i === siB) {
      continue;
    } else {
      nextStrokes.push(strokes[i]);
    }
  }

  return flattenStrokes(nextStrokes);
}

/**
 * Finds the two closest endpoints across distinct open strokes and merges them
 * at their midpoint into a single continuous stroke.
 */
export function mergeNearestEdgeStrokes(
  points: EdgePointTuple[],
  strokeLengths: number[] | undefined,
  closed: boolean
): { points: EdgePointTuple[] | undefined; strokeLengths: number[] | undefined } | null {
  if (closed) return null;
  const strokes = splitIntoStrokes(points, strokeLengths);
  if (strokes.length < 2) return null;

  let bestDistSq = Infinity;
  let bestPair: {
    siA: number;
    endA: StrokeEnd;
    ptA: EdgePointTuple;
    siB: number;
    endB: StrokeEnd;
    ptB: EdgePointTuple;
  } | null = null;

  for (let i = 0; i < strokes.length; i++) {
    const stA = strokes[i];
    if (stA.length === 0) continue;
    const endsA: Array<{ end: StrokeEnd; pt: EdgePointTuple }> = [{ end: 'start', pt: stA[0] }];
    if (stA.length > 1) endsA.push({ end: 'end', pt: stA[stA.length - 1] });

    for (let j = i + 1; j < strokes.length; j++) {
      const stB = strokes[j];
      if (stB.length === 0) continue;
      const endsB: Array<{ end: StrokeEnd; pt: EdgePointTuple }> = [{ end: 'start', pt: stB[0] }];
      if (stB.length > 1) endsB.push({ end: 'end', pt: stB[stB.length - 1] });

      for (const eA of endsA) {
        for (const eB of endsB) {
          const dx = eA.pt[0] - eB.pt[0];
          const dz = eA.pt[2] - eB.pt[2];
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestPair = {
              siA: i,
              endA: eA.end,
              ptA: eA.pt,
              siB: j,
              endB: eB.end,
              ptB: eB.pt,
            };
          }
        }
      }
    }
  }

  if (!bestPair) return null;
  const mid: EdgePointTuple = [
    Math.round(((bestPair.ptA[0] + bestPair.ptB[0]) * 0.5) * 100) / 100,
    Math.round(((bestPair.ptA[1] + bestPair.ptB[1]) * 0.5) * 100) / 100,
    Math.round(((bestPair.ptA[2] + bestPair.ptB[2]) * 0.5) * 100) / 100,
  ];
  return mergeTwoEdgeStrokes(
    points,
    strokeLengths,
    bestPair.siA,
    bestPair.endA,
    bestPair.siB,
    bestPair.endB,
    mid
  );
}

export interface OpenStrokeEndpointHit {
  strokeIndex: number;
  end: StrokeEnd;
  pt: EdgePointTuple;
  distSq: number;
}

/**
 * Finds the closest start or end node of any existing open stroke within `maxDistM` (XZ plane).
 */
export function findClosestOpenStrokeEndpoint(
  points: EdgePointTuple[] | undefined,
  strokeLengths: number[] | undefined,
  closed: boolean,
  targetPos: EdgePointTuple,
  maxDistM = 3.0
): OpenStrokeEndpointHit | null {
  if (closed || !points || points.length === 0) return null;
  const strokes = splitIntoStrokes(points, strokeLengths);
  let best: OpenStrokeEndpointHit | null = null;
  let bestDistSq = maxDistM * maxDistM;

  for (let si = 0; si < strokes.length; si++) {
    const st = strokes[si];
    if (st.length === 0) continue;
    const candidates: Array<{ end: StrokeEnd; pt: EdgePointTuple }> = [
      { end: 'start', pt: st[0] },
    ];
    if (st.length > 1) {
      candidates.push({ end: 'end', pt: st[st.length - 1] });
    }
    for (const c of candidates) {
      const dx = targetPos[0] - c.pt[0];
      const dz = targetPos[2] - c.pt[2];
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = {
          strokeIndex: si,
          end: c.end,
          pt: [c.pt[0], c.pt[1], c.pt[2]],
          distSq: dSq,
        };
      }
    }
  }
  return best;
}

function trimNearEndpoint(pts: EdgePointTuple[], target: EdgePointTuple, minDistM = 1.2): EdgePointTuple[] {
  const out = pts.slice();
  const minDistSq = minDistM * minDistM;
  while (out.length > 0) {
    const last = out[out.length - 1];
    const dx = last[0] - target[0];
    const dz = last[2] - target[2];
    if (dx * dx + dz * dz < minDistSq) {
      out.pop();
    } else {
      break;
    }
  }
  return out;
}

/**
 * Integrates a newly drawn freehand stroke with optional start/end endpoint snaps:
 * - start + end on different strokes: bridges both into one continuous stroke.
 * - start + end on opposite ends of the same stroke: joins cleanly (closing loop if allowed).
 * - start only: extends the existing stroke continuously.
 * - end only: prepends/merges into the existing stroke continuously.
 * - neither: appends as a new independent stroke.
 */
export function bridgeFreehandStrokeWithEndpoints(
  prevPoints: EdgePointTuple[],
  prevStrokeLengths: number[] | undefined,
  prevClosed: boolean,
  newStroke: EdgePointTuple[],
  startSnap: OpenStrokeEndpointHit | null,
  endSnap: OpenStrokeEndpointHit | null,
  allowCloseLoop: boolean
): StrokeSplitResult {
  const prevStrokes =
    prevPoints.length === 0
      ? []
      : prevClosed
        ? [prevPoints]
        : splitIntoStrokes(prevPoints, prevStrokeLengths);

  const validStart =
    !prevClosed &&
    startSnap &&
    startSnap.strokeIndex >= 0 &&
    startSnap.strokeIndex < prevStrokes.length &&
    prevStrokes[startSnap.strokeIndex].length > 0
      ? startSnap
      : null;

  const validEnd =
    !prevClosed &&
    endSnap &&
    endSnap.strokeIndex >= 0 &&
    endSnap.strokeIndex < prevStrokes.length &&
    prevStrokes[endSnap.strokeIndex].length > 0
      ? endSnap
      : null;

  // Ignore endSnap if it landed right back on the exact same endpoint where the stroke started
  const effectiveEnd =
    validStart &&
    validEnd &&
    validStart.strokeIndex === validEnd.strokeIndex &&
    validStart.end === validEnd.end
      ? null
      : validEnd;

  // Case 1: Bridge two distinct strokes A -> newStroke -> B
  if (validStart && effectiveEnd && validStart.strokeIndex !== effectiveEnd.strokeIndex) {
    const stA = prevStrokes[validStart.strokeIndex];
    const stB = prevStrokes[effectiveEnd.strokeIndex];
    const orderedA = validStart.end === 'end' ? stA.slice() : stA.slice().reverse();
    const orderedB = effectiveEnd.end === 'start' ? stB.slice() : stB.slice().reverse();
    const interior = trimNearEndpoint(newStroke.slice(1), effectiveEnd.pt, 1.2);
    const merged: EdgePointTuple[] = [...orderedA, ...interior, ...orderedB];

    const nextStrokes: EdgePointTuple[][] = [];
    for (let i = 0; i < prevStrokes.length; i++) {
      if (i === validStart.strokeIndex) nextStrokes.push(merged);
      else if (i === effectiveEnd.strokeIndex) continue;
      else nextStrokes.push(prevStrokes[i]);
    }
    const flat = flattenStrokes(nextStrokes);
    return { points: flat.points, strokeLengths: flat.strokeLengths, closed: false };
  }

  // Case 2: Connect opposite ends of the same open stroke
  if (validStart && effectiveEnd && validStart.strokeIndex === effectiveEnd.strokeIndex) {
    const stA = prevStrokes[validStart.strokeIndex];
    const orderedA = validStart.end === 'end' ? stA.slice() : stA.slice().reverse();
    const interior = trimNearEndpoint(newStroke.slice(1), effectiveEnd.pt, 1.2);

    if (allowCloseLoop && prevStrokes.length === 1 && orderedA.length + interior.length >= 3) {
      return {
        points: [...orderedA, ...interior],
        strokeLengths: undefined,
        closed: true,
      };
    }

    const closedLine: EdgePointTuple[] = [...orderedA, ...interior, effectiveEnd.pt];
    const nextStrokes = prevStrokes.map((s, i) => (i === validStart.strokeIndex ? closedLine : s));
    const flat = flattenStrokes(nextStrokes);
    return { points: flat.points, strokeLengths: flat.strokeLengths, closed: false };
  }

  // Case 3: Extend existing stroke from startSnap
  if (validStart) {
    const interior = newStroke.slice(1);
    if (interior.length === 0) {
      const flat = flattenStrokes(prevStrokes);
      return { points: flat.points, strokeLengths: flat.strokeLengths, closed: prevClosed };
    }
    const stA = prevStrokes[validStart.strokeIndex];
    const orderedA = validStart.end === 'end' ? stA.slice() : stA.slice().reverse();
    const extended = [...orderedA, ...interior];
    const nextStrokes = prevStrokes.map((s, i) => (i === validStart.strokeIndex ? extended : s));
    const flat = flattenStrokes(nextStrokes);
    return { points: flat.points, strokeLengths: flat.strokeLengths, closed: false };
  }

  // Case 4: Merge end of new stroke directly into existing stroke's endpoint
  if (effectiveEnd) {
    const interior = trimNearEndpoint(newStroke, effectiveEnd.pt, 1.2);
    const stB = prevStrokes[effectiveEnd.strokeIndex];
    const orderedB = effectiveEnd.end === 'start' ? stB.slice() : stB.slice().reverse();
    const extended = [...interior, ...orderedB];
    const nextStrokes = prevStrokes.map((s, i) => (i === effectiveEnd.strokeIndex ? extended : s));
    const flat = flattenStrokes(nextStrokes);
    return { points: flat.points, strokeLengths: flat.strokeLengths, closed: false };
  }

  // Case 5: Standalone freehand stroke
  if (newStroke.length === 0) {
    const flat = flattenStrokes(prevStrokes);
    return { points: flat.points, strokeLengths: flat.strokeLengths, closed: prevClosed };
  }
  const flat = flattenStrokes([...prevStrokes, newStroke]);
  return { points: flat.points, strokeLengths: flat.strokeLengths, closed: false };
}


