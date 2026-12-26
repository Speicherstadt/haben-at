import { type Cents, type EuerLine, type EuerLineKey, type EuerResult, roundHalfAwayFromZero } from "@haben/core";
import type { VergleichsAusgabeAT } from "./basispauschalierung-vergleich.ts";

/** „Entfällt“: zählt im Nettosystem nicht (EStR 2000 Rz 4130). „Unbekannt“ und „nicht unterstützt“ nennen immer den Grund. */
export type EuerZuordnungAT =
  | { art: "betriebseinnahme" | "entfaellt" | "waren" | "loehne" | "steuerberatung" | "abgegolten"; hinweis?: string }
  | { art: "unbekannt" | "nicht-unterstuetzt"; hinweis: string };

const EINNAHME: EuerZuordnungAT = { art: "betriebseinnahme" };
const ENTFAELLT: EuerZuordnungAT = { art: "entfaellt" };
const ABGEGOLTEN: EuerZuordnungAT = { art: "abgegolten" };
const WAREN: EuerZuordnungAT = { art: "waren" };

const abgegolten = (hinweis: string): EuerZuordnungAT => ({ art: "abgegolten", hinweis });
const offen = (hinweis: string): EuerZuordnungAT => ({ art: "unbekannt", hinweis });
const nichtUnterstuetzt = (hinweis: string): EuerZuordnungAT => ({ art: "nicht-unterstuetzt", hinweis });

const REISEKOSTEN = "Ersetzte Reisekosten sind neben der Pauschale abziehbar, andere abgegolten, eine Zeitkarte zählt zur Hälfte";
const NUR_BILANZ = nichtUnterstuetzt("Diese Zeile gibt es nur bei GmbH und UG, sie ermitteln den Gewinn nicht mit der EAR");
const KEINE_AUSGABE = nichtUnterstuetzt("Diese Kategorie führt Haben nicht als abziehbare Ausgabe der EÜR");

/**
 * Wofür jede Zeile der EÜR von Haben im Vergleich mit der Basispauschalierung steht (EStR 2000 Rz 4109 und 4116a bis 4127b).
 * Was die Zeile allein nicht entscheidet, ist offen, statt dass eine Zuordnung geraten wird. Der Hinweis an einer
 * abgegoltenen Zeile nennt, warum ihr Betrag in Österreich anders sein kann, dann stimmt auch der Gewinn der EAR nicht genau.
 * https://findok.bmf.gv.at/findok/volltext?segmentId=29747bc1-a59d-4672-8e44-336bc1bf18f6
 */
