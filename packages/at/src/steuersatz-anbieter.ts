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

/** Warum diese Sätze am Tag der Leistung keine österreichischen sind; ohne Rechtsstand rechnet Haben AT gar nicht */
function fremdText(saetze: readonly BasisPoints[], date: string): string {
  if (vorgaben(date).length === 0) return "Für Leistungen vor 2025 kennt Haben AT keine Steuersätze";
  return `${liste(saetze)}: Das ist am Tag der Leistung kein österreichischer Steuersatz. Ausländische Umsatzsteuer ist keine Vorsteuer`;
}

/**
 * Steuersätze am Eingangsbeleg für Haben AT (haben-at#77), in der Form `SteuersatzAnbieter` aus
 * `apps/web/src/lib/steuersaetze.ts`, der Vorlage für die Nahtstelle Speicherstadt/haben#2804. Sätze und Rechtsstände:
 * `steuersaetze.ts`. Reguläre Sätze brauchen keine Bestätigung; die nach dem deutschen § 24 UStG gibt es hier nicht.
 */
export const steuersatzAnbieterAT = {
  neuerSatz: 2000,
  bestaetigung: false,
  /** 20, 10, 13, 4,9 und 0 %, dazu höchstens ein ausländischer Satz ohne Vorsteuer */
  hoechstensSaetze: 6,
  merkmal: "Kein österreichischer Satz",
  nochNichtAbziehbar: "kein österreichischer Satz",
  vorgaben,
  vomBeleg: (date: string): BasisPoints[] => vorgaben(date).map((satz) => satz.rate),
  inTabelle: (rate: BasisPoints): boolean => STEUERSAETZE_AT.some((satz) => satz.rate === rate),
  fremdText,

  problem(doc: Satzpruefung): string | null {
    // Haben rechnet dort die deutsche Steuer zu 19 oder 7 %; eine österreichische Schuld daraus wäre falsch
    if (doc.reverseCharge) return "Haben AT bucht Reverse Charge und innergemeinschaftlichen Erwerb noch nicht.";
    if (vorgaben(doc.date).length === 0) return `${fremdText(doc.rates, doc.date)}.`;
    const fremd = doc.rates.filter((rate) => !vorgaben(doc.date).some((satz) => satz.rate === rate));
    if (fremd.length === 0) return null;
    if (fremd.some((rate) => !Number.isInteger(rate) || rate <= 0 || rate > CUSTOM_RATE_MAX)) return "Ein Steuersatz liegt zwischen 0,01 und 25 %.";
    if (fremd.length > 1) return "Höchstens ein ausländischer Satz je Beleg.";
    if (doc.currency !== "EUR" || doc.vorsteuerAbzug) return `${fremdText(fremd, doc.date)}: Wähle 0 % und lass die Steuer im Aufwand.`;
    return null;
  },

  /**
   * Alle österreichischen Sätze tragen im Journal denselben Schlüssel (`VStAndere`). Bis haben-at#43 sie trennt, ließen
   * sich zwei Sätze mit Vorsteuer dort nicht mehr auseinanderhalten; `saetze` sind die mit abziehbarer Steuer.
   */
  mehrereSaetze(saetze: readonly BasisPoints[]): string | null {
    const mitSteuer = saetze.filter((satz) => satz > 0);
    return mitSteuer.length > 1 ? `Haben AT bucht noch nicht mehrere Sätze mit Vorsteuer an einem Beleg (${liste(mitSteuer)})` : null;
  },
};
