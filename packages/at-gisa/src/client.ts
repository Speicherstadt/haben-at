import { type GelesenerInhalt, type Gewerbe, leseAntwort, type Meldung } from "./antwort.ts";
import { GISA_URL, type GisaMethode, soapAction, soapAnfrage } from "./soap.ts";

/**
 * Client für die öffentliche GISA-Schnittstelle V2 mit dem API-Key der Instanz. Nur die Abfragen für die Prüfung eines
 * Geschäftspartners: Suche nach juristischer oder natürlicher Person und die Details zu einer GISA-Zahl. Amtssignierte
 * Auszüge, ausländische Vermittler (VKR) und Kataloge gehören nicht dazu.
 *
 * Die Nutzungsbedingungen erlauben die Schnittstelle „ausschließlich“ zur Validierung, nicht für Massenabfragen
 * (Punkt 9); je API-Key höchstens 200 Detailabfragen pro Minute (technische Dokumentation, „Methoden“).
 */

export type GisaAntwort<T> =
  | { art: "ok"; daten: T; roh: string }
  /** Meldung von GISA, etwa 300 „API-Key nicht gefunden oder abgelaufen“ oder 1000 „GISA-Zahl nicht gefunden oder ungültig“ */
  | { art: "meldung"; meldung: Meldung; roh: string }
  /** GISA nicht erreichbar, Fehler über HTTP oder eine Antwort, die sich nicht lesen lässt */
  | { art: "fehler"; grund: string; roh: string | null };

export interface GisaClient {
  gewerbe(gisaZahl: string): Promise<GisaAntwort<Gewerbe>>;
  sucheFirma(suche: { name?: string; firmenbuchnummer?: string; gemeindekennziffer?: string }): Promise<GisaAntwort<Gewerbe[]>>;
  suchePerson(suche: { familienname: string; vorname?: string; gemeindekennziffer?: string }): Promise<GisaAntwort<Gewerbe[]>>;
}

export interface GisaClientOptionen {
  apikey: string;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
}

/** Die GISA-Zahl ist eine höchstens zehnstellige Ziffernfolge (Doku V1, GewerbeRequest) */
export const istGisaZahl = (wert: string): boolean => /^\d{1,10}$/.test(wert);

// Ohne Phonetik, ohne beendete Gewerbe und ohne ausländische Vermittler: geprüft wird ein bestimmter Partner
const SUCHE_STANDARD: [string, boolean][] = [
  ["SearchAuslVermittler", false],
  ["SearchHistorisch", false],
  ["SearchPhonetisch", false],
];

export function gisaClient({ apikey, fetch = globalThis.fetch, timeoutMs = 10_000 }: GisaClientOptionen): GisaClient {
  async function sende(methode: GisaMethode, felder: [string, string | boolean | undefined][]): Promise<{ antwort: Response; roh: string } | null> {
    try {
      const antwort = await fetch(GISA_URL, {
        method: "POST",
        headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: `"${soapAction(methode)}"` },
        body: soapAnfrage(methode, apikey, felder),
        signal: AbortSignal.timeout(timeoutMs),
      });
      // Auch das Lesen der Antwort kann an der Zeitgrenze oder einem Abbruch der Verbindung scheitern
      return { antwort, roh: await antwort.text() };
    } catch {
      // Die Fehlermeldung von fetch wird nicht weitergegeben: Sie könnte Teile der Anfrage samt API-Key enthalten
      return null;
    }
  }

  async function rufe<T>(
    methode: GisaMethode,
    felder: [string, string | boolean | undefined][],
    erwartet: (gelesen: GelesenerInhalt) => T | null,
  ): Promise<GisaAntwort<T>> {
    const empfangen = await sende(methode, felder);
    if (!empfangen) return { art: "fehler", grund: "GISA ist nicht erreichbar.", roh: null };
    const { antwort, roh } = empfangen;
    if (!antwort.ok) return { art: "fehler", grund: `GISA antwortet mit HTTP ${antwort.status}.`, roh };
    const gelesen = leseAntwort(roh);
    if (gelesen.art === "meldung") return { art: "meldung", meldung: gelesen.meldung, roh };
    const daten = erwartet(gelesen);
    return daten === null ? { art: "fehler", grund: "Die Antwort von GISA lässt sich nicht lesen.", roh } : { art: "ok", daten, roh };
  }

  return {
    gewerbe(gisaZahl) {
      if (!istGisaZahl(gisaZahl)) {
        return Promise.resolve({ art: "meldung", meldung: { code: 1000, text: "GISA-Zahl ungültig" }, roh: "" });
      }
      return rufe("GetGewerbeV2", [["GISAZahl", gisaZahl]], (gelesen) => (gelesen.art === "gewerbe" ? gelesen.gewerbe : null));
    },
    sucheFirma({ name, firmenbuchnummer, gemeindekennziffer }) {
      return rufe(
        "SearchPersonJur",
        [["Firmenbuchnummer", firmenbuchnummer], ["Gemeindekennziffer", gemeindekennziffer], ["Name", name], ...SUCHE_STANDARD],
        trefferAus,
      );
    },
    suchePerson({ familienname, vorname, gemeindekennziffer }) {
      return rufe(
        "SearchPersonNat",
        [["Familienname", familienname], ["Gemeindekennziffer", gemeindekennziffer], ...SUCHE_STANDARD, ["Vorname", vorname]],
        trefferAus,
      );
    },
  };
}

function trefferAus(gelesen: GelesenerInhalt): Gewerbe[] | null {
  return gelesen.art === "treffer" ? gelesen.treffer : null;
}
