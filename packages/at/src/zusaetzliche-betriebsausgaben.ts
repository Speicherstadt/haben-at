import { type Cents, roundHalfAwayFromZero } from "@haben/core";
import { BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT, type BasispauschalierungRechtsstandAT } from "./basispauschalierung-saetze.ts";

const ARTEN = [
  "waren",
  "loehne",
  "fremdloehne",
  "pflichtversicherung",
  "ersetzte-reisekosten",
  "oeffi-zeitkarte",
  "arbeitsplatzpauschale",
  "umsatzsteuer",
  "abgegolten",
  "steuerberatung",
  "unbekannt",
] as const;

export interface ZusaetzlicheAusgabeAT {
  id: string;
  /**
   * Fachlich bestätigte Einordnung, „unbekannt“, wenn sie offen ist. Was unter welche Art fällt, steht im README.
   * https://findok.bmf.gv.at/findok/volltext?segmentId=29747bc1-a59d-4672-8e44-336bc1bf18f6 (EStR 2000 Rz 4116 bis 4127b)
   */
  art: (typeof ARTEN)[number];
  /**
   * Tatsächliche Kosten, bei der Zeitkarte die ganzen, beim Arbeitsplatzpauschale der zustehende Betrag. Beim Nettosystem ohne
   * abziehbare Vorsteuer, beim Bruttosystem und bei Kleinunternehmern einschließlich Umsatzsteuer (EStR 2000 Rz 4130, 4131).
   * Ohne Umsatzsteuer sind „abgegolten“ und beim Bruttosystem ersetzte Reisekosten und Steuerberatung: Sie ist dort eine eigene Ausgabe.
   * https://findok.bmf.gv.at/findok/volltext?segmentId=f157be22-9d14-433f-ae42-7ad0b8178f05
   */
  betrag: Cents;
  /**
   * Jahr, in dem die Ausgabe nach § 19 EStG 1988 abgeflossen ist, beim Arbeitsplatzpauschale das Wirtschaftsjahr, bei
   * Abschreibungen und verteilten Ausgaben das Jahr, für das sie abziehbar sind.
   */
  abzugsjahr: number;
}

export interface ZusaetzlicheAusgabeEntscheidungAT {
  id: string;
  status: "abziehbar" | "abgegolten" | "sonderausgabe" | "nicht-mehr-abziehbar" | "anderes-jahr";
  abziehbar: Cents;
}

type UngueltigeEingabe = {
  status: "ungueltige-eingabe";
  feld: "jahr" | "ausgaben" | "id" | "art" | "betrag" | "abzugsjahr" | "summe";
  ausgabeId?: string;
};

export type ZusaetzlicheBetriebsausgabenErgebnisAT =
  | { status: "berechnet"; rechtsstand: number; summe: Cents; ausgaben: readonly ZusaetzlicheAusgabeEntscheidungAT[] }
  | { status: "klaerungsbedarf"; grund: "art"; ausgabeIds: readonly string[] }
  | { status: "rechtsstand-nicht-unterstuetzt" }
  | UngueltigeEingabe;

/** Das Pauschale gilt für das ganze Wirtschaftsjahr und steht nur einmal zu (§ 4 Abs. 4 Z 8 EStG 1988). */
function pruefeArbeitsplatzpauschale(ausgaben: readonly ZusaetzlicheAusgabeAT[], stand: BasispauschalierungRechtsstandAT): UngueltigeEingabe | null {
  const [erstes, zweites] = ausgaben.filter(({ art, abzugsjahr }) => art === "arbeitsplatzpauschale" && abzugsjahr === stand.jahr);
  if (zweites) return { status: "ungueltige-eingabe", feld: "art", ausgabeId: zweites.id };
  if (erstes && stand.arbeitsplatzpauschale !== null && erstes.betrag > stand.arbeitsplatzpauschale) {
    return { status: "ungueltige-eingabe", feld: "betrag", ausgabeId: erstes.id };
  }
  return null;
}

