import * as THREE from 'three';
import { GlbTrackDefinition } from '../data/glbTracks';

export const SPLINE_CACHE_PREFIX_V4 = 'apex_track_spline_v6_realpit_';
export const TARGET_SPLINE_POINTS = 220;

// Official counter-clockwise (CCW) circuits among the 15 real GLB tracks
export const CCW_CIRCUITS = new Set<string>(['imola', 'marina_bay', 'yas_marina']);

const TREE_NAME_PATTERN =
  /(tree|trees|foliage|leaf|leaves|bush|bushes|hedge|pine|pines|branch|palm|forest|shrub)/i;
const ROAD_NAME_PATTERN =
  /(road|asphalt|apsh-shader|asph|track|tarmac|pista|circuit|groove)/i;
const EXCLUDE_ROAD_PATTERN =
  /(grass|terrain|ground|grs|sand|tree|leaf|wall|pit|building|stand|gstand|roof|curb|kerb|fence|water|lake|bridge|oval)/i;

const _tmpBox = new THREE.Box3();
const _tmpSize = new THREE.Vector3();
const _tmpV = new THREE.Vector3();
const _tmpNormal = new THREE.Vector3();
const _nMat = new THREE.Matrix3();

export interface CachedTrackSplineV4 {
  points: [number, number, number][];
  roadMats: string[];
  scale: number;
  direction: 'CW' | 'CCW';
}

export function getMeshMaterialNames(mesh: THREE.Mesh): string[] {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.map((m) => (m && 'name' in m ? String(m.name || '') : ''));
}

/**
 * Computes signed area on the (X, Z) horizontal plane using the shoelace formula.
 * In Three.js top-down coordinates (+X right, +Z down):
 *   signedArea > 0 => Clockwise (CW / orario)
 *   signedArea < 0 => Counter-clockwise (CCW / antiorario)
 */
export function computeSignedAreaXZ(points: [number, number, number][]): number {
  let sum = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    sum += a[0] * b[2] - b[0] * a[2];
  }
  return sum * 0.5;
}

/**
 * Enforces the official real-world racing direction on a closed spline array.
 * - imola, marina_bay, yas_marina => CCW (antiorario)
 * - suzuka => northernmost sector flows left-to-right (northDx > 0)
 * - all other tracks => CW (orario)
 */
export function enforceOfficialDirection(
  trackKey: string,
  points: [number, number, number][]
): { points: [number, number, number][]; direction: 'CW' | 'CCW' } {
  const expectedCCW = CCW_CIRCUITS.has(trackKey);
  const direction: 'CW' | 'CCW' = expectedCCW ? 'CCW' : 'CW';
  if (points.length < 6) return { points, direction };

  let shouldReverse = false;

  if (trackKey === 'suzuka') {
    // Figure-8: check northernmost sector tangent (min Z extreme)
    let minZ = Infinity;
    let northIdx = 0;
    for (let i = 0; i < points.length; i++) {
      if (points[i][2] < minZ) {
        minZ = points[i][2];
        northIdx = i;
      }
    }
    const prev = points[(northIdx - 2 + points.length) % points.length];
    const next = points[(northIdx + 2) % points.length];
    const northDx = next[0] - prev[0];
    if (northDx < 0) shouldReverse = true;
  } else {
    const area = computeSignedAreaXZ(points);
    if (expectedCCW && area > 0) shouldReverse = true;
    if (!expectedCCW && area < 0) shouldReverse = true;
  }

  return {
    points: shouldReverse ? [...points].reverse() : points,
    direction,
  };
}

/**
 * Samples average RGB (0..1) of a material's diffuse texture via a tiny 16x16 offscreen canvas.
 */
