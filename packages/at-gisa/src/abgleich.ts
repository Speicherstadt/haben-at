import type { Gewerbe, Inhaber, Standort } from "./antwort.ts";
import type { GisaAntwort, GisaClient } from "./client.ts";

/**
 * Prüfung eines Geschäftspartners gegen GISA (haben-at#2). Ergebnis ist immer einer von vier Fällen: gefunden,
 * abweichend, nicht gefunden oder nicht prüfbar. „Nicht prüfbar“ ist ein eigener Fall, kein Fehler: Die Schnittstelle
 * kann jederzeit eingestellt werden (Nutzungsbedingungen Punkt 7), der API-Key läuft nach einem Jahr ab (Punkt 12).
 *
 * Abweichungen sind nur Vorschläge; das Paket überschreibt nichts. Zeitpunkt und Rohantwort kommen mit, damit die App
 * das Ergebnis als Nachweis ablegen kann.
 */

export type AbweichungFeld = "name" | "standort" | "wortlaut" | "gueltigkeit";

export interface Abweichung {
  feld: AbweichungFeld;
  kontakt: string;
  gisa: string;
}

export type Pruefergebnis =
  | { ergebnis: "gefunden"; gewerbe: Gewerbe[]; abweichungen: []; zeitpunkt: string; roh: string }
  | { ergebnis: "abweichend"; gewerbe: Gewerbe[]; abweichungen: Abweichung[]; zeitpunkt: string; roh: string }
  | { ergebnis: "nicht_gefunden"; zeitpunkt: string; roh: string }
  | { ergebnis: "nicht_pruefbar"; grund: string; zeitpunkt: string; roh: string | null };

/** Was Haben über den Partner weiß; nur angegebene Felder werden verglichen */
export interface Kontaktdaten {
  gisaZahl: string;
  /** Firmenname oder „Vorname Familienname“ */
  name: string;
  plz?: string;
  ort?: string;
  /** Straße mit Hausnummer, wie am Kontakt erfasst */
  strasse?: string;
  wortlaut?: string;
}

// Code 1000: „GISA-Zahl nicht gefunden oder ungültig“ (technische Dokumentation V2, GetGewerbeV2)
const NICHT_GEFUNDEN = 1000;

/** Für den Vergleich: Groß- und Kleinschreibung und mehrfache Leerzeichen zählen nicht */
const gleich = (a: string, b: string): boolean => normal(a) === normal(b);
const normal = (wert: string): string => wert.normalize("NFC").toLocaleLowerCase("de-AT").replace(/\s+/g, " ").trim();

function namenDes(inhaber: Inhaber): string[] {
  if (inhaber.art === "juristisch") return [inhaber.firmenname];
  return [`${inhaber.vorname} ${inhaber.familienname}`, `${inhaber.familienname} ${inhaber.vorname}`];
}

