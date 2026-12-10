import type { GeometryData, Position } from "./wkbParser";

type DxfShape =
  | { type: "Point"; vertices: [Position] }
  | { type: "Polyline"; vertices: Position[]; closed: boolean };

function getGeometricInfo(
  vertices: Position[],
  isPolygon: boolean
): { centroid: Position; bboxHeight: number; bboxWidth: number } {
  if (vertices.length === 0) {
    throw new Error("Cannot calculate DXF data for an empty geometry");
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of vertices) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const bboxWidth = maxX - minX;
  const bboxHeight = maxY - minY;
  const bboxCenter: Position = [(minX + maxX) / 2, (minY + maxY) / 2];

  if (!isPolygon || vertices.length < 3) {
    return { centroid: bboxCenter, bboxHeight, bboxWidth };
  }

  let twiceArea = 0;
  let centroidX = 0;
  let centroidY = 0;
  for (let i = 0; i < vertices.length; i++) {
    const current = vertices[i];
    const next = vertices[(i + 1) % vertices.length];
    const cross = current[0] * next[1] - next[0] * current[1];
    twiceArea += cross;
    centroidX += (current[0] + next[0]) * cross;
    centroidY += (current[1] + next[1]) * cross;
  }

  if (Math.abs(twiceArea) < 1e-9) {
    return { centroid: bboxCenter, bboxHeight, bboxWidth };
  }
  return {
    centroid: [centroidX / (3 * twiceArea), centroidY / (3 * twiceArea)],
    bboxHeight,
    bboxWidth,
  };
}

