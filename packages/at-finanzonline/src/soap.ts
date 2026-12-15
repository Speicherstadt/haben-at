import { XMLParser, XMLValidator } from "fast-xml-parser";

/**
 * SOAP-1.1-Nachrichten der FinanzOnline-Webservices des BMF. Endpunkte, Namensräume und SOAPAction stehen in den WSDL,
 * die Felder und ihre Reihenfolge in den XSD daneben (abgerufen am 14.12.2026):
 *
 * - Session: https://finanzonline.bmf.gv.at/fonws/ws/sessionService.wsdl mit session.xsd
 * - File Upload: https://finanzonline.bmf.gv.at/fon/ws/fileuploadService.wsdl mit fileupload.xsd
 * - DataBox Download: https://finanzonline.bmf.gv.at/fon/ws/databoxService.wsdl mit databox.xsd
 *
 * Alle drei sind document/literal mit `elementFormDefault="qualified"`: Auch die Felder im Request stehen im Namensraum
 * des Dienstes, wie im Beispiel des File-Upload-Webservice (PDF, Stand 04.03.2026). Angemeldet wird nicht über einen
 * Header, TID, BENID und Session-ID stehen als Felder im Body. Requests gehen in UTF-8 (ebenda, Abschnitt 2).
 */

export const FON_DIENSTE = {
  session: {
    url: "https://finanzonline.bmf.gv.at:443/fonws/ws/session",
    namensraum: "https://finanzonline.bmf.gv.at/fon/ws/session",
    wsdl: "https://finanzonline.bmf.gv.at/fonws/ws/sessionService.wsdl",
  },
  fileupload: {
    url: "https://finanzonline.bmf.gv.at/fon/ws/fileupload",
    namensraum: "https://finanzonline.bmf.gv.at/fon/ws/fileupload",
    wsdl: "https://finanzonline.bmf.gv.at/fon/ws/fileuploadService.wsdl",
  },
  databox: {
    url: "https://finanzonline.bmf.gv.at/fon/ws/databox",
    namensraum: "https://finanzonline.bmf.gv.at/fon/ws/databox",
    wsdl: "https://finanzonline.bmf.gv.at/fon/ws/databoxService.wsdl",
  },
} as const;

export type FonDienst = keyof typeof FON_DIENSTE;

/** Operationen mit SOAPAction (WSDL, soap:operation), Dienst und dem Element des Requests und der Antwort (XSD) */
export const FON_AKTIONEN = {
  login: { dienst: "session", request: "loginRequest", response: "loginResponse" },
  logout: { dienst: "session", request: "logoutRequest", response: "logoutResponse" },
  upload: { dienst: "fileupload", request: "fileuploadRequest", response: "fileuploadResponse" },
  getDatabox: { dienst: "databox", request: "getDataboxRequest", response: "getDataboxResponse" },
  getDataboxEntry: { dienst: "databox", request: "getDataboxEntryRequest", response: "getDataboxEntryResponse" },
} as const satisfies Record<string, { dienst: FonDienst; request: string; response: string }>;

export type FonAktion = keyof typeof FON_AKTIONEN;

/** Wert eines Felds; `cdata` bettet die Daten des File Upload unverändert ein (PDF File Upload, Abschnitt 3.2) */
export type Feldwert = string | { cdata: string };

export function xmlText(wert: string): string {
  return wert.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

/** CDATA-Abschnitt; ein `]]>` im Inhalt würde ihn beenden und wird deshalb auf zwei Abschnitte verteilt */
export function cdata(inhalt: string): string {
  return `<![CDATA[${inhalt.replaceAll("]]>", "]]]]><![CDATA[>")}]]>`;
}

/** Request für eine Operation; die Felder in der Reihenfolge der xs:sequence */
export function umschlag(aktion: FonAktion, felder: [string, Feldwert][]): string {
  const { dienst, request } = FON_AKTIONEN[aktion];
  const inhalt = felder.map(([name, wert]) => `<fon:${name}>${typeof wert === "string" ? xmlText(wert) : cdata(wert.cdata)}</fon:${name}>`).join("");
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:fon="${FON_DIENSTE[dienst].namensraum}">` +
    `<soapenv:Header/><soapenv:Body><fon:${request}>${inhalt}</fon:${request}></soapenv:Body></soapenv:Envelope>`
  );
}

export type Knoten = Record<string, unknown>;

export const knoten = (wert: unknown): Knoten | undefined => (wert && typeof wert === "object" && !Array.isArray(wert) ? (wert as Knoten) : undefined);
export const text = (wert: unknown): string => (typeof wert === "string" ? wert : "");

const parser = new XMLParser({
  // Bewusst ohne Prüfung der Namensräume in der Antwort: Sie kommt nur von der festen Adresse aus der WSDL, über TLS und
  // ohne Umleitung (aufruf.ts, `redirect: "error"`). Wer die Antwort fälschen kann, setzt auch den richtigen Namensraum;
  // die Prüfung brächte keinen Schutz, nur Fehlschläge bei harmlosen Änderungen des BMF. Requests gehen qualifiziert
  // (`elementFormDefault="qualified"`, oben), ihre Namensräume prüfen die Tests gegen eigene Werte aus der WSDL.
  removeNSPrefix: true,
  ignoreAttributes: true,
  // rc, Steuernummern und Schlüssel bleiben Text; Leerzeichen am Rand gehören nicht zum Wert
  parseTagValue: false,
  // Auch numerische Zeichenreferenzen wie &#252; dekodieren: Meldungen lesbar, und eine so geschriebene PIN wird geschwärzt
  htmlEntities: true,
  // Die Liste der DataBox kommt auch mit einem Eintrag als Liste (databox.xsd: result maxOccurs="unbounded")
  isArray: (_name, jpath) => String(jpath) === "Envelope.Body.getDataboxResponse.result",
});

/** Zeichen, die XML 1.0 nicht erlaubt (W3C XML 1.0, Abschnitt 2.2, Char); auch in CDATA nicht */
export const KEIN_XML_ZEICHEN = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;

/** Nur wohlgeformtes XML: Der Parser allein nähme auch eine Antwort, die nach `<rc>0</rc>` abbricht */
export function leseXml(xml: string): Knoten | undefined {
  if (XMLValidator.validate(xml) !== true) return undefined;
  try {
    return knoten(parser.parse(xml));
  } catch {
    return undefined;
  }
}

export type GeleseneAntwort =
  /** Technischer Fehler: FinanzOnline löst eine SOAP-Exception aus (Session-Webservice, Abschnitt 4) */
  { art: "fault"; text: string } | { art: "antwort"; rc: number; msg: string; inhalt: Knoten } | { art: "unlesbar" };

/** Liest Fault oder Antwortelement mit `rc` und `msg` aus dem SOAP-Umschlag */
export function leseAntwort(xml: string, aktion: FonAktion): GeleseneAntwort {
  const body = knoten(knoten(leseXml(xml)?.Envelope)?.Body);
  if (!body) return { art: "unlesbar" };
  if ("Fault" in body) {
    const fault = knoten(body.Fault);
    return { art: "fault", text: text(fault?.faultstring).trim() || text(body.Fault).trim() };
  }
  const inhalt = knoten(body[FON_AKTIONEN[aktion].response]);
  const rc = text(inhalt?.rc).trim();
  if (!inhalt || !/^-?\d+$/.test(rc)) return { art: "unlesbar" };
  return { art: "antwort", rc: Number(rc), msg: text(inhalt.msg).trim(), inhalt };
}
