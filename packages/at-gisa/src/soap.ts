/**
 * SOAP-Nachrichten der öffentlichen GISA-Schnittstelle, Version 2 (BMWET, „GISA Öffentliche Schnittstelle Version 2 –
 * technische Dokumentation“, Stand 27.7.2022, und die WSDL unter GISA_WSDL_URL).
 *
 * Die Schnittstelle ist ein WCF-Dienst: Im Element `input` steht zuerst `Apikey` (Basistyp BaseInput), danach die
 * Felder der Methode in alphabetischer Reihenfolge, so wie die WSDL sie als xs:sequence angibt. Die Felder stehen ohne
 * Namensraum, wie in den SoapUI-Beispielen des Ministeriums.
 */

export const GISA_URL = "https://www.gisa.gv.at/gisa-svc-public/GisaPublicV2.svc/soap";
export const GISA_WSDL_URL = "https://www.gisa.gv.at/gisa-svc-public/GisaPublicV2.svc?SingleWSDL";

const NAMENSRAUM = "http://gisa.wien.gv.at/public_svc/V2";

export type GisaMethode = "GetGewerbeV2" | "SearchPersonJur" | "SearchPersonNat";

export function soapAction(methode: GisaMethode): string {
  return `${NAMENSRAUM}/IGisaPublic/${methode}`;
}

function xmlText(wert: string): string {
  return wert.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

/** Felder in der Reihenfolge der WSDL; undefined lässt ein optionales Feld weg */
export function soapAnfrage(methode: GisaMethode, apikey: string, felder: [string, string | boolean | undefined][]): string {
  const elemente = [["Apikey", apikey] as const, ...felder]
    .filter((feld): feld is [string, string | boolean] => feld[1] !== undefined)
    .map(([name, wert]) => `<${name}>${xmlText(String(wert))}</${name}>`)
    .join("");
  return (
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:v2="${NAMENSRAUM}">` +
    `<soapenv:Header/><soapenv:Body><v2:${methode}><v2:input>${elemente}</v2:input></v2:${methode}></soapenv:Body></soapenv:Envelope>`
  );
}
