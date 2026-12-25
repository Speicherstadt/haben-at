/**
 * Firmenbuchnummer: höchstens sechs Ziffern und ein Prüfbuchstabe (Schnittstellenbeschreibung, Fault der Urkundensuche:
 * „max. 6 Ziffern plus Prüfzeichen“; XSD: „Firmenbuchnummer samt Prüfbuchstaben zB "160573m"“). Die Justiz schreibt sie
 * mal mit, mal ohne Leerzeichen („58468 h“), auf Belegen steht oft „FN“ davor. Den Prüfbuchstaben rechnet das Paket
 * nicht nach: Die Dokumentation nennt dafür keine Regel, das prüft das Firmenbuch selbst.
 */
export function normalisiereFirmenbuchnummer(eingabe: string): string | null {
  const fnr = eingabe.replace(/\s+/g, "").replace(/^fn/i, "").toLowerCase();
  return /^\d{1,6}[a-z]$/.test(fnr) ? fnr : null;
}
