import type { BasisPoints, Cents } from "@haben/core";
import { type EmpfaengerUidAngabenAT, type EmpfaengerUidStatusAT, pruefeEmpfaengerUidAT } from "./empfaenger-uid.ts";
import { istKalenderdatum } from "./kilometergeld.ts";
import { LANDESVORGABEN_AT } from "./laendervorgaben.ts";

/** § 11 Abs. 6 UStG 1994; die Betragsgrenze gilt einschließlich. */
export const KLEINBETRAGSGRENZE_AT: Cents = 40_000;
/** § 6 Abs. 1 Z 27 und § 11 UStG 1994. */
export const KLEINUNTERNEHMER_HINWEIS_AT = "Umsatzsteuerfrei aufgrund der Kleinunternehmerregelung gemäß § 6 Abs. 1 Z 27 UStG 1994.";

export type LeistungszeitAT = { art: "datum"; datum: string } | { art: "zeitraum"; von: string; bis: string } | { art: "wie-rechnungsdatum" };

/** Auf der Rechnung tatsächlich ausgewiesene Beträge bzw. Sätze; null bedeutet nicht ausgewiesen. */
export interface RechnungSteuergruppeAT {
  steuersatz: BasisPoints | null;
  netto: Cents | null;
  steuer: Cents | null;
  brutto: Cents | null;
}

export interface RechnungAngabenAT extends Omit<EmpfaengerUidAngabenAT, "vereinfacht"> {
  /** Gewöhnlicher Inlandsumsatz bestätigt; Sonderfälle und unklare Sachverhalte nicht freigeben. */
  fall: "inland" | "sonderfall" | "unbekannt";
  waehrung: string;
  /** Bestätigte steuerliche Behandlung des ganzen Umsatzes, nicht der Jahresumsatz; später aus #31. */
  umsatz: "steuerpflichtig" | "kleinunternehmer" | "unbekannt";
  form: "vollstaendig" | "vereinfacht";
  rechnungsdatum: string | null;
  leistungszeit: LeistungszeitAT | null;
  ausstellerName: string | null;
  ausstellerAnschrift: string | null;
  ausstellerUid: string | null;
  empfaengerName: string | null;
  empfaengerAnschrift: string | null;
  rechnungsnummer: string | null;
  positionen: readonly { bezeichnung: string | null; mengeOderUmfang: string | null }[];
  /** Eine Gruppe je angewandtem Steuersatz; bei Kleinunternehmern eine Gruppe ohne Steuerausweis. */
  steuergruppen: readonly RechnungSteuergruppeAT[];
  /** Der Aufrufer bestätigt, dass ein zutreffender Befreiungshinweis tatsächlich ausgewiesen ist. */
  kleinunternehmerHinweis: boolean;
}

export type RechnungsmerkmalAT =
  | "aussteller-name"
  | "aussteller-anschrift"
  | "rechnungsdatum"
  | "leistungszeit"
  | "positionen"
  | "empfaenger-name"
  | "empfaenger-anschrift"
  | "rechnungsnummer"
  | "aussteller-uid"
  | "empfaenger-uid"
  | "empfaenger-uid-hinweis"
  | "steuerbefreiungshinweis"
  | "steuergruppen"
  | "steuersatz"
  | "entgelt"
  | "steuerbetrag"
  | "brutto";

export type RechnungsMangelAT = RechnungsmerkmalAT | "vereinfachung-unzulaessig" | "kleinunternehmer-steuerausweis" | "betraege-stimmen-nicht-ueberein";
export type RechnungsKlaerungAT = "sonderfall" | "sachverhalt-unbekannt" | "waehrung" | "umsatz-unbekannt" | "bruttobetrag" | "rechtsstand" | "empfaenger-uid";

