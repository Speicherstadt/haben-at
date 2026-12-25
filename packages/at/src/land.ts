import { LAND_DE, type Land } from "@haben/core";
import { kilometergeldAT } from "./kilometergeld-anbieter.ts";
import { LANDESVORGABEN_AT } from "./laendervorgaben.ts";

/**
 * Das Land Österreich für die Nahtstelle `Land` in Haben (Speicherstadt/haben#2359), eingeschaltet in
 * `apps/web/src/lib/land.ts` (README, „Österreich einschalten“). Neue Felder von `Land` meldet `land.test.ts`.
 */
export const LAND_AT: Land = {
  ...LAND_DE,
  ...LANDESVORGABEN_AT,
  kilometergeld: kilometergeldAT,
  // Die deutsche Entfernungspauschale (§ 9 Abs. 1 Satz 3 Nr. 4 dEStG) gibt es in Österreich nicht
  entfernungspauschale: false,
};