function pruefeAusgaben(ausgaben: readonly ZusaetzlicheAusgabeAT[]): UngueltigeEingabe | null {
  const ids = new Set<string>();
  for (const ausgabe of ausgaben) {
    if (typeof ausgabe !== "object" || ausgabe === null) return { status: "ungueltige-eingabe", feld: "ausgaben" };
    const { id, art, betrag, abzugsjahr } = ausgabe;
    if (typeof id !== "string") return { status: "ungueltige-eingabe", feld: "id" };
    if (!id.trim() || ids.has(id)) return { status: "ungueltige-eingabe", feld: "id", ausgabeId: id };
    ids.add(id);
    if (!ARTEN.includes(art)) return { status: "ungueltige-eingabe", feld: "art", ausgabeId: id };
    if (!Number.isSafeInteger(betrag) || betrag < 0) return { status: "ungueltige-eingabe", feld: "betrag", ausgabeId: id };
    if (!Number.isSafeInteger(abzugsjahr)) return { status: "ungueltige-eingabe", feld: "abzugsjahr", ausgabeId: id };
  }
  return null;
}

/** Null, wenn die Einordnung einer Ausgabe dieses Jahres offen ist. */
export function entscheideAusgabe(
  { id, art, betrag, abzugsjahr }: ZusaetzlicheAusgabeAT,
  stand: BasispauschalierungRechtsstandAT,
): ZusaetzlicheAusgabeEntscheidungAT | null {
  if (abzugsjahr !== stand.jahr) return { id, status: "anderes-jahr", abziehbar: 0 };
  switch (art) {
    // § 17 Abs. 1 EStG 1988, EStR 2000 Rz 4117 bis 4127a
    case "waren":
    case "loehne":
    case "fremdloehne":
    case "pflichtversicherung":
    case "ersetzte-reisekosten":
    case "umsatzsteuer": // Rz 4131
      return { id, status: "abziehbar", abziehbar: betrag };
    case "abgegolten":
      return { id, status: "abgegolten", abziehbar: 0 };
    case "steuerberatung":
      // Weder Betriebsausgabe noch abgegolten (EStR 2000 Rz 4116a), sondern Sonderausgabe (§ 18 Abs. 1 Z 6 EStG 1988).
      return { id, status: "sonderausgabe", abziehbar: 0 };
    case "arbeitsplatzpauschale":
      return stand.arbeitsplatzpauschale === null ? { id, status: "nicht-mehr-abziehbar", abziehbar: 0 } : { id, status: "abziehbar", abziehbar: betrag };
    case "oeffi-zeitkarte":
      // § 17 Abs. 1 verweist nur auf § 4 Abs. 4 Z 5 zweiter Satz EStG 1988: 50 %, auch bei höherer betrieblicher Nutzung.
      return { id, status: "abziehbar", abziehbar: roundHalfAwayFromZero(betrag / 2) };
    case "unbekannt":
      return null;
  }
}

/**
 * Betriebsausgaben, die neben der Pauschale der Basispauschalierung abziehbar sind (§ 17 Abs. 1 EStG 1988), je Ausgabe und
 * als Summe für ein Veranlagungsjahr. Ist eine Ausgabe dieses Jahres nicht zugeordnet, gibt es keine Summe. Die Zulässigkeit
 * der Pauschalierung prüft die Funktion nicht.
 */
export function berechneZusaetzlicheBetriebsausgabenAT({
  jahr,
  ausgaben,
}: {
  jahr: number;
  ausgaben: readonly ZusaetzlicheAusgabeAT[];
}): ZusaetzlicheBetriebsausgabenErgebnisAT {
  if (!Number.isSafeInteger(jahr)) return { status: "ungueltige-eingabe", feld: "jahr" };
  const stand = BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT.find((rechtsstand) => rechtsstand.jahr === jahr);
  if (!stand) return { status: "rechtsstand-nicht-unterstuetzt" };
  if (!Array.isArray(ausgaben)) return { status: "ungueltige-eingabe", feld: "ausgaben" };
  const ungueltig = pruefeAusgaben(ausgaben) ?? pruefeArbeitsplatzpauschale(ausgaben, stand);
  if (ungueltig) return ungueltig;

  const ergebnisse = ausgaben.map((ausgabe) => entscheideAusgabe(ausgabe, stand));
  const offen = ausgaben.filter((_, i) => ergebnisse[i] === null);
  if (offen.length > 0) return { status: "klaerungsbedarf", grund: "art", ausgabeIds: offen.map(({ id }) => id) };

  const entscheidungen = ergebnisse.filter((ergebnis) => ergebnis !== null);
  const summe = entscheidungen.reduce((bisher, { abziehbar }) => bisher + abziehbar, 0);
  if (!Number.isSafeInteger(summe)) return { status: "ungueltige-eingabe", feld: "summe" };
  return { status: "berechnet", rechtsstand: jahr, summe, ausgaben: entscheidungen };
}
