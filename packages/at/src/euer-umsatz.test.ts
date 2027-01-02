import { type EuerLineKey, euerErgebnis, istEuerEinnahme } from "@haben/core";
import { describe, expect, it } from "vitest";
import { UMSATZ_JE_EINNAHMEZEILE_AT } from "./euer-umsatz.ts";
import { EUER_ZUORDNUNG_AT } from "./euer-zuordnung.ts";
import { pruefeBasispauschalierungUmsatzgrenzeAT, umsatzAusEuerAT, vergleicheBasispauschalierungAT, vergleichsangabenAusEuerAT } from "./index.ts";

type Zeilen = Partial<Record<EuerLineKey, number>>;

const euer = (zeilen: Zeilen, jahr = 2026) =>
  euerErgebnis(
    jahr,
    new Map(Object.entries(zeilen) as [EuerLineKey, number][]),
    { einnahmen: [], ausgaben: [] },
    { bewirtungNichtAbziehbar: 0, geschenkeNichtAbziehbar: 0, gewerbesteuerNichtAbziehbar: 0 },
  );
const umsatz = (zeilen: Zeilen, keinUmsatz?: Zeilen) => umsatzAusEuerAT({ euer: euer(zeilen), keinUmsatz });
const hinweisZu = (zeile: EuerLineKey) => ({ zeile, hinweis: expect.stringMatching(/./) });

const OFFENE_ZEILEN: EuerLineKey[] = ["einnahmenSteuerfrei", "einnahmenKleinunternehmer", "anlagenabgang", "sachentnahmen", "privateKfz", "kursgewinne"];

