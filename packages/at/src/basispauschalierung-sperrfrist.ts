import { BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT } from "./basispauschalierung-saetze.ts";

/**
 * § 17 Abs. 3 EStG 1988: neuerliche Pauschalierung „frühestens nach Ablauf von fünf Wirtschaftsjahren“. Das
 * Wechseljahr ist das erste, wie im Beispiel des BMF im USP: Wechsel 2025, Rückkehr 2030.
 * https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=17
 * https://www.usp.gv.at/themen/steuern-finanzen/steuerliche-gewinnermittlung/weitere-informationen-zur-steuerlichen-gewinnermittlung/pauschalierung-weitere-infos/basispauschalierung-einkommensteuer.html
 */
const SPERRFRIST_WIRTSCHAFTSJAHRE = 5;

const ARTEN = [
  "basispauschalierung",
  "einnahmen-ausgaben-rechnung",
  "buchfuehrung",
  "kleinunternehmerpauschalierung",
  "noch-kein-betrieb",
  "unbekannt",
] as const;
const WECHSELGRUENDE = ["freiwillig", "umsatzgrenze", "unbekannt"] as const;

/**
 * „Umsatzgrenze“ nur, wenn der Umsatz des Jahres vor dem Wechsel die Grenze des Wechseljahres überschritten hat (§ 17 Abs. 2 Z 2
 * EStG 1988). „Unbekannt“ auch bei einem anderen Zwang: EStR 2000 Rz 4134 nennt ausdrücklich nur Umsatzgrenzen.
 */
export type BasispauschalierungWechselgrundAT = (typeof WECHSELGRUENDE)[number];

export interface GewinnermittlungJahrAT {
  jahr: number;
  /**
   * Gewinnermittlung, die der Besteuerung des Jahres endgültig zugrunde liegt, nach einem Rücktritt also die neue. Was unter
   * welche Art fällt, steht im README.
   */
  art: (typeof ARTEN)[number];
  /** Zählt nur im ersten Jahr nach der Basispauschalierung. Fehlt er dort, gilt er als unbekannt. */
  wechselgrund?: BasispauschalierungWechselgrundAT;
}

export interface BasispauschalierungSperrfristOffenAT {
  jahr: number;
  grund: "vorgeschichte" | "wechselgrund" | "kleinunternehmerpauschalierung";
}

type SperrfristErgebnis =
  | { status: "keine-sperrfrist" }
  | { status: "gesperrt"; wechseljahr: number; fruehesteRueckkehr: number }
  | { status: "klaerungsbedarf"; offen: readonly BasispauschalierungSperrfristOffenAT[] }
  | { status: "rechtsstand-nicht-unterstuetzt" };

type UngueltigeVorgeschichte = {
  status: "ungueltige-eingabe";
  feld: "vorgeschichte" | "vorgeschichte.jahr" | "vorgeschichte.art" | "vorgeschichte.wechselgrund";
};

export type BasispauschalierungSperrfristPruefungAT = SperrfristErgebnis | { status: "ungueltige-eingabe"; feld: "jahr" } | UngueltigeVorgeschichte;
export type BasispauschalierungWechselPruefungAT = SperrfristErgebnis | { status: "ungueltige-eingabe"; feld: "wechseljahr" | "wechselgrund" };

const hatRechtsstand = (jahr: number): boolean => BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT.some((rechtsstand) => rechtsstand.jahr === jahr);

function pruefeVorgeschichte(vorgeschichte: readonly GewinnermittlungJahrAT[]): UngueltigeVorgeschichte | null {
  if (!Array.isArray(vorgeschichte)) return { status: "ungueltige-eingabe", feld: "vorgeschichte" };
  const jahre = new Set<number>();
  for (const eintrag of vorgeschichte) {
    if (typeof eintrag !== "object" || eintrag === null) return { status: "ungueltige-eingabe", feld: "vorgeschichte" };
    const { jahr, art, wechselgrund } = eintrag;
    if (!Number.isSafeInteger(jahr) || jahre.has(jahr)) return { status: "ungueltige-eingabe", feld: "vorgeschichte.jahr" };
    jahre.add(jahr);
    if (!ARTEN.includes(art)) return { status: "ungueltige-eingabe", feld: "vorgeschichte.art" };
    if (wechselgrund !== undefined && !WECHSELGRUENDE.includes(wechselgrund)) return { status: "ungueltige-eingabe", feld: "vorgeschichte.wechselgrund" };
  }
  // Ob Jahre ohne Betrieb als Wirtschaftsjahre zählen, ist offen. Eine Unterbrechung darf deshalb nicht als „noch kein Betrieb“ durchgehen.
  const mitBetrieb = vorgeschichte.filter(({ art }) => art !== "noch-kein-betrieb" && art !== "unbekannt").map(({ jahr }) => jahr);
  const unterbrochen = vorgeschichte.some(({ art, jahr }) => art === "noch-kein-betrieb" && mitBetrieb.some((frueher) => frueher < jahr));
  return unterbrochen ? { status: "ungueltige-eingabe", feld: "vorgeschichte.art" } : null;
}

