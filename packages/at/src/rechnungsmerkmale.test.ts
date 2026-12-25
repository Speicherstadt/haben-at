import { describe, expect, it } from "vitest";
import { KLEINUNTERNEHMER_HINWEIS_AT, type RechnungAngabenAT, pruefeRechnungsmerkmaleAT } from "./index.ts";

const rechnung: RechnungAngabenAT = {
  fall: "inland",
  waehrung: "EUR",
  umsatz: "steuerpflichtig",
  form: "vollstaendig",
  bruttobetrag: 120_000,
  rechnungsdatum: "2026-03-01",
  leistungszeit: { art: "datum", datum: "2026-02-28" },
  ausstellerName: "Beispiel GmbH",
  ausstellerAnschrift: "Musterstraße 1, 1010 Wien",
  ausstellerUid: "ATU10223006",
  empfaengerName: "Beispielkunde",
  empfaengerAnschrift: "Musterstraße 2, 1010 Wien",
  rechnungsnummer: "2026-001",
  positionen: [{ bezeichnung: "Beratung", mengeOderUmfang: "10 Stunden" }],
  steuergruppen: [{ steuersatz: 2000, netto: 100_000, steuer: 20_000, brutto: 120_000 }],
  kleinunternehmerHinweis: false,
  ausstellerInland: true,
  unternehmerischerBezug: true,
  empfaengerUid: { art: "unbekannt" },
};

function kleinbetrag(bruttobetrag: number): RechnungAngabenAT {
  return {
    ...rechnung,
    form: "vereinfacht",
    bruttobetrag,
    empfaengerName: null,
    empfaengerAnschrift: null,
    ausstellerUid: null,
    rechnungsnummer: null,
    steuergruppen: [{ steuersatz: 2000, netto: null, steuer: null, brutto: bruttobetrag }],
  };
}

function kleinunternehmer(bruttobetrag: number): RechnungAngabenAT {
  return {
    ...kleinbetrag(bruttobetrag),
    umsatz: "kleinunternehmer",
    kleinunternehmerHinweis: true,
    steuergruppen: [{ steuersatz: null, netto: null, steuer: null, brutto: bruttobetrag }],
  };
}