export interface RechnungsmerkmalePruefungAT {
  status: "ok" | "mangel" | "pruefen";
  /** Gesetzliche Vereinfachung zulässig, unabhängig von der tatsächlich gewählten Form. */
  vereinfachung: "kleinbetrag" | "kleinunternehmer" | null;
  fehlend: readonly RechnungsmerkmalAT[];
  mangel: readonly RechnungsMangelAT[];
  klaerung: readonly RechnungsKlaerungAT[];
  steuerbefreiungHinweis: string | null;
  empfaengerUid: EmpfaengerUidStatusAT | null;
  empfaengerUidHinweis: string | null;
}

function vorhanden(wert: string | null): boolean {
  return wert !== null && wert.trim() !== "";
}

function gueltigerBetrag(wert: Cents | null): wert is Cents {
  return wert !== null && Number.isSafeInteger(wert) && wert >= 0;
}

function leistungsdaten(zeit: LeistungszeitAT | null): string[] {
  if (zeit === null || zeit.art === "wie-rechnungsdatum") return [];
  return zeit.art === "datum" ? [zeit.datum] : [zeit.von, zeit.bis];
}

function leistungszeitGueltig(zeit: LeistungszeitAT): boolean {
  return leistungsdaten(zeit).every(istKalenderdatum) && (zeit.art !== "zeitraum" || zeit.von <= zeit.bis);
}

/** Technische Untergrenze ab 2025; der aktuelle Gesetzesstand hat kein Außerkrafttretensdatum. */
function klaerungsgruende(r: RechnungAngabenAT): RechnungsKlaerungAT[] {
  return [
    ...(r.fall === "sonderfall" ? ["sonderfall" as const] : []),
    ...(r.fall === "unbekannt" ? ["sachverhalt-unbekannt" as const] : []),
    ...(r.waehrung !== "EUR" ? ["waehrung" as const] : []),
    ...(r.umsatz === "unbekannt" ? ["umsatz-unbekannt" as const] : []),
    ...(!gueltigerBetrag(r.bruttobetrag) ? ["bruttobetrag" as const] : []),
    ...([r.rechnungsdatum, ...leistungsdaten(r.leistungszeit)].some((datum) => datum !== null && istKalenderdatum(datum) && datum < "2025-01-01")
      ? ["rechtsstand" as const]
      : []),
  ];
}

function fehlendeGrundmerkmale(r: RechnungAngabenAT): RechnungsmerkmalAT[] {
  return [
    ...(!vorhanden(r.ausstellerName) ? ["aussteller-name" as const] : []),
    ...(!vorhanden(r.ausstellerAnschrift) ? ["aussteller-anschrift" as const] : []),
    ...(!vorhanden(r.rechnungsdatum) ? ["rechnungsdatum" as const] : []),
    ...(r.leistungszeit === null ? ["leistungszeit" as const] : []),
    ...(r.positionen.length === 0 || r.positionen.some((p) => !vorhanden(p.bezeichnung) || !vorhanden(p.mengeOderUmfang)) ? ["positionen" as const] : []),
    ...(r.form === "vollstaendig" ? fehlendeVollstaendigeMerkmale(r) : []),
  ];
}

function fehlendeVollstaendigeMerkmale(r: RechnungAngabenAT): RechnungsmerkmalAT[] {
  return [
    ...(!vorhanden(r.empfaengerName) ? ["empfaenger-name" as const] : []),
    ...(!vorhanden(r.empfaengerAnschrift) ? ["empfaenger-anschrift" as const] : []),
    ...(!vorhanden(r.rechnungsnummer) ? ["rechnungsnummer" as const] : []),
    ...(r.umsatz === "steuerpflichtig" && (r.ausstellerUid === null || LANDESVORGABEN_AT.eigeneUstId.formatieren(r.ausstellerUid) === "")
      ? ["aussteller-uid" as const]
      : []),
  ];
}

