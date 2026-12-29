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
  einnahmenKleinunternehmer: nichtUnterstuetzt("Bei Kleinunternehmern braucht der Vergleich die Umsatzsteuer, die in den Ausgaben enthalten ist"),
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

const NICHT_AUS_BEFREIUNG = nichtUnterstuetzt(
  "Stammt nicht aus der Befreiung, sondern etwa aus Regelbesteuerung in diesem oder einem früheren Jahr oder aus dem Privatanteil bei Reverse Charge; das ist nicht unterstützt",
);

/** Was bei Kleinunternehmern anders ist: Umsatzsteuer ist kein durchlaufender Posten (EStR 2000 Rz 754, 757). */
const ZUORDNUNG_KLEINUNTERNEHMER: typeof EUER_ZUORDNUNG_AT = {
  ...EUER_ZUORDNUNG_AT,
  einnahmenKleinunternehmer: EINNAHME,
  einnahmenSteuerpflichtig: NICHT_AUS_BEFREIUNG,
  einnahmenSteuerfrei: NICHT_AUS_BEFREIUNG,
  vereinnahmteUst: NICHT_AUS_BEFREIUNG,
  ustEntnahmen: NICHT_AUS_BEFREIUNG,
  erstatteteUst: NICHT_AUS_BEFREIUNG,
  vorsteuer: NICHT_AUS_BEFREIUNG,
  gezahlteUst: offen(
    "Etwa aus Reverse Charge; durch eine Ausgabe der Art Umsatzsteuer ersetzen, soweit sie auf laufende Betriebsausgaben entfällt, bei Anlagen und Jahren mit Regelbesteuerung ist sie zu klären",
  ),
};

const OHNE_UMSATZSTEUER: readonly EuerLineKey[] = ["schuldzinsen", "schuldzinsenAnlage", "ausgabe:kfzSteuer", "steuerNebenleistungen"];

/** Die Umsatzsteuer gehört hier zu den Anschaffungskosten (§ 6 Z 11 EStG 1988). Ob sie neben der Pauschale zählt, ist ungeklärt (README). */
const ANLAGEN: readonly EuerLineKey[] = ["afa", "gwg", "sammelposten", "restbuchwert", "ausgabe:hardware"];
const ANLAGEN_UNGEKLAERT =
  "Ob die enthaltene Umsatzsteuer bei Kleinunternehmern neben der Pauschale abziehbar ist, ist ungeklärt; sie ist nicht zusätzlich angesetzt";
const UMSATZSTEUER_FEHLT = "Die Angabe zur enthaltenen Umsatzsteuer fehlt; ohne Umsatzsteuer 0 angeben";

export interface ZeilenhinweisAT {
  zeile: EuerLineKey;
  hinweis: string;
}

type EuerAusgabe = VergleichsAusgabeAT & { id: EuerLineKey | `umsatzsteuer:${EuerLineKey}` };

/** Je Zeile der EÜR ein Teil ihres Betrags. */
export type Teilbetraege = Readonly<Partial<Record<EuerLineKey, Cents>>>;

export type VergleichsangabenEingabeAT =
  | { euer: EuerResult; vollerVorsteuerabzug: boolean; kleinunternehmer?: undefined }
  | {
      euer: EuerResult;
      /** Das ganze Jahr Kleinunternehmer (§ 6 Abs. 1 Z 27 UStG 1994). `umsatzsteuer`: tatsächlich gezahlte Umsatzsteuer, die in der Zeile enthalten ist. */
      kleinunternehmer: { umsatzsteuer: Teilbetraege };
      vollerVorsteuerabzug?: undefined;
    };

export type VergleichsangabenAusEuerAT =
  | {
      status: "uebernommen";
      betriebseinnahmen: Cents;
      /** Die Kennung ist die Zeile der EÜR, bei der daraus herausgerechneten Umsatzsteuer mit „umsatzsteuer:“ davor. */
      ausgaben: readonly EuerAusgabe[];
      /** Was an übernommenen Zeilen offen oder zu prüfen ist, und nicht enthaltene Geschenke über 50 €. */
      hinweise: readonly ZeilenhinweisAT[];
    }
  | { status: "nicht-unterstuetzt"; grund: "vorsteuerabzug" | "betriebseinnahmen" }
  | { status: "nicht-unterstuetzt"; grund: "zeilen"; zeilen: readonly ZeilenhinweisAT[] }
  /** Ohne `zeile` fehlt `umsatzsteuer` ganz. */
  | { status: "ungueltige-eingabe"; feld: "umsatzsteuer"; zeile?: EuerLineKey };