export const EUER_ZUORDNUNG_AT: Readonly<Record<EuerLineKey, EuerZuordnungAT>> = {
  einnahmenKleinunternehmer: nichtUnterstuetzt(
    "Bei Kleinunternehmern enthalten die Ausgaben Umsatzsteuer, die neben der Pauschale abziehbar ist; die EÜR nennt sie nicht getrennt",
  ),
  einnahmenSteuerpflichtig: EINNAHME,
  einnahmenSteuerfrei: EINNAHME,
  anlagenabgang: EINNAHME,
  privateKfz: nichtUnterstuetzt("Die private Kfz-Nutzung ist nach deutschem Recht bewertet"),
  sachentnahmen: EINNAHME,
  kursgewinne: EINNAHME,
  sonstigeEinnahmen: NUR_BILANZ,
  vereinnahmteUst: ENTFAELLT,
  ustEntnahmen: ENTFAELLT,
  erstatteteUst: ENTFAELLT,
  vorsteuer: ENTFAELLT,
  gezahlteUst: ENTFAELLT,

  // Rz 4117: Anschaffungskosten samt Nebenkosten; die Kategorie ist Handelsware
  "ausgabe:wareneinkauf": WAREN,
  "ausgabe:bezugsnebenkosten": WAREN,
  "ausgabe:zoelle": WAREN,
  "ausgabe:betriebsbedarf": offen("Hilfsstoffe für verkaufte Ware sind neben der Pauschale abziehbar, Material für Dienstleistungen ist abgegolten"),
  "ausgabe:verpackung": offen("Verpackung kann zum Wareneingang gehören; sonst ist sie abgegolten"),
  // Rz 4119 bis 4123
  personal: { art: "loehne" },
  "ausgabe:versorgungskassen": offen("Pensionskassenbeiträge für Beschäftigte sind Lohnnebenkosten, die eigene Vorsorge nicht"),
  "ausgabe:berufsgenossenschaft": offen("Eine Berufsgenossenschaft gibt es in Österreich nicht"),
  // Rz 4124
  "ausgabe:fremdleistung": offen("Neben der Pauschale abziehbar nur, was unmittelbar in die eigene Leistung eingeht"),
  // Rz 4126: Für die eigene Sozialversicherung hat Haben keine Kategorie
  "ausgabe:beitraege": offen("Pflichtbeiträge zur eigenen Sozialversicherung sind neben der Pauschale abziehbar, andere Beiträge abgegolten"),
  "ausgabe:sonstiges": offen("Sammelt Ausgaben verschiedener Art"),
  // Rz 4127a
  "ausgabe:fahrtkosten": offen(REISEKOSTEN),
  "ausgabe:uebernachtung": offen(REISEKOSTEN),
  "pauschale:fahrt": offen(REISEKOSTEN),
  "pauschale:verpflegung": offen(`${REISEKOSTEN}; der Betrag folgt deutschem Recht`),
  // Rz 4116a
  "ausgabe:buchfuehrung": { art: "steuerberatung" },

  // Rz 4127b
  "ausgabe:software": ABGEGOLTEN,
  "ausgabe:edv": ABGEGOLTEN,
  "ausgabe:reparatur": ABGEGOLTEN,
  "ausgabe:miete": ABGEGOLTEN,
  "ausgabe:arbeitszimmer": abgegolten("Betrag nach deutschem Recht; in Österreich gilt § 20 Abs. 1 Z 2 lit. d EStG 1988"),
  "ausgabe:geraeteMiete": ABGEGOLTEN,
  "ausgabe:geraeteLeasing": ABGEGOLTEN,
  "ausgabe:hardware": abgegolten("Grenze für geringwertige Wirtschaftsgüter nach deutschem Recht"),
  "ausgabe:telefon": ABGEGOLTEN,
  "ausgabe:internet": ABGEGOLTEN,
  "ausgabe:buero": ABGEGOLTEN,
  "ausgabe:entsorgung": ABGEGOLTEN,
  "ausgabe:literatur": ABGEGOLTEN,
  "ausgabe:fortbildung": ABGEGOLTEN,
  "ausgabe:porto": ABGEGOLTEN,
  "ausgabe:ausgangsfrachten": ABGEGOLTEN,
  "ausgabe:werbung": ABGEGOLTEN,
  "ausgabe:bewirtung": abgegolten("Zur Hälfte abziehbar nur, wenn sie nachweislich der Werbung dient (§ 20 Abs. 1 Z 3 EStG 1988)"),
  "ausgabe:geschenke": abgegolten("Grenze von 50 € nach deutschem Recht"),
  "ausgabe:beratung": ABGEGOLTEN,
  "ausgabe:geldverkehr": ABGEGOLTEN,
  "ausgabe:kfzBetrieb": ABGEGOLTEN,
  "ausgabe:kfzVersicherung": ABGEGOLTEN,
  "ausgabe:kfzSteuer": ABGEGOLTEN,
  "ausgabe:kfzReparatur": ABGEGOLTEN,
  "ausgabe:kfzLeasing": ABGEGOLTEN,
  "ausgabe:kfzSonstige": ABGEGOLTEN,
  "ausgabe:versicherung": ABGEGOLTEN,
  "pauschale:homeoffice": abgegolten("Pauschale nach deutschem Recht, in Österreich gibt es sie für Selbständige nicht"),
  "pauschale:entfernung": abgegolten("Pauschale nach deutschem Recht, in Österreich zählen solche Wege als Fahrten"),
  "pauschale:arbeitszimmer": abgegolten("Pauschale nach deutschem Recht, in Österreich gibt es sie nicht"),
  afa: abgegolten("Abschreibung nach deutschem Recht"),
  sonderAfa: abgegolten("Sonderabschreibung nach deutschem Recht, in Österreich gibt es sie nicht"),
  gwg: abgegolten("Grenze für geringwertige Wirtschaftsgüter nach deutschem Recht"),
  sammelposten: abgegolten("Sammelposten nach deutschem Recht, in Österreich gibt es sie nicht"),
  restbuchwert: abgegolten("Restbuchwert aus der Abschreibung nach deutschem Recht"),
  kursverluste: ABGEGOLTEN,
  steuerNebenleistungen: ABGEGOLTEN,
  schuldzinsenAnlage: ABGEGOLTEN,
  schuldzinsen: ABGEGOLTEN,

  sonstigeAusgaben: NUR_BILANZ,
  "ausgabe:geschenkeNichtAbziehbar": KEINE_AUSGABE,
  "ausgabe:anlage": KEINE_AUSGABE,
  "ausgabe:einfuhrumsatzsteuer": KEINE_AUSGABE,
  "ausgabe:privatentnahme": KEINE_AUSGABE,
};

