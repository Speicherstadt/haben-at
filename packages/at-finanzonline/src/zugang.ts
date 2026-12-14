/**
 * Zugang des Webservice-Benutzers: TID, BENID und PIN aus der Benutzerverwaltung von FinanzOnline, dazu die
 * Hersteller-ID (Session-Webservice des BMF, Stand 06.11.2019, Abschnitt 3.1; Formate aus session.xsd, fileupload.xsd
 * und databox.xsd).
 *
 * Die PIN geht nur in den Login-Request. In keinem Ergebnis, keiner Fehlermeldung und keinem Protokoll des Pakets steht
 * sie; `fonZugang` legt sie zusätzlich so ab, dass `JSON.stringify`, `String`, `console.log` und `{ ...zugang }` sie
 * nicht zeigen.
 */

declare const ERZEUGT_MIT_FONZUGANG: unique symbol;

/** Nur `fonZugang()` erzeugt einen Zugang; ein einfaches Objekt mit `pin` zeigte sie in `JSON.stringify` */
export interface FonZugang {
  readonly [ERZEUGT_MIT_FONZUGANG]: true;
  /** Teilnehmer-Identifikation */
  readonly tid: string;
  /** Benutzer-Identifikation des Webservice-Benutzers */
  readonly benid: string;
  readonly pin: string;
  /**
   * Laut Session-Webservice die „UID-Nummer des Softwareherstellers“. Beschluss in haben-at#3: ein Wert je Instanz,
   * voreingestellt auf die eigene UID des Unternehmens; vor dem ersten echten Versand beim BMF zu bestätigen.
   */
  readonly herstellerid: string;
}

const INSPECT = Symbol.for("nodejs.util.inspect.custom");

export function fonZugang({ tid, benid, pin, herstellerid }: { tid: string; benid: string; pin: string; herstellerid: string }): FonZugang {
  const ohneGeheimnis = { tid, benid, herstellerid };
  const text = `FonZugang(tid=${tid}, benid=${benid})`;
  return Object.defineProperties(
    { tid, benid, herstellerid },
    {
      pin: { value: pin, enumerable: false },
      toJSON: { value: () => ohneGeheimnis, enumerable: false },
      toString: { value: () => text, enumerable: false },
      [INSPECT]: { value: () => text, enumerable: false },
    },
  ) as FonZugang;
}

/**
 * Prüft die Form nach den XSD, bevor ein Login die PIN schickt: Ein Login, den FinanzOnline ablehnt, zählt womöglich
 * als Fehlversuch (haben-at#17, Warnung zur Kontosperre). Es gilt jeweils die strengere Angabe der drei Schemas:
 * die TID hat in session.xsd 8 bis 12 Buchstaben oder Ziffern, in fileupload.xsd und databox.xsd 9 bis 12 Zeichen;
 * die BENID beim Logout 5 bis 12 Buchstaben oder Ziffern.
 */
export function zugangFehler(zugang: FonZugang): string | null {
  if (!/^[0-9A-Za-z]{9,12}$/.test(zugang.tid)) return "Die Teilnehmer-Identifikation (TID) muss 9 bis 12 Buchstaben oder Ziffern haben.";
  if (!/^[0-9A-Za-z]{5,12}$/.test(zugang.benid)) return "Die Benutzer-Identifikation (BENID) muss 5 bis 12 Buchstaben oder Ziffern haben.";
  if (zugang.pin.length < 5 || zugang.pin.length > 128) return "Die PIN muss 5 bis 128 Zeichen haben.";
  if (!/^[0-9A-Za-z]{10,24}$/.test(zugang.herstellerid)) return "Die Hersteller-ID muss 10 bis 24 Buchstaben oder Ziffern haben.";
  return null;
}