describe("Umsatz nach § 125 BAO aus der EÜR (EStR 2000 Rz 4102 und 4109)", () => {
  it("kennt jede Einnahmezeile von Haben", () => {
    const einnahmen = (Object.keys(EUER_ZUORDNUNG_AT) as EuerLineKey[]).filter((zeile) => istEuerEinnahme(zeile) || zeile === "erstatteteUst");
    expect(Object.keys(UMSATZ_JE_EINNAHMEZEILE_AT).sort()).toEqual(einnahmen.sort());
  });

  it("zählt steuerpflichtige Einnahmen und nennt, was darin kein Umsatz sein kann", () => {
    expect(umsatz({ einnahmenSteuerpflichtig: 6_000_000 })).toEqual({
      status: "ermittelt",
      umsatz: 6_000_000,
      hinweise: [hinweisZu("einnahmenSteuerpflichtig")],
    });
  });

  it("zieht ab, was in den steuerpflichtigen Einnahmen kein Umsatz ist, etwa den Verkauf des Betriebs (§ 125 Abs. 2 Z 2 BAO)", () => {
    expect(umsatz({ einnahmenSteuerpflichtig: 6_000_000 }, { einnahmenSteuerpflichtig: 2_000_000 })).toEqual({
      status: "ermittelt",
      umsatz: 4_000_000,
      hinweise: [],
    });
  });

  it.each(OFFENE_ZEILEN)("lässt %s ohne Angabe offen und rechnet mit ihr", (zeile) => {
    expect(umsatz({ [zeile]: 500_000 })).toEqual({ status: "klaerungsbedarf", zeilen: [hinweisZu(zeile)] });
    expect(umsatz({ [zeile]: 500_000 }, { [zeile]: 0 })).toEqual({ status: "ermittelt", umsatz: 500_000, hinweise: [] });
    expect(umsatz({ [zeile]: 500_000 }, { [zeile]: 120_000 })).toMatchObject({ umsatz: 380_000 });
    expect(umsatz({ [zeile]: 500_000 }, { [zeile]: 500_000 })).toMatchObject({ umsatz: 0 });
  });

  it.each<[EuerLineKey, string[]]>([
    ["einnahmenSteuerpflichtig", ["Verkauf des Betriebs", "Entschädigungen", "Vermietung"]],
    ["einnahmenSteuerfrei", ["Ausland", "Mahngebühren", "Verkauf des Betriebs", "Vermietung"]],
    ["einnahmenKleinunternehmer", ["Leistungen an Kunden", "Mahngebühren", "Verkauf des Betriebs", "Vermietung"]],
    ["anlagenabgang", ["Verkäufe zählen", "Kapitalvermögen", "Entnahmen"]], // Rz 430l und 4107a
  ])("sagt bei %s, was Umsatz ist und was nicht", (zeile, stichworte) => {
    const hinweis = JSON.stringify(umsatz({ [zeile]: 500_000 }));
    for (const stichwort of stichworte) expect(hinweis).toContain(stichwort);
  });

  // UStR 2000 Rz 1931: Pkw, Kombis und Krafträder nach § 12 Abs. 2 Z 2 lit. b UStG 1994 gehören nicht zum Unternehmen, ihr
  // Verkauf ist nicht steuerbar und die Privatnutzung kein Eigenverbrauch
  it.each<[EuerLineKey, RegExp]>([
    ["anlagenabgang", /Verkäufe zählen, außer von [^;]*Pkw, Kombis und Krafträdern/],
    ["privateKfz", /Pkw, Kombis und Krafträdern[^;]* kein Umsatz/],
  ])("nimmt bei %s Pkw ohne Vorsteuerabzug aus", (zeile, hinweis) => {
    expect(umsatz({ [zeile]: 500_000 })).toEqual({ status: "klaerungsbedarf", zeilen: [{ zeile, hinweis: expect.stringMatching(hinweis) }] });
  });

  it("nennt alle offenen Zeilen, aber keine ohne Betrag", () => {
    expect(umsatz({ einnahmenSteuerpflichtig: 100, einnahmenSteuerfrei: 0, anlagenabgang: 300_000, kursgewinne: 1 })).toEqual({
      status: "klaerungsbedarf",
      zeilen: [hinweisZu("anlagenabgang"), hinweisZu("kursgewinne")],
    });
  });

  it("zählt Umsatzsteuer und Ausgaben nicht", () => {
    expect(
      umsatz({
        einnahmenSteuerpflichtig: 100_000,
        vereinnahmteUst: 20_000,
        ustEntnahmen: 400,
        erstatteteUst: 3_000,
        "ausgabe:telefon": 5_000,
        vorsteuer: 1_000,
      }),
    ).toMatchObject({ status: "ermittelt", umsatz: 100_000 });
  });

  it("ergibt ohne Einnahmen 0 €", () => {
    expect(umsatz({ "ausgabe:telefon": 5_000 })).toEqual({ status: "ermittelt", umsatz: 0, hinweise: [] });
  });

  it.each<[string, Zeilen, EuerLineKey[]]>([
    ["Zeilen von GmbH und UG", { einnahmenSteuerpflichtig: 100, sonstigeEinnahmen: 100 }, ["sonstigeEinnahmen"]],
    ["eine negative Zeile", { einnahmenSteuerpflichtig: 100_000, einnahmenSteuerfrei: -1 }, ["einnahmenSteuerfrei"]],
    ["negative steuerpflichtige Einnahmen", { einnahmenSteuerpflichtig: -1 }, ["einnahmenSteuerpflichtig"]],
    ["alle Hindernisse", { einnahmenSteuerpflichtig: -1, sonstigeEinnahmen: 100 }, ["einnahmenSteuerpflichtig", "sonstigeEinnahmen"]],
  ])("ermittelt keinen Umsatz: %s", (_, zeilen, erwartet) => {
    expect(umsatz(zeilen)).toEqual({ status: "nicht-unterstuetzt", zeilen: erwartet.map(hinweisZu) });
  });

  it("nennt Rückzahlungen als Grund, wenn eine Zeile negativ ist", () => {
    expect(JSON.stringify(umsatz({ einnahmenSteuerpflichtig: -1 }))).toContain("Rückzahlungen übersteigen");
  });

  it("ermittelt keinen Umsatz, wenn eine Einnahmezeile noch nicht zugeordnet ist", () => {
    const neu = euer({ einnahmenSteuerpflichtig: 100 });
    neu.einnahmen.push({ key: "neueZeile" as EuerLineKey, label: "Neu", amount: 500 });
    expect(umsatzAusEuerAT({ euer: neu })).toMatchObject({ status: "nicht-unterstuetzt", zeilen: [{ zeile: "neueZeile" }] });
  });

  it("nennt Kursverluste, statt den Erlös still zum Kurs der Rechnung zu zählen", () => {
    expect(umsatz({ einnahmenSteuerfrei: 1_000_000, kursverluste: 50_000 }, { einnahmenSteuerfrei: 0 })).toEqual({
      status: "ermittelt",
      umsatz: 1_000_000,
      hinweise: [hinweisZu("kursverluste")],
    });
  });

  it("nennt Kursverluste zusätzlich zu den Hinweisen an den Einnahmen", () => {
    expect(umsatz({ einnahmenSteuerpflichtig: 1_000_000, kursverluste: 50_000 })).toEqual({
      status: "ermittelt",
      umsatz: 1_000_000,
      hinweise: [hinweisZu("einnahmenSteuerpflichtig"), hinweisZu("kursverluste")],
    });
  });

  it("behandelt eine Angabe undefined wie keine Angabe", () => {
    expect(umsatz({ einnahmenSteuerfrei: 1_000 }, { einnahmenSteuerfrei: undefined })).toMatchObject({
      status: "klaerungsbedarf",
      zeilen: [{ zeile: "einnahmenSteuerfrei" }],
    });
  });

  it("lässt negative Umsatzsteuer nicht entgegenstehen", () => {
    expect(umsatz({ einnahmenSteuerpflichtig: 100, vereinnahmteUst: -20 })).toMatchObject({ status: "ermittelt", umsatz: 100 });
  });

  it.each<[string, EuerLineKey, number]>([
    ["negativ", "einnahmenSteuerfrei", -1],
    ["keine ganzen Cent", "einnahmenSteuerfrei", 0.5],
    ["keine Zahl", "einnahmenSteuerfrei", Number.NaN],
    ["höher als die Zeile", "einnahmenSteuerfrei", 1_001],
    ["zu einer Zeile, die in der EÜR fehlt", "kursgewinne", 1],
    ["zu einer Ausgabe", "ausgabe:telefon", 1],
    ["zu einer Zeile der Umsatzsteuer", "vereinnahmteUst", 1],
  ])("weist eine Angabe zurück: %s", (_, zeile, betrag) => {
    expect(umsatz({ einnahmenSteuerfrei: 1_000, vereinnahmteUst: 200, "ausgabe:telefon": 500 }, { [zeile]: betrag })).toEqual({
      status: "ungueltige-eingabe",
      feld: "keinUmsatz",
      zeile,
    });
  });
});

