import { parseWKB, type GeometryData as WKBGeometryData } from "./wkbParser";

// Re-export the type for external use in App.tsx
export type GeometryData = WKBGeometryData;

/**
 * Parses the raw text response from the ULDK API.
 * The API returns a status code on the first line and WKB data on the second.
 * A status of '0' indicates success.
 * @param data The raw string data from the fetch response.
 * @returns The parsed geometry data object.
 */
export function parseULDKResponse(data: string): GeometryData {
  const lines = data.trim().split(/\r?\n/);

  if (lines.length < 2 || lines[0].trim() !== "0") {
    const responseDetails = lines.slice(1).join(" ").trim().slice(0, 200);
    throw new Error(
      responseDetails
        ? `ULDK rejected the request: ${responseDetails}`
        : "ULDK returned an invalid or empty response"
    );
  }

  const wkbHex = lines[1].trim();
  if (!wkbHex) {
    throw new Error("ULDK returned an empty geometry");
  }

  return parseWKB(wkbHex);
}
