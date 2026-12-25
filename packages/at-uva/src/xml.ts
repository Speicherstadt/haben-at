import type { Cents } from "@haben/core";
import { merkmale, type U30Betraege, type U30Kennzahl } from "./kennzahlen.ts";
import { istFastnr, pruefeU30, type UvaFehler } from "./pruefung.ts";
import type { U30 } from "./u30.ts";
import { uvaMonate } from "./zeitraum.ts";

export interface U30Paket {
  /** Steuernummer des Übermittlers; in eigener Sache dieselbe wie `fastnr` */
  readonly identifikationsbegriff: string;
  /** Frei vergeben, 1 bis 999999999 */
  readonly paketNr: number;
  /** Frei vergeben, 1 bis 999999999 */
  readonly satzNr: number;
  /** Erstellung nach österreichischer Uhr; das Datum gilt auch als heute für die Prüfregeln */
  readonly erstellt: { readonly datum: string; readonly uhrzeit: string };
}

export type U30XmlErgebnis = { art: "ok"; xml: string } | { art: "fehler"; fehler: UvaFehler[] };

const element = (name: string, inhalt: string, attribute = "") => `<${name}${attribute}>${inhalt}</${name}>`;

/** Ein Block entfällt, wenn nichts darin steht */
const block = (name: string, teile: readonly string[]) => (teile.some(Boolean) ? element(name, teile.join("")) : "");

/** Euro mit Punkt und zwei Stellen, ohne Umweg über Kommazahlen */
function euro(betrag: Cents): string {
  const cent = String(Math.abs(betrag)).padStart(3, "0");
  return `${betrag < 0 ? "-" : ""}${cent.slice(0, -2)}.${cent.slice(-2)}`;
}

/**
 * Text für XML. Alles außerhalb von ASCII wird zur Zeichenreferenz: Der Webservice verlangt UTF-8, das Beispiel des BMF
 * deklariert iso-8859-1; so ist der Inhalt in beiden gleich.
 */
const maskiere = (text: string) => text.replace(/[&<>]|[^\x20-\x7E]/gu, (zeichen) => `&#${zeichen.codePointAt(0)};`);

const kennzahlen = (betraege: U30Betraege, reihenfolge: readonly U30Kennzahl[]) =>
  reihenfolge
    .filter((kennzahl) => betraege[kennzahl] !== undefined && (betraege[kennzahl] !== 0 || merkmale(kennzahl).nullErlaubt))
    .map((kennzahl) => element(`KZ${kennzahl}`, euro(betraege[kennzahl]!), ' type="kz"'))
    .join("");

/** Das XML ohne Prüfung, in der Reihenfolge der XSD. Nur für `u30Xml` und den Rundlauf mit dem Beispiel des BMF. */
export function schreibeU30({ zeitraum, fastnr, betraege, vst, are, repo, kundeninfo }: U30, paket: U30Paket): string {
  const { von, bis } = uvaMonate(zeitraum);
  const kz = (...reihenfolge: U30Kennzahl[]) => kennzahlen(betraege, reihenfolge);
  const infoDaten = block("INFO_DATEN", [
    element("ART_IDENTIFIKATIONSBEGRIFF", "FASTNR"),
    element("IDENTIFIKATIONSBEGRIFF", paket.identifikationsbegriff),
    element("PAKET_NR", String(paket.paketNr)),
    element("DATUM_ERSTELLUNG", paket.erstellt.datum, ' type="datum"'),
    element("UHRZEIT_ERSTELLUNG", paket.erstellt.uhrzeit, ' type="uhrzeit"'),
    element("ANZAHL_ERKLAERUNGEN", "1"),
  ]);
  const allgemein = block("ALLGEMEINE_DATEN", [
    element("ANBRINGEN", "U30"),
    element("ZRVON", von, ' type="jahrmonat"'),
    element("ZRBIS", bis, ' type="jahrmonat"'),
    element("FASTNR", fastnr),
    kundeninfo === undefined ? "" : element("KUNDENINFO", maskiere(kundeninfo)),
  ]);
  const umsaetze = block("LIEFERUNGEN_LEISTUNGEN_EIGENVERBRAUCH", [
    kz("000", "001", "021"),
    block("STEUERFREI", [kz("011", "012", "015", "017", "018", "019", "016"), vst === undefined ? "" : element("VST", vst), kz("020")]),
    block("VERSTEUERT", [kz("022", "124", "029", "006", "037", "052", "007", "056", "057", "048", "044", "032")]),
  ]);
  const erwerbe = block("INNERGEMEINSCHAFTLICHE_ERWERBE", [kz("070", "071"), block("VERSTEUERT_IGE", [kz("072", "125", "073", "008", "088", "076", "077")])]);
  const vorsteuer = block("VORSTEUER", [
    kz("060", "061", "083", "065", "066", "082", "087", "089", "064", "062", "063", "067", "090"),
    are ? element("ARE", "J") : "",
    repo ? element("REPO", "J") : "",
  ]);
  const erklaerung = element("ERKLAERUNG", [element("SATZNR", String(paket.satzNr)), allgemein, umsaetze, erwerbe, vorsteuer].join(""), ' art="U30"');
  return `<?xml version="1.0" encoding="iso-8859-1"?>${element("ERKLAERUNGS_UEBERMITTLUNG", infoDaten + erklaerung)}`;
}

const istLaufnummer = (nummer: number) => Number.isInteger(nummer) && nummer >= 1 && nummer <= 999_999_999;

function istDatum(text: string): boolean {
  const datum = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(datum.getTime()) && datum.toISOString().slice(0, 10) === text;
}

function pruefePaket({ identifikationsbegriff, paketNr, satzNr, erstellt }: U30Paket): UvaFehler[] {
  const pruefungen: [boolean, string][] = [
    [istFastnr(identifikationsbegriff), "Die Steuernummer des Übermittlers muss aus 9 Ziffern bestehen und gültig sein."],
    [istLaufnummer(paketNr) && istLaufnummer(satzNr), "Paket- und Satznummer müssen zwischen 1 und 999999999 liegen."],
    [istDatum(erstellt.datum) && /^([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$/.test(erstellt.uhrzeit), "Datum oder Uhrzeit der Erstellung ist ungültig."],
  ];
  return pruefungen.flatMap(([gueltig, text]) => (gueltig ? [] : [{ regel: "paket", text, kennzahlen: [] }]));
}

/**
 * Das XML einer Voranmeldung für den File Upload (`art` U30). Es entsteht nur, wenn `pruefeU30` nichts findet; sonst
 * kommen die Fehler zurück. Die XSD ab 01/2022 und ab 07/2026 unterscheiden sich nur in den Kennzahlen 124 und 125, die
 * die Prüfung vor 07/2026 ablehnt; ein XML für einen älteren Zeitraum passt deshalb zu beiden.
 */
export function u30Xml(u30: U30, paket: U30Paket): U30XmlErgebnis {
  const fehler = [...pruefePaket(paket), ...pruefeU30(u30, paket.erstellt.datum)];
  return fehler.length > 0 ? { art: "fehler", fehler } : { art: "ok", xml: schreibeU30(u30, paket) };
}
