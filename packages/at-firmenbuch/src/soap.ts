/**
 * SOAP-Nachrichten der Firmenbuch-Schnittstelle für die High Value Datasets (BMJ, „FBW-WebServices (HVD)
 * Schnittstellenbeschreibung“, Version 1.3 vom 22.05.2025, mit den XSD-Dateien aus demselben Paket).
 *
 * SOAP 1.2; der Token von JustizOnline steht im Header X-API-KEY, nicht in der Nachricht (Kapitel 1.2). Die Elemente
 * tragen den Namensraum ihrer XSD, in der Reihenfolge ihrer xs:sequence.
 */

export const FIRMENBUCH_URL = "https://justizonline.gv.at/jop/api/at.gv.justiz.fbw/ws";
export const FIRMENBUCH_WSDL_URL = "https://justizonline.gv.at/jop/api/at.gv.justiz.fbw/ws/fbw.wsdl";

export const CONTENT_TYPE = "application/soap+xml;charset=UTF-8";

const ANFRAGEN = {
  SUCHEFIRMAREQUEST: { praefix: "suc", namensraum: "ns://firmenbuch.justiz.gv.at/Abfrage/SucheFirmaRequest" },
  AUSZUG_V2_REQUEST: { praefix: "aus", namensraum: "ns://firmenbuch.justiz.gv.at/Abfrage/v2/AuszugRequest" },
} as const;

export type FirmenbuchAnfrage = keyof typeof ANFRAGEN;

function xmlText(wert: string): string {
  return wert.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

/** Felder in der Reihenfolge der XSD; auch leere Felder gehören dazu, die Firmensuche verlangt alle */
export function soapAnfrage(anfrage: FirmenbuchAnfrage, felder: [string, string | boolean | number][]): string {
  const { praefix, namensraum } = ANFRAGEN[anfrage];
  const elemente = felder.map(([name, wert]) => `<${praefix}:${name}>${xmlText(String(wert))}</${praefix}:${name}>`).join("");
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:${praefix}="${namensraum}">` +
    `<soap:Header/><soap:Body><${praefix}:${anfrage}>${elemente}</${praefix}:${anfrage}></soap:Body></soap:Envelope>`
  );
}
