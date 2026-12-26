import { describe, expect, it } from "vitest";
import {
  type BasispauschalierungWechselgrundAT,
  type GewinnermittlungJahrAT,
  pruefeBasispauschalierungSperrfristAT,
  pruefeWechselVonBasispauschalierungAT,
} from "./index.ts";

const EAR = "einnahmen-ausgaben-rechnung";

/** Dieselbe Gewinnermittlung von einem Jahr bis zu einem anderen, der Wechselgrund steht am ersten Jahr. */
const zeitraum = (von: number, bis: number, art: GewinnermittlungJahrAT["art"], wechselgrund?: BasispauschalierungWechselgrundAT): GewinnermittlungJahrAT[] =>
  Array.from({ length: bis - von + 1 }, (_, i) => ({ jahr: von + i, art, ...(i === 0 && wechselgrund !== undefined ? { wechselgrund } : {}) }));

const pruefe = (jahr: number, ...vorgeschichte: GewinnermittlungJahrAT[][]) =>
  pruefeBasispauschalierungSperrfristAT({ jahr, vorgeschichte: vorgeschichte.flat() });

const KEINE = { status: "keine-sperrfrist" };

describe("Dauer der Sperrfrist (§ 17 Abs. 3 EStG 1988)", () => {
  it.each([
    ["ab dem Vorjahr", 2027, 2026, 2031],
    ["im fünften Jahr", 2027, 2023, 2028],
    ["im fünften Jahr", 2026, 2022, 2027],
    ["im fünften Jahr", 2024, 2020, 2025],
  ])("sperrt %s: %i nach freiwilligem Wechsel %i, Rückkehr frühestens %i", (_fall, jahr, wechseljahr, fruehesteRueckkehr) => {
    expect(pruefe(jahr, zeitraum(wechseljahr - 5, wechseljahr - 1, "basispauschalierung"), zeitraum(wechseljahr, jahr - 1, EAR, "freiwillig"))).toEqual({
      status: "gesperrt",
      wechseljahr,
      fruehesteRueckkehr,
    });
  });

  it("endet nach fünf Wirtschaftsjahren, das Wechseljahr zählt mit", () => {
    expect(pruefe(2027, zeitraum(2017, 2021, "basispauschalierung"), zeitraum(2022, 2026, EAR, "freiwillig"))).toEqual(KEINE);
  });

  it("gilt auch beim Wechsel zur Buchführung", () => {
    expect(pruefe(2027, zeitraum(2022, 2025, "basispauschalierung"), zeitraum(2026, 2026, "buchfuehrung", "freiwillig"))).toEqual({
      status: "gesperrt",
      wechseljahr: 2026,
      fruehesteRueckkehr: 2031,
    });
  });

  it("richtet sich nach dem letzten von mehreren Wechseln, unabhängig von der Reihenfolge der Eingabe", () => {
    const vorgeschichte = [
      zeitraum(2022, 2022, "basispauschalierung"),
      zeitraum(2023, 2023, EAR, "freiwillig"),
      zeitraum(2024, 2025, "basispauschalierung"),
      zeitraum(2026, 2026, EAR, "freiwillig"),
    ];
    const gesperrt = { status: "gesperrt", wechseljahr: 2026, fruehesteRueckkehr: 2031 };
    expect(pruefe(2027, ...vorgeschichte)).toEqual(gesperrt);
    expect(pruefe(2027, ...vorgeschichte.toReversed())).toEqual(gesperrt);
  });

  it("endet nicht durch eine Pauschalierung trotz Sperrfrist und einen späteren erzwungenen Wechsel", () => {
    expect(
      pruefe(
        2027,
        zeitraum(2022, 2022, "basispauschalierung"),
        zeitraum(2023, 2023, EAR, "freiwillig"),
        zeitraum(2024, 2025, "basispauschalierung"),
        zeitraum(2026, 2026, EAR, "umsatzgrenze"),
      ),
    ).toEqual({ status: "gesperrt", wechseljahr: 2023, fruehesteRueckkehr: 2028 });
  });
});

