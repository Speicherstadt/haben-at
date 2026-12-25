import { readFileSync } from "node:fs";

/** Erfundene Antwort aus test-fixtures/ */
export const fixture = (name: string): string => readFileSync(new URL(`../test-fixtures/${name}`, import.meta.url), "utf8");

export interface Aufruf {
  url: string;
  init: RequestInit;
}

/** fetch, das die Anfragen festhält und der Reihe nach mit den Antworten antwortet; ein Error wird geworfen */
export function fakeFetch(...antworten: ({ status?: number; body: string } | Error)[]) {
  const aufrufe: Aufruf[] = [];
  const fetch = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    aufrufe.push({ url: String(url), init: init ?? {} });
    const antwort = antworten[aufrufe.length - 1] ?? antworten.at(-1);
    if (!antwort) throw new Error("keine Antwort vorgesehen");
    if (antwort instanceof Error) throw antwort;
    return new Response(antwort.body, { status: antwort.status ?? 200, headers: { "Content-Type": "application/soap+xml;charset=UTF-8" } });
  };
  return { fetch: fetch as typeof globalThis.fetch, aufrufe };
}
