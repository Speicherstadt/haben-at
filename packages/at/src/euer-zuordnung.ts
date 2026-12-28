import { type Cents, type EuerLine, type EuerLineKey, type EuerResult, roundHalfAwayFromZero } from "@haben/core";
import type { VergleichsAusgabeAT } from "./basispauschalierung-vergleich.ts";

/** „Entfällt“: zählt im Nettosystem nicht (EStR 2000 Rz 4130). „Unbekannt“ und „nicht unterstützt“ nennen immer den Grund. */
export type EuerZuordnungAT =
  | { art: "betriebseinnahme" | "entfaellt" | "waren" | "loehne" | "steuerberatung" | "abgegolten"; hinweis?: string }
  | { art: "unbekannt" | "nicht-unterstuetzt"; hinweis: string };

const EINNAHME: EuerZuordnungAT = { art: "betriebseinnahme" };
const ENTFAELLT: EuerZuordnungAT = { art: "entfaellt" };
const ABGEGOLTEN: EuerZuordnungAT = { art: "abgegolten" };

const abgegolten = (hinweis: string): EuerZuordnungAT => ({ art: "abgegolten", hinweis });
const offen = (hinweis: string): EuerZuordnungAT => ({ art: "unbekannt", hinweis });
const nichtUnterstuetzt = (hinweis: string): EuerZuordnungAT => ({ art: "nicht-unterstuetzt", hinweis });

const REISEKOSTEN = "Neben der Pauschale abziehbar sind ersetzte eigene Reisekosten, Ersätze an Beschäftigte und die Hälfte einer Zeitkarte, sonst abgegolten";
// Rz 4124
const FUER_KUNDEN = abgegolten(
  "Für Kunden Eingekauftes, etwa Hosting, kann als Fremdlohn neben der Pauschale abziehbar sein; dann herausrechnen und als eigene Ausgabe angeben",
);
const NUR_DEUTSCH = nichtUnterstuetzt("Gibt es in Österreich nicht; solange der Betrag gebucht ist, stimmt der Gewinn nicht");
const NUR_BILANZ = nichtUnterstuetzt("Diese Zeile gibt es nur bei GmbH und UG, sie ermitteln den Gewinn nicht mit der EAR");
const KEINE_AUSGABE = nichtUnterstuetzt("Diese Kategorie führt Haben nicht als abziehbare Ausgabe der EÜR");

/**
 * Wofür jede Zeile der EÜR von Haben im Vergleich mit der Basispauschalierung steht (EStR 2000 Rz 4109 und 4116a bis 4127b).
 * Was die Zeile allein nicht entscheidet, ist offen, statt dass eine Zuordnung geraten wird. Der Hinweis an einer
 * zugeordneten Zeile nennt, was zu prüfen ist, etwa einen Betrag nach deutschem Recht.
 * https://findok.bmf.gv.at/findok/volltext?segmentId=29747bc1-a59d-4672-8e44-336bc1bf18f6
 */
