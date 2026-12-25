import type { Cents } from "@haben/core";

/** § 11 Abs. 1 Z 3 lit. b UStG 1994; die Grenze gilt ausschließlich für einen höheren Bruttobetrag. */
export const EMPFAENGER_UID_GRENZE_AT: Cents = 1_000_000;
export const EMPFAENGER_UID_HINWEIS_AT = "Keine UID angegeben";

export type EmpfaengerUidAT =
  | { art: "angegeben"; uid: string }
  | { art: "keine-gueltige-uid" | "nicht-bekanntgegeben"; hinweisVorhanden: boolean }
  | { art: "fehlt" | "unbekannt" };

/** Nur gewöhnliche Inlandsrechnungen in EUR; null bedeutet eine nicht bekannte Voraussetzung. */
export interface EmpfaengerUidAngabenAT {
  bruttobetrag: Cents | null;
  /** Die vereinfachte Form muss bereits als zulässig beurteilt sein (§ 11 Abs. 6). */
  vereinfacht: boolean | null;
  /** Wohnsitz, Sitz, gewöhnlicher Aufenthalt oder Betriebsstätte des Ausstellers im Inland. */
  ausstellerInland: boolean | null;
  /** Tatsächlicher Bezug der Leistung für das Unternehmen, nicht aus Anschrift oder UID hergeleitet. */
  unternehmerischerBezug: boolean | null;
  empfaengerUid: EmpfaengerUidAT;
}

export type EmpfaengerUidStatusAT = "nicht-erforderlich" | "angegeben" | "fehlt" | "hinweis" | "hinweis-fehlt" | "pruefen";

export interface EmpfaengerUidPruefungAT {
  status: EmpfaengerUidStatusAT;
  hinweis: string | null;
}

/**
 * § 11 Abs. 1 Z 3 lit. b und Abs. 6 UStG 1994; UStR 2000 Rz 1554.
 * https://www.ris.bka.gv.at/eli/bgbl/1994/663/P11/NOR40273699
 * https://findok.bmf.gv.at/findok/?segmentId=7cb11139-3a22-4581-aafe-3e3c42c75f01
 * Eine angegebene UID ist vom Aufrufer als solche zugeordnet (auch eine ausländische UID). Keine behördliche
 * Bestätigung (#18), keine Feststellung eines Vorsteuerabzugs; der Ersatzhinweis gilt nur bei bestätigtem Sachverhalt.
 */
export function pruefeEmpfaengerUidAT(angaben: EmpfaengerUidAngabenAT): EmpfaengerUidPruefungAT {
  const { bruttobetrag, vereinfacht, ausstellerInland, unternehmerischerBezug, empfaengerUid } = angaben;
  if (bruttobetrag === null || !Number.isSafeInteger(bruttobetrag) || bruttobetrag < 0) return { status: "pruefen", hinweis: null };
  if (bruttobetrag <= EMPFAENGER_UID_GRENZE_AT || vereinfacht === true || ausstellerInland === false || unternehmerischerBezug === false) {
    return { status: "nicht-erforderlich", hinweis: null };
  }
  if (vereinfacht === null || ausstellerInland === null || unternehmerischerBezug === null) return { status: "pruefen", hinweis: null };
  switch (empfaengerUid.art) {
    case "angegeben": {
      const uid = empfaengerUid.uid.trim();
      return { status: uid !== "" && uid.toLowerCase() !== EMPFAENGER_UID_HINWEIS_AT.toLowerCase() ? "angegeben" : "fehlt", hinweis: null };
    }
    case "keine-gueltige-uid":
    case "nicht-bekanntgegeben":
      return { status: empfaengerUid.hinweisVorhanden ? "hinweis" : "hinweis-fehlt", hinweis: EMPFAENGER_UID_HINWEIS_AT };
    case "fehlt":
      return { status: "fehlt", hinweis: null };
    case "unbekannt":
      return { status: "pruefen", hinweis: null };
  }
}