export function sampleMaterialAvgRgb(
  mat: THREE.Material | null | undefined
): [number, number, number] {
  const std = mat as THREE.MeshStandardMaterial | null | undefined;
  const col = std?.color;
  const br = col ? col.r : 1;
  const bg = col ? col.g : 1;
  const bb = col ? col.b : 1;

  const img = std?.map?.image as CanvasImageSource | { width?: number; height?: number } | undefined;
  if (img && typeof document !== 'undefined') {
    const w = (img as { width?: number }).width ?? 0;
    const h = (img as { height?: number }).height ?? 0;
    if (w > 0 && h > 0) {
      try {
        const cv = document.createElement('canvas');
        cv.width = 16;
        cv.height = 16;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(img as CanvasImageSource, 0, 0, 16, 16);
          const data = ctx.getImageData(0, 0, 16, 16).data;
          let sr = 0;
          let sg = 0;
          let sb = 0;
          const n = 256;
          for (let i = 0; i < data.length; i += 4) {
            sr += data[i];
            sg += data[i + 1];
            sb += data[i + 2];
          }
          return [(sr / n / 255) * br, (sg / n / 255) * bg, (sb / n / 255) * bb];
        }
      } catch {
        // Ignore cross-origin/tainted bitmap errors
      }
    }
  }
  return [br, bg, bb];
}

export function isDarkAsphaltRgb(rgb: [number, number, number]): boolean {
  const [r, g, b] = rgb;
  const sat = Math.max(r, g, b) - Math.min(r, g, b);
  return r < 0.38 && g < 0.38 && b < 0.38 && g <= r + 0.05 && sat < 0.12;
}

/**
 * Classifies GLB meshes strictly into drivable road asphalt meshes and tree canopy meshes.
 * Hides any unwanted fallback/oval mesh artifacts if named distinctly.
 */
