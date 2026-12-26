import { describe, expect, it, vi } from "vitest";
import { pruefeUidVies, pruefeUidViesMitAbgleich } from "./index.ts";

const SOAP = "http://schemas.xmlsoap.org/soap/envelope/";
const VIES = "urn:ec.europa.eu:taxud:vies:services:checkVat:types";
const UID = "ATU12345678";
const pflichtfelder = "<countryCode>AT</countryCode><vatNumber>U12345678</vatNumber><requestDate>2026-12-20+01:00</requestDate>";

function umschlag(inhalt: string) {
  return `<s:Envelope xmlns:s="${SOAP}"><s:Body>${inhalt}</s:Body></s:Envelope>`;
}

function antwort(felder = "<valid>true</valid>", operation = "checkVat") {
  return umschlag(`<${operation}Response xmlns="${VIES}">${pflichtfelder}${felder}</${operation}Response>`);
}

function transport(xml: string, status = 200) {
  return vi.fn(async (_url: string, _init: RequestInit) => new Response(xml, { status }));
}

describe("VIES", () => {
  it("sendet die normalisierte UID über SOAP und erhält Text sowie das Abfragedatum", async () => {
    const fetch = transport(antwort("<valid>1</valid><name>Test &amp; Beispiel</name><address>Testweg 1\n1234 Beispielort</address>"));
    expect(await pruefeUidVies("atu 1234 5678", { fetch })).toEqual({
      status: "gueltig",
      uid: { uid: UID, land: "AT", nummer: "U12345678" },
      abfragedatum: "2026-12-20",
      name: "Test & Beispiel",
      anschrift: "Testweg 1\n1234 Beispielort",
    });
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]?.[0]).toBe("https://ec.europa.eu/taxation_customs/vies/services/checkVatService");
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({ method: "POST", redirect: "error", headers: { SOAPAction: '""' } });
    expect(fetch.mock.calls[0]?.[1].body).toContain("<countryCode>AT</countryCode><vatNumber>U12345678</vatNumber>");
    expect(fetch.mock.calls[0]?.[1].body).not.toContain("requester");
  });

  it.each(["false", "0"])("wertet valid=%s als ungültig", async (wert) => {
    expect(await pruefeUidVies(UID, { fetch: transport(antwort(`<valid>${wert}</valid>`)) })).toMatchObject({ status: "ungueltig" });
  });

  it.each(["<name>---</name>", '<name xmlns:x="http://www.w3.org/2001/XMLSchema-instance" x:nil="true"/>', ""])(
    "lässt fehlende optionale Felder aus",
    async (felder) => {
      const ergebnis = await pruefeUidVies(UID, { fetch: transport(antwort(`<valid>true</valid>${felder}`)) });
      expect(ergebnis.status).toBe("gueltig");
      expect(ergebnis).not.toHaveProperty("name");
      expect(ergebnis).not.toHaveProperty("anschrift");
    },
  );

  it("liefert die Abfragekennung und drei verschiedene Match-Zustände", async () => {
    const fetch = transport(
      antwort(
        "<valid>true</valid><traderName>Test</traderName><traderCompanyType>AT-1</traderCompanyType><traderAddress>Testweg</traderAddress><traderStreet>Testweg</traderStreet><traderPostcode>1234</traderPostcode><traderCity>Testort</traderCity><traderNameMatch>1</traderNameMatch><traderStreetMatch>2</traderStreetMatch><traderCityMatch>3</traderCityMatch><requestIdentifier>TEST-ID</requestIdentifier>",
        "checkVatApprox",
      ),
    );
    expect(
      await pruefeUidViesMitAbgleich(
        UID,
        {
          eigeneUid: "de 123456789",
          name: "A & B < C > D",
          rechtsform: "AT-1",
          strasse: "Testweg",
        },
        { fetch },
      ),
    ).toMatchObject({
      status: "gueltig",
      name: "Test",
      rechtsform: "AT-1",
      anschrift: "Testweg",
      strasse: "Testweg",
      plz: "1234",
      ort: "Testort",
      abgleich: { name: "VALID", strasse: "INVALID", ort: "NOT_PROCESSED" },
      kennung: "TEST-ID",
    });
    expect(fetch.mock.calls[0]?.[1].body).toContain("<traderName>A &amp; B &lt; C &gt; D</traderName>");
    expect(fetch.mock.calls[0]?.[1].body).toContain("<requesterCountryCode>DE</requesterCountryCode><requesterVatNumber>123456789</requesterVatNumber>");
  });

  it("verwirft eine erweiterte Antwort ohne das WSDL-Pflichtfeld requestIdentifier", async () => {
    const fetch = transport(antwort("<valid>true</valid>", "checkVatApprox"));
    expect(await pruefeUidViesMitAbgleich(UID, {}, { fetch })).toMatchObject({ status: "nicht_pruefbar", grund: "antwort" });
  });
  it("akzeptiert eine leere Abfragekennung ohne eigene UID", async () => {
    const fetch = transport(antwort("<valid>true</valid><requestIdentifier/>", "checkVatApprox"));
    const ergebnis = await pruefeUidViesMitAbgleich(UID, {}, { fetch });
    expect(ergebnis.status).toBe("gueltig");
    expect(ergebnis).not.toHaveProperty("kennung");
    expect(fetch.mock.calls[0]?.[1].body).not.toContain("requester");
  });

  it.each(["GB123456789", "ATU12345678</vatNumber>"])("sendet ungültige UID-Eingaben nicht", async (uid) => {
    const fetch = transport(antwort());
    expect(await pruefeUidVies(uid, { fetch })).toMatchObject({ status: "ungueltig", grund: "lokales_format" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sendet keine Anfrage mit ungültiger eigener UID", async () => {
    const fetch = transport(antwort());
    expect(await pruefeUidViesMitAbgleich(UID, { eigeneUid: "GB123456789" }, { fetch })).toMatchObject({
      status: "nicht_pruefbar",
      grund: "abgleich_eingabe",
      erneutVersuchen: false,
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["SERVICE_UNAVAILABLE", "MS_UNAVAILABLE", "TIMEOUT", "GLOBAL_MAX_CONCURRENT_REQ", "MS_MAX_CONCURRENT_REQ"])(
    "klassifiziert %s als vorübergehenden SOAP-Fehler ohne Wiederholung",
    async (code) => {
      const fetch = transport(umschlag(`<s:Fault><faultcode>s:Server</faultcode><faultstring>${code}</faultstring></s:Fault>`), 500);
      expect(await pruefeUidVies(UID, { fetch })).toEqual({ status: "nicht_pruefbar", grund: code, erneutVersuchen: true });
      expect(fetch).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ["GLOBAL_MAX_CONCURRENT_REQ_TIME", true],
    ["MS_MAX_CONCURRENT_REQ_TIME", true],
    ["IP_BLOCKED", false],
    ["VAT_BLOCKED", false],
    ["INVALID_REQUESTER_INFO", false],
  ])("liefert den SOAP-Fehler %s mit Wiederholungshinweis %s", async (code, erneutVersuchen) => {
    const fetch = transport(umschlag(`<s:Fault><faultstring>${code}</faultstring></s:Fault>`), 500);
    expect(await pruefeUidVies(UID, { fetch })).toEqual({ status: "nicht_pruefbar", grund: "soap_fault", faultCode: code, erneutVersuchen });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.each(["INVALID_INPUT", "UNBEKANNT"])("leitet aus Fault %s keine Registergültigkeit ab", async (code) => {
    const fetch = transport(umschlag(`<s:Fault><faultcode>s:Server</faultcode><faultstring>${code}</faultstring></s:Fault>`), 500);
    expect(await pruefeUidVies(UID, { fetch })).toEqual({
      status: "nicht_pruefbar",
      grund: code === "INVALID_INPUT" ? code : "soap_fault",
      ...(code === "INVALID_INPUT" ? { faultCode: code } : {}),
      erneutVersuchen: false,
    });
  });

  it("liefert INVALID_INPUT auch beim Abgleich ohne Registerurteil", async () => {
    const fetch = transport(umschlag("<s:Fault><faultstring>INVALID_INPUT</faultstring></s:Fault>"), 500);
    expect(await pruefeUidViesMitAbgleich(UID, {}, { fetch })).toEqual({
      status: "nicht_pruefbar",
      grund: "INVALID_INPUT",
      faultCode: "INVALID_INPUT",
      erneutVersuchen: false,
    });
  });

  it("ignoriert eine unbekannte Rechtsform und deren Abgleich, erhält aber andere Felder", async () => {
    const xml = antwort(
      "<valid>true</valid><traderCompanyType>000</traderCompanyType><traderCompanyTypeMatch>2</traderCompanyTypeMatch><traderName>Test</traderName><traderNameMatch>1</traderNameMatch><requestIdentifier>ID</requestIdentifier>",
      "checkVatApprox",
    );
    const ergebnis = await pruefeUidViesMitAbgleich(UID, {}, { fetch: transport(xml) });
    expect(ergebnis).toEqual({
      status: "gueltig",
      uid: { uid: UID, land: "AT", nummer: "U12345678" },
      abfragedatum: "2026-12-20",
      name: "Test",
      abgleich: { name: "VALID" },
      kennung: "ID",
    });
  });

  it("lässt fehlende österreichische Abgleichfelder und die fehlende Rechtsform aus", async () => {
    const xml = antwort("<valid>true</valid><traderName>Test</traderName><requestIdentifier>ID</requestIdentifier>", "checkVatApprox");
    const ergebnis = await pruefeUidViesMitAbgleich(UID, { name: "Anderer Name", rechtsform: "AT-1" }, { fetch: transport(xml) });
    expect(ergebnis).toMatchObject({ status: "gueltig", name: "Test", kennung: "ID" });
    expect(ergebnis).not.toHaveProperty("rechtsform");
    expect(ergebnis).not.toHaveProperty("abgleich");
  });

  it("meldet einen Abbruch nach dem ersten gelesenen Chunk als vorübergehenden Transportfehler", async () => {
    const pull = vi.fn<(controller: ReadableStreamDefaultController<Uint8Array>) => void>();
    pull.mockImplementationOnce((controller) => controller.enqueue(new TextEncoder().encode("<partial>")));
    pull.mockImplementationOnce((controller) => controller.error(new Error("Antwortstrom unterbrochen")));
    const fetch = vi.fn(async () => new Response(new ReadableStream<Uint8Array>({ pull }, { highWaterMark: 0 })));
    expect(await pruefeUidVies(UID, { fetch })).toEqual({ status: "nicht_pruefbar", grund: "netzwerk", erneutVersuchen: true });
    expect(pull).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("meldet vollständig gelesenes fehlerhaftes XML als nicht wiederholbaren Antwortfehler", async () => {
    const fetch = transport("<partial>");
    expect(await pruefeUidVies(UID, { fetch })).toEqual({ status: "nicht_pruefbar", grund: "antwort", erneutVersuchen: false });
  });

  it("meldet ungültiges UTF-8 trotz TypeError als nicht wiederholbaren Antwortfehler", async () => {
    const fetch = vi.fn(async () => new Response(new Uint8Array([0xff])));
    expect(await pruefeUidVies(UID, { fetch })).toEqual({ status: "nicht_pruefbar", grund: "antwort", erneutVersuchen: false });
  });

  it.each([
    antwort(""),
    antwort("<valid>yes</valid>"),
    antwort("<valid>true</valid><valid>false</valid>"),
    antwort().replace("U12345678", "U00000000"),
    antwort().replace("2026-12-20", "2026-02-30"),
    antwort().replace(VIES, "urn:anderer-dienst"),
    antwort().replace("<valid>", '<valid xmlns="urn:andere-daten">'),
    `<!DOCTYPE x>${antwort()}`,
    antwort(`<valid>true</valid><name>${"x".repeat(65_536)}</name>`),
  ])("weist unerwartete Antworten zurück (%#)", async (xml) => {
    expect(await pruefeUidVies(UID, { fetch: transport(xml) })).toMatchObject({ status: "nicht_pruefbar", grund: "antwort" });
  });

  it("klassifiziert HTTP-Fehler auch bei einer syntaktisch gültigen Antwort", async () => {
    expect(await pruefeUidVies(UID, { fetch: transport(antwort("<valid>false</valid>"), 503) })).toEqual({
      status: "nicht_pruefbar",
      grund: "http",
      httpStatus: 503,
      erneutVersuchen: true,
    });
  });

  it("gibt Transportdetails mit möglichen Geschäftsdaten nicht weiter", async () => {
    const fetch = vi.fn(async () => {
      throw new Error("vertrauliche Testdaten");
    });
    expect(await pruefeUidVies(UID, { fetch })).toEqual({ status: "nicht_pruefbar", grund: "netzwerk", erneutVersuchen: true });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("gibt einen Programmierfehler des eingesetzten Transports weiter", async () => {
    const fehler = new TypeError("Programmierfehler");
    const fetch = vi.fn(() => {
      throw fehler;
    });
    await expect(pruefeUidVies(UID, { fetch })).rejects.toBe(fehler);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("beendet einen hängenden Request nach Ablauf", async () => {
    const fetch = vi.fn(() => new Promise<Response>(() => {}));
    expect(await pruefeUidVies(UID, { fetch, timeoutMs: 20 })).toEqual({ status: "nicht_pruefbar", grund: "timeout", erneutVersuchen: true });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("bricht auch beim Lesen der Antwort ab", async () => {
    const controller = new AbortController();
    const fetch = vi.fn(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            pull() {
              controller.abort();
            },
          }),
        ),
    );
    expect(await pruefeUidVies(UID, { fetch, signal: controller.signal })).toEqual({ status: "nicht_pruefbar", grund: "abgebrochen", erneutVersuchen: false });
  });

  it("sendet bei einem bereits abgebrochenen Signal nichts", async () => {
    const fetch = transport(antwort());
    expect(await pruefeUidVies(UID, { fetch, signal: AbortSignal.abort() })).toMatchObject({ grund: "abgebrochen" });
    expect(fetch).not.toHaveBeenCalled();
  });
});
