import { describe, expect, it } from "vitest";
import { UPLOAD_ABGEBROCHEN, upload } from "./fileupload.ts";
import { feldnamen, requestFelder, verbindung, zugang } from "./test-fon.ts";

const UVA = `<?xml version="1.0" encoding="iso-8859-1"?><ERKLAERUNGS_UEBERMITTLUNG><INFO_DATEN><PAKET_NR>1</PAKET_NR></INFO_DATEN></ERKLAERUNGS_UEBERMITTLUNG>`;
const ID = "FAKE000000000001";

describe("File-Upload-Webservice (haben-at#17)", () => {
  it("schickt tid, benid, id, art, uebermittlung und data als CDATA, mit SOAPAction upload", async () => {
    const { verbindung: v, server } = verbindung({ antworten: { upload: { rc: 0, msg: "Daten übernommen" } } });
    expect(await upload(v, zugang(), ID, "U30", "T", UVA)).toEqual({ art: "ok", daten: { msg: "Daten übernommen" } });

    const [aufruf] = server.aufrufe;
    expect(aufruf?.soapAction).toBe('"upload"');
    expect(feldnamen(aufruf?.body ?? "")).toEqual(["tid", "benid", "id", "art", "uebermittlung", "data"]);
    expect(aufruf?.body).toContain(`<fon:art>U30</fon:art><fon:uebermittlung>T</fon:uebermittlung><fon:data><![CDATA[${UVA}]]></fon:data>`);
    expect(requestFelder(aufruf?.body ?? "")).toMatchObject({ tid: "T00000000001", benid: "WEBSERV01", id: ID, data: UVA });
  });

  it("überträgt ein ]]> in den Daten unverändert", async () => {
    const mitEnde = UVA.replace("<PAKET_NR>", "<KUNDENINFO>a]]>b</KUNDENINFO><PAKET_NR>");
    const { verbindung: v, server } = verbindung({ antworten: { upload: { rc: 0 } } });
    await upload(v, zugang(), ID, "U30", "P", mitEnde);
    expect(requestFelder(server.aufrufe[0]?.body ?? "").data).toBe(mitEnde);
  });

  it.each([
    [-1, { art: "fachlich", rc: -1, msg: "m" }],
    [-2, { art: "wartung", msg: "m" }],
    [
      -3,
      {
        art: "technisch",
        text: expect.stringMatching(/^FinanzOnline meldet einen technischen Fehler \(rc -3\): m Ob die Daten angekommen sind, ist unklar/),
        zustellung: "unklar",
      },
    ],
    // -4 heißt hier Fehler im XML, nicht Zugangsdaten ungültig
    [-4, { art: "fachlich", rc: -4, msg: "m" }],
    [-5, { art: "fachlich", rc: -5, msg: "m" }],
  ])("Upload mit rc %i", async (rc, erwartet) => {
    const { verbindung: v } = verbindung({ antworten: { upload: { rc, msg: "m" } } });
    expect(await upload(v, zugang(), ID, "U30", "T", UVA)).toEqual(erwartet);
  });

  it("nach einem Abbruch ist offen, ob die Daten angekommen sind; kein zweiter Versuch", async () => {
    const { verbindung: v, server } = verbindung({ antworten: { upload: { abbruch: true } } });
    expect(await upload(v, zugang(), ID, "U30", "P", UVA)).toEqual({ art: "technisch", text: UPLOAD_ABGEBROCHEN, zustellung: "unklar" });
    expect(server.aufrufe).toHaveLength(1);
  });

  it("ein SOAP-Fault ist technisch", async () => {
    const { verbindung: v } = verbindung({ antworten: { upload: { fault: "Parser abgestürzt" } } });
    expect(await upload(v, zugang(), ID, "U30", "T", UVA)).toEqual({
      art: "technisch",
      text: expect.stringMatching(/^FinanzOnline meldet einen technischen Fehler: Parser abgestürzt Ob die Daten angekommen sind, ist unklar/),
      zustellung: "unklar",
    });
  });

  it("HTTP-Fehler mit lesbarem rc 0 ist keine Bestätigung: Annahme unklar", async () => {
    const antwort = `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><ns2:fileuploadResponse xmlns:ns2="https://finanzonline.bmf.gv.at/fon/ws/fileupload"><ns2:rc>0</ns2:rc><ns2:msg>ok</ns2:msg></ns2:fileuploadResponse></S:Body></S:Envelope>`;
    const { verbindung: v, server } = verbindung({ antworten: { upload: { http: 500, body: antwort } } });
    expect(await upload(v, zugang(), ID, "U30", "P", UVA)).toEqual({ art: "technisch", text: UPLOAD_ABGEBROCHEN, zustellung: "unklar" });
    expect(server.aufrufe).toHaveLength(1);
  });

  it("schickt keine Daten mit Zeichen, die XML 1.0 nicht erlaubt", async () => {
    const { verbindung: v, server } = verbindung();
    for (const zeichen of ["\u0000", "\u0001", "\uFFFE", "\uD800"]) {
      const ergebnis = await upload(v, zugang(), ID, "U30", "T", UVA.replace("<PAKET_NR>1", `<PAKET_NR>1${zeichen}`));
      expect(ergebnis).toMatchObject({ art: "technisch", text: expect.stringContaining("nichts gesendet") });
    }
    expect(server.aufrufe).toHaveLength(0);
  });

  it.each([
    ["HTTP 504 vom Proxy", { http: 504, body: "<html>Gateway Timeout</html>" }],
    ["abgeschnittene Antwort mit HTTP 200", { http: 200, body: '<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><ns2:fileupl' }],
  ] as const)("%s: Annahme unklar, kein zweiter Versuch", async (_fall, antwort) => {
    const { verbindung: v, server } = verbindung({ antworten: { upload: antwort } });
    expect(await upload(v, zugang(), ID, "U30", "P", UVA)).toEqual({ art: "technisch", text: UPLOAD_ABGEBROCHEN, zustellung: "unklar" });
    expect(server.aufrufe).toHaveLength(1);
  });

  it("sagt maschinenlesbar, ob gesendet wurde: nicht gesendet, oder unklar nach Abbruch, Fault mit HTTP-Fehler und rc -3", async () => {
    const fault = `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><S:Fault><faultcode>S:Server</faultcode><faultstring>x</faultstring></S:Fault></S:Body></S:Envelope>`;
    const { verbindung: v } = verbindung({
      antworten: { upload: [{ abbruch: true }, { http: 500, body: fault }, { rc: -3, msg: "m" }, { rc: 0, msg: "angenommen" }] },
    });
    expect(await upload(v, zugang(), ID, "U30", "P", "\u0001")).toMatchObject({ art: "technisch", zustellung: "nicht_gesendet" });
    for (const _ of [1, 2, 3]) expect(await upload(v, zugang(), ID, "U30", "P", UVA)).toMatchObject({ art: "technisch", zustellung: "unklar" });
    expect(await upload(v, zugang(), ID, "U30", "P", UVA)).toEqual({ art: "ok", daten: { msg: "angenommen" } });
  });

  it("eine Antwort, die nach rc 0 abbricht, ist keine Bestätigung", async () => {
    const abgebrochen = `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><ns2:fileuploadResponse xmlns:ns2="https://finanzonline.bmf.gv.at/fon/ws/fileupload"><ns2:rc>0</ns2:rc>`;
    const { verbindung: v } = verbindung({ antworten: { upload: { http: 200, body: abgebrochen } } });
    expect(await upload(v, zugang(), ID, "U30", "P", UVA)).toMatchObject({ art: "technisch", zustellung: "unklar" });
  });

  it("ein Ersatzzeichen U+FFFD, das wörtlich in einer UTF-8-Antwort steht, macht sie nicht unlesbar", async () => {
    const { verbindung: v } = verbindung({ antworten: { upload: { rc: 0, msg: "angenommen \uFFFD" } } });
    expect(await upload(v, zugang(), ID, "U30", "P", UVA)).toEqual({ art: "ok", daten: { msg: "angenommen \uFFFD" } });
  });

  it.each([204, 205, 304])("HTTP %i ohne Body: Annahme unklar, der Fake wirft nicht", async (http) => {
    const { verbindung: v } = verbindung({ antworten: { upload: { http } } });
    expect(await upload(v, zugang(), ID, "U30", "P", UVA)).toEqual({ art: "technisch", text: UPLOAD_ABGEBROCHEN, zustellung: "unklar" });
  });
});