describe("Durch die Umsatzgrenze erzwungener Wechsel (EStR 2000 Rz 4134)", () => {
  it.each([EAR, "buchfuehrung"] as const)("löst keine Sperrfrist aus: %s", (art) => {
    expect(pruefe(2027, zeitraum(2022, 2025, "basispauschalierung"), zeitraum(2026, 2026, art, "umsatzgrenze"))).toEqual(KEINE);
  });

  it("auch dann nicht, wenn danach freiwillig nicht pauschaliert wurde (VwGH 21.9.2006, 2006/15/0041)", () => {
    const danach = [{ jahr: 2026, art: EAR, wechselgrund: "freiwillig" } as const];
    expect(pruefe(2027, zeitraum(2022, 2024, "basispauschalierung"), zeitraum(2025, 2025, EAR, "umsatzgrenze"), danach)).toEqual(KEINE);
  });
});

describe("Rücktritt von der Pauschalierung (EStR 2000 Rz 4133, VwGH 21.9.2006, 2006/15/0041)", () => {
  it("löst keine Sperrfrist aus, wenn endgültig nie pauschaliert wurde", () => {
    expect(pruefe(2026, zeitraum(2021, 2023, "noch-kein-betrieb"), zeitraum(2024, 2025, EAR))).toEqual(KEINE);
  });

  it("ist ein Wechsel, wenn das Vorjahr pauschaliert besteuert bleibt", () => {
    expect(
      pruefe(2027, zeitraum(2022, 2024, "noch-kein-betrieb"), zeitraum(2025, 2025, "basispauschalierung"), zeitraum(2026, 2026, EAR, "freiwillig")),
    ).toEqual({ status: "gesperrt", wechseljahr: 2026, fruehesteRueckkehr: 2031 });
  });
});

describe("Kein Wechsel weg von der Basispauschalierung", () => {
  it.each([
    ["durchgehend pauschaliert", zeitraum(2022, 2026, "basispauschalierung")],
    ["nie pauschaliert", zeitraum(2022, 2026, EAR)],
    ["Gründung im geprüften Jahr", zeitraum(2022, 2026, "noch-kein-betrieb")],
    ["Wechsel zur Basispauschalierung", [...zeitraum(2022, 2024, EAR), ...zeitraum(2025, 2026, "basispauschalierung")]],
    ["freiwilliger Wechsel von der Buchführung", [...zeitraum(2022, 2024, "buchfuehrung"), ...zeitraum(2025, 2026, EAR, "freiwillig")]],
    [
      "Kleinunternehmerpauschalierung ohne Basispauschalierung davor",
      [...zeitraum(2022, 2024, EAR), ...zeitraum(2025, 2026, "kleinunternehmerpauschalierung")],
    ],
  ])("%s", (_fall, vorgeschichte) => {
    expect(pruefe(2027, vorgeschichte)).toEqual(KEINE);
  });

  it("lässt Jahre außerhalb der fünf Jahre davor weg", () => {
    const ausserhalb = [zeitraum(2020, 2020, "basispauschalierung"), zeitraum(2021, 2021, "unbekannt"), zeitraum(2027, 2028, "unbekannt")];
    expect(pruefe(2027, ...ausserhalb, zeitraum(2022, 2026, EAR))).toEqual(KEINE);
  });
});

