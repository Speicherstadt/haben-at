import { XMLParser, XMLValidator } from "fast-xml-parser";

export const SOAP_NS = "http://schemas.xmlsoap.org/soap/envelope/";
export const VIES_NS = "urn:ec.europa.eu:taxud:vies:services:checkVat:types";
const XSI_NS = "http://www.w3.org/2001/XMLSchema-instance";
const MAX_ANTWORT_BYTES = 64 * 1024;
export const LESEN_UNTERBROCHEN = Symbol("VIES-Antwortstrom unterbrochen");

const parser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false,
  trimValues: false,
  maxNestedTags: 12,
});

type Inhalt = Record<string, unknown>;
interface Element {
  wert: unknown;
  namensraeume: ReadonlyMap<string, string>;
}

function istObjekt(wert: unknown): wert is Inhalt {
  return typeof wert === "object" && wert !== null && !Array.isArray(wert);
}

function namespaces(wert: unknown, geerbt: ReadonlyMap<string, string>) {
  const map = new Map(geerbt);
  if (istObjekt(wert)) {
    for (const [name, uri] of Object.entries(wert)) {
      if (typeof uri !== "string") continue;
      if (name === "@_xmlns") map.set("", uri);
      if (name.startsWith("@_xmlns:")) map.set(name.slice(8), uri);
    }
  }
  return map;
}

function qualifizierterName(name: string) {
  const trennstelle = name.indexOf(":");
  return trennstelle < 0 ? ["", name] : [name.slice(0, trennstelle), name.slice(trennstelle + 1)];
}

export function kind(eltern: Element, lokal: string, uri: string): Element | undefined {
  if (!istObjekt(eltern.wert)) return undefined;
  const treffer = Object.entries(eltern.wert).flatMap(([name, wert]) => {
    const [praefix = "", lokalname] = qualifizierterName(name);
    if (lokalname !== lokal) return [];
    if (Array.isArray(wert)) throw new Error("Mehrfaches XML-Feld");
    const namensraeume = namespaces(wert, eltern.namensraeume);
    if (praefix && !namensraeume.has(praefix)) throw new Error("Ungebundenes XML-Präfix");
    return (namensraeume.get(praefix) ?? "") === uri ? [{ wert, namensraeume }] : [];
  });
  if (treffer.length > 1) throw new Error("Mehrfaches XML-Feld");
  return treffer[0];
}

export function feld(eltern: Element, name: string, uri = VIES_NS): string | undefined {
  const element = kind(eltern, name, uri);
  if (!element) return undefined;
  const { wert, namensraeume } = element;
  if (typeof wert === "string") return wert.trim();
  if (!istObjekt(wert)) throw new Error("Ungültiges XML-Feld");
  for (const [attribut, inhalt] of Object.entries(wert)) {
    if (attribut === "#text") continue;
    if (!attribut.startsWith("@_")) throw new Error("XML-Feld enthält Kindelemente");
    const [praefix = "", name] = qualifizierterName(attribut.slice(2));
    if (praefix && name === "nil" && namensraeume.get(praefix) === XSI_NS && (inhalt === "true" || inhalt === "1")) {
      return undefined;
    }
  }
  return typeof wert["#text"] === "string" ? wert["#text"].trim() : "";
}

export function leseBody(xml: string): Element {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error("Ungültiges XML");
  const dokument: unknown = parser.parse(xml);
  if (!istObjekt(dokument) || Object.keys(dokument).filter((name) => name !== "?xml").length !== 1) {
    throw new Error("Ungültiges XML-Dokument");
  }
  const envelope = kind({ wert: dokument, namensraeume: new Map() }, "Envelope", SOAP_NS);
  const body = envelope && kind(envelope, "Body", SOAP_NS);
  if (!body || !istObjekt(body.wert) || Object.keys(body.wert).filter((name) => !name.startsWith("@_") && name !== "#text").length !== 1) {
    throw new Error("Ungültiger SOAP-Body");
  }
  return body;
}

export async function leseXml(antwort: Response, signal: AbortSignal): Promise<string> {
  const reader = antwort.body?.getReader();
  if (!reader) throw new Error("Leere Antwort");
  const puffer = new Uint8Array(MAX_ANTWORT_BYTES);
  // let: Der Cursor markiert die nächste freie Position im begrenzten Antwortpuffer.
  let laenge = 0;
  const abbrechen = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", abbrechen, { once: true });
  try {
    signal.throwIfAborted();
    for (;;) {
      const { done, value } = await reader.read().catch(() => {
        throw LESEN_UNTERBROCHEN;
      });
      signal.throwIfAborted();
      if (done) return new TextDecoder("utf-8", { fatal: true }).decode(puffer.subarray(0, laenge));
      if (laenge + value.length > puffer.length) throw new Error("VIES-Antwort zu groß");
      puffer.set(value, laenge);
      laenge += value.length;
    }
  } finally {
    signal.removeEventListener("abort", abbrechen);
    abbrechen();
    reader.releaseLock();
  }
}

export function xmlText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
