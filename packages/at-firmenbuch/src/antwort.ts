import { XMLParser } from "fast-xml-parser";
import { normalisiereFirmenbuchnummer } from "./firmenbuchnummer.ts";

/**
 * Antworten der Firmenbuch-Schnittstelle (HVD) lesen. Aufbau nach `sucheFirmaResponse.xsd` und `auszugResponse_v2.xsd`
 * des BMJ. Übernommen wird nur, was ein Kontakt braucht; die Rohantwort bleibt für den Nachweis vollständig erhalten.
 * Organe und Personen der Kurzinformation (`FUN`, `PER`) liest das Paket bewusst nicht aus.
 */

export interface CodeText {
  code: string;
  text: string;
}

export interface Treffer {
  /** ohne Leerzeichen, etwa „123456a“ */
  fnr: string;
  /** wie vom Firmenbuch geliefert, etwa leer, „gelöscht“ oder „historisch“ */
  status: string;
  /** Firmenwortlaut, mehrzeilige Bezeichnungen mit Leerzeichen verbunden */
  name: string;
  sitz: string;
  rechtsform: CodeText | null;
  gericht: CodeText | null;
}

/**
 * Geschäftsanschrift (Datengruppe DKZ03). Das Firmenbuch führt sie entweder gegliedert oder als freie Zeilen (`STELLE`);
 * freie Zeilen stehen mit Komma verbunden in `strasse`, die übrigen Teile bleiben dann leer.
 */
export interface Anschrift {
  strasse: string;
  hausnummer: string;
  stiege: string;
  tuer: string;
  plz: string;
  ort: string;
  /** dreistelliger Ländercode, etwa „AUT“ */
  staat: string;
}

export interface Kurzinformation {
  fnr: string;
  name: string;
  rechtsform: CodeText | null;
  sitz: string | null;
  anschrift: Anschrift | null;
  /** Die Datengruppen tragen die Vollzugsnummer der Firmenlöschung (MIT_FIRMA_GELOESCHT_DURCH_VNR) */
  geloescht: boolean;
  /** European Unique Identifier der Hauptniederlassung */
  euid: string | null;
  stichtag: string | null;
  abfragezeitpunkt: string | null;
}

export type GelesenerInhalt =
  | { art: "treffer"; treffer: Treffer[] }
  | { art: "kurzinformation"; kurzinformation: Kurzinformation }
  | { art: "fault"; text: string }
  | { art: "unlesbar" };

// Listen, die auch mit nur einem Eintrag als Liste kommen sollen
const LISTEN = new Set(["ERGEBNIS", "NAME", "BEZEICHNUNG", "STELLE", "FI_DKZ02", "FI_DKZ03", "FI_DKZ06", "FI_DKZ07"]);

const parser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  // Firmenbuchnummer, PLZ und Codes wie „007“ bleiben Text; führende Nullen gingen sonst verloren
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name, jpath, _blatt, attribut) => !attribut && (LISTEN.has(name) || String(jpath).endsWith("AUSZUG_V2_RESPONSE.EUID")),
});

type Knoten = Record<string, unknown>;

const knoten = (wert: unknown): Knoten | undefined => (wert && typeof wert === "object" && !Array.isArray(wert) ? (wert as Knoten) : undefined);
const liste = (wert: unknown): Knoten[] => (Array.isArray(wert) ? wert.map(knoten).filter((k): k is Knoten => k !== undefined) : []);

/** Text eines Elements; mit Attributen (etwa xml:lang) steht er unter #text */
function text(wert: unknown): string {
  if (typeof wert === "string") return wert.trim();
  const k = knoten(wert);
  return typeof k?.["#text"] === "string" ? k["#text"].trim() : "";
}

const zeilen = (wert: unknown, trenner: string): string => (Array.isArray(wert) ? wert : []).map(text).filter(Boolean).join(trenner);

function codeText(wert: unknown): CodeText | null {
  const k = knoten(wert);
  const code = text(k?.CODE);
  return k && code ? { code, text: text(k.TEXT) } : null;
}

function treffer(k: Knoten): Treffer {
  const fnr = text(k.FNR);
  return {
    fnr: normalisiereFirmenbuchnummer(fnr) ?? fnr,
    status: text(k.STATUS),
    name: zeilen(k.NAME, " "),
    sitz: text(k.SITZ),
    rechtsform: codeText(k.RECHTSFORM),
    gericht: codeText(k.GERICHT),
  };
}