function fehlendeSteuermerkmale(r: RechnungAngabenAT): RechnungsmerkmalAT[] {
  if (r.steuergruppen.length === 0) return ["steuergruppen"];
  const fehlt = (feld: keyof RechnungSteuergruppeAT) => r.steuergruppen.some((g) => g[feld] === null);
  const steuerpflichtig = r.umsatz === "steuerpflichtig";
  return [
    ...(steuerpflichtig && fehlt("steuersatz") ? ["steuersatz" as const] : []),
    ...(r.form === "vollstaendig" && fehlt("netto") ? ["entgelt" as const] : []),
    ...(r.form === "vollstaendig" && steuerpflichtig && fehlt("steuer") ? ["steuerbetrag" as const] : []),
    ...(r.form === "vereinfacht" && fehlt("brutto") ? ["brutto" as const] : []),
  ];
}

function betragAlsBigInt(wert: Cents | null): bigint | null {
  return gueltigerBetrag(wert) ? BigInt(wert) : null;
}

function gruppenbetrag(g: RechnungSteuergruppeAT, ku: boolean) {
  const netto = betragAlsBigInt(g.netto);
  const steuer = ku ? 0n : betragAlsBigInt(g.steuer);
  const brutto = betragAlsBigInt(g.brutto);
  const bekannteTeilbetraege = (netto ?? 0n) + (steuer ?? 0n);
  const teilbetraegeVollstaendig = netto !== null && steuer !== null;
  return {
    mindestbetrag: brutto ?? bekannteTeilbetraege,
    vollstaendig: brutto !== null || teilbetraegeVollstaendig,
    widerspruch: brutto !== null && (bekannteTeilbetraege > brutto || (teilbetraegeVollstaendig && bekannteTeilbetraege !== brutto)),
  };
}

function betraegeStimmen(r: RechnungAngabenAT): boolean {
  if (!gueltigerBetrag(r.bruttobetrag)) return false;
  if (r.steuergruppen.length === 0) return true;
  const ku = r.umsatz === "kleinunternehmer";
  const gruppen = r.steuergruppen.map((g) => gruppenbetrag(g, ku));
  if (gruppen.some((g) => g.widerspruch)) return false;
  // Nicht ausgewiesene Beträge können die Untergrenze nur erhöhen. Sind alle Gruppensummen bekannt, muss sie exakt stimmen.
  const mindestsumme = gruppen.reduce((summe, g) => summe + g.mindestbetrag, 0n);
  const gesamtbetrag = BigInt(r.bruttobetrag);
  return mindestsumme === gesamtbetrag || (mindestsumme < gesamtbetrag && gruppen.some((g) => !g.vollstaendig));
}

function steuermaengel(r: RechnungAngabenAT): RechnungsMangelAT[] {
  const steuerpflichtig = r.umsatz === "steuerpflichtig";
  const ungueltig = (g: RechnungSteuergruppeAT, feld: "netto" | "steuer" | "brutto") => g[feld] !== null && !gueltigerBetrag(g[feld]);
  const saetze = r.steuergruppen.map((g) => g.steuersatz).filter((satz) => satz !== null);
  return [
    ...(steuerpflichtig && saetze.some((satz) => !Number.isSafeInteger(satz) || satz <= 0 || satz > 10_000) ? ["steuersatz" as const] : []),
    ...(new Set(saetze).size !== saetze.length || (!steuerpflichtig && r.steuergruppen.length > 1) ? ["steuergruppen" as const] : []),
    ...(r.steuergruppen.some((g) => ungueltig(g, "netto")) ? ["entgelt" as const] : []),
    ...(r.steuergruppen.some((g) => ungueltig(g, "steuer")) ? ["steuerbetrag" as const] : []),
    ...(r.steuergruppen.some((g) => ungueltig(g, "brutto")) ? ["brutto" as const] : []),
    ...(!steuerpflichtig && r.steuergruppen.some((g) => g.steuer !== null || (g.steuersatz !== null && g.steuersatz !== 0))
      ? ["kleinunternehmer-steuerausweis" as const]
      : []),
    ...(!betraegeStimmen(r) ? ["betraege-stimmen-nicht-ueberein" as const] : []),
  ];
}

