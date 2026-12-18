import type { Verbindung } from "./aufruf.ts";
import { type DataboxEintrag, type DataboxFilter, databox, databoxEintrag } from "./databox.ts";
import type { FonErgebnis, FonFehler } from "./ergebnis.ts";
import { type FonArt, type Uebermittlung, upload } from "./fileupload.ts";
import { login, logout } from "./session.ts";
import type { FonZugang } from "./zugang.ts";

/**
 * Client für die FinanzOnline-Webservices: anmelden, mit der Session arbeiten, abmelden. Es gibt keine Wiederholung:
 * nicht nach rc -4 beim Login (mögliche Kontosperre, haben-at#17), nicht bei Wartung (rc -2) und nicht nach einem
 * Upload mit `zustellung: "unklar"`, nach dem die Daten trotzdem angekommen sein können. Ob und wann es neu versucht
 * wird, entscheidet die App.
 */

/**
 * Was in einer Session geht; jede Methode ist höchstens ein Request, außer `databox` mit einem Zeitraum ab 7 Tagen
 * weniger 1 Stunde (dann in Abschnitten). Was vorher nicht passt, geht gar nicht hinaus.
 */
export interface FonSession {
  upload(art: FonArt, uebermittlung: Uebermittlung, data: string): Promise<FonErgebnis<{ msg: string }>>;
  databox(filter?: DataboxFilter): Promise<FonErgebnis<DataboxEintrag[]>>;
  databoxEintrag(applkey: string): Promise<FonErgebnis<Uint8Array>>;
}

/** Ergebnis der Arbeit; `abmeldung` nur, wenn sie ein Ergebnis geliefert hat und der Logout danach nicht geklappt hat */
export type MitSessionErgebnis<T> = FonErgebnis<T> & { abmeldung?: FonFehler };

export interface FinanzOnline {
  /**
   * Meldet an, ruft `arbeit` mit der Session auf und versucht danach genau einmal abzumelden, mit der Session-ID und den
   * Zugangsdaten des Logins, auch wenn `arbeit` einen Fehler liefert oder wirft. Scheitert der Login, läuft `arbeit`
   * nicht. Liefert `arbeit` ein Ergebnis, kommt es zurück; ein Fehler beim Logout steht dann zusätzlich in `abmeldung`.
   * Wirft `arbeit`, geht die Ausnahme nach dem Logout-Versuch weiter, ein Fehler beim Logout wird dann nicht gemeldet.
   * Was in Ergebnis oder Ausnahme von `arbeit` steht, prüft das Paket nicht.
   */
  mitSession<T>(zugang: FonZugang, arbeit: (session: FonSession) => Promise<FonErgebnis<T>>): Promise<MitSessionErgebnis<T>>;
}

export interface FinanzOnlineOptionen {
  fetch?: typeof globalThis.fetch;
  /** Zeitgrenze je Request, Standard 60 s */
  timeoutMs?: number;
  /** Uhr für die Zeitfenster der DataBox (Tests) */
  jetzt?: () => Date;
}

export function finanzOnline({ fetch = globalThis.fetch, timeoutMs = 60_000, jetzt = () => new Date() }: FinanzOnlineOptionen = {}): FinanzOnline {
  const verbindung: Verbindung = { fetch, timeoutMs };
  return {
    async mitSession(zugang, arbeit) {
      const angemeldet = await login(verbindung, zugang);
      if (angemeldet.art !== "ok") return angemeldet;
      const id = angemeldet.daten;
      const session: FonSession = {
        upload: (art, uebermittlung, data) => upload(verbindung, zugang, id, art, uebermittlung, data),
        databox: (filter = {}) => databox(verbindung, zugang, id, filter, jetzt()),
        databoxEintrag: (applkey) => databoxEintrag(verbindung, zugang, id, applkey),
      };
      const ergebnis = await Promise.resolve()
        .then(() => arbeit(session))
        .catch(async (fehler: unknown) => {
          await logout(verbindung, zugang, id);
          throw fehler;
        });
      const abgemeldet = await logout(verbindung, zugang, id);
      return abgemeldet.art === "ok" ? ergebnis : { ...ergebnis, abmeldung: abgemeldet };
    },
  };
}
