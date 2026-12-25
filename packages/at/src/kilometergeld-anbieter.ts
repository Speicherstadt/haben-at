import type { KilometergeldAnbieter } from "@haben/core";
import { kilometersatz } from "./kilometergeld.ts";
import { FAHRZEUG_AT_LABEL, FAHRZEUGE_AT } from "./kilometergeld-saetze.ts";

/**
 * Hinweis über dem Formular, ohne Datum und Beträge: `hinweis` ist in der Schnittstelle ein fester Text, die Sätze hängen
 * aber vom Datum der Fahrt ab. Ein „seit …“ wäre mit einem neuen Rechtsstand schon vor dessen Beginn oder nach dem Ende
 * des letzten falsch; den Betrag je Fahrt zeigt das Formular selbst.
 */
const HINWEIS =
  "Betriebliche Fahrten mit deinem privaten Pkw, Motorrad oder Fahrrad: das amtliche Kilometergeld nach § 10 RGV, für " +
  "Betriebsausgaben über die Kilometergeldverordnung. Der Satz richtet sich nach dem Datum der Fahrt.";

/**
 * Österreichischer Anbieter für die Nahtstelle Kilometergeld in Haben (Speicherstadt/haben#2359, haben-at#46): Satz und
 * Rechtsstand aus `kilometersatz` (§ 10 Abs. 3 und 5 RGV, § 1 und § 6 KmGV, BGBl. II Nr. 289/2024); ohne Satz (anderes
 * Datum, unbekannte Fahrzeugart) lehnt Haben die Fahrt ab.
 */
export const kilometergeldAT: KilometergeldAnbieter = {
  fahrzeuge: FAHRZEUGE_AT.map((id) => ({ id, label: FAHRZEUG_AT_LABEL[id] })),
  satz: kilometersatz,
  hinweis: HINWEIS,
  // Ohne Betrag, aus demselben Grund wie HINWEIS
  kurz: "Amtliches Kilometergeld",
};
