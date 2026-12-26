import type { BasisPoints } from "./money.ts";
import { CUSTOM_RATE_MAX, CUSTOM_RATE_MIN } from "./tax-rate.ts";

/**
 * Steuerschlüssel einer Buchungszeile, mit Kennzahl der Voranmeldung: USt19 (Kz 81), USt7 (86), USt0 (87, Photovoltaik nach
 * § 12 Abs. 3 UStG, #3407), frei (0 % ohne Kennzahl: freie Buchung, Rechnungen von vor #3407 und aus der Vorgänger-Buchhaltung),
 * RC (21), RC13bBau (60, Bauleistung im Inland als Leistender), Drittland (45), Steuerfrei (48), KU (Kleinunternehmer), VSt19/VSt7 (66), keineVSt,
 * RC13bEU (46/47), RC13bDrittland (84/85), RC13bInland (84/85, Bauleistung im Inland als Empfänger), VSt13b (67), IGL (41, innergemeinschaftliche Lieferung),
 * Ausfuhr (43), SteuerfreiVSt (43, § 4 Nr. 2 bis 7), IGE19/IGE7 (89/93, innergemeinschaftlicher Erwerb), VStIGE (61), EUSt (62, Einfuhrumsatzsteuer),
 * VSt16/VSt5 (66, Vorsteuer 1.7.–31.12.2020, § 28 UStG), VStAndere (66, Vorsteuer zu einem eigenen Satz am Eingangsbeleg,
 * #696; je Beleg höchstens ein solcher Satz)
 */
export type TaxCode =
  | "USt19"
  | "USt7"
  | "USt0"
  | "frei"
  | "RC"
  | "RC13bBau"
  | "Drittland"
  | "NichtSteuerbar"
  | "Steuerfrei"
  | "KU"
  | "VSt19"
  | "VSt7"
  | "VSt16"
  | "VSt5"
  | "VStAndere"
  /** Vorsteuer je Satz eines anderen Lands (Haben AT, haben-at#43), Satz in Basispunkten: VSt:2000 = 20 % (66) */
  | `VSt:${number}`
  | "keineVSt"
  | "RC13bEU"
  | "RC13bDrittland"
  | "RC13bInland"
  | "VSt13b"
  | "IGL"
  | "Ausfuhr"
  | "SteuerfreiVSt"
  | "IGE19"
  | "IGE7"
  | "VStIGE"
  | "EUSt";

/**
 * Der Satz eines Schlüssels `VSt:<Basispunkte>`, sonst null. Nur die kanonische Schreibweise im erlaubten Bereich zählt:
 * `VSt:02000`, `VSt:0` oder `VSt:abc` sind keine Schlüssel. Gelesen wird ohne Blick auf das Land, der Satz steht im Schlüssel.
 */
export function vorsteuerSchluesselSatz(code: string | null | undefined): BasisPoints | null {
  const satz = Number(/^VSt:([1-9]\d*)$/.exec(code ?? "")?.[1]);
  return satz >= CUSTOM_RATE_MIN && satz <= CUSTOM_RATE_MAX ? satz : null;
}

/** Den eigenen Schlüssel eines Lands zum Satz, null = Haben entscheidet (`Land.vorsteuerSchluessel`) */
export type VorsteuerSchluessel = (rate: BasisPoints) => TaxCode | null;

// let: Modulzustand, den das Land beim Laden einmal setzt
let vorsteuerSchluessel: VorsteuerSchluessel = () => null;

/** Meldet die Schlüssel des Lands an (apps/web/src/lib/land.ts, haben-at#43); ohne Anmeldung gilt Deutschland */
export function meldeVorsteuerSchluessel(anbieter: VorsteuerSchluessel): void {
  vorsteuerSchluessel = anbieter;
}

export const landVorsteuerSchluessel: VorsteuerSchluessel = (rate) => vorsteuerSchluessel(rate);

/**
 * Zeilen zu einer Rechnung aus der Vorgänger-Buchhaltung (Lexoffice, sevDesk, Datenimport): Haben übernimmt sie als „regulär“
 * ohne die Steuerart des Originals, im Datenimport steht regulär 0 % für „vatfree“. 0 % kann dort also auch steuerfrei,
 * Kleinunternehmer oder Ausland sein, deshalb bleibt es ohne Kennzahl („frei“) statt Kz 87 nach § 12 Abs. 3 UStG (#3407).
 * Beträge und Konten bleiben.
 */
export function nullsatzOhneKennzahl<L extends { taxCode: TaxCode | null }>(lines: readonly L[]): L[] {
  return lines.map((line) => (line.taxCode === "USt0" ? { ...line, taxCode: "frei" } : line));
}
