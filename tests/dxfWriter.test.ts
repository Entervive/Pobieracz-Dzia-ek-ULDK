import { describe, expect, it } from "vitest";
import { createMultiPlotDXFFile } from "../src/utils/dxfWriter";
import type { GeometryData } from "../src/utils/wkbParser";

const square = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
] as [number, number][];

describe("createMultiPlotDXFFile", () => {
  it("exports polygon interior rings instead of silently dropping holes", async () => {
    const geometry: GeometryData = {
      type: "Polygon",
      coordinates: [
        square,
        [
          [2, 2],
          [4, 2],
          [4, 4],
          [2, 4],
        ],
      ],
    };
    const content = await createMultiPlotDXFFile([
      { geometry, plotId: "141201_1.0001.6509" },
    ]).text();

    expect(content.match(/\nPOLYLINE\n/g)).toHaveLength(2);
    expect(content).toContain("\n1\n6509\n");
  });

  it("exports every polygon in a multipolygon", async () => {
    const geometry: GeometryData = {
      type: "MultiPolygon",
      coordinates: [
        [square],
        [
          [
            [20, 20],
            [30, 20],
            [30, 30],
            [20, 30],
          ],
        ],
      ],
    };
    const content = await createMultiPlotDXFFile([
      { geometry, plotId: "141201_1.0001.6509" },
    ]).text();

    expect(content.match(/\nPOLYLINE\n/g)).toHaveLength(2);
  });

  it("rejects empty or invalid geometries", () => {
    expect(() => createMultiPlotDXFFile([])).toThrow("At least one parcel");
    expect(() =>
      createMultiPlotDXFFile([
        {
          geometry: { type: "LineString", coordinates: [[0, 0]] },
          plotId: "parcel",
        },
      ])
    ).toThrow("incomplete geometry");
  });
});
