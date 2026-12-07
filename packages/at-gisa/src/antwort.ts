import { XMLParser } from "fast-xml-parser";

/**
 * Antworten der GISA-Schnittstelle V2 lesen. Aufbau nach der WSDL und der Datei „GISA_ÖffSchnittstelleV2_XML-Struktur“
 * des BMWET. Übernommen wird nur, was der Abgleich mit einem Kontakt braucht; die Rohantwort bleibt für den Nachweis
 * vollständig erhalten. Geburtsdaten natürlicher Personen liest das Paket bewusst nicht aus.
 */

export interface Berechtigung {
  gewerbeschluessel: string | null;
  wortlaut: string;
  /** nur in den Details, in der Trefferliste immer false */
  ruhend: boolean;
  /** Ende der Berechtigung als JJJJ-MM-TT, null solange aufrecht */
  endigung: string | null;
}

export type Inhaber = { art: "natuerlich"; familienname: string; vorname: string } | { art: "juristisch"; firmenname: string; firmenbuchnummer: string | null };

export interface Standort {
  plz: string;
  ort: string;
  /** nur in den Details, in der Trefferliste leer */
  strasse: string;
  hausnummer: string;
}

export interface Gewerbe {
  gisaZahl: string;
  berechtigungen: Berechtigung[];
  inhaber: Inhaber[];
  standort: Standort | null;
}

export interface Meldung {
  code: number;
  text: string;
}

export type GelesenerInhalt =
  | { art: "gewerbe"; gewerbe: Gewerbe }
  | { art: "treffer"; treffer: Gewerbe[] }
  | { art: "meldung"; meldung: Meldung }
  | { art: "unlesbar" };

// Listen, die auch mit nur einem Eintrag als Liste kommen sollen; Historie und aktueller Stand stehen getrennt
const LISTEN = new Set(["Berechtigung", "Inhaber", "Standort", "Meldung"]);

const parser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: true,
  // GISA-Zahl, PLZ und Gewerbeschlüssel bleiben Text; führende Nullen und lange Zahlen gehen sonst verloren
  parseTagValue: false,
  isArray: (name, jpath) => LISTEN.has(name) || String(jpath).endsWith("GewerbeListe.Gewerbe"),
});

type Knoten = Record<string, unknown>;

const knoten = (wert: unknown): Knoten | undefined => (wert && typeof wert === "object" && !Array.isArray(wert) ? (wert as Knoten) : undefined);
const liste = (wert: unknown): Knoten[] => (Array.isArray(wert) ? wert.map(knoten).filter((k): k is Knoten => k !== undefined) : []);
const text = (wert: unknown): string => (typeof wert === "string" ? wert.trim() : "");
const datum = (wert: unknown): string | null => text(wert).slice(0, 10) || null;

function berechtigung(k: Knoten): Berechtigung {
  return {
    gewerbeschluessel: text(k.GewerbeSchluessel) || null,
    wortlaut: text(k.Wortlaut),
    ruhend: text(knoten(k.Ruhend)?.IstRuhend) === "true",
    endigung: datum(k.EndigungDatum),
  };
}

function inhaber(k: Knoten): Inhaber | null {
  const jur = knoten(k.JurPerson);
  if (jur) return { art: "juristisch", firmenname: text(jur.Firmenname), firmenbuchnummer: text(jur.FBNummer) || null };
  const nat = knoten(k.NatPerson);
  if (nat) return { art: "natuerlich", familienname: text(nat.Familienname), vorname: text(nat.Vorname) };
  return null;
}

function standort(k: Knoten | undefined): Standort | null {
  const adresse = knoten(k?.Postadresse);
  if (!adresse) return null;
  return { plz: text(adresse.PLZ), ort: text(adresse.Ort), strasse: text(adresse.Strassenname), hausnummer: text(adresse.Orientierungsnummer) };
}

/** Aktueller Stand eines Gewerbes; was unter Historie steht, zählt nicht */
function gewerbe(k: Knoten): Gewerbe {
  return {
    gisaZahl: text(k.GISAZahl),
    berechtigungen: liste(knoten(k.BerechtigungDaten)?.Berechtigung).map(berechtigung),
    inhaber: liste(knoten(k.InhaberDaten)?.Inhaber)
      .map(inhaber)
      .filter((i): i is Inhaber => i !== null),
    standort: standort(liste(knoten(k.StandortDaten)?.Standort)[0]),
  };
}

/** Liest das Ergebnis einer Methode aus dem SOAP-Umschlag; Fehler meldet GISA mit HTTP 200 und einer Meldung */
export function leseAntwort(xml: string): GelesenerInhalt {
  let dokument: Knoten | undefined;
  try {
    dokument = knoten(parser.parse(xml));
  } catch {
    return { art: "unlesbar" };
  }
  const body = knoten(knoten(dokument?.Envelope)?.Body);
  const response = body && knoten(Object.values(body)[0]);
  const result = response && knoten(Object.values(response)[0]);
  if (!result) return { art: "unlesbar" };

  const meldung = liste(knoten(result.MeldungListe)?.Meldung)[0];
  if (text(result.Returncode) === "ERROR" || meldung) {
    return { art: "meldung", meldung: { code: Number(text(meldung?.Code)) || 0, text: text(meldung?.Beschreibung) } };
  }
  const detail = knoten(result.Gewerbe);
  if (detail) return { art: "gewerbe", gewerbe: gewerbe(detail) };
  const trefferliste = knoten(result.GewerbeListe);
  // Eine leere Trefferliste kommt als leeres Element oder fehlt ganz
  if (trefferliste || "GewerbeListe" in result || Object.keys(result).length === 0) {
    return { art: "treffer", treffer: liste(trefferliste?.Gewerbe).map(gewerbe) };
  }
  return { art: "unlesbar" };
}