function pointInPolygon(point: Position, vertices: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const [xi, yi] = vertices[i];
    const [xj, yj] = vertices[j];
    const intersects =
      yi > point[1] !== yj > point[1] &&
      point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function findLabelPosition(vertices: Position[], isPolygon: boolean): Position {
  if (!isPolygon || vertices.length < 3) {
    return getGeometricInfo(vertices, false).centroid;
  }

  let longestEdgeIndex = 0;
  let longestEdgeLength = 0;
  for (let i = 0; i < vertices.length; i++) {
    const current = vertices[i];
    const next = vertices[(i + 1) % vertices.length];
    const length = Math.hypot(next[0] - current[0], next[1] - current[1]);
    if (length > longestEdgeLength) {
      longestEdgeIndex = i;
      longestEdgeLength = length;
    }
  }

  const start = vertices[longestEdgeIndex];
  const end = vertices[(longestEdgeIndex + 1) % vertices.length];
  if (longestEdgeLength === 0) {
    return getGeometricInfo(vertices, true).centroid;
  }
  const midpoint: Position = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
  const normal: Position = [
    -(end[1] - start[1]) / longestEdgeLength,
    (end[0] - start[0]) / longestEdgeLength,
  ];
  const { bboxHeight, bboxWidth } = getGeometricInfo(vertices, true);
  const offset = Math.max(0.75, Math.min(bboxHeight, bboxWidth) / 25) * 1.5;

  for (const direction of [1, -1]) {
    const candidate: Position = [
      midpoint[0] + normal[0] * offset * direction,
      midpoint[1] + normal[1] * offset * direction,
    ];
    if (pointInPolygon(candidate, vertices)) return candidate;
  }
  return getGeometricInfo(vertices, true).centroid;
}

function getShapes(geometry: GeometryData): DxfShape[] {
  switch (geometry.type) {
    case "Point":
      return [{ type: "Point", vertices: [geometry.coordinates] }];
    case "MultiPoint":
      return geometry.coordinates.map((point) => ({
        type: "Point",
        vertices: [point],
      }));
    case "LineString":
      return [{ type: "Polyline", vertices: geometry.coordinates, closed: false }];
    case "MultiLineString":
      return geometry.coordinates.map((vertices) => ({
        type: "Polyline",
        vertices,
        closed: false,
      }));
    case "Polygon":
      return geometry.coordinates.map((vertices) => ({
        type: "Polyline",
        vertices,
        closed: true,
      }));
    case "MultiPolygon":
      return geometry.coordinates.flatMap((polygon) =>
        polygon.map((vertices) => ({
          type: "Polyline" as const,
          vertices,
          closed: true,
        }))
      );
  }
}

function getLabelGeometry(geometry: GeometryData): {
  vertices: Position[];
  isPolygon: boolean;
} {
  switch (geometry.type) {
    case "Point":
      return { vertices: [geometry.coordinates], isPolygon: false };
    case "MultiPoint":
      return { vertices: geometry.coordinates, isPolygon: false };
    case "LineString":
      return { vertices: geometry.coordinates, isPolygon: false };
    case "MultiLineString":
      return { vertices: geometry.coordinates[0] ?? [], isPolygon: false };
    case "Polygon":
      return { vertices: geometry.coordinates[0] ?? [], isPolygon: true };
    case "MultiPolygon":
      return {
        vertices: geometry.coordinates[0]?.[0] ?? [],
        isPolygon: true,
      };
  }
}

function validateShapes(shapes: DxfShape[], plotId: string): void {
  if (shapes.length === 0) {
    throw new Error(`Parcel ${plotId} contains no geometry that DXF can export`);
  }
  for (const shape of shapes) {
    const minimumVertices = shape.type === "Point" ? 1 : shape.closed ? 3 : 2;
    if (shape.vertices.length < minimumVertices) {
      throw new Error(`Parcel ${plotId} contains an incomplete geometry`);
    }
    if (
      shape.vertices.some(
        ([x, y]) => !Number.isFinite(x) || !Number.isFinite(y)
      )
    ) {
      throw new Error(`Parcel ${plotId} contains invalid coordinates`);
    }
  }
}

function formatNumber(value: number): string {
  return value.toFixed(4);
}

function appendPolyline(
  vertices: Position[],
  closed: boolean,
  output: string[]
): void {
  output.push(
    `0\nPOLYLINE\n8\n0\n66\n1\n70\n${closed ? 1 : 0}\n`
  );
  for (const [x, y] of vertices) {
    output.push(`0\nVERTEX\n8\n0\n10\n${formatNumber(x)}\n20\n${formatNumber(y)}\n`);
  }
  output.push("0\nSEQEND\n");
}

export function createMultiPlotDXFFile(
  plots: { geometry: GeometryData; plotId: string }[]
): Blob {
  if (plots.length === 0) {
    throw new Error("At least one parcel is required to create a DXF file");
  }

  const plotShapes = plots.map(({ geometry, plotId }) => {
    const shapes = getShapes(geometry);
    validateShapes(shapes, plotId);
    return { geometry, plotId, shapes };
  });
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const { shapes } of plotShapes) {
    for (const shape of shapes) {
      for (const [x, y] of shape.vertices) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }
  const viewCenterX = (minX + maxX) / 2;
  const viewCenterY = (minY + maxY) / 2;
  const aspectRatio = 1.5;
  const viewHeight = Math.max(
    10,
    Math.max(maxY - minY, (maxX - minX) / aspectRatio) * 1.2
  );

  const dxfContent: string[] = [
    "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n6\n0\nENDSEC\n",
    `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nVPORT\n70\n1\n0\nVPORT\n2\n*ACTIVE\n70\n0\n10\n0.0\n20\n0.0\n11\n${formatNumber(viewHeight * aspectRatio)}\n21\n${formatNumber(viewHeight)}\n12\n${formatNumber(viewCenterX)}\n22\n${formatNumber(viewCenterY)}\n40\n${formatNumber(viewHeight)}\n41\n${aspectRatio}\n71\n0\n72\n100\n0\nENDTAB\n`,
    "0\nTABLE\n2\nLTYPE\n70\n1\n0\nLTYPE\n2\nCONTINUOUS\n70\n64\n3\nSolid line\n72\n65\n73\n0\n40\n0.0\n0\nENDTAB\n",
    "0\nTABLE\n2\nLAYER\n70\n1\n0\nLAYER\n2\n0\n70\n64\n62\n7\n6\nCONTINUOUS\n0\nENDTAB\n",
    "0\nTABLE\n2\nSTYLE\n70\n1\n0\nSTYLE\n2\nSTANDARD\n70\n0\n40\n0.0\n41\n1.0\n50\n0.0\n71\n0\n42\n1.0\n3\ntxt\n4\n\n0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n",
  ];

  for (const { geometry, plotId, shapes } of plotShapes) {
    for (const shape of shapes) {
      if (shape.type === "Point") {
        const [x, y] = shape.vertices[0];
        dxfContent.push(
          `0\nPOINT\n8\n0\n10\n${formatNumber(x)}\n20\n${formatNumber(y)}\n`
        );
      } else {
        appendPolyline(shape.vertices, shape.closed, dxfContent);
      }
    }

    const { vertices, isPolygon } = getLabelGeometry(geometry);
    if (vertices.length > 0) {
      const { bboxHeight, bboxWidth } = getGeometricInfo(vertices, isPolygon);
      const textHeight = Math.max(1, Math.min(bboxHeight, bboxWidth) / 25);
      const [x, y] = findLabelPosition(vertices, isPolygon);
      const label = plotId.split(".").pop()?.replace(/[^a-z\d/-]/gi, "") ?? "";
      if (label) {
        dxfContent.push(
          `0\nTEXT\n8\n0\n10\n${formatNumber(x)}\n20\n${formatNumber(y)}\n40\n${formatNumber(textHeight)}\n1\n${label}\n72\n4\n73\n2\n`
        );
      }
    }
  }

  dxfContent.push("0\nENDSEC\n0\nEOF\n");
  return new Blob(dxfContent, { type: "application/dxf" });
}

export function createDXFFile(geometry: GeometryData, plotId: string): Blob {
  return createMultiPlotDXFFile([{ geometry, plotId }]);
}
