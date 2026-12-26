import { LAND_AT } from "@haben/at";
import { LAND_DE, type Land, meldeVorsteuerSchluessel } from "@haben/core";

/**
 * Das Land dieser Installation (#2359). In Haben gilt Deutschland (`LAND_DE`).
 * Ein Fork wie Haben AT ersetzt hier die länderspezifischen Felder über `{ ...LAND_DE, ... }`.
 *
 * Haben AT (haben-at#46): `VITE_HABEN_LAND=AT` wählt `LAND_AT`; wo der Wert herkommt, steht in `packages/at/README.md`,
 * „Österreich einschalten“.
 */
export const land: Land = import.meta.env.VITE_HABEN_LAND === "AT" ? LAND_AT : LAND_DE;

// Damit `inputTaxCode` in @haben/core die Schlüssel des Lands kennt (haben-at#43); ledger.ts lädt diese Datei
meldeVorsteuerSchluessel(land.vorsteuerSchluessel);
