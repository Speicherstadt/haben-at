import { describe, expect, it } from "vitest";
import { cdata, FON_DIENSTE, leseAntwort, umschlag } from "./soap.ts";
import { requestFelder } from "./test-fon.ts";

describe("SOAP-Nachrichten (haben-at#17)", () => {
  it("bettet die Daten als CDATA ein, unverändert mit Umlauten, Sonderzeichen und XML-Deklaration", () => {
    const xml = `<?xml version="1.0" encoding="iso-8859-1"?><ERKLAERUNGS_UEBERMITTLUNG><KUNDENINFO>Grüße & <Test></KUNDENINFO></ERKLAERUNGS_UEBERMITTLUNG>`;
    const body = umschlag("upload", [["data", { cdata: xml }]]);
    expect(body).toContain(`<fon:data><![CDATA[${xml}]]></fon:data>`);
    expect(requestFelder(body).data).toBe(xml);
  });

  it("teilt ein ]]> im Inhalt auf zwei CDATA-Abschnitte, der Inhalt bleibt gleich", () => {
    const inhalt = "<A>x]]>y</A><B>]]></B>]]";
    expect(cdata(inhalt)).toBe("<![CDATA[<A>x]]]]><![CDATA[>y</A><B>]]]]><![CDATA[></B>]]]]>");
    const body = umschlag("upload", [["data", { cdata: inhalt }]]);
    expect(requestFelder(body).data).toBe(inhalt);
  });

  it("schreibt die Felder im Namensraum des Dienstes aus der WSDL und maskiert Text", () => {
    const body = umschlag("login", [
      ["tid", "T00000000001"],
      ["pin", `a&b<c>"d'`],
    ]);
    expect(body).toContain(`xmlns:fon="https://finanzonline.bmf.gv.at/fon/ws/session"`);
    expect(body).toContain("<fon:loginRequest><fon:tid>T00000000001</fon:tid><fon:pin>a&amp;b&lt;c&gt;&quot;d&apos;</fon:pin></fon:loginRequest>");
    expect(requestFelder(body).pin).toBe(`a&b<c>"d'`);
    expect(umschlag("getDatabox", [])).toContain(`xmlns:fon="https://finanzonline.bmf.gv.at/fon/ws/databox"`);
    expect(umschlag("upload", [])).toContain(`xmlns:fon="https://finanzonline.bmf.gv.at/fon/ws/fileupload"`);
  });

  it("nennt Endpunkte und WSDL wie die WSDL des BMF (Session unter /fonws, Port 443)", () => {
    expect(FON_DIENSTE.session.url).toBe("https://finanzonline.bmf.gv.at:443/fonws/ws/session");
    expect(FON_DIENSTE.fileupload.url).toBe("https://finanzonline.bmf.gv.at/fon/ws/fileupload");
    expect(FON_DIENSTE.databox.url).toBe("https://finanzonline.bmf.gv.at/fon/ws/databox");
  });

  it("liest rc und msg, einen SOAP-Fault und erkennt Unlesbares", () => {
    const antwort = `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><ns2:fileuploadResponse xmlns:ns2="https://finanzonline.bmf.gv.at/fon/ws/fileupload"><ns2:rc>-5</ns2:rc><ns2:msg>keine Berechtigung</ns2:msg></ns2:fileuploadResponse></S:Body></S:Envelope>`;
    expect(leseAntwort(antwort, "upload")).toMatchObject({ art: "antwort", rc: -5, msg: "keine Berechtigung" });
    const fault = `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><S:Fault><faultcode>S:Server</faultcode><faultstring>Kaputt</faultstring></S:Fault></S:Body></S:Envelope>`;
    expect(leseAntwort(fault, "upload")).toEqual({ art: "fault", text: "Kaputt" });
    expect(leseAntwort("<html>Wartung</html>", "upload")).toEqual({ art: "unlesbar" });
    expect(leseAntwort(antwort.replace("-5", "x"), "upload")).toEqual({ art: "unlesbar" });
    // Antwort einer anderen Operation
    expect(leseAntwort(antwort, "login")).toEqual({ art: "unlesbar" });
  });

  it("dekodiert numerische Zeichenreferenzen in Meldungen", () => {
    const antwort = `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body><ns2:fileuploadResponse xmlns:ns2="https://finanzonline.bmf.gv.at/fon/ws/fileupload"><ns2:rc>-4</ns2:rc><ns2:msg>Gr&#252;&#xDF;e</ns2:msg></ns2:fileuploadResponse></S:Body></S:Envelope>`;
    expect(leseAntwort(antwort, "upload")).toMatchObject({ msg: "Grüße" });
  });
});
