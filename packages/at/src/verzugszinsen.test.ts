import { addDays } from "@haben/core";
import { describe, expect, it } from "vitest";
import { BASISZINSSAETZE_AT, type VerzugszinsenEingabeAT, verzugspauschaleAT, verzugszinsenAT } from "./index.ts";

const UNTERNEHMEN = { geschaeft: "unternehmerisch", verantwortlich: true } as const;
const NICHT_VERANTWORTLICH = { geschaeft: "unternehmerisch", verantwortlich: false } as const;
const VERBRAUCHER = { geschaeft: "verbraucher", verantwortlich: true } as const;

const eingabe = (anders: Partial<VerzugszinsenEingabeAT> = {}): VerzugszinsenEingabeAT => ({
  offen: 100_000,
  faelligkeit: "2026-11-30",
  stichtag: "2026-12-10",
  ...UNTERNEHMEN,
  ...anders,
});
const zinsen = (anders: Partial<VerzugszinsenEingabeAT>) => {
  const ergebnis = verzugszinsenAT(eingabe(anders));
  return ergebnis.status === "berechnet" ? ergebnis.zinsen : ergebnis;
};

describe("Verzugszinsen und Pauschale (haben-at#108)", () => {
  it.each([
    ["Halbjahreswechsel", 200_000, "2025-05-30", "2025-07-31", UNTERNEHMEN, 3_815, 4_000],
    ["einmal am Ende gerundet, je Halbjahr wären es 1,25 €", 100_000, "2025-06-27", "2025-07-01", UNTERNEHMEN, 126, 4_000],
    ["negativer Basiszinssatz", 50_000, "2022-05-31", "2022-06-30", UNTERNEHMEN, 353, 4_000],
    ["Gemeinde", 100_000, "2026-11-30", "2026-12-10", UNTERNEHMEN, 294, 4_000],
    ["nicht verantwortlich", 100_000, "2026-11-30", "2026-12-10", NICHT_VERANTWORTLICH, 110, 4_000],
    ["Schaltjahr mit 366 Zinstagen", 100_000, "2023-12-31", "2024-12-31", VERBRAUCHER, 4_011, 0],
    ["Verbraucher über den Jahreswechsel", 100_000, "2026-11-30", "2027-01-15", VERBRAUCHER, 504, 0],
    ["am Tag der Fälligkeit, Unternehmen", 100_000, "2026-11-30", "2026-11-30", UNTERNEHMEN, 0, 0],
    ["am Tag der Fälligkeit, Verbraucher", 100_000, "2026-11-30", "2026-11-30", VERBRAUCHER, 0, 0],
    ["vor der Fälligkeit", 100_000, "2026-11-30", "2026-11-01", UNTERNEHMEN, 0, 0],
  ] as const)("%s", (_, offen, faelligkeit, stichtag, kunde, erwarteteZinsen, pauschale) => {
    expect(zinsen({ offen, faelligkeit, stichtag, ...kunde })).toBe(erwarteteZinsen);
    expect(verzugspauschaleAT({ faelligkeit, stichtag, geschaeft: kunde.geschaeft })).toBe(pauschale);
  });

  it("nennt je Halbjahr Zeitraum, Tage und Satz", () => {
    expect(verzugszinsenAT(eingabe({ faelligkeit: "2024-12-30", stichtag: "2025-07-01" }))).toMatchObject({
      abschnitte: [
        { von: "2024-12-31", bis: "2024-12-31", tage: 1, satz: 1_308 },
        { von: "2025-01-01", bis: "2025-06-30", tage: 181, satz: 1_173 },
        { von: "2025-07-01", bis: "2025-07-01", tage: 1, satz: 1_073 },
      ],
    });
  });

  it("rundet einen halben Cent auf und rechnet große Beträge genau", () => {
    expect(zinsen({ offen: 1_825_000, stichtag: "2026-12-01" })).toBe(537); // 5,365 €
    // 10 Mrd. € für 184 Tage: 10^12 × 1073 × 184 / 3.650.000 = 54.090.958.904,1 Cent
    expect(zinsen({ offen: 1_000_000_000_000, faelligkeit: "2026-06-30", stichtag: "2026-12-31" })).toBe(54_090_958_904);
  });
});

