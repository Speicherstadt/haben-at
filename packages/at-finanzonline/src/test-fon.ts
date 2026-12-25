import { XMLParser } from "fast-xml-parser";
import type { Verbindung } from "./aufruf.ts";
import { type FakeSzenario, fakeFinanzOnlineServer } from "./fake-client.ts";
import { fonZugang } from "./zugang.ts";

/** Erfundene Zugangsdaten; die PIN enthält Zeichen, die im XML maskiert werden */
export const PIN = "Pin&<geheim>4711";
export const zugang = () => fonZugang({ tid: "T00000000001", benid: "WEBSERV01", pin: PIN, herstellerid: "ATU00000000" });

/** 14.12.2026, 12:00 in Wien */
export const JETZT = new Date("2026-12-14T11:00:00Z");

export function verbindung(szenario: FakeSzenario = {}): { verbindung: Verbindung; server: ReturnType<typeof fakeFinanzOnlineServer> } {
  const server = fakeFinanzOnlineServer({ jetzt: () => JETZT, ...szenario });
  return { verbindung: { fetch: server.fetch, timeoutMs: 1_000 }, server };
}

const roh = new XMLParser({ removeNSPrefix: true, ignoreAttributes: true, parseTagValue: false, trimValues: false });

/** Felder des Requests, wie FinanzOnline sie liest: Text und CDATA ohne Kürzung */
export function requestFelder(body: string): Record<string, string> {
  const envelope = roh.parse(body).Envelope;
  const element = Object.values(envelope.Body)[0] as Record<string, string>;
  return element;
}

/** Namen der Felder in der Reihenfolge, in der sie im Request stehen */
export const feldnamen = (body: string): string[] => [...body.matchAll(/<fon:(\w+)>/g)].map((m) => m[1] ?? "").slice(1);