const GUTSCHRIFT = "Die Gutschriften übersteigen die Ausgaben des Jahres; ob sie eine Betriebseinnahme sind, ist ungeklärt";

const GESCHENKE_UEBER_GRENZE: ZeilenhinweisAT = {
  zeile: "ausgabe:geschenkeNichtAbziehbar",
  hinweis: "Nicht enthalten: Geschenke über 50 €; die Grenze gibt es in Österreich nicht, abziehbar sind sie als Werbung oder Entgelt",
};

/** Haben zieht Bewirtung zu 70 % ab und nennt den Rest daneben. */
const ganzerBetrag = ({ key, amount }: EuerLine, { bewirtungNichtAbziehbar }: EuerResult): Cents =>
  key === "ausgabe:bewirtung" ? amount + bewirtungNichtAbziehbar : amount;

/** In Österreich ist Bewirtung in der Regel zur Hälfte abziehbar (§ 20 Abs. 1 Z 3 EStG 1988), auch die Umsatzsteuer darauf. */
const abziehbar = (key: EuerLineKey, betrag: Cents): Cents => (key === "ausgabe:bewirtung" ? roundHalfAwayFromZero(betrag / 2) : betrag);

function hindernis(zeile: EuerLine, { art, hinweis }: EuerZuordnungAT, euer: EuerResult): string | null {
  if (art === "nicht-unterstuetzt") return hinweis;
  const betrag = abziehbar(zeile.key, ganzerBetrag(zeile, euer));
  return betrag < 0 && art !== "betriebseinnahme" && art !== "entfaellt" ? GUTSCHRIFT : null;
}

/** Die erste Zeile, deren Teil kein Betrag in ganzen Cent, negativ oder höher als `hoechstens` ist. */
export function ungueltigerTeilbetrag(teile: Teilbetraege, hoechstens: (zeile: EuerLineKey) => Cents): EuerLineKey | undefined {
  return (Object.keys(teile) as EuerLineKey[]).find((zeile) => {
    const teil = teile[zeile];
    return teil !== undefined && (!Number.isSafeInteger(teil) || teil < 0 || teil > hoechstens(zeile));
  });
}

/** Umsatzsteuer gibt es nur zu Ausgaben, höchstens die ganze Zeile. */
function ungueltigeUmsatzsteuer(umsatzsteuer: Teilbetraege, euer: EuerResult): EuerLineKey | undefined {
  return ungueltigerTeilbetrag(umsatzsteuer, (key) => {
    const zeile = euer.ausgaben.find((ausgabe) => ausgabe.key === key);
    return zeile ? ganzerBetrag(zeile, euer) : 0;
  });
}

/**
 * Bei Kleinunternehmern zählt neben der Pauschale die tatsächliche Umsatzsteuer auf abgegoltene Ausgaben (EStR 2000 Rz 4131).
 * Fehlt die Angabe, bleibt die Zeile offen. Das ist eine Vorsichtsregel dieses Pakets: Mit 0 € wäre der pauschale Gewinn womöglich zu hoch.
 */
function teileAbgegoltene(key: EuerLineKey, betrag: Cents, umsatzsteuer: Teilbetraege, abzugsjahr: number): { ausgaben: EuerAusgabe[]; hinweis?: string } {
  const ganz: EuerAusgabe = { id: key, art: "abgegolten", betrag, abzugsjahr };
  if (ANLAGEN.includes(key)) return { ausgaben: [ganz], hinweis: ANLAGEN_UNGEKLAERT };
  const enthalten = umsatzsteuer[key] ?? (OHNE_UMSATZSTEUER.includes(key) ? 0 : undefined);
  if (enthalten === undefined) return { ausgaben: [{ ...ganz, art: "unbekannt" }], hinweis: UMSATZSTEUER_FEHLT };
  const steuer = abziehbar(key, enthalten);
  if (steuer === 0) return { ausgaben: [ganz] };
  return {
    ausgaben: [
      { ...ganz, betrag: betrag - steuer },
      { id: `umsatzsteuer:${key}`, art: "umsatzsteuer", betrag: steuer, abzugsjahr },
    ],
  };
}

