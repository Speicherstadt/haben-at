import { type BasisPoints, type Cents, type Prozent, roundHalfAwayFromZero, splitPrivateShare, taxIncluded } from "@haben/core";
import { istKalenderdatum } from "./kilometergeld.ts";
import { istRegulaererSteuersatzAT } from "./steuersaetze.ts";

/*
 * Zahlungsabhängiger Vorsteuerabzug für gewöhnliche inländische Eingangsbelege (#37), nach § 12 Abs. 1 Z 1 lit. a und b
 * UStG 1994 idF BGBl. I Nr. 113/2024 (in Kraft seit 1.1.2025, im RIS geprüft am 13.12.2026):
 * https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=12
 *
 * Wer nach vereinnahmten Entgelten versteuert (§ 17), zieht die Vorsteuer einer ausgeführten Leistung erst ab, wenn er
 * gezahlt hat, außer die Steuer ist vollständig nach § 215 Abs. 4 BAO überrechnet, er ist ein Versorgungsunternehmen
 * nach § 17 Abs. 1 zweiter Satz oder seine Umsätze nach § 1 Abs. 1 Z 1 und 2 im vorangegangenen Veranlagungszeitraum
 * übersteigen 2.000.000 € (ohne Hilfsgeschäfte und Geschäftsveräußerungen). Für eine Zahlung vor der Leistung (lit. b)
 * braucht es immer Rechnung und Zahlung, wie in Haben nach § 15 Abs. 1 Satz 1 Nr. 1 Satz 3 des deutschen UStG.
 *
 * Hier steht nur, ob die Zahlung Voraussetzung ist und wie viel Vorsteuer eine Zahlung frei macht. Ob die Vorsteuer
 * überhaupt abziehbar ist (§ 12 Abs. 2, § 20 Abs. 1), entscheidet der Aufrufer; eine Zahlung ersetzt das nie. Nicht
 * enthalten: Reverse Charge, innergemeinschaftlicher Erwerb, Einfuhrumsatzsteuer, Wechsel der Besteuerungsart,
 * Gutschriften und Skonto. Pflege bei einer Änderung: README des Pakets.
 */

const RIS_USTG = "https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873";
const QUELLE_12 = `§ 12 Abs. 1 Z 1 lit. a UStG 1994 idF BGBl. I Nr. 113/2024, ${RIS_USTG}&Paragraf=12`;
const QUELLE_17 = `§ 17 Abs. 1 UStG 1994 idF BGBl. I Nr. 62/2018, ${RIS_USTG}&Paragraf=17`;

/**
 * Umsatzgrenze in § 12 Abs. 1 Z 1 lit. a: 2.000.000 € in Cent; wer sie übersteigt, braucht keine Zahlung. Sie gilt ab
 * 2025 ohne Ende; ändert sie sich, wird sie wie die Steuersätze nach Rechtsstand geführt (README).
 */
export const UMSATZGRENZE_VORSTEUER_AT: Cents = 200_000_000;

/**
 * Bestätigte Angaben zum Unternehmen für den Veranlagungszeitraum, in dem die Vorsteuer abgezogen wird; null heißt
 * unbekannt. `vorjahresumsatz` sind die Umsätze nach § 1 Abs. 1 Z 1 und 2 im vorangegangenen Veranlagungszeitraum, ohne
 * Hilfsgeschäfte und Geschäftsveräußerungen, in Cent.
 */
export interface UnternehmenAngabenAT {
  besteuerung: "ist" | "soll" | null;
  vorjahresumsatz: Cents | null;
  versorgungsunternehmen: boolean | null;
}

/** Angabe zum Beleg: Die Steuer ist nachweislich vollständig auf das Abgabenkonto des Lieferanten überrechnet (§ 215 Abs. 4 BAO) */
export interface BelegAngabenAT {
  ueberrechnung: boolean;
}