export const EUER_ZUORDNUNG_AT: Readonly<Record<EuerLineKey, EuerZuordnungAT>> = {
  einnahmenKleinunternehmer: nichtUnterstuetzt(
    "Bei Kleinunternehmern enthalten die Ausgaben Umsatzsteuer, die neben der Pauschale abziehbar ist; die EÜR nennt sie nicht getrennt",
  ),
  einnahmenSteuerpflichtig: EINNAHME,
  einnahmenSteuerfrei: EINNAHME,
  anlagenabgang: EINNAHME,
  // Rz 4110
  privateKfz: nichtUnterstuetzt("In Österreich kürzt der Privatanteil die Kfz-Kosten, statt eine Einnahme zu sein"),
  sachentnahmen: EINNAHME,
  kursgewinne: {
    art: "betriebseinnahme",
    hinweis: "Enthält auch Gewinne aus eigenen Zahlungen; ob sie statt einer Einnahme die Ausgabe mindern, ist zu klären",
  },
  sonstigeEinnahmen: NUR_BILANZ,
  vereinnahmteUst: ENTFAELLT,
  ustEntnahmen: ENTFAELLT,
  erstatteteUst: ENTFAELLT,
  vorsteuer: ENTFAELLT,
  gezahlteUst: ENTFAELLT,

  // Rz 4117: Anschaffungskosten samt Nebenkosten; die Kategorie ist Handelsware
  "ausgabe:wareneinkauf": { art: "waren", hinweis: "Nur Ware zum Weiterverkauf; Material für Dienstleistungen ist abgegolten" },
  "ausgabe:bezugsnebenkosten": { art: "waren" },
  "ausgabe:zoelle": offen("Zoll auf Ware zum Weiterverkauf ist neben der Pauschale abziehbar, anderer Zoll nicht"),
  "ausgabe:betriebsbedarf": offen("Hilfsstoffe für verkaufte Ware sind neben der Pauschale abziehbar, Material für Dienstleistungen ist abgegolten"),
  "ausgabe:verpackung": offen("Verpackung kann zum Wareneingang gehören; sonst ist sie abgegolten"),
  // Rz 4119 bis 4123
  personal: { art: "loehne" },
  "ausgabe:versorgungskassen": offen("Pensionskassenbeiträge für Beschäftigte sind Lohnnebenkosten, die eigene Vorsorge nicht"),
  "ausgabe:berufsgenossenschaft": offen("Eine Berufsgenossenschaft gibt es in Österreich nicht; zu klären ist, welcher Beitrag das ist"),
  // Rz 4124
  "ausgabe:fremdleistung": offen("Neben der Pauschale abziehbar nur, was unmittelbar in die eigene Leistung eingeht"),
  // Rz 4126: Für die eigene Sozialversicherung hat Haben keine Kategorie
  "ausgabe:beitraege": offen("Neben der Pauschale abziehbar sind die eigene Pflichtversicherung und Selbständigenvorsorge, andere Beiträge sind abgegolten"),
  "ausgabe:sonstiges": offen("Sammelt Ausgaben verschiedener Art; zu klären ist, was darin steckt"),
  // Rz 4127a
  "ausgabe:fahrtkosten": offen(REISEKOSTEN),
  "ausgabe:uebernachtung": offen(REISEKOSTEN),
  "pauschale:fahrt": offen(REISEKOSTEN),
  "pauschale:verpflegung": offen(`${REISEKOSTEN}; der Betrag folgt deutschem Recht`),
  // Rz 4116a
  "ausgabe:buchfuehrung": { art: "steuerberatung", hinweis: "Sonderausgabe nur bei Zahlung an berufsrechtlich befugte Personen" },

  // Rz 4127b
  "ausgabe:software": FUER_KUNDEN,
  "ausgabe:edv": FUER_KUNDEN,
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
  "ausgabe:bewirtung": abgegolten(
    "Zur Hälfte abziehbar, wenn sie nachweislich der Werbung dient (§ 20 Abs. 1 Z 3 EStG 1988), sonst je nach Anlass ganz oder gar nicht",
  ),
  "ausgabe:geschenke": abgegolten("In Österreich nur abziehbar, wenn sie der Werbung dienen oder Entgelt sind (§ 20 Abs. 1 Z 3 EStG 1988)"),
  "ausgabe:beratung": ABGEGOLTEN,
  "ausgabe:geldverkehr": ABGEGOLTEN,
  "ausgabe:kfzBetrieb": ABGEGOLTEN,
  "ausgabe:kfzVersicherung": ABGEGOLTEN,
  "ausgabe:kfzSteuer": ABGEGOLTEN,
  "ausgabe:kfzReparatur": ABGEGOLTEN,
  "ausgabe:kfzLeasing": ABGEGOLTEN,
  "ausgabe:kfzSonstige": ABGEGOLTEN,
  // Rz 4126
  "ausgabe:versicherung": abgegolten(
    "Eigene Pflichtversicherung (SVS) und Selbständigenvorsorge sind neben der Pauschale abziehbar; sind sie hier gebucht, aus dieser Zeile herausrechnen und als eigene Ausgabe angeben",
  ),
  "pauschale:homeoffice": NUR_DEUTSCH,
  "pauschale:entfernung": NUR_DEUTSCH,
  "pauschale:arbeitszimmer": NUR_DEUTSCH,
  afa: abgegolten("Abschreibung nach deutschem Recht"),
  sonderAfa: NUR_DEUTSCH,
  gwg: abgegolten("Grenze für geringwertige Wirtschaftsgüter nach deutschem Recht"),
  sammelposten: abgegolten("Sammelposten nach deutschem Recht, in Österreich gibt es sie nicht"),
  restbuchwert: abgegolten("Restbuchwert aus der Abschreibung nach deutschem Recht"),
  kursverluste: offen(
    "Haben setzt Erlös und Ausgabe mit dem Kurs der Rechnung an; ob der Verlust den Erlös mindert, zur Ausgabe gehört oder abgegolten ist, ist zu klären",
  ),
  steuerNebenleistungen: ABGEGOLTEN,
  schuldzinsenAnlage: ABGEGOLTEN,
  schuldzinsen: ABGEGOLTEN,

  sonstigeAusgaben: NUR_BILANZ,
  "ausgabe:geschenkeNichtAbziehbar": KEINE_AUSGABE,
  "ausgabe:anlage": KEINE_AUSGABE,
  "ausgabe:einfuhrumsatzsteuer": KEINE_AUSGABE,
  "ausgabe:privatentnahme": KEINE_AUSGABE,
};