function uebernimm(zeile: EuerLine, { art, hinweis }: EuerZuordnungAT, euer: EuerResult, umsatzsteuer?: Teilbetraege) {
  const { key } = zeile;
  const betrag = abziehbar(key, ganzerBetrag(zeile, euer));
  const hinweise = hinweis === undefined ? [] : [{ zeile: key, hinweis }];
  if (art === "betriebseinnahme" || art === "entfaellt" || art === "nicht-unterstuetzt") return { ausgaben: [], hinweise };
  if (art !== "abgegolten" || !umsatzsteuer) return { ausgaben: [{ id: key, art, betrag, abzugsjahr: euer.year }], hinweise };
  const geteilt = teileAbgegoltene(key, betrag, umsatzsteuer, euer.year);
  return { ausgaben: geteilt.ausgaben, hinweise: geteilt.hinweis === undefined ? hinweise : [...hinweise, { zeile: key, hinweis: geteilt.hinweis }] };
}

/**
 * Betriebseinnahmen und Ausgaben für `vergleicheBasispauschalierungAT` aus der EÜR eines Einzelunternehmens: mit vollem
 * Vorsteuerabzug nach dem Nettosystem, bei Kleinunternehmern samt Umsatzsteuer. Andere Umsätze, die den Vorsteuerabzug
 * ausschließen, nennt die EÜR nicht getrennt (EStR 2000 Rz 754). Umfang im README.
 */
export function vergleichsangabenAusEuerAT({ euer, vollerVorsteuerabzug, kleinunternehmer }: VergleichsangabenEingabeAT): VergleichsangabenAusEuerAT {
  if (!kleinunternehmer && vollerVorsteuerabzug !== true) return { status: "nicht-unterstuetzt", grund: "vorsteuerabzug" };
  const zuordnung = kleinunternehmer ? ZUORDNUNG_KLEINUNTERNEHMER : EUER_ZUORDNUNG_AT;
  const umsatzsteuer = kleinunternehmer?.umsatzsteuer;
  // Sonst zählte jede Zeile wie bei vollem Vorsteuerabzug als ganz abgegolten
  if (kleinunternehmer && !umsatzsteuer) return { status: "ungueltige-eingabe", feld: "umsatzsteuer" };
  const zeilen = [...euer.einnahmen, ...euer.ausgaben].filter(({ amount }) => amount !== 0);
  const hindernisse = zeilen.flatMap((zeile) => {
    const hinweis = hindernis(zeile, zuordnung[zeile.key], euer);
    return hinweis === null ? [] : [{ zeile: zeile.key, hinweis }];
  });
  if (hindernisse.length > 0) return { status: "nicht-unterstuetzt", grund: "zeilen", zeilen: hindernisse };
  const ungueltig = umsatzsteuer && ungueltigeUmsatzsteuer(umsatzsteuer, euer);
  if (ungueltig) return { status: "ungueltige-eingabe", feld: "umsatzsteuer", zeile: ungueltig };

  const einnahmen = zeilen.filter(({ key }) => zuordnung[key].art === "betriebseinnahme");
  const betriebseinnahmen = einnahmen.reduce((summe, { amount }) => summe + amount, 0);
  if (betriebseinnahmen < 0) return { status: "nicht-unterstuetzt", grund: "betriebseinnahmen" };

  const uebernommen = zeilen.map((zeile) => uebernimm(zeile, zuordnung[zeile.key], euer, umsatzsteuer));
  const hinweise = uebernommen.flatMap((zeile) => zeile.hinweise);
  return {
    status: "uebernommen",
    betriebseinnahmen,
    ausgaben: uebernommen.flatMap(({ ausgaben }) => ausgaben),
    hinweise: euer.geschenkeNichtAbziehbar === 0 ? hinweise : [...hinweise, GESCHENKE_UEBER_GRENZE],
  };
}
