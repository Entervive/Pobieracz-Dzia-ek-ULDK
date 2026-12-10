# Pobieracz Działek ULDK

Aplikacja webowa do pobierania geometrii działek geodezyjnych z serwisu ULDK (Usługi Lokalizacji Działek Katastralnych) Głównego Urzędu Geodezji i Kartografii.

[🚀 Demo na żywo](https://uldk.entervive.pl/) · [🐛 Zgłoś błąd](https://github.com/Entervive/Pobieracz-Dzia-ek-ULDK/issues)

## Funkcje

- Pobieranie geometrii działki na podstawie identyfikatora TERYT.
- Podgląd działki na mapie Geoportalu.
- Eksport do DXF, w tym geometrii wieloczęściowych i wszystkich pierścieni poligonów.
- Wyszukiwanie sąsiadów przez próbkowanie zewnętrznych granic działki.
- Czytelne błędy API, 20-sekundowy limit czasu żądania i ograniczona równoległość pobierania.

Współrzędne są pobierane w układzie EPSG:2180. Pliki DXF mają charakter informacyjny i przed użyciem do celów prawnych powinny zostać zweryfikowane przez uprawnionego geodetę.

## Technologie

- React i TypeScript
- Vite i Tailwind CSS
- Lucide React
- Vitest

## Wymagania

- Node.js 18 lub nowszy
- npm 9 lub nowszy

## Uruchomienie lokalne

```bash
git clone https://github.com/Entervive/Pobieracz-Dzia-ek-ULDK.git
cd Pobieracz-Dzia-ek-ULDK
npm ci
npm run dev
```

## Skrypty

| Polecenie | Opis |
| --- | --- |
| `npm run dev` | Uruchamia serwer deweloperski Vite. |
| `npm run test` | Uruchamia testy regresji Vitest. |
| `npm run lint` | Sprawdza kod za pomocą ESLint. |
| `npx tsc --noEmit -p tsconfig.app.json` | Sprawdza typy aplikacji TypeScript. |
| `npm run build` | Tworzy produkcyjny build. |
| `npm run preview` | Udostępnia lokalny podgląd buildu. |

## Jak używać

1. Wprowadź identyfikator działki, np. `141201_1.0001.6509`.
2. Wybierz podgląd na mapie, pobranie pojedynczego pliku DXF lub pobranie działek sąsiednich.

## API i ograniczenia

Aplikacja korzysta z publicznego API ULDK: `GetParcelById` do pobierania geometrii oraz `GetParcelByXY` do wyszukiwania działki przy współrzędnych. Żądania są wykonywane bezpośrednio z przeglądarki; lokalny limit równoległości nie zastępuje limitów ani zasad korzystania z usługi po stronie GUGiK.

Wyszukiwanie sąsiadów sprawdza do 20 punktów na zewnętrznej granicy działki i wykonuje maksymalnie 3 żądania ULDK równocześnie. Pobieranie geometrii znalezionych działek również używa tej samej granicy równoległości. Jeśli część żądań się nie powiedzie, plik może zawierać tylko działki, których geometrie udało się pobrać. Próbkowanie nie gwarantuje wykrycia każdej działki przylegającej do bardzo złożonej granicy.

DXF zachowuje granice zewnętrzne i wewnętrzne jako polilinie, ale nie koduje topologii ani wypełnienia obiektów. Aplikacja wymaga połączenia z internetem i dostępności serwisów ULDK oraz Geoportalu.

## Struktura projektu

```text
src/
├── App.tsx
├── index.css
├── main.tsx
└── utils/
    ├── dxfWriter.ts
    ├── geoConverter.ts
    ├── nearbyParcels.ts
    ├── uldkApi.ts
    └── wkbParser.ts
tests/
├── dxfWriter.test.ts
├── nearbyParcels.test.ts
├── uldkApi.test.ts
└── wkbParser.test.ts
```

## Źródła danych i kontakt

- **ULDK** — Główny Urząd Geodezji i Kartografii
- **Geoportal** — wizualizacja działek
- **Identyfikatory TERYT** — używane do wskazania działki

Projekt stworzony przez **Entervive "Aleksander Staszków"** dla spółki **Geomal usługi geodezyjne**. W sprawach technicznych lub prawnych skontaktuj się przez adres: aleksander.staszkow@entervive.pl.

## Licencja

Projekt jest udostępniony na licencji MIT. Szczegóły znajdują się w pliku [LICENSE](LICENSE).
