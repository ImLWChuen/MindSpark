import type { StrokePoint, WhiteboardShapeKind, WhiteboardStroke } from './whiteboardTypes.js';

export interface RecognizedShapeResult {
  shapeKind: WhiteboardShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  confidence: number;
}

function distance(a: [number, number], b: [number, number]): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function perpendicularDistance(
  pt: [number, number],
  lineStart: [number, number],
  lineEnd: [number, number],
): number {
  const dx = lineEnd[0] - lineStart[0];
  const dy = lineEnd[1] - lineStart[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return distance(pt, lineStart);
  const t = Math.max(
    0,
    Math.min(1, ((pt[0] - lineStart[0]) * dx + (pt[1] - lineStart[1]) * dy) / lenSq),
  );
  const projX = lineStart[0] + t * dx;
  const projY = lineStart[1] + t * dy;
  return Math.hypot(pt[0] - projX, pt[1] - projY);
}

/** Ramer-Douglas-Peucker polyline simplification */
function simplifyPolygon(
  points: Array<[number, number]>,
  epsilon: number,
): Array<[number, number]> {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let maxIndex = 0;
  const end = points.length - 1;
  for (let i = 1; i < end; i += 1) {
    const d = perpendicularDistance(points[i], points[0], points[end]);
    if (d > maxDist) {
      maxDist = d;
      maxIndex = i;
    }
  }
  if (maxDist > epsilon) {
    const left = simplifyPolygon(points.slice(0, maxIndex + 1), epsilon);
    const right = simplifyPolygon(points.slice(maxIndex), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [points[0], points[end]];
}

function computeBoundingBox(points: Array<[number, number]>) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function angleBetweenDegrees(
  pPrev: [number, number],
  pCurr: [number, number],
  pNext: [number, number],
): number {
  const v1x = pPrev[0] - pCurr[0];
  const v1y = pPrev[1] - pCurr[1];
  const v2x = pNext[0] - pCurr[0];
  const v2y = pNext[1] - pCurr[1];
  const mag1 = Math.hypot(v1x, v1y);
  const mag2 = Math.hypot(v2x, v2y);
  if (mag1 < 1e-4 || mag2 < 1e-4) return 180;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (mag1 * mag2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function deduplicateClosedVertices(
  vertices: Array<[number, number]>,
  minGap: number,
): Array<[number, number]> {
  if (vertices.length < 2) return vertices;
  const cleaned: Array<[number, number]> = [];
  for (const pt of vertices) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || distance(prev, pt) >= minGap) {
      cleaned.push(pt);
    }
  }
  if (cleaned.length > 2 && distance(cleaned[0], cleaned[cleaned.length - 1]) < minGap * 1.4) {
    cleaned.pop();
  }
  return cleaned;
}

function detectArrowFromOpenStroke(
  pts: Array<[number, number]>,
  bbox: { minX: number; minY: number; width: number; height: number },
  totalLength: number,
): RecognizedShapeResult | null {
  const diag = Math.hypot(bbox.width, bbox.height);
  if (diag < 36 || pts.length < 6) return null;

  // An arrow drawn in one stroke typically has a straight main shaft (~65-88% of length)
  // followed by a sharp turn back into one or two short head barbs near the tip.
  const n = pts.length;
  const splitIdx = Math.floor(n * 0.65);
  const start = pts[0];
  const tipCandidate = pts[splitIdx];
  // Find furthest point from start along second half as arrow tip
  let tipIdx = splitIdx;
  let maxFromStart = 0;
  for (let i = Math.floor(n * 0.45); i < n; i += 1) {
    const d = distance(start, pts[i]);
    if (d > maxFromStart) {
      maxFromStart = d;
      tipIdx = i;
    }
  }
  const tip = pts[tipIdx];
  if (tipIdx >= n - 2 || tipIdx < 3) return null;
  const tailLen = totalLength - distance(start, tip);
  if (maxFromStart < 34 || tailLen < 12 || tailLen > maxFromStart * 0.75) {
    return null;
  }

  // Verify shaft before tip is reasonably straight
  let maxShaftDev = 0;
  for (let i = 1; i < tipIdx; i += 1) {
    const d = perpendicularDistance(pts[i], start, tip);
    if (d > maxShaftDev) maxShaftDev = d;
  }
  if (maxShaftDev > Math.max(10, maxFromStart * 0.14)) return null;

  // Verify barb points move back toward start and stay relatively short
  const barbEnd = pts[n - 1];
  const barbLen = distance(tip, barbEnd);
  if (barbLen < 8 || barbLen > maxFromStart * 0.55) return null;
  if (distance(start, barbEnd) >= maxFromStart * 0.92) return null;
  void tipCandidate;

  const angleRad = Math.atan2(tip[1] - start[1], tip[0] - start[0]);
  const centerX = (start[0] + tip[0]) / 2;
  const centerY = (start[1] + tip[1]) / 2;
  const len = maxFromStart;
  const halfH = Math.max(18, len * 0.18);

  return {
    shapeKind: 'arrow',
    x: centerX - len / 2,
    y: centerY - halfH,
    width: len,
    height: halfH * 2,
    rotation: angleRad,
    confidence: 0.84,
  };
}

/**
 * Pure geometric Ink-to-Shape classifier (zero external AI calls).
 * Guards carefully against accidental handwriting conversion by requiring
 * minimum size, clean closure or straightness, and bounded vertex complexity.
 */
export function recognizeInkShape(stroke: WhiteboardStroke): RecognizedShapeResult | null {
  if (stroke.tool !== 'pen' && stroke.tool !== 'highlighter') return null;
  const rawPts: Array<[number, number]> = stroke.points.map((p: StrokePoint) => [p[0], p[1]]);
  if (rawPts.length < 4) return null;

  const bbox = computeBoundingBox(rawPts);
  const diag = Math.hypot(bbox.width, bbox.height);
  if (diag < 32) {
    // Reject tiny dots/handwriting diacritics/short letters
    return null;
  }

  let totalLength = 0;
  for (let i = 1; i < rawPts.length; i += 1) {
    totalLength += distance(rawPts[i - 1], rawPts[i]);
  }
  if (totalLength < 28) return null;

  const start = rawPts[0];
  const end = rawPts[rawPts.length - 1];
  const endpointDist = distance(start, end);

  // 1. Line detection (high straightness + endpoints far apart)
  if (endpointDist > 30 && endpointDist / totalLength >= 0.9) {
    let maxDev = 0;
    for (let i = 1; i < rawPts.length - 1; i += 1) {
      const dev = perpendicularDistance(rawPts[i], start, end);
      if (dev > maxDev) maxDev = dev;
    }
    if (maxDev <= Math.max(9, endpointDist * 0.08)) {
      const angleRad = Math.atan2(end[1] - start[1], end[0] - start[0]);
      const centerX = (start[0] + end[0]) / 2;
      const centerY = (start[1] + end[1]) / 2;
      const boxH = Math.max(24, stroke.size * 3);
      return {
        shapeKind: 'line',
        x: centerX - endpointDist / 2,
        y: centerY - boxH / 2,
        width: endpointDist,
        height: boxH,
        rotation: angleRad,
        confidence: 0.93,
      };
    }
  }

  // 2. Arrow detection for single-stroke drawn arrows
  const arrowMatch = detectArrowFromOpenStroke(rawPts, bbox, totalLength);
  if (arrowMatch) {
    return arrowMatch;
  }

  // 3. Closed polygon / ellipse recognition — reject open handwriting loops
  const closureThreshold = Math.max(28, diag * 0.34);
  if (endpointDist > closureThreshold || Math.min(bbox.width, bbox.height) < 22) {
    return null;
  }

  // Resample / close polygon and check radial + polygonal properties
  const cx = bbox.minX + bbox.width / 2;
  const cy = bbox.minY + bbox.height / 2;
  const rx = Math.max(1, bbox.width / 2);
  const ry = Math.max(1, bbox.height / 2);

  // Normalized elliptical radial residuals across all points
  const normRadii = rawPts.map(([x, y]) => Math.hypot((x - cx) / rx, (y - cy) / ry));
  const meanR = normRadii.reduce((a, b) => a + b, 0) / normRadii.length;
  const varianceR =
    normRadii.reduce((sum, r) => sum + (r - meanR) * (r - meanR), 0) / normRadii.length;
  const stdR = Math.sqrt(varianceR);

  // Simplify with adaptive RDP epsilon to count distinct geometric corners accurately
  const epsilon = Math.max(5, diag * 0.04);
  const simplifiedRaw = simplifyPolygon([...rawPts, rawPts[0]], epsilon);
  const deduped = deduplicateClosedVertices(simplifiedRaw, Math.max(10, diag * 0.08));
  const vertices =
    deduped.length > 3
      ? deduped.filter((v, i) => {
          const ang = angleBetweenDegrees(
            deduped[(i - 1 + deduped.length) % deduped.length],
            v,
            deduped[(i + 1) % deduped.length],
          );
          return ang < 160;
        })
      : deduped;

  // If ellipse fit is very tight and stroke isn't a sharp 3–6 corner polygon, prefer circle/oval
  const aspectRatio = bbox.width / Math.max(1, bbox.height);
  const isNearSquareAspect = aspectRatio >= 0.78 && aspectRatio <= 1.28;

  if (stdR < 0.12 && vertices.length >= 7) {
    return {
      shapeKind: isNearSquareAspect ? 'circle' : 'oval',
      x: bbox.minX,
      y: bbox.minY,
      width: isNearSquareAspect ? Math.max(bbox.width, bbox.height) : bbox.width,
      height: isNearSquareAspect ? Math.max(bbox.width, bbox.height) : bbox.height,
      rotation: 0,
      confidence: Math.max(0.75, 0.96 - stdR),
    };
  }

  // Guard against handwriting loops/scribbles with too many erratic vertices
  if (vertices.length < 3 || vertices.length > 7) {
    if (stdR < 0.18) {
      return {
        shapeKind: isNearSquareAspect ? 'circle' : 'oval',
        x: bbox.minX,
        y: bbox.minY,
        width: isNearSquareAspect ? Math.max(bbox.width, bbox.height) : bbox.width,
        height: isNearSquareAspect ? Math.max(bbox.width, bbox.height) : bbox.height,
        rotation: 0,
        confidence: 0.78,
      };
    }
    return null;
  }

  // Measure corner angles
  const cornerAngles = vertices.map((v, i) =>
    angleBetweenDegrees(
      vertices[(i - 1 + vertices.length) % vertices.length],
      v,
      vertices[(i + 1) % vertices.length],
    ),
  );

  if (vertices.length === 3) {
    return {
      shapeKind: 'triangle',
      x: bbox.minX,
      y: bbox.minY,
      width: bbox.width,
      height: bbox.height,
      rotation: 0,
      confidence: 0.87,
    };
  }

  if (vertices.length === 4) {
    // Distinguish axis-aligned rectangle/square vs slanted parallelogram
    const avgDevFrom90 =
      cornerAngles.reduce((sum, deg) => sum + Math.abs(90 - deg), 0) / cornerAngles.length;
    if (avgDevFrom90 <= 20) {
      if (isNearSquareAspect) {
        const side = Math.round((bbox.width + bbox.height) / 2);
        return {
          shapeKind: 'square',
          x: cx - side / 2,
          y: cy - side / 2,
          width: side,
          height: side,
          rotation: 0,
          confidence: 0.89,
        };
      }
      return {
        shapeKind: 'rectangle',
        x: bbox.minX,
        y: bbox.minY,
        width: bbox.width,
        height: bbox.height,
        rotation: 0,
        confidence: 0.89,
      };
    }
    // Check opposite edge parallelism for parallelogram
    const e0: [number, number] = [vertices[1][0] - vertices[0][0], vertices[1][1] - vertices[0][1]];
    const e2: [number, number] = [vertices[2][0] - vertices[3][0], vertices[2][1] - vertices[3][1]];
    const m0 = Math.hypot(e0[0], e0[1]) || 1;
    const m2 = Math.hypot(e2[0], e2[1]) || 1;
    const dotParallel = Math.abs((e0[0] * e2[0] + e0[1] * e2[1]) / (m0 * m2));
    if (dotParallel >= 0.86) {
      return {
        shapeKind: 'parallelogram',
        x: bbox.minX,
        y: bbox.minY,
        width: bbox.width,
        height: bbox.height,
        rotation: 0,
        confidence: 0.8,
      };
    }
    return {
      shapeKind: isNearSquareAspect ? 'square' : 'rectangle',
      x: bbox.minX,
      y: bbox.minY,
      width: bbox.width,
      height: bbox.height,
      rotation: 0,
      confidence: 0.78,
    };
  }

  if (vertices.length === 5) {
    return {
      shapeKind: 'pentagon',
      x: bbox.minX,
      y: bbox.minY,
      width: bbox.width,
      height: bbox.height,
      rotation: 0,
      confidence: 0.82,
    };
  }

  if (vertices.length === 6) {
    return {
      shapeKind: 'hexagon',
      x: bbox.minX,
      y: bbox.minY,
      width: bbox.width,
      height: bbox.height,
      rotation: 0,
      confidence: 0.82,
    };
  }

  return null;
}
