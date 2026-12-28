/**
 * Ergebnis jedes Aufrufs. Die Returncodes stehen je Dienst in den PDF des BMF (Abschnitt „Returncodes“ bzw.
 * „Fehlercodes“): 0 ist ok, -1 Session ungültig oder abgelaufen, -2 Wartung und -3 technischer Fehler gelten für alle
 * drei; -4 bis -6 bedeuten je Dienst etwas anderes. Ein technischer Fehler kommt sonst als SOAP-Exception.
 */
export type FonErgebnis<T> = { art: "ok"; daten: T } | FonFehler;

export type FonFehler =
  /** Returncode des Dienstes mit Meldung, etwa -1 Session abgelaufen oder -4 Fehler im XML beim File Upload; -3 ist technisch */
  | { art: "fachlich"; rc: number; msg: string }
  /** Login mit rc -4: Zugangsdaten ungültig. Nie automatisch wiederholen (haben-at#17, Warnung zur Kontosperre) */
  | { art: "zugang"; msg: string }
  /** rc -2: Wartungsarbeiten. Das Paket meldet es nur, einen neuen Versuch startet die Person oder die App */
  | { art: "wartung"; msg: string }
  /**
   * rc -3, SOAP-Fault, HTTP-Fehler, keine Verbindung, unlesbare Antwort oder ein Wert, den das Paket vorher ablehnt.
   * `zustellung`: `nicht_gesendet` bei einer Ablehnung vor dem Aufruf; `unklar` beim Upload, wenn offen ist, ob
   * FinanzOnline die Daten angenommen hat. Dann nicht einfach neu senden.
   */
  | { art: "technisch"; text: string; zustellung?: "nicht_gesendet" | "unklar" };

export const RC_OK = 0;
export const RC_WARTUNG = -2;
/** „Es ist ein technischer Fehler aufgetreten.“ (alle drei Dienste, Abschnitt Returncodes) */
export const RC_TECHNISCH = -3;
/** Nur beim Login: „Die übermittelten Zugangsdaten sind ungültig.“ (Session-Webservice, Abschnitt 4) */
export const RC_ZUGANG = -4;

export const technisch = (text: string): FonFehler => ({ art: "technisch", text });
export const nichtGesendet = (text: string): FonFehler => ({ art: "technisch", text, zustellung: "nicht_gesendet" });
