/**
 * Zugang des Webservice-Benutzers: TID, BENID und PIN aus der Benutzerverwaltung von FinanzOnline, dazu die
 * Hersteller-ID (Session-Webservice des BMF, Stand 06.11.2019, Abschnitt 3.1; Formate aus session.xsd, fileupload.xsd
 * und databox.xsd).
 *
 * Die PIN geht nur in den Login-Request. In keinem Ergebnis, keiner Fehlermeldung und keinem Protokoll des Pakets steht
 * sie. `fonZugang` legt sie nicht am Objekt ab, sondern in einer WeakMap dieses Moduls: `JSON.stringify`, `String`,
 * `inspect` (auch mit showHidden) und `{ ...zugang }` sehen sie nicht. Der Zugang ist eingefroren, eine Kopie hat keine
 * PIN und wird vor dem Login abgelehnt.
 */

import { KEIN_XML_ZEICHEN } from "./soap.ts";

declare const ERZEUGT_MIT_FONZUGANG: unique symbol;

/** Nur `fonZugang()` erzeugt einen Zugang mit PIN */
export interface FonZugang {
  readonly [ERZEUGT_MIT_FONZUGANG]: true;
  /** Teilnehmer-Identifikation */
  readonly tid: string;
  /** Benutzer-Identifikation des Webservice-Benutzers */
  readonly benid: string;
  /**
   * Laut Session-Webservice die „UID-Nummer des Softwareherstellers“. Beschluss in haben-at#3: ein Wert je Instanz,
   * voreingestellt auf die eigene UID des Unternehmens; vor dem ersten echten Versand beim BMF zu bestätigen.
   */
  readonly herstellerid: string;
}

const INSPECT = Symbol.for("nodejs.util.inspect.custom");
const PINS = new WeakMap<object, string>();

/** Die PIN eines Zugangs aus `fonZugang()`, nur für den Login-Request und das Schwärzen */
export const pinVon = (zugang: FonZugang): string | undefined => PINS.get(zugang);

export function fonZugang({ tid, benid, pin, herstellerid }: { tid: string; benid: string; pin: string; herstellerid: string }): FonZugang {
  const ohneGeheimnis = { tid, benid, herstellerid };
  const text = `FonZugang(tid=${tid}, benid=${benid})`;
  const zugang = Object.freeze(
    Object.defineProperties(
      { tid, benid, herstellerid },
      {
        toJSON: { value: () => ohneGeheimnis, enumerable: false },
        toString: { value: () => text, enumerable: false },
        [INSPECT]: { value: () => text, enumerable: false },
      },
    ),
  ) as FonZugang;
  PINS.set(zugang, pin);
  return zugang;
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
  const pin = pinVon(zugang);
  if (pin === undefined) return "Der Zugang muss mit fonZugang() erzeugt sein; eine Kopie hat keine PIN.";
  if (pin.length < 5 || pin.length > 128) return "Die PIN muss 5 bis 128 Zeichen haben.";
  // Ein XML-Parser normalisiert Zeilenenden und verwirft Unerlaubtes: FinanzOnline läse eine andere PIN, ein Fehlversuch
  if (pin !== pin.trim() || /\p{Cc}/u.test(pin) || KEIN_XML_ZEICHEN.test(pin)) {
    return "Die PIN darf keine Leerzeichen am Anfang oder Ende, keine Steuerzeichen und keine in XML ungültigen Zeichen enthalten.";
  }
  if (!/^[0-9A-Za-z]{10,24}$/.test(zugang.herstellerid)) return "Die Hersteller-ID muss 10 bis 24 Buchstaben oder Ziffern haben.";
  return null;
}
