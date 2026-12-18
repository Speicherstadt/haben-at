import { inspect } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { finanzOnline } from "./client.ts";
import { databox } from "./databox.ts";
import { login } from "./session.ts";
import { type FakeAntwort, fakeFinanzOnline, fakeFinanzOnlineServer } from "./fake-client.ts";
import { xmlText } from "./soap.ts";
import { JETZT, PIN, verbindung, zugang } from "./test-fon.ts";
import { fonZugang, pinVon, zugangFehler } from "./zugang.ts";

const KONSOLE = ["log", "info", "warn", "error", "debug", "trace"] as const;

/** Die PIN im Klartext oder so, wie sie im Request maskiert steht */
const enthaeltPin = (wert: string) => wert.includes(PIN) || wert.includes(xmlText(PIN));

describe("PIN (haben-at#17: nie loggen, auch nicht im Request-Dump)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("steht nicht in JSON, String, inspect, Spread oder den Schlüsseln des Zugangs, ist aber lesbar", () => {
    const z = zugang();
    expect(pinVon(z)).toBe(PIN);
    for (const ausgabe of [
      JSON.stringify(z),
      String(z),
      `${z}`,
      inspect(z),
      inspect(z, { showHidden: true }),
      inspect(z, { showHidden: true, customInspect: false }),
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

  it("steht nicht im Fault, auch wenn FinanzOnline sie als numerische Zeichenreferenzen zurückgibt", async () => {
    const referenzen = [...PIN].map((z) => `&#${z.codePointAt(0)};`).join("");
    const body = `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><S:Fault><faultcode>S:Server</faultcode><faultstring>pin=${referenzen}</faultstring></S:Fault></S:Body></S:Envelope>`;
    const client = fakeFinanzOnline({ jetzt: () => JETZT, antworten: { login: { http: 500, body } } });
    const ergebnis = await client.mitSession(zugang(), async () => ({ art: "ok", daten: null }));
    expect(ergebnis).toEqual({ art: "technisch", text: "FinanzOnline meldet beim Login einen technischen Fehler (SOAP-Fault)." });
  });

  it("der Fake hält die PIN auch bei anderer gültiger Schreibweise des Elements nicht fest", async () => {
    const server = fakeFinanzOnlineServer({ jetzt: () => JETZT });
    const body = `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><f:loginRequest xmlns:f="https://finanzonline.bmf.gv.at/fon/ws/session"><f:tid>T00000000001</f:tid><f:benid>WEBSERV01</f:benid><f:pin >${xmlText(PIN)}</f:pin ><pin xmlns="https://finanzonline.bmf.gv.at/fon/ws/session">${xmlText(PIN)}</pin></f:loginRequest></s:Body></s:Envelope>`;
    await server.fetch("https://finanzonline.bmf.gv.at:443/fonws/ws/session", { method: "POST", headers: { SOAPAction: '"login"' }, body });
    expect(server.aufrufe).toHaveLength(1);
    expect(enthaeltPin(JSON.stringify(server.aufrufe))).toBe(false);
  });

  it("steht nicht im Ergebnis, wenn FinanzOnline nicht in UTF-8 antwortet und eine PIN mit Umlaut zurückgibt", async () => {
    const pin = "Grüße4711geheim";
    const z = fonZugang({ tid: "T00000000001", benid: "WEBSERV01", pin, herstellerid: "ATU00000000" });
    const fault = `<?xml version="1.0" encoding="ISO-8859-1"?><S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><S:Fault><faultcode>S:Server</faultcode><faultstring>Login ${pin}</faultstring></S:Fault></S:Body></S:Envelope>`;
    const latin1 = Uint8Array.from(fault, (c) => c.charCodeAt(0));
    const ergebnis = await login({ fetch: async () => new Response(latin1, { status: 500 }), timeoutMs: 1_000 }, z);
    expect(JSON.stringify(ergebnis)).not.toContain("4711geheim");
  });

  it("eine PIN mit Leerzeichen am Rand, Zeilenumbruch, Tabulator, NUL oder einzelnem Surrogat geht nicht hinaus", async () => {
    const { verbindung: v, server } = verbindung();
    for (const pin of [" geheim4711", "geheim4711 ", "abc\r\ndef", "abc\ndef", "abc\tdef", "abc\u0000def", "abc\uD800def"]) {
      const z = fonZugang({ tid: "T00000000001", benid: "WEBSERV01", pin, herstellerid: "ATU00000000" });
      expect(await login(v, z)).toMatchObject({ art: "technisch", zustellung: "nicht_gesendet" });
    }
    expect(server.aufrufe).toHaveLength(0);
  });

  it("ein Fault beim Login mit zurückgespiegeltem Request erscheint nur als fester Text", async () => {
    const referenzen = [...PIN].map((z) => `&#${z.codePointAt(0)};`).join("");
    const body = `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><S:Fault><faultcode>S:Server</faultcode><faultstring><![CDATA[<pin>${referenzen}</pin>]]></faultstring></S:Fault></S:Body></S:Envelope>`;
    const { verbindung: v } = verbindung({ antworten: { login: { http: 500, body } } });
    const ergebnis = await login(v, zugang());
    expect(ergebnis).toEqual({ art: "technisch", text: "FinanzOnline meldet beim Login einen technischen Fehler (SOAP-Fault)." });
  });

  it("eine Session-ID, die die PIN enthält, wird verworfen und nirgends mehr gesendet", async () => {
    const z = fonZugang({ tid: "T00000000001", benid: "WEBSERV01", pin: "GEHEIM4711AB", herstellerid: "ATU00000000" });
    const antwort = `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><ns2:loginResponse xmlns:ns2="https://finanzonline.bmf.gv.at/fon/ws/session"><ns2:id>GEHEIM4711AB</ns2:id><ns2:rc>0</ns2:rc></ns2:loginResponse></S:Body></S:Envelope>`;
    const client = fakeFinanzOnline({ jetzt: () => JETZT, antworten: { login: { http: 200, body: antwort } } });
    expect(await client.mitSession(z, async () => ({ art: "ok", daten: null }))).toMatchObject({ art: "technisch" });
    expect(client.aufrufe.map((a) => a.aktion)).toEqual(["login"]);
  });

  it("der Fake lässt sich nicht mit einem XML-Kommentar im PIN-Element täuschen", async () => {
    const server = fakeFinanzOnlineServer({ jetzt: () => JETZT });
    const body = `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><f:loginRequest xmlns:f="https://finanzonline.bmf.gv.at/fon/ws/session"><f:tid>T00000000001</f:tid><f:benid>WEBSERV01</f:benid><f:pin>a<!--</f:pin>-->${xmlText(PIN)}</f:pin><f:herstellerid>ATU00000000</f:herstellerid></f:loginRequest></s:Body></s:Envelope>`;
    await server.fetch("https://finanzonline.bmf.gv.at:443/fonws/ws/session", { method: "POST", headers: { SOAPAction: '"login"' }, body });
    expect(server.aufrufe).toHaveLength(1);
    expect(enthaeltPin(JSON.stringify(server.aufrufe))).toBe(false);
  });

  it("steht nicht in einer Meldung, die FinanzOnline nicht in UTF-8 schickt (PIN mit Umlaut)", async () => {
    const pin = "Grüße4711geheim";
    const z = fonZugang({ tid: "T00000000001", benid: "WEBSERV01", pin, herstellerid: "ATU00000000" });
    const antwort = `<?xml version="1.0" encoding="ISO-8859-1"?><S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><ns2:getDataboxResponse xmlns:ns2="https://finanzonline.bmf.gv.at/fon/ws/databox"><ns2:rc>-1</ns2:rc><ns2:msg>PIN ${pin}</ns2:msg></ns2:getDataboxResponse></S:Body></S:Envelope>`;
    const latin1 = Uint8Array.from(antwort, (c) => c.charCodeAt(0));
    const ergebnis = await databox({ fetch: async () => new Response(latin1), timeoutMs: 1_000 }, z, "FAKE000000000001", {}, JETZT);
    expect(ergebnis).toMatchObject({ art: "technisch" });
    expect(JSON.stringify(ergebnis)).not.toContain("4711geheim");
  });
});
