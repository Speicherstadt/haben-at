import { kalenderjahr } from "@haben/core";
import { gesetzte, istU30Kennzahl, merkmale, summe, type U30Betraege, type U30Kennzahl } from "./kennzahlen.ts";
import type { U30 } from "./u30.ts";
import { istUvaZeitraum, uvaMonate } from "./zeitraum.ts";

export interface UvaFehler {
  readonly regel: string;
  /** Meldung für den Nutzer; bei den Prüfregeln des BMF deren Wortlaut */
  readonly text: string;
  readonly kennzahlen: readonly string[];
}

/** Größter Betrag der XSD in Cent: 9.999.999.999.999,99 € */
const HOECHSTBETRAG = 999_999_999_999_999;
/** Erster Monat, für den eine XSD des BMF hinterlegt ist */
const AELTESTER_MONAT = "2022-01";
const FASTNR_VON = 10_000_010;
const FASTNR_BIS = 989_999_999;
/** Alle Steuerzeichen, einzelne Surrogate, U+FFFE und U+FFFF: enger als XML 1.0 (Abschnitt 2.2), in einer Kennung braucht sie niemand */
const NICHT_ERLAUBT = /[\p{Cc}\p{Cs}\uFFFE\uFFFF]/u;

const STEUERBAR: readonly U30Kennzahl[] = ["000", "001"];
const STEUERFREI: readonly U30Kennzahl[] = ["011", "012", "015", "016", "017", "018", "019", "020"];
const VERSTEUERT: readonly U30Kennzahl[] = ["006", "007", "022", "029", "037", "052", "124"];
const ERWERBE: readonly U30Kennzahl[] = ["008", "072", "073", "088", "125"];

/** Vorsteuer aus übergegangener Steuerschuld: nur mit der Steuerschuld und höchstens in ihrer Höhe */
const VORSTEUER_ZU_SCHULD: readonly { vorsteuer: U30Kennzahl; schuld: U30Kennzahl; text: string }[] = [
  {
    vorsteuer: "066",
    schuld: "057",
    text: "Vorsteuern betreffend die Steuerschuld gem. § 19 Abs. 1, § 19 Abs. 1c und Art. 25 Abs. 5 können nur bei Vorliegen einer oben zitierten Steuerschuld geltend gemacht werden und dürfen nicht höher sein als diese Steuerschuld.",
  },
  {
    vorsteuer: "082",
    schuld: "048",
    text: "Vorsteuern betreffend die Steuerschuld gem. § 19 Abs. 1a (Bauleistungen) können nur bei Vorliegen einer Steuerschuld gem. § 19 Abs. 1a (Bauleistungen) geltend gemacht werden und dürfen betragsmäßig nicht höher sein als diese Steuerschuld.",
  },
  {
    vorsteuer: "087",
    schuld: "044",
    text: "Vorsteuern betreffend die Steuerschuld gem. § 19 Abs. 1b können nur bei Vorliegen einer Steuerschuld gem. § 19 Abs. 1b geltend gemacht werden und dürfen betragsmäßig nicht höher sein als diese Steuerschuld.",
  },
  {
    vorsteuer: "089",
    schuld: "032",
    text: "Vorsteuern betreffend Steuerschuld gem. § 19 Abs. 1d (Schrott und Abfallstoffe) können nur bei Vorliegen einer Steuerschuld gem. § 19 Abs. 1d geltend gemacht werden und dürfen betragsmäßig nicht höher sein als diese Steuerschuld.",
  },
];

/** 9 Ziffern im Wertebereich der XSD. Ob die Nummer vergeben ist, weiß nur FinanzOnline. */
export const istFastnr = (text: string): boolean => /^[0-9]{9}$/.test(text) && Number(text) >= FASTNR_VON && Number(text) <= FASTNR_BIS;

const fehlerWenn = (verletzt: boolean, regel: string, text: string, kennzahlen: readonly string[] = []): UvaFehler[] =>
  verletzt ? [{ regel, text, kennzahlen }] : [];

