import { type GelesenerInhalt, type Kurzinformation, leseAntwort, type Treffer } from "./antwort.ts";
import { normalisiereFirmenbuchnummer } from "./firmenbuchnummer.ts";
import { CONTENT_TYPE, FIRMENBUCH_URL, type FirmenbuchAnfrage, soapAnfrage } from "./soap.ts";

/**
 * Client für die Firmenbuch-Schnittstelle der High Value Datasets mit dem Token der Instanz. Nur die Abfragen für einen
 * Geschäftspartner: Firmensuche und Kurzinformation. Urkunden und Veränderungsabfragen gehören nicht dazu.
 *
 * Laut Nutzungsbedingungen (JustizOnline, IWG) ist das Recht zur Nutzung nicht übertragbar: Jede Instanz beantragt ihren
 * eigenen Token. Wird die Lastbegrenzung überschritten, antwortet der Server mit HTTP 429 (Schnittstellenbeschreibung, Kapitel 1.5).
 */

export type FirmenbuchAntwort<T> =
  | { art: "ok"; daten: T; roh: string }
  /** Ablehnung durch das Firmenbuch als SOAP-Fault, etwa „Stichtag darf nicht in der Zukunft sein“ */
  | { art: "meldung"; text: string; roh: string }
  /** Firmenbuch nicht erreichbar, Lastbegrenzung, Fehler über HTTP oder eine Antwort, die sich nicht lesen lässt */
  | { art: "fehler"; grund: string; roh: string | null };

export interface FirmenbuchClient {
  /** Suche nach dem Firmenwortlaut; ein Stern am Anfang oder Ende sucht nach einem Teil */
  sucheFirma(suche: { name: string; exakt?: boolean }): Promise<FirmenbuchAntwort<Treffer[]>>;
  /** Kurzinformation zum heutigen Tag; über die HVD-Schnittstelle gibt es nur diesen Umfang */
  kurzinformation(firmenbuchnummer: string): Promise<FirmenbuchAntwort<Kurzinformation>>;
}

export interface FirmenbuchClientOptionen {
  apikey: string;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
  /** Stichtag als JJJJ-MM-TT, für Tests */
  heute?: () => string;
}

/** Der Tag in Wien: Ein Stichtag in der Zukunft lehnt das Firmenbuch ab (Schnittstellenbeschreibung, Kapitel 2.1.3) */
export function heuteInWien(jetzt = new Date()): string {
  const teile = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Vienna", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(jetzt);
  const teil = (art: Intl.DateTimeFormatPartTypes) => teile.find((t) => t.type === art)?.value ?? "";
  return `${teil("year")}-${teil("month")}-${teil("day")}`;
}

// Suchbereich 1: eingetragene und gelöschte Firmen, ohne Zweigniederlassungen (sucheFirmaRequest.xsd)
const SUCHBEREICH_FIRMEN = 1;

const LASTBEGRENZUNG = 429;
// Ohne gültigen Token antwortet der Endpunkt mit 401 (Probe ohne Token, 18.12.2026); die Beschreibung nennt keinen Code
const TOKEN_ABGELEHNT = 401;

export function firmenbuchClient({ apikey, fetch = globalThis.fetch, timeoutMs = 10_000, heute = heuteInWien }: FirmenbuchClientOptionen): FirmenbuchClient {
  async function sende(anfrage: FirmenbuchAnfrage, felder: [string, string | boolean | number][]): Promise<{ antwort: Response; roh: string } | null> {
    try {
      const antwort = await fetch(FIRMENBUCH_URL, {
        method: "POST",
        headers: { "Content-Type": CONTENT_TYPE, "X-API-KEY": apikey },
        body: soapAnfrage(anfrage, felder),
        signal: AbortSignal.timeout(timeoutMs),
        // fetch nähme X-API-KEY bei einer Weiterleitung mit, auch zu einem anderen Host
        redirect: "error",
      });
      // Auch das Lesen der Antwort kann an der Zeitgrenze oder einem Abbruch der Verbindung scheitern
      return { antwort, roh: await antwort.text() };
    } catch {
      // Die Fehlermeldung von fetch wird nicht weitergegeben: Sie könnte Teile der Anfrage samt Token enthalten
      return null;
    }
  }

  async function rufe<T>(
    anfrage: FirmenbuchAnfrage,
    felder: [string, string | boolean | number][],
    erwartet: (gelesen: GelesenerInhalt) => T | null,
  ): Promise<FirmenbuchAntwort<T>> {
    const empfangen = await sende(anfrage, felder);
    if (!empfangen) return { art: "fehler", grund: "Das Firmenbuch ist nicht erreichbar.", roh: null };
    const { antwort, roh } = empfangen;
    if (antwort.status === LASTBEGRENZUNG) {
      return { art: "fehler", grund: "Das Firmenbuch nimmt gerade keine weiteren Anfragen an (Lastbegrenzung). Bitte später erneut versuchen.", roh };
    }
    if (antwort.status === TOKEN_ABGELEHNT) {
      return { art: "fehler", grund: "Das Firmenbuch lehnt den Token ab (HTTP 401): Er fehlt oder ist ungültig.", roh };
    }
    // Einen SOAP-Fault schickt der Server je nach Fehler auch mit HTTP 500
    const gelesen = leseAntwort(roh);
    if (gelesen.art === "fault") return { art: "meldung", text: gelesen.text, roh };
    if (!antwort.ok) return { art: "fehler", grund: `Das Firmenbuch antwortet mit HTTP ${antwort.status}.`, roh };
    const daten = erwartet(gelesen);
    return daten === null ? { art: "fehler", grund: "Die Antwort des Firmenbuchs lässt sich nicht lesen.", roh } : { art: "ok", daten, roh };
  }

  return {
    sucheFirma({ name, exakt = true }) {
      if (!name.trim()) return Promise.resolve({ art: "meldung", text: "Der Firmenwortlaut fehlt.", roh: "" });
      return rufe(
        "SUCHEFIRMAREQUEST",
        [
          ["FIRMENWORTLAUT", name.trim()],
          ["EXAKTESUCHE", exakt],
          ["SUCHBEREICH", SUCHBEREICH_FIRMEN],
          ["GERICHT", ""],
          ["RECHTSFORM", ""],
          ["RECHTSEIGENSCHAFT", ""],
          ["ORTNR", ""],
        ],
        (gelesen) => (gelesen.art === "treffer" ? gelesen.treffer : null),
      );
    },
    kurzinformation(firmenbuchnummer) {
      const fnr = normalisiereFirmenbuchnummer(firmenbuchnummer);
      if (!fnr) return Promise.resolve({ art: "meldung", text: "Die Firmenbuchnummer ist ungültig.", roh: "" });
      return rufe(
        "AUSZUG_V2_REQUEST",
        [
          ["FNR", fnr],
          ["STICHTAG", heute()],
          ["UMFANG", "Kurzinformation"],
        ],
        (gelesen) => (gelesen.art === "kurzinformation" ? gelesen.kurzinformation : null),
      );
    },
  };
}
