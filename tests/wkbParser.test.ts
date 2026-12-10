import { describe, expect, it } from "vitest";
import { parseWKB } from "../src/utils/wkbParser";

function pointWkb(x: number, y: number, littleEndian = true): string {
  const buffer = new ArrayBuffer(21);
  const view = new DataView(buffer);
  view.setUint8(0, littleEndian ? 1 : 0);
  view.setUint32(1, 1, littleEndian);
  view.setFloat64(5, x, littleEndian);
  view.setFloat64(13, y, littleEndian);
  return [...new Uint8Array(buffer)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

describe("parseWKB", () => {
  it("parses 2D points in either byte order", () => {
    expect(parseWKB(pointWkb(123.5, -42))).toMatchObject({
      type: "Point",
      coordinates: [123.5, -42],
    });
    expect(parseWKB(pointWkb(123.5, -42, false))).toMatchObject({
      type: "Point",
      coordinates: [123.5, -42],
    });
  });

  it("rejects malformed, truncated, and dimensional WKB instead of coercing it", () => {
    expect(() => parseWKB("01xz")).toThrow("not a hex digit");
    expect(() => parseWKB("0101000000")).toThrow("Truncated WKB");
    expect(() => parseWKB("0101000080")).toThrow("Only 2D");
    expect(() => parseWKB(`${pointWkb(1, 2)}ff`)).toThrow("trailing bytes");
  });
});