export function collectRoadAndTreeMeshes(
  root: THREE.Object3D,
  def: GlbTrackDefinition,
  verifiedRoadMats: string[] | null
): { roadMeshes: THREE.Mesh[]; treeMeshes: THREE.Mesh[]; isStrictNamedRoad: boolean } {
  const allMeshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      allMeshes.push(m);
    }
  });

  // Collect tree/foliage meshes for dynamic camera occlusion fading (opacity = 0.25)
  const treeMeshes: THREE.Mesh[] = [];
  for (const mesh of allMeshes) {
    const matNames = getMeshMaterialNames(mesh);
    const combined = `${mesh.name} ${matNames.join(' ')}`;
    if (TREE_NAME_PATTERN.test(combined)) {
      treeMeshes.push(mesh);
    }
  }

  // Pass 0: Verified asphalt + racing-groove material list (100% locked onto real road triangles)
  if (verifiedRoadMats && verifiedRoadMats.length > 0) {
    const matSet = new Set(verifiedRoadMats);
    const verifiedMatches = allMeshes.filter((mesh) =>
      getMeshMaterialNames(mesh).some((mn) => matSet.has(mn))
    );
    if (verifiedMatches.length > 0) {
      return { roadMeshes: verifiedMatches, treeMeshes, isStrictNamedRoad: true };
    }
  }

  // Pass 1: Strict road/asphalt keyword filter excluding grass, terrain, trees, walls, pits, stands, curbs
  const strictMatches: THREE.Mesh[] = [];
  for (const mesh of allMeshes) {
    const matNames = getMeshMaterialNames(mesh);
    const combined = `${mesh.name} ${matNames.join(' ')}`;
    if (
      (def.preferredRoadMaterialPattern.test(combined) || ROAD_NAME_PATTERN.test(combined)) &&
      !def.excludedRoadMaterialPattern.test(combined) &&
      !EXCLUDE_ROAD_PATTERN.test(combined)
    ) {
      strictMatches.push(mesh);
    }
  }
  if (strictMatches.length > 0) {
    const filtered = strictMatches.filter((m) => {
      _tmpBox.setFromObject(m);
      _tmpBox.getSize(_tmpSize);
      return Math.max(_tmpSize.x, _tmpSize.z) > 120;
    });
    return {
      roadMeshes: filtered.length > 0 ? filtered : strictMatches,
      treeMeshes,
      isStrictNamedRoad: true,
    };
  }

  // Pass 2: Flat horizontal meshes (normal.y > 0.85) with dark-grey/black non-green texture color
  const colorMatched: THREE.Mesh[] = [];
  const flatCandidates: { mesh: THREE.Mesh; areaScore: number }[] = [];

  for (const mesh of allMeshes) {
    const matNames = getMeshMaterialNames(mesh);
    const combined = `${mesh.name} ${matNames.join(' ')}`;
    if (EXCLUDE_ROAD_PATTERN.test(combined) || TREE_NAME_PATTERN.test(combined)) continue;

    const pos = mesh.geometry?.getAttribute('position');
    if (!pos || pos.count < 80) continue;
    _tmpBox.setFromObject(mesh);
    _tmpBox.getSize(_tmpSize);
    const maxSpan = Math.max(_tmpSize.x, _tmpSize.z);
    if (maxSpan < 300 || maxSpan > 12000) continue;
    if (_tmpSize.y / maxSpan > 0.14) continue;

    const nrm = mesh.geometry.getAttribute('normal');
    let upRatio = 1;
    if (nrm && nrm.count > 0) {
      const step = Math.max(1, Math.floor(nrm.count / 120));
      let upCount = 0;
      let total = 0;
      _nMat.getNormalMatrix(mesh.matrixWorld);
      for (let i = 0; i < nrm.count; i += step) {
        _tmpNormal.fromBufferAttribute(nrm, i).applyMatrix3(_nMat).normalize();
        if (_tmpNormal.y > 0.85) upCount++;
        total++;
      }
      upRatio = total > 0 ? upCount / total : 0;
    }
    if (upRatio < 0.6) continue;

    flatCandidates.push({ mesh, areaScore: pos.count });
    const primaryMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (isDarkAsphaltRgb(sampleMaterialAvgRgb(primaryMat))) {
      colorMatched.push(mesh);
    }
  }

  if (colorMatched.length > 0) {
    return { roadMeshes: colorMatched, treeMeshes, isStrictNamedRoad: true };
  }

  if (flatCandidates.length > 0) {
    flatCandidates.sort((a, b) => b.areaScore - a.areaScore);
    return {
      roadMeshes: flatCandidates.slice(0, 12).map((c) => c.mesh),
      treeMeshes,
      isStrictNamedRoad: false,
    };
  }

  return { roadMeshes: allMeshes, treeMeshes, isStrictNamedRoad: false };
}

interface GridCell {
  key: string;
  gx: number;
  gz: number;
  sumX: number;
  sumY: number;
  sumZ: number;
  count: number;
  x: number;
  y: number;
  z: number;
}

/**
 * Chaikin corner-cutting smoothing on a closed 3D loop (eliminates kinks & jumps).
 */
export function chaikinSmoothClosed(
  pts: [number, number, number][],
  passes = 2
): [number, number, number][] {
  let cur = pts;
  for (let pass = 0; pass < passes; pass++) {
    const out: [number, number, number][] = [];
    const n = cur.length;
    for (let i = 0; i < n; i++) {
      const a = cur[i];
      const b = cur[(i + 1) % n];
      out.push([
        a[0] * 0.75 + b[0] * 0.25,
        a[1] * 0.75 + b[1] * 0.25,
        a[2] * 0.75 + b[2] * 0.25,
      ]);
      out.push([
        a[0] * 0.25 + b[0] * 0.75,
        a[1] * 0.25 + b[1] * 0.75,
        a[2] * 0.25 + b[2] * 0.75,
      ]);
    }
    cur = out;
  }
  return cur;
}

/**
 * Extracts a continuous closed centerline from road mesh vertices using spatial grid centroid binning,
 * largest connected-component filtering, tangent-weighted directional pursuit (safe on hairpins & Suzuka),
 * and 2-pass Chaikin smoothing.
 */
