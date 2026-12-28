import { describe, expect, it, vi } from "vitest";
import { finanzOnline } from "./client.ts";
import type { FonErgebnis } from "./ergebnis.ts";
import { type FakeSzenario, fakeFinanzOnline, fakeFinanzOnlineServer } from "./fake-client.ts";
import { JETZT, zugang } from "./test-fon.ts";

const UVA = "<ERKLAERUNGS_UEBERMITTLUNG/>";
const fon = (szenario: FakeSzenario = {}) => fakeFinanzOnline({ jetzt: () => JETZT, ...szenario });
const aktionen = (client: ReturnType<typeof fon>) => client.aufrufe.map((a) => a.aktion);

describe("mitSession (haben-at#17)", () => {
  it("meldet an, arbeitet mit der Session und meldet ab", async () => {
    const client = fon();
    const ergebnis = await client.mitSession(zugang(), (s) => s.upload("U30", "T", UVA));
    expect(ergebnis).toMatchObject({ art: "ok" });
    expect(aktionen(client)).toEqual(["login", "upload", "logout"]);
    expect(client.aufrufe[2]?.body).toContain("<fon:id>FAKE000000000001</fon:id>");
  });

  it.each([
    ["Fehler im XML (rc -4)", { rc: -4, msg: "Parser" }, { art: "fachlich", rc: -4, msg: "Parser" }],
    ["fehlende Berechtigung (rc -5)", { rc: -5, msg: "Art" }, { art: "fachlich", rc: -5, msg: "Art" }],
    ["Wartung (rc -2)", { rc: -2, msg: "Wartung" }, { art: "wartung", msg: "Wartung" }],
    ["SOAP-Fault", { fault: "kaputt" }, { art: "technisch" }],
  ] as const)("meldet auch nach %s beim Upload ab", async (_fall, antwort, erwartet) => {
    const client = fon({ antworten: { upload: antwort } });
    expect(await client.mitSession(zugang(), (s) => s.upload("U30", "T", UVA))).toMatchObject(erwartet);
    expect(aktionen(client)).toEqual(["login", "upload", "logout"]);
  });

  it("meldet nach einer Ausnahme ab und gibt sie weiter", async () => {
    const client = fon();
    await expect(
      client.mitSession(zugang(), async (s) => {
        await s.upload("U30", "T", UVA);
        throw new Error("Absturz in der App");
      }),
    ).rejects.toThrow("Absturz in der App");
    expect(aktionen(client)).toEqual(["login", "upload", "logout"]);
  });

  it("nach rc -4 beim Login kein zweiter Versuch, keine Arbeit und kein Logout", async () => {
    const client = fon({ antworten: { login: { rc: -4, msg: "Zugangsdaten ungültig" } } });
    const arbeit = vi.fn(async (): Promise<FonErgebnis<string>> => ({ art: "ok", daten: "x" }));
    expect(await client.mitSession(zugang(), arbeit)).toEqual({ art: "zugang", msg: "Zugangsdaten ungültig" });
    expect(arbeit).not.toHaveBeenCalled();
    expect(aktionen(client)).toEqual(["login"]);
  });

  it.each([
    ["Wartung", { rc: -2 }, "wartung"],
    ["Session-Fehler", { rc: -1 }, "fachlich"],
    ["technischem Fehler (rc -3)", { rc: -3 }, "technisch"],
    ["SOAP-Fault", { fault: "x" }, "technisch"],
    ["Netzwerkfehler", { abbruch: true }, "technisch"],
  ] as const)("nach %s beim Login keine Arbeit und kein Logout", async (_fall, antwort, art) => {
    const client = fon({ antworten: { login: antwort } });
    const arbeit = vi.fn(async (): Promise<FonErgebnis<string>> => ({ art: "ok", daten: "x" }));
    expect(await client.mitSession(zugang(), arbeit)).toMatchObject({ art });
    expect(arbeit).not.toHaveBeenCalled();
    expect(aktionen(client)).toEqual(["login"]);
  });

  it("abgelaufene Session beim Upload: Fehler zurück, kein neuer Login", async () => {
    const client = fon({ antworten: { upload: { rc: -1, msg: "Die Session ID ist ungültig oder abgelaufen." } } });
    expect(await client.mitSession(zugang(), (s) => s.upload("U30", "P", UVA))).toMatchObject({ art: "fachlich", rc: -1 });
    expect(aktionen(client)).toEqual(["login", "upload", "logout"]);
  });

  it("ein Fehler beim Logout ändert das Ergebnis der Arbeit nicht, wird aber getrennt gemeldet", async () => {
    const client = fon({ antworten: { logout: { abbruch: true } } });
    expect(await client.mitSession(zugang(), (s) => s.upload("U30", "T", UVA))).toMatchObject({
      art: "ok",
      abmeldung: { art: "technisch", text: "FinanzOnline ist nicht erreichbar." },
    });
    expect(await fon().mitSession(zugang(), (s) => s.upload("U30", "T", UVA))).not.toHaveProperty("abmeldung");
    expect(aktionen(client)).toEqual(["login", "upload", "logout"]);
  });

  it("schickt die Requests an die Endpunkte der WSDL", async () => {
    const server = fakeFinanzOnlineServer({ jetzt: () => JETZT });
    const urls: string[] = [];
    const client = finanzOnline({
      jetzt: () => JETZT,
      fetch: (url, init) => {
        urls.push(String(url));
        return server.fetch(url, init);
      },
    });
    await client.mitSession(zugang(), async (s) => {
      await s.upload("U30", "T", UVA);
      return s.databox({ erltyp: "P" });
    });
    expect(urls).toEqual([
      "https://finanzonline.bmf.gv.at:443/fonws/ws/session",
      "https://finanzonline.bmf.gv.at/fon/ws/fileupload",
      "https://finanzonline.bmf.gv.at/fon/ws/databox",
      "https://finanzonline.bmf.gv.at:443/fonws/ws/session",
    ]);
  });

  it("meldet mit den Zugangsdaten des Logins ab, auch wenn der Zugang danach verändert wird", async () => {
    const client = fon();
    const z = zugang();
    await client.mitSession(z, async () => {
      try {
        Object.assign(z, { tid: "ANDERE000001", benid: "ANDERE01" });
      } catch {
        // ein eingefrorener Zugang wirft hier; beides ist recht
      }
      return { art: "ok", daten: null };
    });
    expect(client.aufrufe[1]?.body).toContain("<fon:tid>T00000000001</fon:tid><fon:benid>WEBSERV01</fon:benid>");
  });

  it("folgt keiner Umleitung: der Request mit der PIN geht nur an die Adresse aus der WSDL", async () => {
    const server = fakeFinanzOnlineServer({ jetzt: () => JETZT });
    const umleitungen: (RequestRedirect | undefined)[] = [];
    const client = finanzOnline({
      jetzt: () => JETZT,
      fetch: (url, init) => {
        umleitungen.push(init?.redirect);
        return server.fetch(url, init);
      },
    });
    await client.mitSession(zugang(), (s) => s.databox());
    expect(umleitungen).toEqual(["error", "error", "error"]);
  });
});
