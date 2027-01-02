import type { Cents, EuerLineKey, EuerResult } from "@haben/core";
import { type Teilbetraege, ungueltigerTeilbetrag, type ZeilenhinweisAT } from "./euer-zuordnung.ts";

/** „Umsatz“ zählt ohne Angabe, „offen“ erst mit einer, „entfällt“ nie. Mit „nicht unterstützt“ gibt es kein Ergebnis. */
type Behandlung = { art: "umsatz" | "offen" | "nicht-unterstuetzt"; hinweis: string } | { art: "entfaellt" };

const ENTFAELLT: Behandlung = { art: "entfaellt" };
const offen = (hinweis: string): Behandlung => ({ art: "offen", hinweis });

/** § 125 Abs. 2 Z 1 bis 3 BAO */
const AUSGENOMMEN =
  "Nicht zum Umsatz zählen der Verkauf des Betriebs oder eines gesondert geführten Betriebs, Umsätze bei der Erzielung von Entschädigungen nach " +
  "§ 32 Abs. 1 Z 1 EStG 1988 und die Vermietung von Grundstücken, wenn sie nicht unmittelbar dem Betriebszweck dient";
/**
 * Rz 4109; Mahngebühren und gesetzliche Verzugszinsen sind Schadenersatz (UStR 2000 Rz 21 und 756).
 * https://findok.bmf.gv.at/findok/resources/pdf/e13778e5-c8ce-460d-87cb-fbf73d461300/19969.22.1.pdf
 */
const GEMISCHT =
  "Leistungen an Kunden zählen, auch im Ausland; echter Schadenersatz samt Mahngebühren und gesetzlichen Verzugszinsen, Versicherungsentschädigungen, " +
  "echte Subventionen, Zinsen, die nicht unmittelbar dem Betriebszweck dienen, und importierte ausländische Umsatzsteuer nicht. " +
  AUSGENOMMEN;
/**
 * UStR 2000 Rz 1931: Der Verkauf dieser Fahrzeuge ist nicht steuerbar, die Privatnutzung kein Eigenverbrauch, beides also kein
 * Umsatz nach § 1 Abs. 1 Z 1 und 2 UStG 1994.
 * https://findok.bmf.gv.at/findok/resources/pdf/e13778e5-c8ce-460d-87cb-fbf73d461300/19969.22.1.pdf#page=518
 */
const PKW = "Pkw, Kombis und Krafträdern ohne Vorsteuerabzug (§ 12 Abs. 2 Z 2 lit. b UStG 1994)";
const ENTNAHME = "ob Entnahmen zählen, ist zu klären: Rz 4102 rechnet Eigenverbrauch zum Umsatz";

/**
 * Was jede Einnahmezeile der EÜR zum Umsatz nach § 125 Abs. 2 BAO beiträgt (EStR 2000 Rz 4102 und 4109). Zeilen, die Umsatz
 * und andere Betriebseinnahmen mischen, sind offen, statt dass ein Umsatz geraten wird.
 * https://www.ris.bka.gv.at/eli/bgbl/1961/194/P125/NOR40225602
 * https://findok.bmf.gv.at/findok/volltext?segmentId=453c8a1b-7eb7-47c9-84b2-f48962650906
 */
export const UMSATZ_JE_EINNAHMEZEILE_AT: Readonly<Partial<Record<EuerLineKey, Behandlung>>> = {
  einnahmenSteuerpflichtig: {
    art: "umsatz",
    hinweis: AUSGENOMMEN,
  },
  einnahmenSteuerfrei: offen(GEMISCHT),
  einnahmenKleinunternehmer: offen(GEMISCHT),
  // Rz 430l: Anders als die Umsatzerlöse enthält der Umsatz nach § 125 BAO den Verkauf von Anlagevermögen; Rz 4107a zu den Ausnahmen
  anlagenabgang: offen(`Enthält Verkäufe und Entnahmen von Anlagen; Verkäufe zählen, außer von Grundstücken, Kapitalvermögen sowie ${PKW}; ${ENTNAHME}`),
  sachentnahmen: offen(`Enthält Entnahmen; ${ENTNAHME}`),
  privateKfz: offen(`Enthält die private Kfz-Nutzung; bei ${PKW} ist sie kein Umsatz; sonst gilt: ${ENTNAHME}, Rz 4110 kürzt dafür die Kfz-Kosten`),
  kursgewinne: offen(
    "Ob Kursgewinne aus Rechnungen in Fremdwährung zum Umsatz gehören, ist zu klären; Gewinnen aus eigenen Zahlungen liegt keine eigene Leistung zugrunde",
  ),
  sonstigeEinnahmen: { art: "nicht-unterstuetzt", hinweis: "Diese Zeile gibt es nur bei GmbH und UG, sie ermitteln den Gewinn nicht mit der EAR" },
  // Rz 4130 bis 4132
  vereinnahmteUst: ENTFAELLT,
  ustEntnahmen: ENTFAELLT,
  erstatteteUst: ENTFAELLT,
};