export function extractClosedLoopFromRoadMeshes(
  roadMeshes: THREE.Mesh[],
  roadBox: THREE.Box3
): [number, number, number][] | null {
  roadBox.getSize(_tmpSize);
  const maxSpan = Math.max(_tmpSize.x, _tmpSize.z);
  if (maxSpan < 100) return null;

  const cellSize = Math.max(14, Math.min(44, maxSpan / 68));
  const cells = new Map<string, GridCell>();

  const sorted = [...roadMeshes].sort((a, b) => {
    const ca = a.geometry?.getAttribute('position')?.count ?? 0;
    const cb = b.geometry?.getAttribute('position')?.count ?? 0;
    return cb - ca;
  });
  const primaryCount = sorted[0]?.geometry?.getAttribute('position')?.count ?? 0;
  const sourceMeshes = primaryCount >= 2000 ? [sorted[0]] : sorted;

  for (const mesh of sourceMeshes) {
    const pos = mesh.geometry?.getAttribute('position');
    if (!pos || pos.count === 0) continue;
    const step = Math.max(1, Math.floor(pos.count / 9000));
    const mw = mesh.matrixWorld;

    for (let i = 0; i < pos.count; i += step) {
      _tmpV.fromBufferAttribute(pos, i).applyMatrix4(mw);
      const gx = Math.round(_tmpV.x / cellSize);
      const gz = Math.round(_tmpV.z / cellSize);
      const key = `${gx},${gz}`;
      let c = cells.get(key);
      if (!c) {
        c = { key, gx, gz, sumX: 0, sumY: 0, sumZ: 0, count: 0, x: 0, y: 0, z: 0 };
        cells.set(key, c);
      }
      c.sumX += _tmpV.x;
      c.sumY += _tmpV.y;
      c.sumZ += _tmpV.z;
      c.count++;
    }
  }

  if (cells.size < 25) return null;
  cells.forEach((c) => {
    c.x = c.sumX / c.count;
    c.y = c.sumY / c.count;
    c.z = c.sumZ / c.count;
  });

  // Keep largest connected component
  const visitedComp = new Set<string>();
  let bestComp: GridCell[] = [];
  for (const cell of cells.values()) {
    if (visitedComp.has(cell.key)) continue;
    const queue: GridCell[] = [cell];
    const comp: GridCell[] = [];
    visitedComp.add(cell.key);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      comp.push(curr);
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (dx === 0 && dz === 0) continue;
          const nk = `${curr.gx + dx},${curr.gz + dz}`;
          if (!visitedComp.has(nk) && cells.has(nk)) {
            visitedComp.add(nk);
            queue.push(cells.get(nk)!);
          }
        }
      }
    }
    if (comp.length > bestComp.length) bestComp = comp;
  }

  if (bestComp.length < 24) return null;

  let startIdx = 0;
  for (let i = 1; i < bestComp.length; i++) {
    if (bestComp[i].z < bestComp[startIdx].z) startIdx = i;
  }

  const used = new Uint8Array(bestComp.length);
  const path: GridCell[] = [bestComp[startIdx]];
  used[startIdx] = 1;
  let dirX = 1;
  let dirZ = 0;

  let bestInit = -1;
  let bestInitDist = Infinity;
  for (let i = 0; i < bestComp.length; i++) {
    if (used[i]) continue;
    const d = Math.hypot(bestComp[i].x - path[0].x, bestComp[i].z - path[0].z);
    if (d > cellSize * 0.5 && d < bestInitDist) {
      bestInitDist = d;
      bestInit = i;
    }
  }
  if (bestInit >= 0) {
    const next = bestComp[bestInit];
    const d = Math.hypot(next.x - path[0].x, next.z - path[0].z) || 1;
    dirX = (next.x - path[0].x) / d;
    dirZ = (next.z - path[0].z) / d;
    used[bestInit] = 1;
    path.push(next);
  }

  const maxWalkSteps = Math.min(bestComp.length + 10, 480);
  const maxStepDist = cellSize * 4.2;

  for (let step = 0; step < maxWalkSteps; step++) {
    const curr = path[path.length - 1];
    if (path.length >= Math.max(20, Math.floor(bestComp.length * 0.35))) {
      if (Math.hypot(path[0].x - curr.x, path[0].z - curr.z) < cellSize * 3.0) {
        break;
      }
    }

    let bestIdx = -1;
    let bestScore = Infinity;
    for (let i = 0; i < bestComp.length; i++) {
      if (used[i]) continue;
      const cand = bestComp[i];
      const dx = cand.x - curr.x;
      const dz = cand.z - curr.z;
      const d = Math.hypot(dx, dz);
      if (d < cellSize * 0.35 || d > maxStepDist) continue;
      // Elevation slope gate prevents jumping onto an overpass (e.g. Suzuka figure-8)
      const dy = Math.abs(cand.y - curr.y);
      if (dy > Math.max(4.5, d * 0.38)) continue;
      const dot = (dx * dirX + dz * dirZ) / d;
      const penalty = dot < -0.2 ? 4.2 : Math.pow(1 - dot, 1.25) * 2.2;
      const score = d * (1 + penalty);
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;

    const chosen = bestComp[bestIdx];
    const segDx = chosen.x - curr.x;
    const segDz = chosen.z - curr.z;
    const segLen = Math.hypot(segDx, segDz) || 1;
    dirX = dirX * 0.45 + (segDx / segLen) * 0.55;
    dirZ = dirZ * 0.45 + (segDz / segLen) * 0.55;
    const dn = Math.hypot(dirX, dirZ) || 1;
    dirX /= dn;
    dirZ /= dn;
    used[bestIdx] = 1;
    path.push(chosen);
  }

  if (path.length < 18) return null;
  const closureGap = Math.hypot(
    path[0].x - path[path.length - 1].x,
    path[0].z - path[path.length - 1].z
  );
  if (closureGap > maxSpan * 0.28) return null;

  let totalLen = 0;
  for (let i = 0; i < path.length; i++) {
    const a = path[i];
    const b = path[(i + 1) % path.length];
    totalLen += Math.hypot(b.x - a.x, b.z - a.z);
  }
  if (totalLen < maxSpan * 1.65) return null;

  return chaikinSmoothClosed(
    path.map((c) => [c.x, c.y, c.z]),
    2
  );
}