describe("Basiszinssatz", () => {
  const halbjahre = Object.keys(BASISZINSSAETZE_AT);
  const letztes = halbjahre.at(-1)!;
  const folgendes = letztes.endsWith("07-01") ? `${Number(letztes.slice(0, 4)) + 1}-01-01` : `${letztes.slice(0, 4)}-07-01`;

  it("meldet ein Halbjahr ohne Satz, statt den letzten weiterzuführen", () => {
    const verzug = { faelligkeit: letztes, stichtag: folgendes };
    expect(verzugszinsenAT(eingabe({ ...verzug, stichtag: addDays(folgendes, -1) })).status).toBe("berechnet");
    expect(verzugszinsenAT(eingabe(verzug))).toEqual({ status: "basiszinssatz-fehlt", halbjahr: folgendes });
    expect(verzugszinsenAT(eingabe({ faelligkeit: "2012-12-30", stichtag: "2013-01-31" }))).toEqual({
      status: "basiszinssatz-fehlt",
      halbjahr: "2012-07-01",
    });
    // Feste 4 % und die Pauschale brauchen keinen Basiszinssatz
    expect(verzugszinsenAT(eingabe({ ...verzug, ...NICHT_VERANTWORTLICH })).status).toBe("berechnet");
    expect(verzugspauschaleAT({ ...verzug, geschaeft: "unternehmerisch" })).toBe(4_000);
  });

  it("stimmt an jedem 1. Jänner und 1. Juli mit der Zeitreihe der OeNB überein, ohne Lücke", () => {
    // Gültig ab, Basiszinssatz: https://www.oenb.at/isawebstat/stabfrage/createReport?lang=DE&report=2.1, abgerufen am 26.12.2026
    const reihe: [string, number][] = [
      ["2011-12-14", 38],
      ["2013-05-08", -12],
      ["2016-03-16", -62],
      ["2022-07-27", -12],
      ["2022-09-14", 63],
      ["2022-11-02", 138],
      ["2022-12-21", 188],
      ["2023-02-08", 238],
      ["2023-03-22", 288],
      ["2023-06-21", 338],
      ["2023-09-20", 388],
      ["2024-09-18", 303],
      ["2024-12-18", 253],
      ["2025-03-12", 203],
      ["2025-06-11", 153],
      ["2026-09-16", 203],
    ];
    const jahre = Array.from({ length: Number(letztes.slice(0, 4)) - 2012 }, (_, i) => 2013 + i);
    const tage = jahre.flatMap((jahr) => [`${jahr}-01-01`, `${jahr}-07-01`]).filter((tag) => tag <= letztes);
    expect(Object.entries(BASISZINSSAETZE_AT)).toEqual(tage.map((tag) => [tag, reihe.findLast(([ab]) => ab <= tag)![1]]));
  });
});

describe("Ungültige Eingaben", () => {
  it.each([
    ["offen", -1],
    ["offen", 1.5],
    ["faelligkeit", "2026-02-30"],
    ["stichtag", "10.12.2026"],
    ["geschaeft", "ugb"],
    ["verantwortlich", undefined],
  ] as const)("nennt das Feld %s", (feld, wert) => {
    expect(verzugszinsenAT({ ...eingabe(), [feld]: wert } as VerzugszinsenEingabeAT)).toEqual({ status: "ungueltige-eingabe", feld });
  });

  it("ergibt keine Pauschale", () => {
    const gueltig = { faelligkeit: "2026-11-30", stichtag: "2026-12-10", geschaeft: "unternehmerisch" } as const;
    expect(verzugspauschaleAT({ ...gueltig, faelligkeit: "2026-11-31" })).toBeNull();
    expect(verzugspauschaleAT({ ...gueltig, stichtag: "" })).toBeNull();
    expect(verzugspauschaleAT({ ...gueltig, geschaeft: "ugb" as "verbraucher" })).toBeNull();
  });

  it("ergibt 0 bei offenem Betrag 0, auch ohne hinterlegten Basiszinssatz", () => {
    expect(verzugszinsenAT(eingabe({ offen: 0 }))).toEqual({ status: "berechnet", zinsen: 0, abschnitte: [] });
    expect(verzugszinsenAT(eingabe({ stichtag: eingabe().faelligkeit }))).toEqual({ status: "berechnet", zinsen: 0, abschnitte: [] });
    expect(zinsen({ offen: 0, faelligkeit: "2012-01-31", stichtag: "2012-03-31" })).toBe(0);
  });

  it("liefert im ABGB-Zweig den vollständigen Einzelabschnitt ab dem Tag nach Fälligkeit", () => {
    expect(verzugszinsenAT(eingabe({ geschaeft: "verbraucher", faelligkeit: "2026-11-30", stichtag: "2026-12-10", offen: 100_000 }))).toEqual({
      status: "berechnet",
      zinsen: 110,
      abschnitte: [{ von: "2026-12-01", bis: "2026-12-10", tage: 10, satz: 400 }],
    });
  });

  it("meldet auch bei Jahren unter 1000 das zweite Halbjahr korrekt", () => {
    expect(verzugszinsenAT(eingabe({ faelligkeit: "0002-07-01", stichtag: "0002-07-15" }))).toEqual({
      status: "basiszinssatz-fehlt",
      halbjahr: "0002-07-01",
    });
  });
});
