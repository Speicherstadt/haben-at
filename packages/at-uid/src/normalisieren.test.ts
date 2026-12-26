import { describe, expect, it } from "vitest";
import { normalisiereUid, pruefeUidFormat } from "./index.ts";

describe("UID-Format", () => {
  it.each([
    ["de 123.456.789 ", "DE123456789"],
    [" ATU 1234 5678 ", "ATU12345678"],
    ["gr 123456789", "EL123456789"],
    ["XI123456789", "XI123456789"],
    ["ie1+23456a", "IE1+23456A"],
    ["IE1*23456A", "IE1*23456A"],
    ["FRAB123456789", "FRAB123456789"],
  ])("normalisiert %s", (eingabe, uid) => {
    expect(normalisiereUid(eingabe)).toBe(uid);
    expect(pruefeUidFormat(eingabe)).toMatchObject({ uid });
  });

  it.each(["", "123456789", "GB123456789", "ZZ123456789", "DE123", "DE123-456789", "DE12345678A", "A T U12345678", "DE123456789<", "deß123456789", "ATU."])(
    "weist %s lokal zurück",
    (eingabe) => expect(pruefeUidFormat(eingabe)).toBeNull(),
  );

  it.each([
    "ATU12345678",
    "BE0123456789",
    "BG1234567890",
    "CY12345678A",
    "CZ1234567890",
    "DE123456789",
    "DK12345678",
    "EE123456789",
    "EL123456789",
    "ESX1234567X",
    "FI12345678",
    "FRAB123456789",
    "HR12345678901",
    "HU12345678",
    "IE1234567AB",
    "IT12345678901",
    "LT123456789012",
    "LU12345678",
    "LV12345678901",
    "MT12345678",
    "NL123456789B01",
    "PL1234567890",
    "PT123456789",
    "RO12",
    "SE123456789001",
    "SI12345678",
    "SK1234567890",
    "XI123456789000",
  ])("unterstützt %s", (uid) => expect(pruefeUidFormat(uid)?.uid).toBe(uid));
});