/**
 * Resamples a closed 3D loop evenly to TARGET_SPLINE_POINTS (220) points.
 */
export function resampleClosedLoop(
  points: [number, number, number][],
  count = TARGET_SPLINE_POINTS
): [number, number, number][] {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    true,
    'catmullrom',
    0.5
  );
  const out: [number, number, number][] = [];
  for (let i = 0; i < count; i++) {
    const pt = curve.getPointAt(i / count);
    out.push([pt.x, pt.y, pt.z]);
  }
  return out;
}

export function readCachedSplineV4(trackKey: string): CachedTrackSplineV4 | null {
  try {
    const raw = localStorage.getItem(`${SPLINE_CACHE_PREFIX_V4}${trackKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedTrackSplineV4>;
    if (
      Array.isArray(parsed.points) &&
      parsed.points.length === TARGET_SPLINE_POINTS &&
      Array.isArray(parsed.roadMats) &&
      typeof parsed.scale === 'number' &&
      (parsed.direction === 'CW' || parsed.direction === 'CCW')
    ) {
      return parsed as CachedTrackSplineV4;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function writeCachedSplineV4(trackKey: string, payload: CachedTrackSplineV4): void {
  try {
    localStorage.setItem(`${SPLINE_CACHE_PREFIX_V4}${trackKey}`, JSON.stringify(payload));
  } catch {
    // Ignore QuotaExceededError on low-storage devices
  }
}