describe("Klärungsbedarf", () => {
  it.each([2022, 2024, 2026])("gibt nicht frei, wenn %i unbekannt ist oder fehlt", (jahr) => {
    const ohne = zeitraum(2022, 2026, EAR).filter((eintrag) => eintrag.jahr !== jahr);
    const offen = { status: "klaerungsbedarf", offen: [{ jahr, grund: "vorgeschichte" }] };
    expect(pruefe(2027, ohne)).toEqual(offen);
    expect(pruefe(2027, ohne, zeitraum(jahr, jahr, "unbekannt"))).toEqual(offen);
  });

  it("nimmt ein unbekanntes Jahr vor „noch kein Betrieb“ an, gibt aber nicht frei", () => {
    expect(pruefe(2027, zeitraum(2022, 2022, "unbekannt"), zeitraum(2023, 2026, "noch-kein-betrieb"))).toEqual({
      status: "klaerungsbedarf",
      offen: [{ jahr: 2022, grund: "vorgeschichte" }],
    });
  });

  it("nennt ohne Vorgeschichte alle fünf Jahre", () => {
    expect(pruefe(2027)).toEqual({
      status: "klaerungsbedarf",
      offen: [2022, 2023, 2024, 2025, 2026].map((jahr) => ({ jahr, grund: "vorgeschichte" })),
    });
  });

  it.each(["unbekannt", undefined] as const)("nimmt bei Wechselgrund %s keinen Grund an", (wechselgrund) => {
    expect(pruefe(2027, zeitraum(2022, 2025, "basispauschalierung"), zeitraum(2026, 2026, EAR, wechselgrund))).toEqual({
      status: "klaerungsbedarf",
      offen: [{ jahr: 2026, grund: "wechselgrund" }],
    });
  });

  it.each([undefined, "freiwillig", "umsatzgrenze"] as const)("entscheidet den Wechsel zur Kleinunternehmerpauschalierung nicht, Wechselgrund %s", (grund) => {
    expect(pruefe(2027, zeitraum(2022, 2024, "basispauschalierung"), zeitraum(2025, 2026, "kleinunternehmerpauschalierung", grund))).toEqual({
      status: "klaerungsbedarf",
      offen: [{ jahr: 2025, grund: "kleinunternehmerpauschalierung" }],
    });
  });

  it("nennt verschiedene Gründe nebeneinander", () => {
    expect(pruefe(2027, zeitraum(2023, 2024, "basispauschalierung"), zeitraum(2025, 2025, EAR), zeitraum(2026, 2026, "unbekannt"))).toEqual({
      status: "klaerungsbedarf",
      offen: [
        { jahr: 2022, grund: "vorgeschichte" },
        { jahr: 2025, grund: "wechselgrund" },
        { jahr: 2026, grund: "vorgeschichte" },
      ],
    });
  });

  it("meldet eine feststehende Sperrfrist auch, wenn ein späteres Jahr offen ist", () => {
    expect(pruefe(2027, zeitraum(2022, 2023, "basispauschalierung"), zeitraum(2024, 2024, EAR, "freiwillig"), zeitraum(2025, 2026, "unbekannt"))).toEqual({
      status: "gesperrt",
      wechseljahr: 2024,
      fruehesteRueckkehr: 2029,
    });
  });

  it("meldet eine feststehende Sperrfrist auch, wenn anderes offen ist", () => {
    expect(pruefe(2027, zeitraum(2023, 2025, "basispauschalierung"), zeitraum(2026, 2026, EAR, "freiwillig"))).toEqual({
      status: "gesperrt",
      wechseljahr: 2026,
      fruehesteRueckkehr: 2031,
    });
  });
});

describe("Folge eines Wechsels von der Basispauschalierung", () => {
  it("rechnet wie das Beispiel des BMF im USP: Wechsel 2025, Rückkehr 2030", () => {
    const gesperrt = { status: "gesperrt", wechseljahr: 2025, fruehesteRueckkehr: 2030 };
    expect(pruefeWechselVonBasispauschalierungAT({ wechseljahr: 2025, wechselgrund: "freiwillig" })).toEqual(gesperrt);
    expect(
      pruefe(2027, zeitraum(2022, 2022, "noch-kein-betrieb"), zeitraum(2023, 2024, "basispauschalierung"), zeitraum(2025, 2026, EAR, "freiwillig")),
    ).toEqual(gesperrt);
  });

  it("nennt nach freiwilligem Wechsel 2027 als früheste Rückkehr 2032", () => {
    expect(pruefeWechselVonBasispauschalierungAT({ wechseljahr: 2027, wechselgrund: "freiwillig" })).toEqual({
      status: "gesperrt",
      wechseljahr: 2027,
      fruehesteRueckkehr: 2032,
    });
  });

  it("löst bei überschrittener Umsatzgrenze keine Sperrfrist aus (EStR 2000 Rz 4134)", () => {
    expect(pruefeWechselVonBasispauschalierungAT({ wechseljahr: 2027, wechselgrund: "umsatzgrenze" })).toEqual(KEINE);
  });

  it("verlangt bei unbekanntem Grund eine Klärung", () => {
    expect(pruefeWechselVonBasispauschalierungAT({ wechseljahr: 2027, wechselgrund: "unbekannt" })).toEqual({
      status: "klaerungsbedarf",
      offen: [{ jahr: 2027, grund: "wechselgrund" }],
    });
  });
});

