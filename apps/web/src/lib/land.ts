import { LAND_AT } from "@haben/at";
import { LAND_DE, type Land } from "@haben/core";

/**
 * Das Land dieser Installation (#2359). In Haben gilt Deutschland (`LAND_DE`).
 * Ein Fork wie Haben AT ersetzt hier die länderspezifischen Felder über `{ ...LAND_DE, ... }`.
 *
 * Haben AT (haben-at#46): `VITE_HABEN_LAND=AT` wählt `LAND_AT` aus `packages/at`; Vite setzt den Wert beim Build im Server
 * und im Browser gleich ein. Vitest und die Bun-CLIs lesen ihn zur Laufzeit aus der Umgebung und aus `.env`. Die CI setzt
 * ihn nicht, dort gilt wie in Haben `LAND_DE`.
 */
export const land: Land = import.meta.env.VITE_HABEN_LAND === "AT" ? LAND_AT : LAND_DE;