/**
 * Gesetzliche Merkmale gewöhnlicher österreichischer Inlandsrechnungen (#39), Rechtsstand ab 2025 (geprüft am 18.12.2026):
 * § 11 Abs. 1 Z 3, Abs. 5 und 6 UStG 1994, § 6 Abs. 1 Z 27 UStG 1994,
 * https://www.ris.bka.gv.at/eli/bgbl/1994/663/P11/NOR40263527 (1.1.–23.12.2025)
 * https://www.ris.bka.gv.at/eli/bgbl/1994/663/P11/NOR40273699 (ab 24.12.2025).
 * Der Aufrufer bestätigt Umsatzart, die tatsächlich zutreffenden Sätze und die Angaben zum Leistungsbezug.
 * Geprüft werden die gesetzlichen Merkmale, keine steuerliche Anerkennung, Nummerneindeutigkeit oder XML-Regeln.
 */
export function pruefeRechnungsmerkmaleAT(r: RechnungAngabenAT): RechnungsmerkmalePruefungAT {
  const klaerung = klaerungsgruende(r);
  if (klaerung.length > 0 || !gueltigerBetrag(r.bruttobetrag)) {
    return {
      status: "pruefen",
      vereinfachung: null,
      fehlend: [],
      mangel: [],
      klaerung,
      steuerbefreiungHinweis: null,
      empfaengerUid: null,
      empfaengerUidHinweis: null,
    };
  }
  const ku = r.umsatz === "kleinunternehmer";
  const vereinfachung = ku ? "kleinunternehmer" : r.bruttobetrag <= KLEINBETRAGSGRENZE_AT ? "kleinbetrag" : null;
  const vereinfacht = r.form === "vereinfacht";
  const uid = pruefeEmpfaengerUidAT({ ...r, vereinfacht: vereinfacht && vereinfachung !== null });
  const fehlend: RechnungsmerkmalAT[] = [
    ...fehlendeGrundmerkmale(r),
    ...fehlendeSteuermerkmale(r),
    ...(ku && !r.kleinunternehmerHinweis ? ["steuerbefreiungshinweis" as const] : []),
    ...(uid.status === "fehlt" ? ["empfaenger-uid" as const] : []),
    ...(uid.status === "hinweis-fehlt" ? ["empfaenger-uid-hinweis" as const] : []),
  ];
  const mangel: RechnungsMangelAT[] = [
    ...(vereinfacht && vereinfachung === null ? ["vereinfachung-unzulaessig" as const] : []),
    ...(!ku && r.kleinunternehmerHinweis ? ["steuerbefreiungshinweis" as const] : []),
    ...(vorhanden(r.rechnungsdatum) && r.rechnungsdatum !== null && !istKalenderdatum(r.rechnungsdatum) ? ["rechnungsdatum" as const] : []),
    ...(r.leistungszeit !== null && !leistungszeitGueltig(r.leistungszeit) ? ["leistungszeit" as const] : []),
    ...(r.form === "vollstaendig" && !ku && r.ausstellerUid !== null && LANDESVORGABEN_AT.eigeneUstId.fehler(r.ausstellerUid) !== null
      ? ["aussteller-uid" as const]
      : []),
    ...steuermaengel(r),
  ];
  return {
    status: uid.status === "pruefen" ? "pruefen" : fehlend.length > 0 || mangel.length > 0 ? "mangel" : "ok",
    vereinfachung,
    fehlend,
    mangel,
    klaerung: uid.status === "pruefen" ? ["empfaenger-uid"] : [],
    steuerbefreiungHinweis: ku ? KLEINUNTERNEHMER_HINWEIS_AT : null,
    empfaengerUid: uid.status,
    empfaengerUidHinweis: uid.hinweis,
  };
}
