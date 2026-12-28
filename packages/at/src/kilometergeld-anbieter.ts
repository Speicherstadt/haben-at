import type { KilometergeldAnbieter } from "@haben/core";
import { kilometersatz } from "./kilometergeld.ts";
import { FAHRZEUG_AT_LABEL, FAHRZEUGE_AT } from "./kilometergeld-saetze.ts";

/**
 * Hinweis über dem Formular, ohne Datum und Beträge: `hinweis` ist in der Schnittstelle ein fester Text, die Sätze hängen
 * aber vom Datum der Fahrt ab. Ein „seit …“ wäre mit einem neuen Rechtsstand schon vor dessen Beginn oder nach dem Ende
 * des letzten falsch; den Betrag je Fahrt zeigt das Formular selbst.
 *
 * Wege von der Wohnung zur Betriebsstätte sind Betriebsausgaben, außer der Wohnsitz liegt aus persönlichen Gründen
 * außerhalb der üblichen Entfernung (bis 120 km); untertägige Heimfahrten, etwa zum Mittagessen, sind grundsätzlich
 * keine, außer bei beruflich bedingten großen Intervallen in der Arbeitszeit, EStR 2000 Rz 1528. Bei einem Fahrzeug
 * außerhalb des Betriebsvermögens zählt dafür das Kilometergeld je betrieblich gefahrenem Kilometer (§ 4 Abs. 1 bis 3
 * KmGV, EStR 2000 Rz 1613 f.).
 * Beide Rz idF vom 21.04.2026: https://findok.bmf.gv.at/findok/volltext?segmentId=169c6fe2-b9b7-45ab-9598-f83f40106103
 * und https://findok.bmf.gv.at/findok/volltext?segmentId=4381c77b-a156-45d6-bbc1-cc790cf35a81
 */
const HINWEIS =
  "Betriebliche Fahrten mit deinem privaten Pkw, Motorrad oder Fahrrad: das amtliche Kilometergeld nach § 10 RGV, für " +
  "Betriebsausgaben über die Kilometergeldverordnung. Der Satz richtet sich nach dem Datum der Fahrt. Auch der Weg " +
  "von deiner Wohnung zur Betriebsstätte und zurück zählt als Fahrt, außer du wohnst aus persönlichen Gründen " +
  "weiter als 120 km entfernt. Heimfahrten zwischendurch, etwa zum Mittagessen, zählen in der Regel nicht.";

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