const RUECKZAHLUNGEN = "Die Rückzahlungen übersteigen die Einnahmen dieser Zeile; wie das den Umsatz mindert, ist zu klären";

const KURSVERLUSTE: ZeilenhinweisAT = {
  zeile: "kursverluste",
  hinweis: "Nicht abgezogen: Haben setzt Erlöse mit dem Kurs der Rechnung an; ob Kursverluste daraus den Umsatz mindern, ist zu klären",
};

export interface UmsatzEingabeAT {
  euer: EuerResult;
  /**
   * Welcher Teil einer Einnahmezeile kein Umsatz nach § 125 BAO ist, 0 für keinen. Ohne Angabe bleiben gemischte Zeilen offen.
   * Ersetzte Reisekosten gehören nicht hierher, die Betriebsausgabenpauschale zieht sie selbst ab.
   */
  keinUmsatz?: Teilbetraege;
}

export type UmsatzAusEuerAT =
  /** `hinweise`: was an Zeilen zu prüfen ist, die ohne Angabe voll zählen, und nicht abgezogene Kursverluste. */
  | { status: "ermittelt"; umsatz: Cents; hinweise: readonly ZeilenhinweisAT[] }
  | { status: "klaerungsbedarf" | "nicht-unterstuetzt"; zeilen: readonly ZeilenhinweisAT[] }
  | { status: "ungueltige-eingabe"; feld: "keinUmsatz"; zeile: EuerLineKey };

/**
 * Umsatz nach § 125 BAO aus der EÜR eines Jahres, für die Umsatzgrenze das Vorjahr, für die Betriebsausgabenpauschale das
 * laufende. Er enthält ersetzte Reisekosten und zählt, was im Jahr bezahlt wurde. Ob das Jahr vollständig erfasst ist, weiß
 * die Funktion nicht. Umfang im README.
 */
export function umsatzAusEuerAT({ euer, keinUmsatz = {} }: UmsatzEingabeAT): UmsatzAusEuerAT {
  const zeilen = euer.einnahmen.flatMap(({ key, amount }) => {
    const behandlung = UMSATZ_JE_EINNAHMEZEILE_AT[key] ?? { art: "nicht-unterstuetzt", hinweis: "Diese Zeile ist noch nicht zugeordnet" };
    return amount === 0 || behandlung.art === "entfaellt" ? [] : [{ ...behandlung, zeile: key, betrag: amount }];
  });
  const hindernisse = zeilen.flatMap(({ zeile, art, hinweis, betrag }) => {
    if (art === "nicht-unterstuetzt") return [{ zeile, hinweis }];
    return betrag < 0 ? [{ zeile, hinweis: RUECKZAHLUNGEN }] : [];
  });
  if (hindernisse.length > 0) return { status: "nicht-unterstuetzt", zeilen: hindernisse };
  const ungueltig = ungueltigerTeilbetrag(keinUmsatz, (key) => zeilen.find(({ zeile }) => zeile === key)?.betrag ?? 0);
  if (ungueltig) return { status: "ungueltige-eingabe", feld: "keinUmsatz", zeile: ungueltig };

  const ohneAngabe = zeilen.filter(({ zeile }) => keinUmsatz[zeile] === undefined);
  const offene = ohneAngabe.filter(({ art }) => art === "offen").map(({ zeile, hinweis }) => ({ zeile, hinweis }));
  if (offene.length > 0) return { status: "klaerungsbedarf", zeilen: offene };
  const hinweise = ohneAngabe.map(({ zeile, hinweis }) => ({ zeile, hinweis }));
  const mitKursverlusten = euer.ausgaben.some(({ key, amount }) => key === "kursverluste" && amount !== 0);
  return {
    status: "ermittelt",
    umsatz: zeilen.reduce((summe, { zeile, betrag }) => summe + betrag - (keinUmsatz[zeile] ?? 0), 0),
    hinweise: mitKursverlusten ? [...hinweise, KURSVERLUSTE] : hinweise,
  };
}
