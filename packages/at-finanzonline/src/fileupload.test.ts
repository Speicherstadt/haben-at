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
    [-3, { art: "fachlich", rc: -3, msg: "m" }],
    // -4 heißt hier Fehler im XML, nicht Zugangsdaten ungültig
    [-4, { art: "fachlich", rc: -4, msg: "m" }],
    [-5, { art: "fachlich", rc: -5, msg: "m" }],
  ])("Upload mit rc %i", async (rc, erwartet) => {
    const { verbindung: v } = verbindung({ antworten: { upload: { rc, msg: "m" } } });
    expect(await upload(v, zugang(), ID, "U30", "T", UVA)).toEqual(erwartet);
  });

  it("nach einem Abbruch ist offen, ob die Daten angekommen sind; kein zweiter Versuch", async () => {
    const { verbindung: v, server } = verbindung({ antworten: { upload: { abbruch: true } } });
    expect(await upload(v, zugang(), ID, "U30", "P", UVA)).toEqual({ art: "technisch", text: UPLOAD_ABGEBROCHEN });
    expect(server.aufrufe).toHaveLength(1);
  });

  it("ein SOAP-Fault ist technisch", async () => {
    const { verbindung: v } = verbindung({ antworten: { upload: { fault: "Parser abgestürzt" } } });
    expect(await upload(v, zugang(), ID, "U30", "T", UVA)).toEqual({
      art: "technisch",
      text: "FinanzOnline meldet einen technischen Fehler: Parser abgestürzt",
    });
  });
});
