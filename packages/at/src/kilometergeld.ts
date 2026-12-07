import type { Cents } from "@haben/core";
import { FAHRZEUGE_AT, type FahrzeugAT, KILOMETERGELD_STAENDE } from "./kilometergeld-saetze.ts";

export interface Kilometersatz {
  satz: Cents;
  /** Kennung des Rechtsstands aus KILOMETERGELD_STAENDE */
  stand: string;
}

export function istFahrzeugAT(wert: string): wert is FahrzeugAT {
  return (FAHRZEUGE_AT as readonly string[]).includes(wert);
}

/** Echtes Kalenderdatum in der Form JJJJ-MM-TT, also nicht 2025-02-30 */
export function istKalenderdatum(datum: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) return false;
  const tag = new Date(`${datum}T00:00:00Z`);
  return !Number.isNaN(tag.getTime()) && tag.toISOString().slice(0, 10) === datum;
}

/**
 * Kilometergeld je Kilometer für eine Fahrt am Datum. Kein Ergebnis bei ungültigem Datum, unbekannter Fahrzeugart oder
 * einem Datum ohne Rechtsstand: Ein ersatzweiser Satz (etwa der deutsche oder der des Vorjahres) wäre falsch.
 */
export function kilometersatz(datum: string, fahrzeug: string): Kilometersatz | null {
  if (!istKalenderdatum(datum) || !istFahrzeugAT(fahrzeug)) return null;
  // ISO-Daten lassen sich als Text vergleichen
  const stand = KILOMETERGELD_STAENDE.find((s) => s.gueltigAb <= datum && datum <= s.gueltigBis);
  return stand ? { satz: stand.saetze[fahrzeug], stand: stand.id } : null;
}

/** Betrag einer Fahrt, gerundet auf Cent wie fahrtBetrag in Haben; null, wenn es keinen Satz gibt */
export function kilometergeld(km: number, datum: string, fahrzeug: string): Cents | null {
  const satz = kilometersatz(datum, fahrzeug);
  if (!satz) return null;
  return km > 0 ? Math.round(km * satz.satz) : 0;
}
