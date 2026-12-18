import { describe, expect, it } from "vitest";
import { login, logout } from "./session.ts";
import { feldnamen, requestFelder, verbindung, zugang } from "./test-fon.ts";
import { fonZugang } from "./zugang.ts";

describe("Session-Webservice (haben-at#17)", () => {
  it("meldet mit tid, benid, pin und herstellerid an, in der Reihenfolge der session.xsd", async () => {
    const { verbindung: v, server } = verbindung();
    const ergebnis = await login(v, zugang());

    expect(ergebnis).toEqual({ art: "ok", daten: "FAKE000000000001" });
    const [aufruf] = server.aufrufe;
    expect(aufruf?.aktion).toBe("login");
    expect(aufruf?.soapAction).toBe('"login"');
    expect(feldnamen(aufruf?.body ?? "")).toEqual(["tid", "benid", "pin", "herstellerid"]);
    expect(requestFelder(aufruf?.body ?? "")).toMatchObject({ tid: "T00000000001", benid: "WEBSERV01", pin: "***", herstellerid: "ATU00000000" });
  });

  it.each([
    [-1, { art: "fachlich", rc: -1, msg: "Session" }],
    [-2, { art: "wartung", msg: "Session" }],
    [-3, { art: "technisch", text: "FinanzOnline meldet einen technischen Fehler (rc -3): Session" }],
    [-4, { art: "zugang", msg: "Session" }],
  ])("Login mit rc %i", async (rc, erwartet) => {
    const { verbindung: v, server } = verbindung({ antworten: { login: { rc, msg: "Session" } } });
    expect(await login(v, zugang())).toEqual(erwartet);
    expect(server.aufrufe).toHaveLength(1);
  });

  it("rc 0 ohne gültige Session-ID ist ein technischer Fehler", async () => {
    const leer = `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><ns2:loginResponse xmlns:ns2="https://finanzonline.bmf.gv.at/fon/ws/session"><ns2:id></ns2:id><ns2:rc>0</ns2:rc></ns2:loginResponse></S:Body></S:Envelope>`;
    const { verbindung: v } = verbindung({ antworten: { login: { http: 200, body: leer } } });
    expect(await login(v, zugang())).toMatchObject({ art: "technisch" });
  });

  it("SOAP-Fault, HTTP-Fehler und Netzwerkfehler sind technisch", async () => {
    const { verbindung: v } = verbindung({ antworten: { login: [{ fault: "NullPointerException" }, { http: 503, body: "<html/>" }, { abbruch: true }] } });
    expect(await login(v, zugang())).toEqual({ art: "technisch", text: "FinanzOnline meldet beim Login einen technischen Fehler (SOAP-Fault)." });
    expect(await login(v, zugang())).toEqual({ art: "technisch", text: "FinanzOnline antwortet mit HTTP 503." });
    expect(await login(v, zugang())).toEqual({ art: "technisch", text: "FinanzOnline ist nicht erreichbar." });
  });

  it("schickt keinen Login, wenn die Zugangsdaten nicht zur XSD passen", async () => {
    const { verbindung: v, server } = verbindung();
    const falsch = [
      { tid: "1234567", benid: "WEBSERV01", pin: "12345", herstellerid: "ATU00000000" },
      { tid: "T00000000001", benid: "WEB", pin: "12345", herstellerid: "ATU00000000" },
      { tid: "T00000000001", benid: "WEBSERV01", pin: "1234", herstellerid: "ATU00000000" },
      { tid: "T00000000001", benid: "WEBSERV01", pin: "12345", herstellerid: "ATU 0000000" },
    ];
    for (const daten of falsch) {
      const ergebnis = await login(v, fonZugang(daten));
      expect(ergebnis.art === "technisch" && ergebnis.text).toMatch(/Es wurde keine Anmeldung versucht\.$/);
    }
    expect(server.aufrufe).toHaveLength(0);
  });

  it("meldet mit tid, benid und id ab", async () => {
    const { verbindung: v, server } = verbindung();
    const angemeldet = await login(v, zugang());
    const id = angemeldet.art === "ok" ? angemeldet.daten : "";

    expect(await logout(v, zugang(), id)).toEqual({ art: "ok", daten: undefined });
    const aufruf = server.aufrufe[1];
    expect(aufruf?.soapAction).toBe('"logout"');
    expect(feldnamen(aufruf?.body ?? "")).toEqual(["tid", "benid", "id"]);
    expect(requestFelder(aufruf?.body ?? "").id).toBe(id);
    // Die Session ist danach ungültig
    expect(await logout(v, zugang(), id)).toMatchObject({ art: "fachlich", rc: -1 });
  });

  it.each([
    [-1, "fachlich"],
    [-2, "wartung"],
    [-3, "technisch"],
  ])("Logout mit rc %i", async (rc, art) => {
    const { verbindung: v } = verbindung({ antworten: { logout: { rc, msg: "x" } } });
    expect(await logout(v, zugang(), "FAKE000000000001")).toMatchObject({ art });
  });

  it("ein kopierter Zugang ohne PIN ist technisch, ohne Request", async () => {
    const { verbindung: v, server } = verbindung();
    const kopie = { ...zugang(), benid: "ANDERE01" };
    expect(await login(v, kopie)).toMatchObject({ art: "technisch", text: expect.stringContaining("keine Anmeldung") });
    expect(server.aufrufe).toHaveLength(0);
  });

  it("rc 0 mit ungültiger Session-ID: ein Logout-Versuch mit der gelieferten ID, dann technisch", async () => {
    const antwort = `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><ns2:loginResponse xmlns:ns2="https://finanzonline.bmf.gv.at/fon/ws/session"><ns2:id>kurz&amp;x</ns2:id><ns2:rc>0</ns2:rc></ns2:loginResponse></S:Body></S:Envelope>`;
    const { verbindung: v, server } = verbindung({ antworten: { login: { http: 200, body: antwort } } });
    expect(await login(v, zugang())).toMatchObject({ art: "technisch" });
    expect(server.aufrufe.map((a) => a.aktion)).toEqual(["login", "logout"]);
    expect(server.aufrufe[1]?.body).toContain("<fon:id>kurz&amp;x</fon:id>");
  });

  it("rc -4 beim Login gilt auch mit HTTP 500 als Zugangsfehler, damit niemand wiederholt", async () => {
    const antwort = `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><ns2:loginResponse xmlns:ns2="https://finanzonline.bmf.gv.at/fon/ws/session"><ns2:id></ns2:id><ns2:rc>-4</ns2:rc><ns2:msg>ungültig</ns2:msg></ns2:loginResponse></S:Body></S:Envelope>`;
    const { verbindung: v } = verbindung({ antworten: { login: { http: 500, body: antwort } } });
    expect(await login(v, zugang())).toEqual({ art: "zugang", msg: "ungültig" });
  });
});
