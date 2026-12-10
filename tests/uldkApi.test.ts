import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchParcelGeometry } from "../src/utils/uldkApi";

describe("fetchParcelGeometry", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("encodes parcel identifiers as query parameters", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(`0\n${pointWkb()}`, {
        status: 200,
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    await fetchParcelGeometry("parcel&srid=4326");

    const requestUrl = new URL(fetchMock.mock.calls[0][0]);
    expect(requestUrl.searchParams.get("id")).toBe("parcel&srid=4326");
    expect(requestUrl.searchParams.get("srid")).toBe("2180");
  });

  it("reports failed HTTP responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("", { status: 503 }))
    );

    await expect(fetchParcelGeometry("parcel-id")).rejects.toThrow("HTTP 503");
  });
});

function pointWkb(): string {
  const buffer = new ArrayBuffer(21);
  const view = new DataView(buffer);
  view.setUint8(0, 1);
  view.setUint32(1, 1, true);
  view.setFloat64(5, 1, true);
  view.setFloat64(13, 2, true);
  return [...new Uint8Array(buffer)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