const strasseDes = (standort: Standort): string => [standort.strasse, standort.hausnummer].filter(Boolean).join(" ");
const anschrift = (standort: Standort): string => [strasseDes(standort), [standort.plz, standort.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");

const aufrecht = (gewerbe: Gewerbe) => gewerbe.berechtigungen.filter((b) => !b.endigung && !b.ruhend);

function gueltigkeit(gewerbe: Gewerbe): Abweichung[] {
  if (aufrecht(gewerbe).length > 0) return [];
  const beendet = gewerbe.berechtigungen.length === 0 || gewerbe.berechtigungen.every((b) => b.endigung);
  return [{ feld: "gueltigkeit", kontakt: "aufrecht", gisa: beendet ? "beendet" : "ruhend" }];
}

function vergleiche(kontakt: Kontaktdaten, gewerbe: Gewerbe): Abweichung[] {
  const abweichungen: Abweichung[] = [];
  const namen = gewerbe.inhaber.flatMap(namenDes);
  if (!namen.some((name) => gleich(name, kontakt.name))) {
    abweichungen.push({ feld: "name", kontakt: kontakt.name, gisa: gewerbe.inhaber.map((i) => namenDes(i)[0]).join("; ") });
  }
  const standort = gewerbe.standort;
  if (standort) {
    const passt =
      (kontakt.plz === undefined || gleich(kontakt.plz, standort.plz)) &&
      (kontakt.ort === undefined || gleich(kontakt.ort, standort.ort)) &&
      (kontakt.strasse === undefined || gleich(kontakt.strasse, strasseDes(standort)));
    if (!passt) {
      const bekannt = [kontakt.strasse, [kontakt.plz, kontakt.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");
      abweichungen.push({ feld: "standort", kontakt: bekannt, gisa: anschrift(standort) });
    }
  }
  if (kontakt.wortlaut !== undefined) {
    const wortlaute = aufrecht(gewerbe).map((b) => b.wortlaut);
    if (!wortlaute.some((w) => gleich(w, kontakt.wortlaut ?? ""))) {
      abweichungen.push({ feld: "wortlaut", kontakt: kontakt.wortlaut, gisa: wortlaute.join("; ") });
    }
  }
  return [...abweichungen, ...gueltigkeit(gewerbe)];
}

function nichtPruefbar<T>(antwort: Exclude<GisaAntwort<T>, { art: "ok" }>, zeitpunkt: string): Pruefergebnis {
  const grund = antwort.art === "meldung" ? `GISA meldet ${antwort.meldung.code}: ${antwort.meldung.text}` : antwort.grund;
  return { ergebnis: "nicht_pruefbar", grund, zeitpunkt, roh: antwort.roh };
}

/** Prüfung über die GISA-Zahl mit Abgleich von Name, Standort, Wortlaut und ob das Gewerbe aufrecht ist */
export async function pruefeGisaZahl(client: GisaClient, kontakt: Kontaktdaten, jetzt: () => Date = () => new Date()): Promise<Pruefergebnis> {
  const antwort = await client.gewerbe(kontakt.gisaZahl.trim());
  const zeitpunkt = jetzt().toISOString();
  if (antwort.art === "meldung" && antwort.meldung.code === NICHT_GEFUNDEN) return { ergebnis: "nicht_gefunden", zeitpunkt, roh: antwort.roh };
  if (antwort.art !== "ok") return nichtPruefbar(antwort, zeitpunkt);
  const abweichungen = vergleiche(kontakt, antwort.daten);
  return abweichungen.length === 0
    ? { ergebnis: "gefunden", gewerbe: [antwort.daten], abweichungen: [], zeitpunkt, roh: antwort.roh }
    : { ergebnis: "abweichend", gewerbe: [antwort.daten], abweichungen, zeitpunkt, roh: antwort.roh };
}

export type Namenssuche = { art: "firma"; name: string } | { art: "person"; familienname: string; vorname?: string };

/**
 * Prüfung nur über den Namen: Die Treffer sind Kandidaten, aus denen die Person den richtigen wählt; danach prüft
 * pruefeGisaZahl mit der GISA-Zahl des gewählten Treffers. Einen Abgleich gibt es hier deshalb nicht.
 */
export async function pruefeName(client: GisaClient, suche: Namenssuche, jetzt: () => Date = () => new Date()): Promise<Pruefergebnis> {
  const antwort =
    suche.art === "firma"
      ? await client.sucheFirma({ name: suche.name })
      : await client.suchePerson({ familienname: suche.familienname, vorname: suche.vorname });
  const zeitpunkt = jetzt().toISOString();
  if (antwort.art !== "ok") return nichtPruefbar(antwort, zeitpunkt);
  if (antwort.daten.length === 0) return { ergebnis: "nicht_gefunden", zeitpunkt, roh: antwort.roh };
  return { ergebnis: "gefunden", gewerbe: antwort.daten, abweichungen: [], zeitpunkt, roh: antwort.roh };
}
