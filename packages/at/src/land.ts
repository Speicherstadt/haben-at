import { LAND_DE, type Land } from "@haben/core";
import { kilometergeldAT } from "./kilometergeld-anbieter.ts";
import { LANDESVORGABEN_AT } from "./laendervorgaben.ts";

/**
 * Das Land Österreich für die Nahtstelle `Land` in Haben (Speicherstadt/haben#2359). Haben AT setzt es in
 * `apps/web/src/lib/land.ts` ein, wenn beim Build `VITE_HABEN_LAND=AT` gesetzt ist (haben-at#46). Felder, die Haben neu
 * einführt, bleiben über `LAND_DE` deutsch, bis Haben AT sie ersetzt; `land.test.ts` meldet jedes solche Feld.
 */
export const LAND_AT: Land = { ...LAND_DE, ...LANDESVORGABEN_AT, kilometergeld: kilometergeldAT };