describe("Österreichische Rechnungsmerkmale (#39)", () => {
  it.each([39_999, 40_000])("erlaubt die Kleinbetragsrechnung mit %i Cent", (betrag) => {
    expect(pruefeRechnungsmerkmaleAT(kleinbetrag(betrag))).toMatchObject({ status: "ok", vereinfachung: "kleinbetrag", fehlend: [] });
  });

  it("verlangt ab 400,01 Euro die vollständige Rechnung", () => {
    expect(pruefeRechnungsmerkmaleAT(kleinbetrag(40_001))).toMatchObject({ status: "mangel", vereinfachung: null, mangel: ["vereinfachung-unzulaessig"] });
  });

  it("erkennt eine vollständige steuerpflichtige Rechnung", () => {
    expect(pruefeRechnungsmerkmaleAT(rechnung)).toMatchObject({ status: "ok", fehlend: [], mangel: [] });
  });

  it("meldet fehlende Einzelmerkmale eindeutig", () => {
    expect(
      pruefeRechnungsmerkmaleAT({
        ...rechnung,
        ausstellerName: " ",
        ausstellerAnschrift: null,
        empfaengerName: null,
        empfaengerAnschrift: null,
        rechnungsnummer: null,
        rechnungsdatum: null,
        leistungszeit: null,
        ausstellerUid: null,
        positionen: [],
        steuergruppen: [],
      }),
    ).toMatchObject({
      status: "mangel",
      fehlend: [
        "aussteller-name",
        "aussteller-anschrift",
        "rechnungsdatum",
        "leistungszeit",
        "positionen",
        "empfaenger-name",
        "empfaenger-anschrift",
        "rechnungsnummer",
        "aussteller-uid",
        "steuergruppen",
      ],
    });
  });

  it.each(["DE123456789", "ATU10223007", "ATU1022300", " "])("akzeptiert die ungültige Aussteller-UID %s nicht", (uid) => {
    const ergebnis = pruefeRechnungsmerkmaleAT({ ...rechnung, ausstellerUid: uid });
    expect(ergebnis.status).toBe("mangel");
    expect([...ergebnis.fehlend, ...ergebnis.mangel]).toContain("aussteller-uid");
  });

  it("verwendet die bestehende UID-Normalisierung", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...rechnung, ausstellerUid: "atu 10223006" }).status).toBe("ok");
  });

  it("verlangt das Leistungsdatum auch bei der Kleinbetragsrechnung", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...kleinbetrag(100), leistungszeit: null }).fehlend).toContain("leistungszeit");
  });

  it("akzeptiert den ausdrücklichen Verweis auf das Rechnungsdatum", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...kleinbetrag(100), leistungszeit: { art: "wie-rechnungsdatum" } }).status).toBe("ok");
  });

  it("erkennt einen gültigen Leistungszeitraum", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...rechnung, leistungszeit: { art: "zeitraum", von: "2026-02-01", bis: "2026-02-28" } }).status).toBe("ok");
  });

  it.each([{ art: "datum", datum: "2026-02-30" } as const, { art: "zeitraum", von: "2026-02-28", bis: "2026-02-01" } as const])(
    "meldet ungültige Leistungszeiten",
    (leistungszeit) => {
      expect(pruefeRechnungsmerkmaleAT({ ...rechnung, leistungszeit }).mangel).toContain("leistungszeit");
    },
  );

  it("verlangt Bezeichnung und Menge oder Umfang je Position", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...rechnung, positionen: [{ bezeichnung: "Leistung", mengeOderUmfang: " " }] }).fehlend).toContain("positionen");
  });

  it("verlangt bei voller Rechnung getrennte Entgelte und Steuerbeträge je Steuersatz", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...rechnung, steuergruppen: [{ steuersatz: 2000, netto: 100_000, steuer: null, brutto: 120_000 }] }).fehlend).toContain(
      "steuerbetrag",
    );
    expect(pruefeRechnungsmerkmaleAT({ ...rechnung, steuergruppen: [{ steuersatz: 2000, netto: null, steuer: 20_000, brutto: 120_000 }] }).fehlend).toContain(
      "entgelt",
    );
  });

  it("akzeptiert zwei getrennte Steuersätze", () => {
    expect(
      pruefeRechnungsmerkmaleAT({
        ...rechnung,
        bruttobetrag: 23_000,
        steuergruppen: [
          { steuersatz: 2000, netto: 10_000, steuer: 2000, brutto: 12_000 },
          { steuersatz: 1000, netto: 10_000, steuer: 1000, brutto: 11_000 },
        ],
      }).status,
    ).toBe("ok");
  });

  it("verlangt Bruttobetrag und Steuersatz bei Kleinbetragsrechnungen", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...kleinbetrag(100), steuergruppen: [{ steuersatz: null, netto: null, steuer: null, brutto: null }] }).fehlend).toEqual([
      "steuersatz",
      "brutto",
    ]);
  });

  it.each([50_000, 500_000, 1_200_000])(
    "erlaubt bestätigten Kleinunternehmern im Jahr 2026 unabhängig vom Betrag (%i Cent) die vereinfachte Form",
    (betrag) => {
      expect(pruefeRechnungsmerkmaleAT(kleinunternehmer(betrag))).toMatchObject({
        status: "ok",
        vereinfachung: "kleinunternehmer",
        steuerbefreiungHinweis: KLEINUNTERNEHMER_HINWEIS_AT,
        empfaengerUid: "nicht-erforderlich",
      });
    },
  );

  it("unterstützt die vereinfachte Kleinunternehmerrechnung bereits ab 1.1.2025", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...kleinunternehmer(500_000), rechnungsdatum: "2025-01-01", leistungszeit: { art: "wie-rechnungsdatum" } }).status).toBe(
      "ok",
    );
  });

  it("verlangt bei Kleinunternehmern einen bestätigten Steuerbefreiungshinweis", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...kleinunternehmer(500_000), kleinunternehmerHinweis: false }).fehlend).toContain("steuerbefreiungshinweis");
  });

  it.each([
    { steuersatz: 2000, steuer: null },
    { steuersatz: null, steuer: 1 },
    { steuersatz: 0, steuer: 0 },
  ])("erkennt gesonderten USt-Ausweis auf KU-Rechnungen", (steuer) => {
    expect(pruefeRechnungsmerkmaleAT({ ...kleinunternehmer(500_000), steuergruppen: [{ netto: null, brutto: 500_000, ...steuer }] }).mangel).toContain(
      "kleinunternehmer-steuerausweis",
    );
  });

  it("erlaubt die freiwillige vollständige Kleinunternehmerrechnung ohne Aussteller-UID", () => {
    expect(
      pruefeRechnungsmerkmaleAT({
        ...kleinunternehmer(500_000),
        form: "vollstaendig",
        empfaengerName: rechnung.empfaengerName,
        empfaengerAnschrift: rechnung.empfaengerAnschrift,
        rechnungsnummer: rechnung.rechnungsnummer,
        steuergruppen: [{ steuersatz: null, netto: 500_000, steuer: null, brutto: null }],
      }).status,
    ).toBe("ok");
  });

  it.each(["unbekannt", "sonderfall"] as const)("gibt bei %s keine Freigabe", (fall) => {
    expect(pruefeRechnungsmerkmaleAT({ ...rechnung, fall }).status).toBe("pruefen");
  });

  it("leitet die Kleinunternehmereigenschaft nicht aus der Rechnung ab", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...kleinunternehmer(500_000), umsatz: "unbekannt" }).status).toBe("pruefen");
  });

  it("unterstützt keine Fremdwährungsrechnung und keinen Rechtsstand vor 2025", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...rechnung, waehrung: "USD" }).status).toBe("pruefen");
    expect(pruefeRechnungsmerkmaleAT({ ...rechnung, rechnungsdatum: "2024-12-31" }).status).toBe("pruefen");
  });

  it.each(["2025-12-23", "2025-12-24", "2026-12-31", "2027-01-01"])("wendet den fortgeltenden Rechtsstand am %s an", (datum) => {
    expect(pruefeRechnungsmerkmaleAT({ ...kleinunternehmer(1_200_000), rechnungsdatum: datum, leistungszeit: { art: "wie-rechnungsdatum" } })).toMatchObject({
      status: "ok",
      vereinfachung: "kleinunternehmer",
    });
    expect(pruefeRechnungsmerkmaleAT({ ...kleinbetrag(40_000), rechnungsdatum: datum, leistungszeit: { art: "wie-rechnungsdatum" } })).toMatchObject({
      status: "ok",
      vereinfachung: "kleinbetrag",
    });
  });

  it("erkennt den widersprüchlichen Kleinunternehmerhinweis auf einer steuerpflichtigen Rechnung", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...rechnung, kleinunternehmerHinweis: true })).toMatchObject({
      status: "mangel",
      mangel: ["steuerbefreiungshinweis"],
    });
  });

  it.each([-1, 1.01, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])("weist ungültige Centbeträge zurück (%s)", (bruttobetrag) => {
    expect(pruefeRechnungsmerkmaleAT({ ...rechnung, bruttobetrag }).status).toBe("pruefen");
  });

  it("meldet nicht geklärten B2B-Bezug bei 12.000 Euro", () => {
    expect(
      pruefeRechnungsmerkmaleAT({
        ...rechnung,
        bruttobetrag: 1_200_000,
        unternehmerischerBezug: null,
        steuergruppen: [{ steuersatz: 2000, netto: 1_000_000, steuer: 200_000, brutto: 1_200_000 }],
      }),
    ).toMatchObject({ status: "pruefen", empfaengerUid: "pruefen" });
  });

  it("meldet die fehlende Empfänger-UID bei bestätigtem B2B-Bezug", () => {
    expect(
      pruefeRechnungsmerkmaleAT({
        ...rechnung,
        bruttobetrag: 1_200_000,
        empfaengerUid: { art: "fehlt" },
        steuergruppen: [{ steuersatz: 2000, netto: 1_000_000, steuer: 200_000, brutto: 1_200_000 }],
      }),
    ).toMatchObject({ status: "mangel", empfaengerUid: "fehlt", fehlend: ["empfaenger-uid"] });
  });
});

