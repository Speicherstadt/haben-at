import { type Cents, kalenderjahr } from "@haben/core";
import { istKalenderdatum } from "./kilometergeld.ts";

// § 13 EStG 1988 idF BGBl. I Nr. 10/2022. Anwendungsbeginn ab 2023 nach § 124b Z 387 EStG 1988.
// https://ris.bka.gv.at/eli/bgbl/1988/400/P13/NOR40241821
// https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=124b
const GWG_GRENZE: Cents = 100_000;

export type GwgZahlung = { art: "offen"; datum: null } | { art: "teilzahlungen"; datum: null } | { art: "einmalig"; datum: string };

export interface GwgAnlage {
  /** Anschaffungs- oder Herstellungsdatum (JJJJ-MM-TT). */
  anschaffungsdatum: string;
  nettokosten: Cents;
  umsatzsteuer: Cents;
  /** Grundsätzlich abzugsfähige Vorsteuer, auch wenn sie noch nicht freigegeben ist (#37). */
  abziehbareVorsteuer: Cents;
  /**
   * True, wenn die entgeltliche Überlassung nach § 13 EStG die GWG-Sofortabschreibung ausschließt.
   * Die fachliche Einordnung erfolgt vor dem Aufruf (EStR Rz 3895).
   * https://findok.bmf.gv.at/findok/volltext?segmentId=82635c96-c216-41ce-a45c-ed88b4bcd843
   */
  entgeltlicheUeberlassung: boolean;
  sofortabschreibung: boolean;
  /** Tatsächlicher Zahlungsstand; einmalig bedeutet vollständige Zahlung in einem Vorgang. */
  zahlung: GwgZahlung;
}

export interface GwgErgebnis {
  kosten: Cents;
  /** Null bei nicht unterstütztem Rechtsstand; sonst die grundsätzliche Zulässigkeit. */
  zulaessig: boolean | null;
  /** Null bei nicht unterstützter Berechnung, nicht mit einem Abzug von 0 Cent gleichsetzen. */
  abzug: Cents | null;
  abzugsjahr: number | null;
  grund:
    | "rechtsstand-nicht-unterstuetzt"
    | "grenze-ueberschritten"
    | "entgeltliche-ueberlassung"
    | "wahlrecht-nicht-ausgeuebt"
    | "zahlung-nicht-unterstuetzt"
    | "offen"
    | null;
}

function gueltigesDatum(datum: string): boolean {
  return typeof datum === "string" && istKalenderdatum(datum) && !datum.startsWith("0000-");
}

function gueltigeZahlung(zahlung: GwgZahlung): boolean {
  if (!zahlung) return false;
  if (zahlung.art === "einmalig") return gueltigesDatum(zahlung.datum);
  return (zahlung.art === "offen" || zahlung.art === "teilzahlungen") && zahlung.datum === null;
}

/**
 * GWG nach § 13 EStG für ein abnutzbares, vollständig betrieblich genutztes Anlagegut bei
 * Einnahmen-Ausgaben-Rechnung im Kalenderwirtschaftsjahr. Die Kosten einer wirtschaftlichen Einheit
 * und die grundsätzliche Vorsteuerabzugsberechtigung sind vor dem Aufruf fachlich zu bestimmen.
 * Nicht berücksichtigt: gemischte Nutzung, Einlagen, Vorsteuerberichtigungen und Sonderfälle der Kostenbasis.
 * Ein Anlagenobjekt gemäß GwgAnlage wird vorausgesetzt.
 * Vorauszahlungen setzen einen im Zahlungszeitpunkt erwartbaren betrieblichen Zusammenhang und einen
 * wirtschaftlich begründeten Zahlungsgrund und Betrag voraus. Beim Aufruf müssen das konkrete Anlagegut,
 * die Gesamtkosten, die Zuordnung der Zahlung und das Datum des steuerlichen Abflusses feststehen.
 * `sofortabschreibung` gibt an, ob das Wahlrecht ausgeübt wurde. Unzugeordnete Beträge oder Beträge unter
 * fortbestehender wirtschaftlicher Verfügungsmacht qualifizieren sich nicht. Auch bei Guthaben beurteilt der
 * Aufrufer Abfluss und Zuordnung. Die Funktion wertet das Zahlungsmittel nicht aus.
 * Ungültige Feldwerte ergeben null; nicht unterstützte Rechtsstände oder Zahlungsfälle werden ausgewiesen.
 * Das Ergebnis ist keine Buchung und darf nicht zusätzlich zur regulären AfA angesetzt werden.
 */
export function gwgSofortabschreibung(anlage: GwgAnlage): GwgErgebnis | null {
  const { anschaffungsdatum, nettokosten, umsatzsteuer, abziehbareVorsteuer, entgeltlicheUeberlassung, sofortabschreibung, zahlung } = anlage;
  if (![nettokosten, umsatzsteuer, abziehbareVorsteuer].every((betrag) => Number.isSafeInteger(betrag) && betrag >= 0)) return null;
  if (abziehbareVorsteuer > umsatzsteuer || !gueltigesDatum(anschaffungsdatum) || !gueltigeZahlung(zahlung)) return null;
  if (typeof entgeltlicheUeberlassung !== "boolean" || typeof sofortabschreibung !== "boolean") return null;

  // § 6 Z 11 EStG: Nur nicht abzugsfähige Vorsteuer erhöht die Anschaffungs- oder Herstellungskosten.
  // https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=6
  const kosten = nettokosten + (umsatzsteuer - abziehbareVorsteuer);
  if (!Number.isSafeInteger(kosten)) return null;

  const ohneAbzug = { kosten, abzug: 0, abzugsjahr: null };
  if (anschaffungsdatum < "2023-01-01" || (zahlung.art === "einmalig" && zahlung.datum < "2023-01-01")) {
    return { ...ohneAbzug, zulaessig: null, abzug: null, grund: "rechtsstand-nicht-unterstuetzt" };
  }
  if (kosten > GWG_GRENZE) return { ...ohneAbzug, zulaessig: false, grund: "grenze-ueberschritten" };
  if (entgeltlicheUeberlassung) return { ...ohneAbzug, zulaessig: false, grund: "entgeltliche-ueberlassung" };
  if (!sofortabschreibung) return { ...ohneAbzug, zulaessig: true, grund: "wahlrecht-nicht-ausgeuebt" };
  if (zahlung.art === "offen") return { ...ohneAbzug, zulaessig: true, grund: "offen" };
  if (zahlung.art === "teilzahlungen") {
    return { ...ohneAbzug, zulaessig: true, abzug: null, grund: "zahlung-nicht-unterstuetzt" };
  }

  // § 13 EStG und EStR Rz 1473, 3896 und 4623: Auch bei zuordenbarer vollständiger Vorauszahlung zählt das Zahlungsjahr.
  // https://ris.bka.gv.at/eli/bgbl/1988/400/P13/NOR40241821
  // https://findok.bmf.gv.at/findok/volltext?segmentId=af531351-0c63-434c-bb8b-9bdca2368bf5 (Rz 1473)
  // https://findok.bmf.gv.at/findok/volltext?segmentId=82635c96-c216-41ce-a45c-ed88b4bcd843 (Rz 3896)
  // https://findok.bmf.gv.at/findok/volltext?segmentId=75723e4b-afa1-46ae-be0f-c0682cb9cecb (Rz 4623)
  return { kosten, zulaessig: true, abzug: kosten, abzugsjahr: kosten === 0 ? null : kalenderjahr(zahlung.datum), grund: null };
}