/** Wohin ein negativer Betrag gehört: „Entgeltsänderungen in der Umsatzsteuervoranmeldung“ des BMF, Abschnitte 1 und 2 */
function statt(kennzahl: U30Kennzahl): string {
  // Zählt in der Zahllast wie Steuer, betrifft aber den Vorsteuerabzug; verrechnet bleibt die Zahllast gleich
  if (kennzahl === "062") return "Hier ist 0 einzutragen und der Betrag mit der Vorsteuer zu verrechnen, zu der er gehört, etwa in Kennzahl 060.";
  if (kennzahl === "000" || kennzahl === "070") {
    // Der Rat zu den anderen Kennzahlen erhöht die Summe schon, hier käme die Minderung sonst doppelt dazu
    return "Zuerst sind die negativen Kennzahlen zu berichtigen, aus denen sich diese Summe ergibt; sie ändert sich dabei mit.";
  }
  // Zählt neben 000 zur Summe der steuerbaren Umsätze; verrechnet bleibt sie gleich
  if (kennzahl === "001") return "Hier ist 0 einzutragen und Kennzahl 000 um den Betrag ohne Minuszeichen zu verringern.";
  // Die Summe enthält die Minderung schon und muss mit der auf 0 gesetzten Kennzahl wieder aufgehen
  const summenkennzahl = [...ERWERBE, "071"].includes(kennzahl) ? "070" : "000";
  const mitSumme = `Hier ist 0 einzutragen und die Summe in Kennzahl ${summenkennzahl} um denselben Betrag zu erhöhen`;
  switch (merkmale(kennzahl).wirkung.art) {
    case "bemessung":
      return `${mitSumme}; die Steuer darauf gehört als Berichtigung in Kennzahl 090.`;
    case "steuer":
      return "Hier ist 0 einzutragen und der Steuerbetrag als Berichtigung in Kennzahl 090.";
    case "vorsteuer":
      return "Hier ist 0 einzutragen und die Berichtigung der Vorsteuer in Kennzahl 067.";
    case "angabe":
      return ["021", "071", ...STEUERFREI].includes(kennzahl) ? `${mitSumme}.` : "Hier ist 0 einzutragen.";
  }
}

/** Wertebereiche der XSD je Kennzahl */
function pruefeBetraege(betraege: U30Betraege): UvaFehler[] {
  return Object.entries(betraege).flatMap(([kennzahl, betrag]) => {
    if (!istU30Kennzahl(kennzahl)) return fehlerWenn(true, "kennzahl-unbekannt", `Die Kennzahl ${kennzahl} gibt es in der U30 nicht.`, [kennzahl]);
    if (betrag === undefined) return [];
    if (!Number.isSafeInteger(betrag) || Math.abs(betrag) > HOECHSTBETRAG) {
      return fehlerWenn(true, "betrag", `Kennzahl ${kennzahl}: Der Betrag muss in ganzen Cent angegeben sein und darf höchstens 15 Stellen haben.`, [kennzahl]);
    }
    return fehlerWenn(betrag < 0 && !merkmale(kennzahl).negativErlaubt, "betrag-negativ", `Kennzahl ${kennzahl} darf nicht negativ sein. ${statt(kennzahl)}`, [
      kennzahl,
    ]);
  });
}

function pruefeAngaben({ fastnr, vst, kundeninfo }: U30): UvaFehler[] {
  return [
    ...fehlerWenn(!istFastnr(fastnr), "fastnr", "Die Finanzamts- und Steuernummer muss aus 9 Ziffern bestehen und gültig sein."),
    // XSD: [0-9]{1}[0-9,a-z,A-Z]{0,3}, das Komma eingeschlossen
    ...fehlerWenn(
      vst !== undefined && !/^[0-9][0-9,a-zA-Z]{0,3}$/.test(vst),
      "vst",
      "Die Ziffer des § 6 Abs. 1 beginnt mit einer Zahl und hat höchstens 4 Zeichen.",
    ),
    ...fehlerWenn(
      kundeninfo !== undefined && (Array.from(kundeninfo).length > 50 || NICHT_ERLAUBT.test(kundeninfo)),
      "kundeninfo",
      "Die Kundeninfo darf höchstens 50 Zeichen und keine Steuerzeichen haben.",
    ),
  ];
}

function pruefeZeitraum({ zeitraum, betraege }: U30, heute: string): UvaFehler[] {
  if (!istUvaZeitraum(zeitraum)) return fehlerWenn(true, "zeitraum", "Unzulässiger Zeitraum");
  const { von, bis } = uvaMonate(zeitraum);
  const laufendesJahr = kalenderjahr(heute);
  const zuFrueh = gesetzte(betraege).flatMap(([kennzahl, betrag]) => (betrag !== 0 && von < (merkmale(kennzahl)?.ab ?? von) ? [kennzahl] : []));
  return [
    ...fehlerWenn(!(zeitraum.jahr >= laufendesJahr - 5 && zeitraum.jahr <= laufendesJahr), "zeitraum", "Unzulässiger Zeitraum"),
    ...fehlerWenn(bis >= heute.slice(0, 7), "zeitraum-laufend", "Kalendermonat/Kalendervierteljahr muss vor dem laufenden Zeitraum sein."),
    ...fehlerWenn(von < AELTESTER_MONAT, "zeitraum-nicht-unterstuetzt", "Voranmeldungen für Zeiträume vor 2022 unterstützt Haben AT nicht."),
    ...fehlerWenn(zuFrueh.length > 0, "kennzahl-zeitraum", "Die Kennzahlen 124 und 125 sind erst für Zeiträume ab 07/2026 bzw. 07-09/2026 zulässig.", zuFrueh),
  ];
}