export type VergleichsangabenAusEuerAT =
  | { status: "uebernommen"; betriebseinnahmen: Cents; ausgaben: readonly (VergleichsAusgabeAT & { id: EuerLineKey })[] }
  | { status: "nicht-unterstuetzt"; zeilen: readonly { zeile: EuerLineKey; grund: string }[] };

const GUTSCHRIFT = "Die Gutschriften übersteigen die Ausgaben des Jahres; ob sie eine Betriebseinnahme sind, ist ungeklärt";

function hindernis({ key, amount }: EuerLine): string | null {
  const { art, hinweis } = EUER_ZUORDNUNG_AT[key];
  if (art === "nicht-unterstuetzt") return hinweis;
  return amount < 0 && art !== "betriebseinnahme" && art !== "entfaellt" ? GUTSCHRIFT : null;
}

/**
 * Betriebseinnahmen und Ausgaben für `vergleicheBasispauschalierungAT` aus der EÜR eines Einzelunternehmens, nach dem
 * Nettosystem. Die Kennung einer Ausgabe ist ihre Zeile, der Grund einer offenen steht in `EUER_ZUORDNUNG_AT`. Umfang im README.
 */
export function vergleichsangabenAusEuerAT(euer: EuerResult): VergleichsangabenAusEuerAT {
  const zeilen = [...euer.einnahmen, ...euer.ausgaben].filter(({ amount }) => amount !== 0);
  const hindernisse = zeilen.flatMap((zeile) => {
    const grund = hindernis(zeile);
    return grund === null ? [] : [{ zeile: zeile.key, grund }];
  });
  if (hindernisse.length > 0) return { status: "nicht-unterstuetzt", zeilen: hindernisse };

  return {
    status: "uebernommen",
    betriebseinnahmen: zeilen.filter(({ key }) => EUER_ZUORDNUNG_AT[key].art === "betriebseinnahme").reduce((summe, { amount }) => summe + amount, 0),
    ausgaben: zeilen.flatMap(({ key, amount }) => {
      const { art } = EUER_ZUORDNUNG_AT[key];
      if (art === "betriebseinnahme" || art === "entfaellt" || art === "nicht-unterstuetzt") return [];
      // Haben zieht 70 % ab und nennt den Rest daneben, in Österreich ist es höchstens die Hälfte (§ 20 Abs. 1 Z 3 EStG 1988).
      const betrag = key === "ausgabe:bewirtung" ? roundHalfAwayFromZero((amount + euer.bewirtungNichtAbziehbar) / 2) : amount;
      return [{ id: key, art, betrag, abzugsjahr: euer.year }];
    }),
  };
}
