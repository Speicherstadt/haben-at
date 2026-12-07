import type { Cents } from "@haben/core";

/**
 * Fahrzeugarten des amtlichen Kilometergelds in Österreich (§ 10 Abs. 3 und 5 Reisegebührenvorschrift, RGV):
 * - pkw: Personen- und Kombinationskraftwagen (Abs. 3 Z 2),
 * - motorrad: Motorfahrräder und Motorräder (Abs. 3 Z 1),
 * - fahrrad: Fahrräder im Sinne der StVO 1960 (Abs. 5), auch Elektrofahrräder bis 250 W Nenndauerleistung und
 *   25 km/h Bauartgeschwindigkeit (KFG § 1 Abs. 2a). Ab 1.10.2026 gelten Fahrzeuge der Klasse L1e-B nicht mehr als
 *   Fahrrad (StVO § 2 Abs. 1 Z 22 lit. b und d idF BGBl. I Nr. 17/2026); sie fahren dann als Motorfahrrad.
 */
export type FahrzeugAT = "pkw" | "motorrad" | "fahrrad";

export const FAHRZEUGE_AT: readonly FahrzeugAT[] = ["pkw", "motorrad", "fahrrad"];

export const FAHRZEUG_AT_LABEL: Record<FahrzeugAT, string> = {
  pkw: "Pkw oder Kombi",
  motorrad: "Motorrad oder Motorfahrrad",
  fahrrad: "Fahrrad oder E-Bike (bis 250 W und 25 km/h)",
};

/** Ein Rechtsstand des Kilometergelds: Sätze je Fahrzeugart in Cent je Kilometer, gültig von bis einschließlich */
export interface KilometergeldStand {
  /** Kennung des Rechtsstands, bleibt fest, damit eine Buchung sagen kann, nach welchem Stand sie gerechnet ist */
  id: string;
  gueltigAb: string;
  gueltigBis: string;
  saetze: Record<FahrzeugAT, Cents>;
  quelle: string;
}

/**
 * Die Rechtsstände ab 2025, als Daten. Seit 1.1.2025 gilt für Betriebsausgaben und Werbungskosten das Kilometergeld
 * der RGV in der jeweils geltenden Fassung (§ 1 und § 6 Kilometergeldverordnung, BGBl. II Nr. 289/2024).
 *
 * Der letzte Stand endet am 31.12.2026: Für 2027 gibt es keinen bestätigten Satz, und ohne Satz wird nicht gerechnet
 * (wie die Jahressperre in Haben). Ein neues Jahr kommt erst mit Blick in die dann geltende Fassung von § 10 RGV dazu.
 *
 * Nicht enthalten: der Zuschlag für Mitbeförderung (§ 10 Abs. 4 RGV, 0,15 €) und die Höchstgrenzen von 30.000 km
 * bzw. 3.000 km für Fahrräder im Wirtschaftsjahr (§ 4 Abs. 2 und 3 KmGV); beides ist nicht Teil von #14.
 */
export const KILOMETERGELD_STAENDE: readonly KilometergeldStand[] = [
  {
    id: "rgv-2025-01",
    gueltigAb: "2025-01-01",
    gueltigBis: "2025-06-30",
    saetze: { pkw: 50, motorrad: 50, fahrrad: 50 },
    quelle:
      "§ 10 Abs. 3 und 5 RGV idF BGBl. I Nr. 144/2024, https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10008156&Paragraf=10&FassungVom=2025-06-30",
  },
  {
    id: "rgv-2025-07",
    gueltigAb: "2025-07-01",
    gueltigBis: "2026-12-31",
    saetze: { pkw: 50, motorrad: 25, fahrrad: 25 },
    quelle:
      "§ 10 Abs. 3 und 5 RGV idF BGBl. I Nr. 26/2025, https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10008156&Paragraf=10&FassungVom=2025-07-01",
  },
];