describe("Zusammenspiel und widersprüchliche Rechnungsangaben", () => {
  function grossrechnung(bruttobetrag: number): RechnungAngabenAT {
    return {
      ...rechnung,
      bruttobetrag,
      steuergruppen: [{ steuersatz: 2000, netto: bruttobetrag - Math.round(bruttobetrag / 6), steuer: Math.round(bruttobetrag / 6), brutto: null }],
      empfaengerUid: { art: "fehlt" },
    };
  }

  it.each([999_999, 1_000_000])("verlangt bei %i Cent keine Empfänger-UID", (bruttobetrag) => {
    expect(pruefeRechnungsmerkmaleAT(grossrechnung(bruttobetrag))).toMatchObject({ status: "ok", empfaengerUid: "nicht-erforderlich" });
  });

  it("verlangt bei 10.000,01 Euro die Empfänger-UID", () => {
    expect(pruefeRechnungsmerkmaleAT(grossrechnung(1_000_001))).toMatchObject({ status: "mangel", fehlend: ["empfaenger-uid"] });
  });

  it("unterscheidet B2B und B2C trotz identischer Empfängeranschrift", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...grossrechnung(1_200_000), unternehmerischerBezug: false })).toMatchObject({
      status: "ok",
      empfaengerUid: "nicht-erforderlich",
    });
  });

  it("akzeptiert eine zugeordnete Empfänger-UID", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...grossrechnung(1_200_000), empfaengerUid: { art: "angegeben", uid: "ATU10223006" } })).toMatchObject({
      status: "ok",
      empfaengerUid: "angegeben",
    });
  });

  it.each(["keine-gueltige-uid", "nicht-bekanntgegeben"] as const)("verlangt nur bei bestätigtem Sachverhalt (%s) den Hinweis nach Rz 1554", (art) => {
    expect(pruefeRechnungsmerkmaleAT({ ...grossrechnung(1_200_000), empfaengerUid: { art, hinweisVorhanden: false } })).toMatchObject({
      status: "mangel",
      fehlend: ["empfaenger-uid-hinweis"],
      empfaengerUidHinweis: "Keine UID angegeben",
    });
    expect(pruefeRechnungsmerkmaleAT({ ...grossrechnung(1_200_000), empfaengerUid: { art, hinweisVorhanden: true } })).toMatchObject({
      status: "ok",
      empfaengerUid: "hinweis",
      empfaengerUidHinweis: "Keine UID angegeben",
    });
  });

  it("akzeptiert nicht, dass die Steuergruppen der Kleinbetragsrechnung mit dem maßgeblichen Gesamtbetrag kollidieren", () => {
    expect(
      pruefeRechnungsmerkmaleAT({ ...kleinbetrag(40_000), steuergruppen: [{ steuersatz: 2000, netto: null, steuer: null, brutto: 40_001 }] }),
    ).toMatchObject({
      status: "mangel",
      mangel: ["betraege-stimmen-nicht-ueberein"],
    });
  });

  it("meldet auch widersprüchliche freiwillig ausgewiesene Bruttobeträge bei einer vollständigen Rechnung", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...rechnung, steuergruppen: [{ steuersatz: 2000, netto: 100_000, steuer: 20_000, brutto: 119_999 }] })).toMatchObject({
      status: "mangel",
      mangel: ["betraege-stimmen-nicht-ueberein"],
    });
  });

  it("erkennt widersprüchliche freiwillig ausgewiesene Nettobeträge und Steuerbeträge bei einer Kleinbetragsrechnung", () => {
    expect(
      pruefeRechnungsmerkmaleAT({ ...kleinbetrag(12_000), steuergruppen: [{ steuersatz: 2000, netto: 9900, steuer: 2000, brutto: 12_000 }] }),
    ).toMatchObject({
      status: "mangel",
      mangel: ["betraege-stimmen-nicht-ueberein"],
    });
  });

  it("akzeptiert einen vollständig ausgewiesenen Umstand ohne zusätzliches Bruttofeld", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...rechnung, steuergruppen: [{ steuersatz: 2000, netto: 100_000, steuer: 20_000, brutto: null }] }).status).toBe("ok");
  });

  it("verlangt einen geklärten Gesamtbetrag", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...rechnung, bruttobetrag: null })).toMatchObject({ status: "pruefen", klaerung: ["bruttobetrag"] });
  });

  it("prüft eine freiwillig vollständig ausgestellte Kleinbetragsrechnung nach der gewählten Form", () => {
    expect(pruefeRechnungsmerkmaleAT({ ...kleinbetrag(12_000), form: "vollstaendig" })).toMatchObject({
      status: "mangel",
      vereinfachung: "kleinbetrag",
      fehlend: ["empfaenger-name", "empfaenger-anschrift", "rechnungsnummer", "aussteller-uid", "entgelt", "steuerbetrag"],
    });
  });
});

