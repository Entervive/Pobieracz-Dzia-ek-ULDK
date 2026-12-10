import { describe, expect, it } from "vitest";
import {
  findNearbyParcelIds,
  getBoundarySamplePoints,
  mapWithConcurrency,
  MAX_NEIGHBOR_PROBES,
} from "../src/utils/nearbyParcels";
import type { GeometryData, Position } from "../src/utils/wkbParser";

const counterClockwise: Position[] = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
];

function polygon(coordinates: Position[]): GeometryData {
  return { type: "Polygon", coordinates: [coordinates] };
}

describe("nearby parcel utilities", () => {
  it("samples outside the polygon regardless of ring orientation", () => {
    const clockwise = [...counterClockwise].reverse();
    const ccwPoint = getBoundarySamplePoints(polygon(counterClockwise))[0];
    const cwPoint = getBoundarySamplePoints(polygon(clockwise))[0];

    expect(ccwPoint[1]).toBeLessThan(0);
    expect(cwPoint[1]).toBeGreaterThan(10);
  });

  it("caps boundary probes and deduplicates results that match the primary parcel", async () => {
    const manyVertices = Array.from({ length: 60 }, (_, index) => {
      const angle = (index / 60) * Math.PI * 2;
      return [Math.cos(angle) * 10, Math.sin(angle) * 10] as Position;
    });
    const result = await findNearbyParcelIds(
      polygon(manyVertices),
      "primary",
      async () => "primary"
    );

    expect(result.probeCount).toBe(MAX_NEIGHBOR_PROBES);
    expect(result.parcelIds).toEqual([]);
  });

  it("never exceeds the requested mapper concurrency", async () => {
    let active = 0;
    let maximumActive = 0;
    const result = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (value) => {
      active++;
      maximumActive = Math.max(maximumActive, active);
      await Promise.resolve();
      active--;
      return value * 2;
    });

    expect(result).toEqual([2, 4, 6, 8, 10]);
    expect(maximumActive).toBe(2);
  });
});
