import type { GeometryData, Position } from "./wkbParser";

export const MAX_NEIGHBOR_PROBES = 20;
export const MAX_CONCURRENT_REQUESTS = 3;
const SAMPLE_OFFSET_METERS = 1;

function getOuterRings(geometry: GeometryData): Position[][] {
  if (geometry.type === "Polygon") {
    return geometry.coordinates.slice(0, 1);
  }
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.flatMap((polygon) => polygon.slice(0, 1));
  }
  throw new Error("Adjacent parcel lookup requires a polygon geometry");
}

function signedArea(ring: Position[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const current = ring[i];
    const next = ring[(i + 1) % ring.length];
    area += current[0] * next[1] - next[0] * current[1];
  }
  return area / 2;
}

export function getBoundarySamplePoints(geometry: GeometryData): Position[] {
  const segments: Array<{ start: Position; end: Position; area: number }> = [];
  for (const ring of getOuterRings(geometry)) {
    if (ring.length < 3) {
      continue;
    }
    const area = signedArea(ring);
    if (Math.abs(area) < Number.EPSILON) {
      continue;
    }
    for (let i = 0; i < ring.length; i++) {
      const start = ring[i];
      const end = ring[(i + 1) % ring.length];
      if (start[0] !== end[0] || start[1] !== end[1]) {
        segments.push({ start, end, area });
      }
    }
  }

  if (segments.length === 0) {
    throw new Error("The parcel has no usable polygon boundary");
  }

  const sampleCount = Math.min(segments.length, MAX_NEIGHBOR_PROBES);
  const samples: Position[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const segment = segments[Math.floor((i * segments.length) / sampleCount)];
    const dx = segment.end[0] - segment.start[0];
    const dy = segment.end[1] - segment.start[1];
    const length = Math.hypot(dx, dy);
    const orientation = Math.sign(segment.area);
    const outwardX = orientation > 0 ? dy / length : -dy / length;
    const outwardY = orientation > 0 ? -dx / length : dx / length;
    samples.push([
      (segment.start[0] + segment.end[0]) / 2 +
        outwardX * SAMPLE_OFFSET_METERS,
      (segment.start[1] + segment.end[1]) / 2 +
        outwardY * SAMPLE_OFFSET_METERS,
    ]);
  }
  return samples;
}

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new Error("Concurrency must be a positive integer");
  }

  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(concurrency, items.length);

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const index = nextIndex++;
        results[index] = await mapper(items[index], index);
      }
    })
  );
  return results;
}

export async function findNearbyParcelIds(
  geometry: GeometryData,
  primaryParcelId: string,
  lookup: (point: Position) => Promise<string | null>
): Promise<{ parcelIds: string[]; errors: string[]; probeCount: number }> {
  const samplePoints = getBoundarySamplePoints(geometry);
  const outcomes = await mapWithConcurrency(
    samplePoints,
    MAX_CONCURRENT_REQUESTS,
    async (point) => {
      try {
        return { parcelId: await lookup(point), error: null };
      } catch (error) {
        return {
          parcelId: null,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }
  );

  const parcelIds = [
    ...new Set(
      outcomes
        .map((outcome) => outcome.parcelId)
        .filter((id): id is string => id !== null && id !== primaryParcelId)
    ),
  ];
  const errors = outcomes.flatMap((outcome) =>
    outcome.error ? [outcome.error] : []
  );
  return { parcelIds, errors, probeCount: samplePoints.length };
}

