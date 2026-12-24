import { type BasisPoints, CUSTOM_RATE_MAX, formatTaxRate, type TaxRatePeriod } from "@haben/core";
import { STEUERSAETZE_AT, steuersaetzeAmAT } from "./steuersaetze.ts";

/** Ein Eingangsbeleg, soweit die Prüfung der Sätze ihn braucht; wie `customRateProblem` in Haben */
interface Satzpruefung {
  rates: readonly BasisPoints[];
  /** Tag der Leistung */
  date: string;
  averageTaxRateApplies: boolean;
  vorsteuerAbzug: boolean;
  reverseCharge: string | null;
  currency: string;
  category?: string | null;
}

const vorgaben = (date: string): TaxRatePeriod[] => steuersaetzeAmAT(date) ?? [];
const liste = (saetze: readonly BasisPoints[]) => saetze.map(formatTaxRate).join(" und ");

/** Alle Sätze der Tabelle, jeder einmal */
const TABELLENSAETZE = [...new Set(STEUERSAETZE_AT.map((satz) => satz.rate))];

/**
 * Warum Haben AT diese Sätze nicht als Vorsteuer bucht; ohne Rechtsstand rechnet es gar nicht. Vorsteuer ist nur die Steuer
 * für Leistungen im Inland (§ 12 Abs. 1 Z 1 lit. a UStG 1994, https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=12).
 * 19 % kann aber auch der österreichische Satz für Jungholz und Mittelberg sein (§ 10 Abs. 4), den die Tabelle nicht führt.
 */
function fremdText(saetze: readonly BasisPoints[], date: string): string {
  if (vorgaben(date).length === 0) return "Für Leistungen vor 2025 kennt Haben AT keine Steuersätze";
  const jungholz = saetze.includes(1900) ? "Für Jungholz und Mittelberg gilt er (§ 10 Abs. 4 UStG 1994), Haben AT bucht ihn dort noch nicht. " : "";
  return `${liste(saetze)}: Diesen Satz kennt Haben AT am Tag der Leistung nicht. ${jungholz}Ausländische Umsatzsteuer ist keine Vorsteuer`;
}

/**
 * Steuersätze am Eingangsbeleg für Haben AT (haben-at#77), in der Form `SteuersatzAnbieter` aus
 * `apps/web/src/lib/steuersaetze.ts`, der Vorlage für die Nahtstelle Speicherstadt/haben#2804. Sätze und Rechtsstände:
 * `steuersaetze.ts`. Reguläre Sätze brauchen keine Bestätigung; die nach dem deutschen § 24 UStG gibt es hier nicht.
 */
export const steuersatzAnbieterAT = {
  neuerSatz: STEUERSAETZE_AT.find((satz) => satz.kind === "standard" && satz.to === null)!.rate,
  bestaetigung: false,
  /** Alle Sätze der Tabelle, dazu höchstens ein anderer ohne Vorsteuer */
  hoechstensSaetze: TABELLENSAETZE.length + 1,
  merkmal: "Keine Vorsteuer in Haben AT",
  nochNichtAbziehbar: "Haben AT kennt den Satz nicht",
  vorgaben,
  vomBeleg: (date: string): BasisPoints[] => vorgaben(date).map((satz) => satz.rate),
  inTabelle: (rate: BasisPoints): boolean => TABELLENSAETZE.includes(rate),
  fremdText,

  problem(doc: Satzpruefung): string | null {
    // Haben rechnet dort die deutsche Steuer zu 19 oder 7 %; eine österreichische Schuld daraus wäre falsch
    if (doc.reverseCharge) return "Haben AT bucht Reverse Charge und innergemeinschaftlichen Erwerb noch nicht.";
    if (vorgaben(doc.date).length === 0) return `${fremdText(doc.rates, doc.date)}.`;
    const fremd = doc.rates.filter((rate) => !vorgaben(doc.date).some((satz) => satz.rate === rate));
    if (fremd.length === 0) return null;
    if (fremd.some((rate) => !Number.isInteger(rate) || rate <= 0 || rate > CUSTOM_RATE_MAX)) return "Ein Steuersatz liegt zwischen 0,01 und 25 %.";
    if (fremd.length > 1) return "Höchstens ein solcher Satz je Beleg.";
    if (doc.currency !== "EUR" || doc.vorsteuerAbzug) return `${fremdText(fremd, doc.date)}: Wähle 0 % und lass die Steuer im Aufwand.`;
    return null;
  },

  /**
   * Alle österreichischen Sätze tragen im Journal denselben Schlüssel (`VStAndere`), und Haben liest ihn je Beleg als
   * genau einen Satz, etwa beim Skonto. Bis haben-at#43 sie trennt, hält deshalb jeder zweite Satz an, auch einer ohne
   * Abzug, sobald der Beleg überhaupt Vorsteuer trägt.
   */
  mehrereSaetze(saetze: readonly BasisPoints[], mitVorsteuer: boolean): string | null {
    if (!mitVorsteuer) return null;
    const mitSteuer = [...new Set(saetze)].filter((satz) => satz > 0);
    return mitSteuer.length > 1 ? `Haben AT bucht Vorsteuer noch nicht, wenn ein Beleg mehrere Sätze hat (${liste(mitSteuer)})` : null;
  },
};