export interface ZeilenhinweisAT {
  zeile: EuerLineKey;
  hinweis: string;
}

export type VergleichsangabenAusEuerAT =
  | {
      status: "uebernommen";
      betriebseinnahmen: Cents;
      /** Die Kennung ist die Zeile der EÜR. */
      ausgaben: readonly (VergleichsAusgabeAT & { id: EuerLineKey })[];
      /** Was an übernommenen Zeilen offen oder zu prüfen ist, und nicht enthaltene Geschenke über 50 €. */
      hinweise: readonly ZeilenhinweisAT[];
    }
  | { status: "nicht-unterstuetzt"; grund: "vorsteuerabzug" | "betriebseinnahmen" }
  | { status: "nicht-unterstuetzt"; grund: "zeilen"; zeilen: readonly ZeilenhinweisAT[] };

const GUTSCHRIFT = "Die Gutschriften übersteigen die Ausgaben des Jahres; ob sie eine Betriebseinnahme sind, ist ungeklärt";

const GESCHENKE_UEBER_GRENZE: ZeilenhinweisAT = {
  zeile: "ausgabe:geschenkeNichtAbziehbar",
  hinweis: "Nicht enthalten: Geschenke über 50 €; die Grenze gibt es in Österreich nicht, abziehbar sind sie als Werbung oder Entgelt",
};

/**
 * Haben zieht Bewirtung zu 70 % ab und nennt den Rest daneben. In Österreich ist es in der Regel die Hälfte des Ganzen (§ 20
 * Abs. 1 Z 3 EStG 1988).
 */
const betragAT = ({ key, amount }: EuerLine, { bewirtungNichtAbziehbar }: EuerResult): Cents =>
  key === "ausgabe:bewirtung" ? roundHalfAwayFromZero((amount + bewirtungNichtAbziehbar) / 2) : amount;

function hindernis(zeile: EuerLine, euer: EuerResult): string | null {
  const { art, hinweis } = EUER_ZUORDNUNG_AT[zeile.key];
  if (art === "nicht-unterstuetzt") return hinweis;
  return betragAT(zeile, euer) < 0 && art !== "betriebseinnahme" && art !== "entfaellt" ? GUTSCHRIFT : null;
}

/**
 * Betriebseinnahmen und Ausgaben für `vergleicheBasispauschalierungAT` aus der EÜR eines Einzelunternehmens, nach dem
 * Nettosystem. Das gibt es nur mit vollem Vorsteuerabzug: Umsätze, die ihn ausschließen, nennt die EÜR nicht getrennt
 * (EStR 2000 Rz 754). Umfang im README.
 */
export function vergleichsangabenAusEuerAT({ euer, vollerVorsteuerabzug }: { euer: EuerResult; vollerVorsteuerabzug: boolean }): VergleichsangabenAusEuerAT {
  if (vollerVorsteuerabzug !== true) return { status: "nicht-unterstuetzt", grund: "vorsteuerabzug" };
  const zeilen = [...euer.einnahmen, ...euer.ausgaben].filter(({ amount }) => amount !== 0);
  const hindernisse = zeilen.flatMap((zeile) => {
    const hinweis = hindernis(zeile, euer);
    return hinweis === null ? [] : [{ zeile: zeile.key, hinweis }];
  });
  if (hindernisse.length > 0) return { status: "nicht-unterstuetzt", grund: "zeilen", zeilen: hindernisse };

  const einnahmen = zeilen.filter(({ key }) => EUER_ZUORDNUNG_AT[key].art === "betriebseinnahme");
  const betriebseinnahmen = einnahmen.reduce((summe, { amount }) => summe + amount, 0);
  if (betriebseinnahmen < 0) return { status: "nicht-unterstuetzt", grund: "betriebseinnahmen" };

  const hinweise = zeilen.flatMap(({ key }) => {
    const { hinweis } = EUER_ZUORDNUNG_AT[key];
    return hinweis === undefined ? [] : [{ zeile: key, hinweis }];
  });
  return {
    status: "uebernommen",
    betriebseinnahmen,
    ausgaben: zeilen.flatMap((zeile) => {
      const { art } = EUER_ZUORDNUNG_AT[zeile.key];
      if (art === "betriebseinnahme" || art === "entfaellt" || art === "nicht-unterstuetzt") return [];
      return [{ id: zeile.key, art, betrag: betragAT(zeile, euer), abzugsjahr: euer.year }];
    }),
    hinweise: euer.geschenkeNichtAbziehbar === 0 ? hinweise : [...hinweise, GESCHENKE_UEBER_GRENZE],
  };
}