function pruefeUmsaetze({ betraege, vst }: U30): UvaFehler[] {
  const steuerbar = summe(betraege, STEUERBAR) - summe(betraege, ["021"]);
  const steuerfrei = summe(betraege, STEUERFREI);
  return [
    ...fehlerWenn(betraege["000"] === undefined, "umsatz-fehlt", "Es muss ein steuerbarer Umsatz (KZ 000) eingegeben werden. Der Wert Null ist zulässig.", [
      "000",
    ]),
    ...fehlerWenn(steuerfrei > steuerbar, "steuerfrei", "Die Summe der steuerfreien Umsätze ist größer als die Summe der steuerbaren Umsätze.", [
      ...STEUERBAR,
      "021",
      ...STEUERFREI,
    ]),
    ...fehlerWenn(
      summe(betraege, VERSTEUERT) !== steuerbar - steuerfrei,
      "versteuert",
      "Die Summe der steuerbaren Umsätze abzüglich der Summe der steuerfreien Umsätze ist ungleich der Summe der zu versteuernden Umsätze.",
      [...STEUERBAR, "021", ...STEUERFREI, ...VERSTEUERT],
    ),
    ...fehlerWenn(
      Boolean(betraege["020"]) && vst === undefined,
      "vst-fehlt",
      "Für die Geltendmachung von übrigen steuerfreien Umsätzen ohne Vorsteuerabzug ist die entsprechende Ziffer des § 6 Abs. 1 anzugeben.",
      ["020"],
    ),
    ...fehlerWenn(
      !betraege["020"] && vst !== undefined,
      "vst-ohne-betrag",
      "Bei Angabe einer Ziffer des § 6 Abs. 1 ist auch der entsprechende Betrag des steuerfreien Umsatzes ohne Vorsteuerabzug anzugeben.",
      ["020"],
    ),
  ];
}

function pruefeErwerbe({ betraege }: U30): UvaFehler[] {
  const steuerbar = betraege["070"] ?? 0;
  const steuerfrei = betraege["071"] ?? 0;
  return [
    ...fehlerWenn(
      betraege["070"] === undefined && Boolean(betraege["065"] || betraege["071"]),
      "erwerb-fehlt",
      "Vorsteuern aus innergemeinschaftlichen Erwerben und/oder steuerfreie innergemeinschaftliche Erwerbe gem. Art 6 Abs. 2 können nur geltend gemacht werden, wenn steuerbare innergemeinschaftliche Erwerbe vorhanden sind.",
      ["065", "070", "071"],
    ),
    ...fehlerWenn(
      steuerfrei > steuerbar,
      "erwerb-steuerfrei",
      "Die steuerfreien innergemeinschaftlichen Erwerbe gem. Art 6 Abs. 2 sind größer als die steuerbaren innergemeinschaftlichen Erwerbe.",
      ["070", "071"],
    ),
    ...fehlerWenn(
      summe(betraege, ERWERBE) !== steuerbar - steuerfrei,
      "erwerb-versteuert",
      "Die steuerbaren innergemeinschaftlichen Erwerbe abzüglich der steuerfreien innergemeinschaftlichen Erwerbe gem. Art 6 Abs. 2 sind ungleich der Summe der steuerpflichtigen innergemeinschaftlichen Erwerbe.",
      ["070", "071", ...ERWERBE],
    ),
  ];
}

function pruefeVorsteuer({ betraege, are, berichtigung }: U30): UvaFehler[] {
  return [
    ...VORSTEUER_ZU_SCHULD.flatMap(({ vorsteuer, schuld, text }) =>
      fehlerWenn((betraege[vorsteuer] ?? 0) > (betraege[schuld] ?? 0), `vorsteuer-${vorsteuer}`, text, [vorsteuer, schuld]),
    ),
    ...fehlerWenn(
      Boolean(are && berichtigung),
      "are-berichtigung",
      "Bei der Berichtigung ist der Antrag zur Verwendung des Überschusses zur Abdeckung von Abgaben nicht möglich.",
    ),
  ];
}

/**
 * Prüft eine Voranmeldung wie FinanzOnline: die Wertebereiche der XSD und die Regeln aus „Prüfungen
 * Umsatzsteuervoranmeldung ab 7/2026“. Eine leere Liste heißt: nichts gefunden. Nicht prüfbar sind das Umsatzsteuersignal
 * und ob für den Zeitraum schon eine Voranmeldung, eine Festsetzung oder ein Jahresbescheid besteht; das meldet erst das
 * Protokoll.
 *
 * @param heute heutiges Datum in Österreich als `JJJJ-MM-TT`
 */
export function pruefeU30(u30: U30, heute: string): UvaFehler[] {
  return [
    ...pruefeZeitraum(u30, heute),
    ...pruefeAngaben(u30),
    ...pruefeBetraege(u30.betraege),
    ...pruefeUmsaetze(u30),
    ...pruefeErwerbe(u30),
    ...pruefeVorsteuer(u30),
  ];
}