/**
 * XSD: AUFRECHT ist optional und xs:boolean. Einen Standardwert nennt sie nicht; angenommen ist, dass eine Datengruppe
 * ohne Angabe aufrecht ist (die Beispiele der Beschreibung tragen das Attribut immer).
 */
const istAufrecht = (gruppe: Knoten): boolean => !["false", "0"].includes(text(gruppe["@_AUFRECHT"]));

/** Die aktuelle Datengruppe; überschriebene Fassungen zählen nicht */
const aufrecht = (gruppen: unknown): Knoten | undefined => liste(gruppen).find(istAufrecht);

function anschrift(k: Knoten | undefined): Anschrift | null {
  if (!k) return null;
  const frei = zeilen(k.STELLE, ", ");
  return {
    strasse: frei || text(k.STRASSE),
    hausnummer: frei ? "" : text(k.HAUSNUMMER),
    stiege: frei ? "" : text(k.STIEGE),
    tuer: frei ? "" : text(k.TUERNUMMER),
    plz: text(k.PLZ),
    ort: text(k.ORT),
    staat: text(k.STAAT),
  };
}

/** Gelöscht, wenn eine aufrechte Datengruppe die Vollzugsnummer der Firmenlöschung trägt; überschriebene zählen nicht */
function geloescht(firma: Knoten): boolean {
  return Object.values(firma)
    .flatMap((gruppen) => (Array.isArray(gruppen) ? gruppen : [gruppen]))
    .map(knoten)
    .some((gruppe) => gruppe !== undefined && istAufrecht(gruppe) && text(gruppe["@_MIT_FIRMA_GELOESCHT_DURCH_VNR"]) !== "");
}

function kurzinformation(response: Knoten): Kurzinformation | null {
  const firma = knoten(response.FIRMA);
  if (!firma) return null;
  const fnr = text(response["@_FNR"]);
  // Hauptniederlassung: ZNR „000“ oder ohne ZNR (XSD, EUID_Typ)
  const euid = liste(response.EUID).find((e) => ["", "000"].includes(text(e.ZNR)));
  return {
    fnr: normalisiereFirmenbuchnummer(fnr) ?? fnr,
    name: zeilen(aufrecht(firma.FI_DKZ02)?.BEZEICHNUNG, " "),
    rechtsform: codeText(aufrecht(firma.FI_DKZ07)?.RECHTSFORM),
    sitz: text(aufrecht(firma.FI_DKZ06)?.SITZ) || null,
    anschrift: anschrift(aufrecht(firma.FI_DKZ03)),
    geloescht: geloescht(firma),
    euid: text(euid?.EUID) || null,
    stichtag: text(response["@_STICHTAG"]) || null,
    abfragezeitpunkt: text(response["@_ABFRAGEZEITPUNKT"]) || null,
  };
}

function parseDokument(xml: string): Knoten | undefined {
  try {
    return knoten(parser.parse(xml));
  } catch {
    return undefined;
  }
}

/** Liest das Ergebnis aus dem SOAP-Umschlag; Fehler meldet das Firmenbuch als SOAP-Fault mit Text */
export function leseAntwort(xml: string): GelesenerInhalt {
  const body = knoten(knoten(parseDokument(xml)?.Envelope)?.Body);
  if (!body) return { art: "unlesbar" };
  const fault = knoten(body.Fault);
  if (fault) {
    // SOAP 1.2 erlaubt je Sprache einen Text; die Justiz schickt laut Beschreibung einen, sonst zählt der erste
    const texte = knoten(fault.Reason)?.Text;
    return { art: "fault", text: text(Array.isArray(texte) ? texte[0] : texte) || "Unbekannter Fehler des Firmenbuchs" };
  }

  // Ohne Treffer kommt die Antwort als leeres Element, nur mit den Attributen der Anfrage
  if ("SUCHEFIRMARESPONSE" in body) {
    return { art: "treffer", treffer: liste(knoten(body.SUCHEFIRMARESPONSE)?.ERGEBNIS).map(treffer) };
  }
  const auszug = knoten(body.AUSZUG_V2_RESPONSE);
  const gelesen = auszug && kurzinformation(auszug);
  return gelesen ? { art: "kurzinformation", kurzinformation: gelesen } : { art: "unlesbar" };
}