describe("Zusammen mit Umsatzgrenze und Vergleich", () => {
  it("rechnet die Pauschale ohne die Versicherungsentschädigung, die Betriebseinnahme bleibt (EStR 2000 Rz 4109)", () => {
    // 4.000 € Leistung an Kunden im Ausland, 6.000 € Versicherungsentschädigung
    const jahr2026 = euer({ einnahmenSteuerpflichtig: 6_000_000, einnahmenSteuerfrei: 1_000_000 });
    const angaben = vergleichsangabenAusEuerAT({ euer: jahr2026, vollerVorsteuerabzug: true });
    const ermittelt = umsatzAusEuerAT({ euer: jahr2026, keinUmsatz: { einnahmenSteuerfrei: 600_000 } });
    if (angaben.status !== "uebernommen" || ermittelt.status !== "ermittelt") throw new Error("Angaben fehlen");
    expect(
      vergleicheBasispauschalierungAT({
        jahr: 2026,
        vorjahr: { art: "bestaetigt", umsatz: 10_000_000 },
        vorgeschichte: [2021, 2022, 2023, 2024, 2025].map((jahr) => ({ jahr, art: "einnahmen-ausgaben-rechnung" as const })),
        voraussetzungen: "bestaetigt",
        satz: "allgemein",
        betriebseinnahmen: angaben.betriebseinnahmen,
        umsatz: ermittelt.umsatz,
        ausgaben: angaben.ausgaben,
        grundfreibetragAndererBetriebe: 0,
      }),
    ).toMatchObject({
      betriebseinnahmen: 7_000_000,
      basispauschalierung: { bemessungsgrundlage: 6_400_000, pauschale: 960_000, vorlaeufigerGewinn: 6_040_000 },
    });
  });

  it("hält die Umsatzgrenze ein, die die Betriebseinnahmen überschreiten würden", () => {
    const vorjahr = umsatzAusEuerAT({
      euer: euer({ einnahmenSteuerpflichtig: 41_500_000, einnahmenSteuerfrei: 1_000_000 }, 2025),
      keinUmsatz: { einnahmenSteuerfrei: 1_000_000 },
    });
    if (vorjahr.status !== "ermittelt") throw new Error("Umsatz fehlt");
    expect(vorjahr.umsatz).toBe(41_500_000);
    expect(pruefeBasispauschalierungUmsatzgrenzeAT({ jahr: 2026, vorjahr: { art: "bestaetigt", umsatz: vorjahr.umsatz } })).toMatchObject({
      status: "eingehalten",
    });
  });

  it("zählt bei Kleinunternehmern Verzugszinsen nicht mit", () => {
    expect(umsatz({ einnahmenKleinunternehmer: 4_000_000 }, { einnahmenKleinunternehmer: 15_000 })).toMatchObject({ umsatz: 3_985_000 });
  });
});
