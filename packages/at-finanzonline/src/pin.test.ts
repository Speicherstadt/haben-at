import { inspect } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { finanzOnline } from "./client.ts";
import { type FakeAntwort, fakeFinanzOnline, fakeFinanzOnlineServer } from "./fake-client.ts";
import { xmlText } from "./soap.ts";
import { JETZT, PIN, zugang } from "./test-fon.ts";
import { fonZugang, zugangFehler } from "./zugang.ts";

const KONSOLE = ["log", "info", "warn", "error", "debug", "trace"] as const;

/** Die PIN im Klartext oder so, wie sie im Request maskiert steht */
const enthaeltPin = (wert: string) => wert.includes(PIN) || wert.includes(xmlText(PIN));

describe("PIN (haben-at#17: nie loggen, auch nicht im Request-Dump)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("steht nicht in JSON, String, inspect, Spread oder den Schlüsseln des Zugangs, ist aber lesbar", () => {
    const z = zugang();
    expect(z.pin).toBe(PIN);
    for (const ausgabe of [
      JSON.stringify(z),
      String(z),
      `${z}`,
      inspect(z),
      inspect(z, { showHidden: true }),
      JSON.stringify({ ...z }),
      Object.keys(z).join(),
    ]) {
      expect(enthaeltPin(ausgabe)).toBe(false);
    }
    expect(JSON.parse(JSON.stringify(z))).toEqual({ tid: "T00000000001", benid: "WEBSERV01", herstellerid: "ATU00000000" });
  });

  it("ein Zugang entsteht nur über fonZugang(), nicht als einfaches Objekt mit sichtbarer PIN", () => {
    const einfach = { tid: "T00000000001", benid: "WEBSERV01", pin: PIN, herstellerid: "ATU00000000" };
    // @ts-expect-error: FonZugang trägt eine Marke, die nur fonZugang() setzt
    const versuch = () => fakeFinanzOnline().mitSession(einfach, async () => ({ art: "ok", daten: null }));
    expect(typeof versuch).toBe("function");
  });

  it("steht nicht in der Meldung zu einer PIN mit falscher Länge", () => {
    const kurz = fonZugang({ tid: "T00000000001", benid: "WEBSERV01", pin: "ab&<", herstellerid: "ATU00000000" });
    expect(zugangFehler(kurz)).not.toContain("ab&<");
  });

  // FinanzOnline gibt die PIN in diesen Fällen absichtlich zurück, um das Schwärzen zu prüfen
  const echo: [string, FakeAntwort][] = [
    ["ok", { rc: 0 }],
    ["Zugang ungültig mit PIN in der Meldung", { rc: -4, msg: `PIN ${PIN} falsch` }],
    ["maskierte PIN in der Meldung", { rc: -3, msg: `PIN ${xmlText(PIN)} falsch` }],
    ["Wartung", { rc: -2, msg: "Wartung" }],
    ["SOAP-Fault mit dem Request", { fault: `Ungültiger Request: <pin>${xmlText(PIN)}</pin>` }],
    ["HTTP-Fehler", { http: 500, body: `<pin>${PIN}</pin>` }],
    ["Netzwerkfehler", { abbruch: true }],
  ];

  it.each(echo)("steht nach %s in keinem Ergebnis, keinem Aufruf und keiner Ausgabe", async (_fall, login) => {
    const ausgaben = KONSOLE.map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
    const client = fakeFinanzOnline({ jetzt: () => JETZT, antworten: { login, upload: { fault: `<pin>${PIN}</pin>` } } });

    const ergebnis = await client.mitSession(zugang(), async (s) => {
      const hochgeladen = await s.upload("U30", "T", "<ERKLAERUNGS_UEBERMITTLUNG/>");
      return hochgeladen.art === "ok" ? s.databox() : hochgeladen;
    });

    expect(enthaeltPin(JSON.stringify(ergebnis))).toBe(false);
    expect(enthaeltPin(String(ergebnis.art === "technisch" ? ergebnis.text : ""))).toBe(false);
    expect(enthaeltPin(JSON.stringify(client.aufrufe))).toBe(false);
    expect(client.aufrufe[0]?.body).toContain("<fon:pin>***</fon:pin>");
    for (const ausgabe of ausgaben) expect(ausgabe).not.toHaveBeenCalled();
  });

  it("geht im Login-Request an FinanzOnline, sonst in keinen Request", async () => {
    const server = fakeFinanzOnlineServer({ jetzt: () => JETZT });
    const bodies: string[] = [];
    const client = finanzOnline({
      jetzt: () => JETZT,
      fetch: (url, init) => {
        bodies.push(String(init?.body));
        return server.fetch(url, init);
      },
    });
    await client.mitSession(zugang(), async (s) => s.databox());
    expect(bodies.map(enthaeltPin)).toEqual([true, false, false]);
  });
});
