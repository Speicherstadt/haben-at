import type { Cents, EuerLineKey, EuerResult } from "@haben/core";
import { type Teilbetraege, ungueltigerTeilbetrag, type ZeilenhinweisAT } from "./euer-zuordnung.ts";

/** „Umsatz“ zählt ohne Angabe, „offen“ erst mit einer, „entfällt“ nie. */
type Behandlung = { art: "umsatz" | "offen" | "nicht-unterstuetzt"; hinweis: string } | { art: "entfaellt" };

const ENTFAELLT: Behandlung = { art: "entfaellt" };
const offen = (hinweis: string): Behandlung => ({ art: "offen", hinweis });

const OHNE_LEISTUNG =
  "Zinsen, Mahngebühren, Schadenersatz, Versicherungsentschädigungen und echte Zuschüsse sind kein Umsatz, Leistungen an Kunden im Ausland schon";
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
    hinweis:
      "Der Verkauf des ganzen Betriebs oder eines Teilbetriebs zählt nicht, die Vermietung von Grundstücken nur, wenn sie unmittelbar dem Betriebszweck dient",
  },
  einnahmenSteuerfrei: offen(OHNE_LEISTUNG),
  einnahmenKleinunternehmer: offen(OHNE_LEISTUNG),
  // Der Verkauf ist eine Lieferung und in § 125 Abs. 2 BAO nicht ausgenommen
  anlagenabgang: offen(`Enthält Verkäufe und Entnahmen von Anlagen; Verkäufe zählen, außer von Grundstücken, ${ENTNAHME}`),
  sachentnahmen: offen(`Enthält Entnahmen; ${ENTNAHME}`),
  privateKfz: offen(`Enthält die private Kfz-Nutzung; ${ENTNAHME}, Rz 4110 kürzt dafür die Kfz-Kosten`),
  kursgewinne: offen("Ob Kursgewinne aus Rechnungen in Fremdwährung zum Umsatz gehören, ist zu klären; Gewinne aus eigenen Zahlungen sind keiner"),
  sonstigeEinnahmen: { art: "nicht-unterstuetzt", hinweis: "Diese Zeile gibt es nur bei GmbH und UG, sie ermitteln den Gewinn nicht mit der EAR" },
  // Rz 4130 bis 4132
  vereinnahmteUst: ENTFAELLT,
  ustEntnahmen: ENTFAELLT,
  erstatteteUst: ENTFAELLT,
};

const RUECKZAHLUNGEN = "Die Rückzahlungen übersteigen die Einnahmen dieser Zeile; wie das den Umsatz mindert, ist zu klären";

export interface UmsatzEingabeAT {
  euer: EuerResult;
  /** Welcher Teil einer Einnahmezeile kein Umsatz nach § 125 BAO ist, 0 für keinen. Ohne Angabe bleiben gemischte Zeilen offen. */
  keinUmsatz?: Teilbetraege;
}

export type UmsatzAusEuerAT =
  /** `hinweise`: was an Zeilen zu prüfen ist, die ohne Angabe voll zählen. */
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
  return {
    status: "ermittelt",
    umsatz: zeilen.reduce((summe, { zeile, betrag }) => summe + betrag - (keinUmsatz[zeile] ?? 0), 0),
    hinweise: ohneAngabe.map(({ zeile, hinweis }) => ({ zeile, hinweis })),
  };
}
