import { parseULDKResponse } from "./geoConverter";
import type { GeometryData, Position } from "./wkbParser";

const ULDK_ENDPOINT = "https://uldk.gugik.gov.pl/";
const REQUEST_TIMEOUT_MS = 20_000;

function createRequestUrl(
  request: "GetParcelById" | "GetParcelByXY",
  params: Record<string, string>
): string {
  const url = new URL(ULDK_ENDPOINT);
  url.searchParams.set("request", request);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

async function fetchText(url: string): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    REQUEST_TIMEOUT_MS
  );

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`ULDK returned HTTP ${response.status}`);
    }
    return await response.text();
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("ULDK request timed out after 20 seconds");
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchParcelGeometry(parcelId: string): Promise<GeometryData> {
  const normalizedId = parcelId.trim();
  if (!normalizedId) {
    throw new Error("Enter a parcel identifier first");
  }

  const url = createRequestUrl("GetParcelById", {
    id: normalizedId,
    srid: "2180",
  });
  return parseULDKResponse(await fetchText(url));
}

export async function fetchParcelIdAtPoint(
  point: Position
): Promise<string | null> {
  const url = createRequestUrl("GetParcelByXY", {
    xy: `${point[0].toFixed(2)},${point[1].toFixed(2)}`,
    srid: "2180",
    result: "id",
  });
  const response = (await fetchText(url)).trim().split(/\r?\n/);
  if (response.length < 2 || response[0].trim() !== "0") {
    return null;
  }

  const parcelId = response[1].trim();
  return parcelId || null;
}

export const ULDK_REQUEST_TIMEOUT_MS = REQUEST_TIMEOUT_MS;
