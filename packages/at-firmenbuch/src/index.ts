export type { Anschrift, CodeText, Kurzinformation, Treffer } from "./antwort.ts";
export { type FirmenbuchAntwort, type FirmenbuchClient, type FirmenbuchClientOptionen, firmenbuchClient } from "./client.ts";
export { normalisiereFirmenbuchnummer } from "./firmenbuchnummer.ts";
export { FIRMENBUCH_URL, FIRMENBUCH_WSDL_URL } from "./soap.ts";
