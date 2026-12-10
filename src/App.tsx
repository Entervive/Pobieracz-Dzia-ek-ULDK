import { useState } from "react";
import { Download, DownloadCloud, MapPin } from "lucide-react";
import { createDXFFile, createMultiPlotDXFFile } from "./utils/dxfWriter";
import {
  findNearbyParcelIds,
  mapWithConcurrency,
  MAX_CONCURRENT_REQUESTS,
} from "./utils/nearbyParcels";
import {
  fetchParcelGeometry,
  fetchParcelIdAtPoint,
} from "./utils/uldkApi";
import type { GeometryData } from "./utils/wkbParser";

function downloadFile(blob: Blob, fileName: string): void {
  const safeFileName = [...fileName]
    .map((character) =>
      /[<>:"/\\|?*]/.test(character) || character.charCodeAt(0) < 32
        ? "_"
        : character
    )
    .join("");
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = safeFileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Wystąpił nieznany błąd";
}

function App() {
  const [parcelId, setParcelId] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isNearbyLoading, setIsNearbyLoading] = useState(false);
  const [showPlot, setShowPlot] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const isBusy = isLoading || isNearbyLoading;
  const normalizedParcelId = parcelId.trim();

  const handleShowPlot = () => {
    if (!normalizedParcelId) {
      setError("Wprowadź identyfikator działki.");
      return;
    }
    setError(null);
    setWarning(null);
    setNotice(null);
    setShowPlot(true);
  };

  const handleDownload = async () => {
    if (!normalizedParcelId) {
      setError("Wprowadź identyfikator działki.");
      return;
    }
    setIsLoading(true);
    setError(null);
    setWarning(null);
    setNotice(null);

    try {
      const geometry = await fetchParcelGeometry(normalizedParcelId);
      const blob = createDXFFile(geometry, normalizedParcelId);
      downloadFile(blob, `dzialka_${normalizedParcelId}.dxf`);
      setNotice(`Pobrano plik DXF dla działki ${normalizedParcelId}.`);
    } catch (downloadError) {
      setError(`Nie udało się pobrać działki: ${getErrorMessage(downloadError)}.`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownloadNearby = async () => {
    if (!normalizedParcelId) {
      setError("Wprowadź identyfikator działki.");
      return;
    }
    setIsNearbyLoading(true);
    setError(null);
    setWarning(null);
    setNotice(null);

    try {
      const centralGeometry = await fetchParcelGeometry(normalizedParcelId);
      const { parcelIds, errors: probeErrors, probeCount } =
        await findNearbyParcelIds(
          centralGeometry,
          normalizedParcelId,
          fetchParcelIdAtPoint
        );
      const details = await mapWithConcurrency(
        parcelIds,
        MAX_CONCURRENT_REQUESTS,
        async (neighborId) => {
          try {
            return {
              plotId: neighborId,
              geometry: await fetchParcelGeometry(neighborId),
              error: null,
            };
          } catch (fetchError) {
            return {
              plotId: neighborId,
              geometry: null,
              error: getErrorMessage(fetchError),
            };
          }
        }
      );
      const plots: Array<{ plotId: string; geometry: GeometryData }> = [
        { plotId: normalizedParcelId, geometry: centralGeometry },
        ...details.flatMap((detail) =>
          detail.geometry ? [{ plotId: detail.plotId, geometry: detail.geometry }] : []
        ),
      ];
      const detailErrors = details.flatMap((detail) =>
        detail.error ? [detail.error] : []
      );

      downloadFile(
        createMultiPlotDXFFile(plots),
        `dzialki_sasiednie_${normalizedParcelId}.dxf`
      );
      setNotice(
        parcelIds.length === 0
          ? `Nie znaleziono sąsiednich działek; plik zawiera działkę ${normalizedParcelId}.`
          : `Pobrano ${plots.length} działek do pliku DXF (sprawdzono ${probeCount} punktów granicznych).`
      );

      const totalErrors = probeErrors.length + detailErrors.length;
      if (totalErrors > 0) {
        setWarning(
          `Nie udało się pobrać lub sprawdzić ${totalErrors} elementów. Plik zawiera dostępne geometrie.`
        );
      }
    } catch (nearbyError) {
      setError(
        `Nie udało się pobrać działek sąsiednich: ${getErrorMessage(nearbyError)}.`
      );
    } finally {
      setIsNearbyLoading(false);
    }
  };

  const mapUrl = new URL("https://mapy.geoportal.gov.pl/imap/");
  mapUrl.searchParams.set("identifyParcel", normalizedParcelId);

  return (
    <main className="min-h-screen bg-gradient-to-br from-blue-50 to-blue-100 px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-4xl rounded-2xl bg-white p-6 shadow-2xl sm:p-8">
        <header className="mb-8 text-center">
          <MapPin
            aria-hidden="true"
            className="mx-auto h-12 w-12 text-blue-600"
          />
          <h1 className="mt-4 text-3xl font-bold text-gray-800">
            Pobieracz działek ULDK
          </h1>
          <p className="mt-2 text-gray-600">
            Wyświetl działkę na mapie lub pobierz jej geometrię w formacie DXF.
          </p>
        </header>

        <form
          className="space-y-6"
          onSubmit={(event) => {
            event.preventDefault();
            void handleDownload();
          }}
        >
          <div>
            <label
              htmlFor="parcelId"
              className="block text-sm font-medium text-gray-700"
            >
              Identyfikator działki
            </label>
            <input
              type="text"
              id="parcelId"
              value={parcelId}
              onChange={(event) => {
                setParcelId(event.target.value);
                setError(null);
                setWarning(null);
                setNotice(null);
              }}
              className="mt-1 block w-full rounded-lg border border-gray-300 px-4 py-3 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="np. 141201_1.0001.6509"
              autoComplete="off"
              required
              disabled={isBusy}
            />
          </div>

          {error && (
            <div
              className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700"
              role="alert"
            >
              {error}
            </div>
          )}
          {warning && (
            <div
              className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
              role="status"
            >
              {warning}
            </div>
          )}
          {notice && (
            <div
              className="rounded-md border border-green-200 bg-green-50 p-4 text-sm text-green-800"
              role="status"
              aria-live="polite"
            >
              {notice}
            </div>
          )}

          <div
            className="flex flex-col gap-3 sm:flex-row"
            aria-busy={isBusy}
          >
            <button
              type="button"
              onClick={handleShowPlot}
              disabled={!normalizedParcelId || isBusy}
              className="flex flex-1 items-center justify-center rounded-lg bg-green-600 px-4 py-3 font-medium text-white hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <MapPin aria-hidden="true" className="mr-2 h-5 w-5" />
              Pokaż na mapie
            </button>

            <button
              type="submit"
              disabled={!normalizedParcelId || isBusy}
              className="flex flex-1 items-center justify-center rounded-lg bg-blue-600 px-4 py-3 font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download aria-hidden="true" className="mr-2 h-5 w-5" />
              {isLoading ? "Pobieranie…" : "Pobierz DXF"}
            </button>

            <button
              type="button"
              onClick={handleDownloadNearby}
              disabled={!normalizedParcelId || isBusy}
              className="flex flex-1 items-center justify-center rounded-lg bg-teal-700 px-4 py-3 font-medium text-white hover:bg-teal-800 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <DownloadCloud aria-hidden="true" className="mr-2 h-5 w-5" />
              {isNearbyLoading ? "Pobieranie…" : "Pobierz sąsiednie"}
            </button>
          </div>

          <p className="text-center text-xs text-gray-500">
            Wyszukiwanie sąsiadów sprawdza do 20 punktów granicznych i wysyła
            maksymalnie 3 zapytania równocześnie.
          </p>
        </form>

        {showPlot && normalizedParcelId && (
          <section className="mt-8" aria-labelledby="map-heading">
            <h2
              id="map-heading"
              className="mb-4 text-xl font-semibold text-gray-800"
            >
              Mapa działki
            </h2>
            <div className="h-[500px] w-full overflow-hidden rounded-lg shadow-lg">
              <iframe
                src={mapUrl.toString()}
                title={`Mapa działki ${normalizedParcelId}`}
                className="h-full w-full border-0"
                allowFullScreen
                loading="lazy"
              />
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

export default App;
