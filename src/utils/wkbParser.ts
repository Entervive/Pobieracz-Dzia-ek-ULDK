export type Position = [number, number];

export type GeometryData =
  | { type: "Point"; coordinates: Position; srid?: number }
  | { type: "LineString"; coordinates: Position[]; srid?: number }
  | { type: "Polygon"; coordinates: Position[][]; srid?: number }
  | { type: "MultiPoint"; coordinates: Position[]; srid?: number }
  | { type: "MultiLineString"; coordinates: Position[][]; srid?: number }
  | { type: "MultiPolygon"; coordinates: Position[][][]; srid?: number };

type GeometryWithoutSrid<T = GeometryData> = T extends GeometryData
  ? Omit<T, "srid">
  : never;

export class WKBParser {
  private readonly buffer: ArrayBuffer;
  private readonly view: DataView;
  private offset = 0;
  private littleEndian = true;
  private srid?: number;

  constructor(data: ArrayBuffer | string) {
    this.buffer =
      typeof data === "string" ? this.hexStringToArrayBuffer(data) : data;
    this.view = new DataView(this.buffer);
  }

  private hexStringToArrayBuffer(hex: string): ArrayBuffer {
    const normalized = hex.replace(/\s/g, "");
    if (normalized.length === 0 || normalized.length % 2 !== 0) {
      throw new Error("WKB must contain a non-empty, even number of hex digits");
    }
    if (!/^[\da-f]+$/i.test(normalized)) {
      throw new Error("WKB contains a character that is not a hex digit");
    }

    const bytes = new Uint8Array(normalized.length / 2);
    for (let i = 0; i < normalized.length; i += 2) {
      bytes[i / 2] = Number.parseInt(normalized.slice(i, i + 2), 16);
    }
    return bytes.buffer;
  }

  private checkOffset(byteLength: number): void {
    if (this.offset + byteLength > this.buffer.byteLength) {
      throw new Error(
        `Truncated WKB at byte ${this.offset}; expected ${byteLength} more bytes`
      );
    }
  }

  private parseEndianness(): void {
    this.checkOffset(1);
    const endian = this.view.getUint8(this.offset++);
    if (endian !== 0 && endian !== 1) {
      throw new Error(`Invalid WKB byte-order marker: ${endian}`);
    }
    this.littleEndian = endian === 1;
  }

  private readUInt32(): number {
    this.checkOffset(4);
    const value = this.view.getUint32(this.offset, this.littleEndian);
    this.offset += 4;
    return value;
  }

  private readFloat64(): number {
    this.checkOffset(8);
    const value = this.view.getFloat64(this.offset, this.littleEndian);
    this.offset += 8;
    if (!Number.isFinite(value)) {
      throw new Error("WKB coordinates must be finite 2D values");
    }
    return value;
  }

  private readPoint(): Position {
    return [this.readFloat64(), this.readFloat64()];
  }

  private readLineString(): Position[] {
    const numPoints = this.readUInt32();
    if (numPoints > Math.floor((this.buffer.byteLength - this.offset) / 16)) {
      throw new Error("WKB LineString declares more points than its data contains");
    }

    const points: Position[] = [];
    for (let i = 0; i < numPoints; i++) {
      points.push(this.readPoint());
    }
    return points;
  }

  private readPolygon(): Position[][] {
    const numRings = this.readUInt32();
    if (numRings > Math.floor((this.buffer.byteLength - this.offset) / 4)) {
      throw new Error("WKB Polygon declares more rings than its data contains");
    }

    const rings: Position[][] = [];
    for (let i = 0; i < numRings; i++) {
      rings.push(this.readLineString());
    }
    return rings;
  }

  private readGeometry(): GeometryWithoutSrid {
    this.parseEndianness();
    const encodedType = this.readUInt32();
    const hasZ = (encodedType & 0x80000000) !== 0;
    const hasM = (encodedType & 0x40000000) !== 0;
    const hasSrid = (encodedType & 0x20000000) !== 0;

    let baseType = encodedType & 0x0000ffff;
    if (baseType >= 1000 && baseType < 4000) {
      const dimension = Math.floor(baseType / 1000);
      baseType %= 1000;
      if (dimension !== 0) {
        throw new Error("Only 2D WKB geometries are supported");
      }
    }
    if (hasZ || hasM) {
      throw new Error("Only 2D WKB geometries are supported");
    }
    if (hasSrid) {
      const srid = this.readUInt32();
      if (this.srid === undefined) {
        this.srid = srid;
      }
    }

    switch (baseType) {
      case 1:
        return { type: "Point", coordinates: this.readPoint() };
      case 2:
        return { type: "LineString", coordinates: this.readLineString() };
      case 3:
        return { type: "Polygon", coordinates: this.readPolygon() };
      case 4: {
        const count = this.readUInt32();
        if (count > Math.floor((this.buffer.byteLength - this.offset) / 5)) {
          throw new Error("WKB MultiPoint declares more geometries than its data contains");
        }
        const coordinates: Position[] = [];
        for (let i = 0; i < count; i++) {
          const point = this.readGeometry();
          if (point.type !== "Point") {
            throw new Error("WKB MultiPoint contains a non-Point geometry");
          }
          coordinates.push(point.coordinates);
        }
        return { type: "MultiPoint", coordinates };
      }
      case 5: {
        const count = this.readUInt32();
        if (count > Math.floor((this.buffer.byteLength - this.offset) / 5)) {
          throw new Error("WKB MultiLineString declares more geometries than its data contains");
        }
        const coordinates: Position[][] = [];
        for (let i = 0; i < count; i++) {
          const line = this.readGeometry();
          if (line.type !== "LineString") {
            throw new Error("WKB MultiLineString contains a non-LineString geometry");
          }
          coordinates.push(line.coordinates);
        }
        return { type: "MultiLineString", coordinates };
      }
      case 6: {
        const count = this.readUInt32();
        if (count > Math.floor((this.buffer.byteLength - this.offset) / 5)) {
          throw new Error("WKB MultiPolygon declares more geometries than its data contains");
        }
        const coordinates: Position[][][] = [];
        for (let i = 0; i < count; i++) {
          const polygon = this.readGeometry();
          if (polygon.type !== "Polygon") {
            throw new Error("WKB MultiPolygon contains a non-Polygon geometry");
          }
          coordinates.push(polygon.coordinates);
        }
        return { type: "MultiPolygon", coordinates };
      }
      default:
        throw new Error(`Unsupported WKB geometry type: ${baseType}`);
    }
  }

  public parse(): GeometryData {
    try {
      const geometry = this.readGeometry();
      if (this.offset !== this.buffer.byteLength) {
        throw new Error(
          `WKB has ${this.buffer.byteLength - this.offset} unexpected trailing bytes`
        );
      }
      return this.srid === undefined ? geometry : { ...geometry, srid: this.srid };
    } catch (error) {
      throw new Error(
        `Failed to parse WKB: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }
}

export function parseWKB(data: string | ArrayBuffer): GeometryData {
  return new WKBParser(data).parse();
}
