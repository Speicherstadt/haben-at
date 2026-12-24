import { steuersatzAnbieterAT } from "@haben/at";
import * as core from "@haben/core";
import { type BasisPoints, CUSTOM_RATE_LABEL, type TaxRatePeriod } from "@haben/core";
import { land } from "./land.ts";

/*
 * Haben AT (haben-at#77): Steuersätze am Eingangsbeleg nach `land`. Formular, Prüfung, Bestätigung und Auslesung holen die
 * Sätze hier statt aus @haben/core; für Deutschland sind es dieselben Funktionen. Zeigt die Umsetzung, welche Form passt,
 * wird daraus die Nahtstelle Speicherstadt/haben#2804.
 */

export interface SteuersatzAnbieter {
  /** Satz einer neuen Position */
  neuerSatz: BasisPoints;
  /** Gibt es eigene Sätze, die erst mit Bestätigung Vorsteuer sind (§ 24 UStG)? */
  bestaetigung: boolean;
  /** Wie viele Sätze ein Beleg höchstens hat */
  hoechstensSaetze: number;
  /** Merkmal am Feld, wenn der Satz am Tag der Leistung keine Vorgabe ist */
  merkmal: string;
  /** Warum die Steuer eines solchen Satzes nicht als Vorsteuer zählt */
  nochNichtAbziehbar: string;
  /** Die Sätze, die am Tag der Leistung galten; leer ohne Rechtsstand */
  vorgaben(date: string): TaxRatePeriod[];
  /** Was „Steuersatz vom Beleg“ anbietet */
  vomBeleg(date: string): readonly BasisPoints[];
  /** Galt der Satz irgendwann? */
  inTabelle(rate: BasisPoints): boolean;
  /** Hinweis der Auslesung zu Sätzen ohne Vorgabe; null, wenn die Bestätigung gilt */
  fremdText(rates: readonly BasisPoints[], date: string): string | null;
  problem(doc: Parameters<typeof core.customRateProblem>[0]): string | null;
  /** Was gegen mehrere Sätze an einem Beleg spricht, der Vorsteuer trägt */
  mehrereSaetze(rates: readonly BasisPoints[], mitVorsteuer: boolean): string | null;
}

const steuersatzAnbieterDE: SteuersatzAnbieter = {
  neuerSatz: 1900,
  bestaetigung: true,
  // 19, 7, 0 % und höchstens ein eigener Satz (#696)
  hoechstensSaetze: 4,
  merkmal: CUSTOM_RATE_LABEL,
  nochNichtAbziehbar: "erst mit Bestätigung nach § 24 UStG",
  vorgaben: (date) => core.taxRatesOn(date),
  vomBeleg: () => [1900, 700, 0],
  inTabelle: core.isTableRate,
  fremdText: () => null,
  problem: core.customRateProblem,
  mehrereSaetze: () => null,
};

export const steuersaetze: SteuersatzAnbieter = land.inland === "AT" ? steuersatzAnbieterAT : steuersatzAnbieterDE;

export const { neuerSatz, vomBeleg: saetzeVomBeleg } = steuersaetze;

/** Wie `taxRatesOn` in @haben/core. § 13b und Erwerb (`selfAssessed`) bucht Haben AT noch nicht, dort bleiben die Sätze von Haben */
export const taxRatesOn = (date: string, selfAssessed = false): TaxRatePeriod[] => (selfAssessed ? core.taxRatesOn(date, true) : steuersaetze.vorgaben(date));

/** Wie `isCustomRate` in @haben/core: am Tag der Leistung keine Vorgabe */
export const isCustomRate = (rate: BasisPoints, date: string, selfAssessed = false): boolean =>
  !taxRatesOn(date, selfAssessed).some((entry) => entry.rate === rate);