describe("Keine Prüfung", () => {
  it.each([2023, 2028])("unterstützt %i nicht", (jahr) => {
    expect(pruefe(jahr, zeitraum(jahr - 5, jahr - 1, EAR))).toEqual({ status: "rechtsstand-nicht-unterstuetzt" });
    expect(pruefeWechselVonBasispauschalierungAT({ wechseljahr: jahr, wechselgrund: "freiwillig" })).toEqual({ status: "rechtsstand-nicht-unterstuetzt" });
  });

  it.each([2026.5, Number.NaN, "2027" as unknown as number])("weist das Jahr %s zurück", (jahr) => {
    expect(pruefe(jahr)).toEqual({ status: "ungueltige-eingabe", feld: "jahr" });
    expect(pruefe(2027, [{ jahr, art: EAR }])).toEqual({ status: "ungueltige-eingabe", feld: "vorgeschichte.jahr" });
    expect(pruefeWechselVonBasispauschalierungAT({ wechseljahr: jahr, wechselgrund: "freiwillig" })).toEqual({
      status: "ungueltige-eingabe",
      feld: "wechseljahr",
    });
  });

  it("weist ein doppeltes Jahr zurück", () => {
    expect(pruefe(2027, zeitraum(2022, 2026, EAR), zeitraum(2026, 2026, "basispauschalierung"))).toEqual({
      status: "ungueltige-eingabe",
      feld: "vorgeschichte.jahr",
    });
  });

  it("weist unbekannte Werte zurück", () => {
    expect(pruefe(2027, zeitraum(2022, 2026, "pauschal" as "unbekannt"))).toEqual({ status: "ungueltige-eingabe", feld: "vorgeschichte.art" });
    expect(pruefe(2027, zeitraum(2022, 2026, EAR, "zwang" as "unbekannt"))).toEqual({ status: "ungueltige-eingabe", feld: "vorgeschichte.wechselgrund" });
    expect(pruefeWechselVonBasispauschalierungAT({ wechseljahr: 2027, wechselgrund: "zwang" as "unbekannt" })).toEqual({
      status: "ungueltige-eingabe",
      feld: "wechselgrund",
    });
    expect(pruefeBasispauschalierungSperrfristAT({ jahr: 2027, vorgeschichte: null as unknown as [] })).toEqual({
      status: "ungueltige-eingabe",
      feld: "vorgeschichte",
    });
    expect(pruefe(2027, [null as unknown as GewinnermittlungJahrAT])).toEqual({ status: "ungueltige-eingabe", feld: "vorgeschichte" });
    expect(pruefe(2027, ["2026" as unknown as GewinnermittlungJahrAT])).toEqual({ status: "ungueltige-eingabe", feld: "vorgeschichte" });
    expect(pruefeBasispauschalierungSperrfristAT({ jahr: 2027, vorgeschichte: {} as unknown as [] })).toEqual({
      status: "ungueltige-eingabe",
      feld: "vorgeschichte",
    });
    expect(pruefe(2027, zeitraum(2022, 2025, "basispauschalierung"), zeitraum(2026, 2026, EAR, null as unknown as "unbekannt"))).toEqual({
      status: "ungueltige-eingabe",
      feld: "vorgeschichte.wechselgrund",
    });
  });

  it("weist „noch kein Betrieb“ nach einem Jahr mit Betrieb zurück", () => {
    const unterbrochen = { status: "ungueltige-eingabe", feld: "vorgeschichte.art" };
    expect(pruefe(2027, zeitraum(2022, 2024, EAR), zeitraum(2025, 2025, "noch-kein-betrieb"), zeitraum(2026, 2026, EAR))).toEqual(unterbrochen);
    expect(pruefe(2027, zeitraum(2021, 2021, "basispauschalierung"), zeitraum(2022, 2026, "noch-kein-betrieb"))).toEqual(unterbrochen);
    expect(pruefe(2027, zeitraum(2021, 2021, "buchfuehrung"), zeitraum(2022, 2026, "noch-kein-betrieb"))).toEqual(unterbrochen);
    expect(pruefe(2027, zeitraum(2021, 2021, "kleinunternehmerpauschalierung"), zeitraum(2022, 2026, "noch-kein-betrieb"))).toEqual(unterbrochen);
    // 2021 fehlt, der Betrieb davor ist trotzdem bekannt.
    expect(pruefe(2027, zeitraum(2020, 2020, "basispauschalierung"), zeitraum(2022, 2026, "noch-kein-betrieb"))).toEqual(unterbrochen);
    // Genau ein Jahr mit Betrieb, direkt danach genau ein Jahr ohne.
    expect(
      pruefe(2027, zeitraum(2022, 2024, "noch-kein-betrieb"), zeitraum(2025, 2025, "basispauschalierung"), zeitraum(2026, 2026, "noch-kein-betrieb")),
    ).toEqual(unterbrochen);
  });
});