function wechselfolge(wechseljahr: number, wechselgrund: BasispauschalierungWechselgrundAT): SperrfristErgebnis {
  switch (wechselgrund) {
    case "freiwillig":
      return { status: "gesperrt", wechseljahr, fruehesteRueckkehr: wechseljahr + SPERRFRIST_WIRTSCHAFTSJAHRE };
    case "umsatzgrenze":
      return { status: "keine-sperrfrist" };
    case "unbekannt":
      return { status: "klaerungsbedarf", offen: [{ jahr: wechseljahr, grund: "wechselgrund" }] };
  }
}

/**
 * Folge der Gewinnermittlung eines Jahres für die Sperrfrist. Ein Übergang setzt voraus, dass gerade das Vorjahr pauschaliert
 * besteuert wurde (VwGH 21.9.2006, 2006/15/0041).
 * https://www.ris.bka.gv.at/Dokumente/Vwgh/JWT_2006150041_20060921X00/JWT_2006150041_20060921X00.html
 */
function folgeDesJahres({ jahr, art, wechselgrund = "unbekannt" }: GewinnermittlungJahrAT, vorjahr: GewinnermittlungJahrAT | undefined): SperrfristErgebnis {
  if (art === "unbekannt") return { status: "klaerungsbedarf", offen: [{ jahr, grund: "vorgeschichte" }] };
  if (vorjahr?.art !== "basispauschalierung") return { status: "keine-sperrfrist" };
  switch (art) {
    case "einnahmen-ausgaben-rechnung":
    case "buchfuehrung":
      return wechselfolge(jahr, wechselgrund);
    case "kleinunternehmerpauschalierung":
      // § 17 Abs. 3 nennt sie nicht, EStR 2000 Rz 4134 gibt die Rückkehr nur nach Überschreiten der Kleinunternehmergrenze frei.
      return { status: "klaerungsbedarf", offen: [{ jahr, grund: "kleinunternehmerpauschalierung" }] };
    default:
      return { status: "keine-sperrfrist" };
  }
}

/**
 * Prüft, ob die Basispauschalierung in einem Veranlagungsjahr durch die fünfjährige Sperrfrist ausgeschlossen ist (§ 17 Abs. 3
 * EStG 1988, EStR 2000 Rz 4133 und 4134). Maßgeblich sind die fünf Jahre davor, ein fehlendes gilt als unbekannt. Eine
 * feststehende Sperrfrist geht einer offenen Klärung vor. Die übrigen Voraussetzungen prüft die Funktion nicht.
 * https://findok.bmf.gv.at/findok/volltext?segmentId=e8863184-e3bb-465d-99c6-4b719f3b6a51
 */
export function pruefeBasispauschalierungSperrfristAT({
  jahr,
  vorgeschichte,
}: {
  jahr: number;
  vorgeschichte: readonly GewinnermittlungJahrAT[];
}): BasispauschalierungSperrfristPruefungAT {
  if (!Number.isSafeInteger(jahr)) return { status: "ungueltige-eingabe", feld: "jahr" };
  if (!hatRechtsstand(jahr)) return { status: "rechtsstand-nicht-unterstuetzt" };
  const ungueltig = pruefeVorgeschichte(vorgeschichte);
  if (ungueltig) return ungueltig;

  const davor = Array.from({ length: SPERRFRIST_WIRTSCHAFTSJAHRE }, (_, i): GewinnermittlungJahrAT => {
    const gesucht = jahr - SPERRFRIST_WIRTSCHAFTSJAHRE + i;
    return vorgeschichte.find((eintrag) => eintrag.jahr === gesucht) ?? { jahr: gesucht, art: "unbekannt" };
  });
  const folgen = davor.map((eintrag, i) => folgeDesJahres(eintrag, davor[i - 1]));
  const gesperrt = folgen.findLast((folge) => folge.status === "gesperrt");
  if (gesperrt) return gesperrt;
  const offen = folgen.flatMap((folge) => (folge.status === "klaerungsbedarf" ? folge.offen : []));
  return offen.length > 0 ? { status: "klaerungsbedarf", offen } : { status: "keine-sperrfrist" };
}

/**
 * Folge eines geplanten Wechsels von der Basispauschalierung zur vollständigen Einnahmen-Ausgaben-Rechnung oder zur
 * Buchführung, etwa für eine Warnung davor. Das Jahr vor dem Wechsel ist pauschaliert besteuert, sonst gibt es keinen Übergang.
 */
export function pruefeWechselVonBasispauschalierungAT({
  wechseljahr,
  wechselgrund,
}: {
  wechseljahr: number;
  wechselgrund: BasispauschalierungWechselgrundAT;
}): BasispauschalierungWechselPruefungAT {
  if (!Number.isSafeInteger(wechseljahr)) return { status: "ungueltige-eingabe", feld: "wechseljahr" };
  if (!WECHSELGRUENDE.includes(wechselgrund)) return { status: "ungueltige-eingabe", feld: "wechselgrund" };
  if (!hatRechtsstand(wechseljahr)) return { status: "rechtsstand-nicht-unterstuetzt" };
  return wechselfolge(wechseljahr, wechselgrund);
}