describe("Teilweise ausgewiesene Beträge (#39)", () => {
  it.each([
    { netto: 13_000, steuer: null },
    { netto: null, steuer: 13_000 },
  ])("Phase 6 R01: ausgewiesener Teilbetrag über 120 Euro brutto (%o)", (teilbetrag) => {
    const ergebnis = pruefeRechnungsmerkmaleAT({
      ...kleinbetrag(12_000),
      steuergruppen: [{ steuersatz: 2000, brutto: 12_000, ...teilbetrag }],
    });
    expect(ergebnis).toMatchObject({
      status: "mangel",
      mangel: ["betraege-stimmen-nicht-ueberein"],
    });
  });

  it("Phase 6 R02: bekannte Bruttogruppe übersteigt den Gesamtrechnungsbetrag trotz fehlender Steuer", () => {
    const ergebnis = pruefeRechnungsmerkmaleAT({
      ...rechnung,
      steuergruppen: [
        { steuersatz: 2000, netto: 110_000, steuer: 22_000, brutto: null },
        { steuersatz: 1000, netto: 10_000, steuer: null, brutto: null },
      ],
    });
    expect(ergebnis).toMatchObject({
      status: "mangel",
      fehlend: ["steuerbetrag"],
      mangel: ["betraege-stimmen-nicht-ueberein"],
    });
  });

  it("meldet bei einem fehlenden Teilbetrag mit passender Untergrenze keinen Betragswiderspruch", () => {
    const ergebnis = pruefeRechnungsmerkmaleAT({
      ...kleinbetrag(12_000),
      steuergruppen: [{ steuersatz: 2000, netto: 12_000, steuer: null, brutto: 12_000 }],
    });
    expect(ergebnis).toMatchObject({ status: "ok", fehlend: [], mangel: [] });
  });

  it.each([
    { steuer: null, widerspruch: false },
    { steuer: 0, widerspruch: false },
    { steuer: 1, widerspruch: true },
  ])("vergleicht Summen an der sicheren Ganzzahlgrenze (%o)", ({ steuer, widerspruch }) => {
    const ergebnis = pruefeRechnungsmerkmaleAT({
      ...rechnung,
      bruttobetrag: Number.MAX_SAFE_INTEGER,
      unternehmerischerBezug: false,
      steuergruppen: [
        { steuersatz: 2000, netto: Number.MAX_SAFE_INTEGER - 1, steuer: 0, brutto: null },
        { steuersatz: 1000, netto: 1, steuer, brutto: null },
      ],
    });
    expect(ergebnis.fehlend).toEqual(steuer === null ? ["steuerbetrag"] : []);
    expect(ergebnis.mangel).toEqual(widerspruch ? ["betraege-stimmen-nicht-ueberein"] : []);
    expect(ergebnis.status).toBe(steuer === null || widerspruch ? "mangel" : "ok");
  });

  it("meldet zu niedrige Gruppensummen, wenn alle Gruppenbeträge bereits ausgewiesen sind", () => {
    const ergebnis = pruefeRechnungsmerkmaleAT({
      ...rechnung,
      steuergruppen: [
        { steuersatz: 2000, netto: 50_000, steuer: 10_000, brutto: null },
        { steuersatz: 1000, netto: 50_000, steuer: null, brutto: 55_000 },
      ],
    });
    expect(ergebnis).toMatchObject({
      status: "mangel",
      fehlend: ["steuerbetrag"],
      mangel: ["betraege-stimmen-nicht-ueberein"],
    });
  });

  it("meldet auch bei unvollständiger Gruppe eine Überschreitung durch deren bekanntes Netto", () => {
    const ergebnis = pruefeRechnungsmerkmaleAT({
      ...rechnung,
      steuergruppen: [
        { steuersatz: 2000, netto: 90_000, steuer: 18_000, brutto: null },
        { steuersatz: 1000, netto: 12_001, steuer: null, brutto: null },
      ],
    });
    expect(ergebnis).toMatchObject({
      status: "mangel",
      fehlend: ["steuerbetrag"],
      mangel: ["betraege-stimmen-nicht-ueberein"],
    });
  });
});

it("Phase 6 R03: freiwillig vollständige KU-Rechnung über 10.000 Euro verlangt die Empfänger-UID bei Inlands-B2B", () => {
  const ergebnis = pruefeRechnungsmerkmaleAT({
    ...rechnung,
    umsatz: "kleinunternehmer",
    kleinunternehmerHinweis: true,
    ausstellerUid: null,
    bruttobetrag: 1_200_000,
    steuergruppen: [{ steuersatz: null, netto: 1_200_000, steuer: null, brutto: null }],
    empfaengerUid: { art: "fehlt" },
  });
  expect(ergebnis).toMatchObject({
    status: "mangel",
    vereinfachung: "kleinunternehmer",
    empfaengerUid: "fehlt",
    fehlend: ["empfaenger-uid"],
  });
});