export type ZahlungsvoraussetzungAT =
  /** Die Vorsteuer wird erst mit der Zahlung abziehbar (vorsteuerJeMonatAT) */
  | { art: "zahlung"; quelle: string }
  /** Keine zusätzliche Voraussetzung: Rechnung und Leistung genügen, wie in Haben */
  | { art: "keine"; grund: "sollbesteuerung" | "ueberrechnung" | "versorgungsunternehmen" | "umsatzgrenze"; quelle: string }
  /** Eine Angabe fehlt; der Mensch klärt sie, statt dass eine Ausnahme als erfüllt gilt */
  | { art: "klaeren"; grund: "besteuerung" | "vorjahresumsatz" | "versorgungsunternehmen"; quelle: string };

const istCentBetrag = (betrag: number) => Number.isSafeInteger(betrag) && betrag >= 0;

/**
 * Ist bei einer ausgeführten Leistung die Zahlung zusätzliche Voraussetzung des Vorsteuerabzugs? Die bestätigten
 * Ausnahmen werden vor den fehlenden Angaben geprüft: Was eine Ausnahme schon entscheidet, braucht keine weitere Angabe,
 * auch nicht die Besteuerungsart. Für eine Anzahlung gilt lit. b, nicht dieses Ergebnis.
 */
export function zahlungsvoraussetzungAT(unternehmen: UnternehmenAngabenAT, beleg: BelegAngabenAT): ZahlungsvoraussetzungAT {
  const { besteuerung, vorjahresumsatz, versorgungsunternehmen } = unternehmen;
  const umsatzBekannt = vorjahresumsatz !== null && istCentBetrag(vorjahresumsatz);
  if (beleg.ueberrechnung) return { art: "keine", grund: "ueberrechnung", quelle: QUELLE_12 };
  if (versorgungsunternehmen === true) return { art: "keine", grund: "versorgungsunternehmen", quelle: QUELLE_12 };
  if (umsatzBekannt && vorjahresumsatz > UMSATZGRENZE_VORSTEUER_AT) return { art: "keine", grund: "umsatzgrenze", quelle: QUELLE_12 };
  if (besteuerung === null) return { art: "klaeren", grund: "besteuerung", quelle: QUELLE_17 };
  if (besteuerung === "soll") return { art: "keine", grund: "sollbesteuerung", quelle: QUELLE_12 };
  if (!umsatzBekannt) return { art: "klaeren", grund: "vorjahresumsatz", quelle: QUELLE_12 };
  if (versorgungsunternehmen === null) return { art: "klaeren", grund: "versorgungsunternehmen", quelle: QUELLE_17 };
  return { art: "zahlung", quelle: QUELLE_12 };
}

/**
 * Eingangsbeleg mit einem Steuersatz. `rechnungsdatum` ist der Tag, an dem die Rechnung vorliegt, null ohne Rechnung.
 * `abzugsfaehig` ist die grundsätzliche Berechtigung zum Vorsteuerabzug, `privatanteil` der Privatanteil in Prozent.
 */
export interface BelegZahlungAT {
  brutto: Cents;
  satz: BasisPoints;
  leistungsdatum: string;
  rechnungsdatum: string | null;
  privatanteil: Prozent;
  abzugsfaehig: boolean;
}

/** Datum ab 2025, wie bei den Steuersätzen (#36): davor rechnet Haben AT nicht */
const istDatumAT = (datum: string) => istKalenderdatum(datum) && datum >= "2025-01-01";

function belegGueltig(beleg: BelegZahlungAT): boolean {
  return (
    istCentBetrag(beleg.brutto) &&
    beleg.brutto > 0 &&
    istDatumAT(beleg.leistungsdatum) &&
    istRegulaererSteuersatzAT(beleg.satz, beleg.leistungsdatum) &&
    (beleg.rechnungsdatum === null || istDatumAT(beleg.rechnungsdatum)) &&
    beleg.privatanteil >= 0 &&
    beleg.privatanteil <= 100
  );
}

/** Betrieblicher Teil der Vorsteuer, die auf `bezahlt` entfällt; ohne Rechnung oder Abzugsberechtigung nichts */
function anteil(beleg: BelegZahlungAT, bezahlt: Cents): Cents {
  if (!beleg.abzugsfaehig || beleg.rechnungsdatum === null) return 0;
  const steuer = roundHalfAwayFromZero((taxIncluded(beleg.brutto, beleg.satz) * bezahlt) / beleg.brutto);
  return splitPrivateShare(steuer, beleg.privatanteil).business;
}

