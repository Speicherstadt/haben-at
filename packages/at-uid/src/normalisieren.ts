// Formate: https://www.gov.uk/guidance/vat-on-movements-of-goods-between-northern-ireland-and-the-eu#para1618
// XI verwendet die britische Registrierungsnummer mit dem Präfix XI.
const formate = {
  AT: /^U\d{8}$/,
  BE: /^\d{10}$/,
  BG: /^\d{9,10}$/,
  CY: /^\d{8}[A-Z]$/,
  CZ: /^\d{8,10}$/,
  DE: /^\d{9}$/,
  DK: /^\d{8}$/,
  EE: /^\d{9}$/,
  EL: /^\d{9}$/,
  ES: /^(?:[A-Z]\d{8}|\d{8}[A-Z]|[A-Z]\d{7}[A-Z])$/,
  FI: /^\d{8}$/,
  FR: /^[0-9A-HJ-NP-Z]{2}\d{9}$/,
  HR: /^\d{11}$/,
  HU: /^\d{8}$/,
  IE: /^(?:\d{7}[A-Z]{1,2}|\d[A-Z+*]\d{5}[A-Z])$/,
  IT: /^\d{11}$/,
  LT: /^(?:\d{9}|\d{12})$/,
  LU: /^\d{8}$/,
  LV: /^\d{11}$/,
  MT: /^\d{8}$/,
  NL: /^\d{9}B\d{2}$/,
  PL: /^\d{10}$/,
  PT: /^\d{9}$/,
  RO: /^\d{2,10}$/,
  SE: /^\d{10}01$/,
  SI: /^\d{8}$/,
  SK: /^\d{10}$/,
  XI: /^\d{9}(?:\d{3})?$/,
};

export type ViesLand = keyof typeof formate;

export interface ViesUid {
  uid: string;
  land: ViesLand;
  nummer: string;
}

/** Leerraum und innere Punkte sind Schreibtrennzeichen. + und * bleiben für Irland erhalten. */
export function normalisiereUid(eingabe: string): string | null {
  const text = eingabe.trim();
  if (!/^[a-z]{2}[\s.]*[a-z0-9+*]+(?:[\s.]+[a-z0-9+*]+)*$/i.test(text)) return null;
  const uid = text.toUpperCase().replace(/[\s.]/g, "");
  return uid.startsWith("GR") ? `EL${uid.slice(2)}` : uid;
}

function istViesLand(land: string): land is ViesLand {
  return Object.hasOwn(formate, land);
}

/** Prüft die Schreibweise und Länderkennung ohne Registerabfrage oder Prüfziffern. */
export function pruefeUidFormat(eingabe: string): ViesUid | null {
  const uid = normalisiereUid(eingabe);
  if (!uid) return null;
  const land = uid.slice(0, 2);
  const nummer = uid.slice(2);
  return istViesLand(land) && formate[land].test(nummer) ? { uid, land, nummer } : null;
}
