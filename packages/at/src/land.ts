import { LAND_DE, type Land } from "@haben/core";
import { kilometergeldAT } from "./kilometergeld-anbieter.ts";
import { LANDESVORGABEN_AT } from "./laendervorgaben.ts";
import { STEUERSAETZE_AT } from "./steuersaetze.ts";

/** Die Sätze der Tabelle mit Steuer; 0 % hat keine Vorsteuer und behält „keineVSt“ */
const SAETZE_MIT_VORSTEUER = new Set(STEUERSAETZE_AT.map((satz) => satz.rate).filter((rate) => rate > 0));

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
  // Tagespauschale und Jahrespauschale des § 4 Abs. 5 Z 6b und 6c dEStG gibt es in Österreich nicht; die
  // Arbeitsplatzpauschale nach § 4 Abs. 4 Z 8 öEStG ist noch nicht gebaut
  homeofficePauschale: false,
  arbeitszimmerPauschale: false,
  gewinnFormular: "Einnahmen-Ausgaben-Rechnung",
  // Je österreichischem Satz ein eigener Schlüssel im Journal (haben-at#43)
  vorsteuerSchluessel: (rate) => (SAETZE_MIT_VORSTEUER.has(rate) ? `VSt:${rate}` : null),
};