/**
 * Abziehbare Vorsteuer, wenn insgesamt `bezahlt` gezahlt ist und die Rechnung vorliegt, kaufmännisch auf Cent gerundet.
 * Weil der Wert aus der Summe aller Zahlungen kommt, ergibt die letzte Zahlung genau die Vorsteuer des Belegs, ohne
 * Rundungsrest. Null bei ungültigen Angaben, einer Leistung vor 2025, einem Satz, der am Leistungstag kein regulärer
 * österreichischer ist, oder wenn mehr bezahlt ist als der Beleg.
 */
export function vorsteuerNachZahlungAT(beleg: BelegZahlungAT, bezahlt: Cents): Cents | null {
  if (!belegGueltig(beleg) || !istCentBetrag(bezahlt) || bezahlt > beleg.brutto) return null;
  return anteil(beleg, bezahlt);
}

export interface ZahlungAT {
  datum: string;
  betrag: Cents;
}

/**
 * Abziehbare Vorsteuer je Monat (JJJJ-MM), wenn die Zahlung Voraussetzung ist (zahlungsvoraussetzungAT). Eine Zahlung
 * zählt am späteren Tag von Zahlung und Rechnung: vor der Leistung als Anzahlung nach lit. b, danach nach lit. a. Die
 * Leistung selbst gibt nichts frei, ohne Rechnung bleibt alles offen. Monate ohne Vorsteuer fehlen. Null wie bei
 * vorsteuerNachZahlungAT, bei einer Zahlung vor 2025 oder einem ungültigen Datum.
 */
export function vorsteuerJeMonatAT(beleg: BelegZahlungAT, zahlungen: readonly ZahlungAT[]): { monat: string; vorsteuer: Cents }[] | null {
  if (!belegGueltig(beleg) || zahlungen.some((z) => !istDatumAT(z.datum) || !istCentBetrag(z.betrag))) return null;
  const summe = (liste: readonly ZahlungAT[]) => liste.reduce((s, z) => s + z.betrag, 0);
  if (summe(zahlungen) > beleg.brutto) return null;
  const { rechnungsdatum } = beleg;
  if (rechnungsdatum === null) return [];

  // ISO-Daten lassen sich als Text vergleichen und sortieren. Gerechnet wird kumuliert bis Monatsende, damit sich die
  // Rundung der Monate zur Vorsteuer des Belegs aufaddiert.
  const monatAb = (z: ZahlungAT) => (z.datum.localeCompare(rechnungsdatum) > 0 ? z.datum : rechnungsdatum).slice(0, 7);
  const bisMonat = (monat: string | undefined) => (monat === undefined ? 0 : anteil(beleg, summe(zahlungen.filter((z) => monatAb(z) <= monat))));
  const monate = [...new Set(zahlungen.map(monatAb))].toSorted();
  return monate.map((monat, i) => ({ monat, vorsteuer: bisMonat(monat) - bisMonat(monate[i - 1]) })).filter((m) => m.vorsteuer !== 0);
}

/**
 * Haben AT (#44): Wartet die Vorsteuer eines gewöhnlichen Eingangsbelegs bei dieser Besteuerungsart bis zur Zahlung?
 * Haben kennt weder den Vorjahresumsatz nach § 1 Abs. 1 Z 1 und 2 noch „Versorgungsunternehmen“ noch die Überrechnung
 * nach § 215 Abs. 4 BAO am Beleg. Angenommen ist deshalb: Umsatz bis 2.000.000 €, kein Versorgungsunternehmen, keine
 * Überrechnung. Wer nach § 17 Abs. 2 nach vereinnahmten Entgelten versteuert, liegt praktisch darunter (Gesamtumsatz bis
 * 110.000 € oder keine Buchführungspflicht); offen bleiben freie Berufe mit mehr Umsatz und Versorgungsunternehmen
 * (README, #44).
 */
export function vorsteuerWartetAufZahlungAT(versteuerung: "ist" | "soll"): boolean {
  return zahlungsvoraussetzungAT({ besteuerung: versteuerung, vorjahresumsatz: 0, versorgungsunternehmen: false }, { ueberrechnung: false }).art === "zahlung";
}
