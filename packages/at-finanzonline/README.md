# @haben/at-finanzonline

Client für die SOAP-Webservices von FinanzOnline (BMF): Session, File Upload und DataBox Download, ohne Datenbank und ohne Bezug auf die App. Gemeinsame Basis für UVA und spätere Anbringen ([haben-at#17](https://github.com/Speicherstadt/haben-at/issues/17)).

- `finanzOnline({ fetch?, timeoutMs?, jetzt? })` mit `mitSession(zugang, arbeit)`: meldet an, ruft `arbeit` mit der Session auf und versucht danach genau einmal abzumelden, auch nach einem Fehler oder einer Ausnahme. `mitSession` gibt das Ergebnis von `arbeit` zurück; scheitert danach der Logout, kommt `abmeldung` dazu. Wirft `arbeit`, geht die Ausnahme nach dem Logout-Versuch weiter, ein Fehler beim Logout wird dann nicht gemeldet. Was in Ergebnis oder Ausnahme von `arbeit` steht, prüft das Paket nicht. Umleitungen folgt der Client nicht. Die Session kann:
    - `upload(art, uebermittlung, data)`: `data` geht als CDATA; Zeichen, die XML 1.0 nicht erlaubt, lehnt das Paket ab, und CR oder CRLF liest FinanzOnline wie jeder XML-Parser als LF. Nach der [Seite des BMF zur Datenstromübermittlung](https://www.bmf.gv.at/services/finanzonline/informationen-fuer-softwarehersteller/datenstromuebermittlung.html) gilt eine Test-Übermittlung (`T`) nicht als eingebracht, und rc 0 bestätigt nur die formale Prüfung; eingebracht ist erst, was das Übermittlungsprotokoll bestätigt. Ohne verlässliche Antwort (Abbruch, HTTP-Fehler, Fault, rc -3, unlesbar) trägt das Ergebnis `zustellung: "unklar"`: Die Daten können angekommen sein.
    - `databox({ erltyp?, von?, bis? })`: ohne Zeitraum nur ungelesene Inhalte. Der Beginn eines Zeitraums muss mindestens 1 Stunde und 5 Minuten nach der Grenze von 31 Tagen liegen (Uhr von FinanzOnline, Zeitumstellung); abgefragt wird in Abschnitten von höchstens 7 Tagen, ein Ende in der Zukunft gilt als jetzt. Liegt die Stunde im Abschnitt, die es bei der Umstellung auf Winterzeit zweimal gibt, fragt der Client sie ganz ab; dann kommen auch Zustellungen aus dem anderen Durchlauf dieser Stunde.
        - Das Protokoll der UVA liegt unter `erltyp` `P` mit leerem `anbringen`, eine Suche nach `U30` findet es nicht. Einen eigenen Eintrag unter `P` haben nur einzelne Arten, etwa `VAT` (DataBox-PDF, Abschnitt 6). Zuordnen lässt es sich über `filebez`, am Ende steht die `PAKET_NR`: `Webservice_U30_2026-12-25-23.43.01.481000_251226`. Sie sollte deshalb je Übermittlung eindeutig sein.
        - Ein fachlicher Fehler steht erst im Protokoll, der Upload liefert trotzdem rc 0 ([Test-Übermittlung vom 25.12.2026](https://github.com/Speicherstadt/haben-at/issues/17#issuecomment-8078261236)).
    - `databoxEintrag(applkey)`: das Dokument als Bytes. FinanzOnline markiert es damit als gelesen, auch im Portal und für andere Programme.
- Jedes Ergebnis ist ein `FonErgebnis`: `ok`, `fachlich` (Returncode und Meldung), `zugang` (Login mit rc -4), `wartung` (rc -2) oder `technisch` (rc -3, SOAP-Fault, HTTP-Fehler, keine Verbindung, unlesbare Antwort, vorher abgelehnte Werte mit `zustellung: "nicht_gesendet"`).
- `fonZugang({ tid, benid, pin, herstellerid })`: Die PIN geht nur in den Login-Request. Sie liegt nicht am Objekt, `JSON.stringify`, `String` und `inspect` zeigen sie nicht; Meldungen von FinanzOnline werden geschwärzt, ein Fault beim Login erscheint nur als fester Text. Der Zugang ist eingefroren, eine Kopie hat keine PIN. Eine PIN mit Leerzeichen am Rand oder Steuerzeichen geht nicht hinaus.
- `@haben/at-finanzonline/fake`: **nicht echt**. `fakeFinanzOnline()` ist der Client gegen einen nachgebauten Server, `fakeFinanzOnlineServer()` der Server allein als `fetch`; es wird nichts übermittelt.

Nichts wird automatisch wiederholt. Ob FinanzOnline den Webservice-Benutzer nach Fehl-Logins sperrt, ist nicht dokumentiert; [haben-at#17](https://github.com/Speicherstadt/haben-at/issues/17) rechnet wie beim USP mit einer Sperre nach vier Fehlversuchen. Einen neuen Versuch nach rc -4 startet deshalb erst die Person. Den Zähler der Fehlversuche („1 von 4“) und den Status „Zugang prüfen“ soll die App führen, weil sie gespeichert werden müssen; das Paket meldet dafür `zugang`.

Den Webservice-Benutzer legt der FinanzOnline-Teilnehmer in der Benutzerverwaltung an („Webservices“); er hat TID, BENID und PIN. Bei technischen Problemen mit der Einrichtung des Webservice helfen laut BMF weder das BMF noch die FinanzOnline-Hotline.

## Quellen

Geprüft am 14.12.2026; Endpunkte, Namensräume, SOAPAction und Felder stehen in `src/soap.ts` und den Diensten daneben.

| Dienst | Beschreibung des BMF | WSDL und XSD |
| --- | --- | --- |
| Session | [Session-Webservice](https://www.bmf.gv.at/dam/jcr:570753b2-d511-4194-a03e-33f0ac7371ec/BMF_Session_Webservice_2.pdf), Stand 06.11.2019 | [sessionService.wsdl](https://finanzonline.bmf.gv.at/fonws/ws/sessionService.wsdl), [session.xsd](https://finanzonline.bmf.gv.at/fonws/ws/session.xsd) |
| File Upload | [File-Upload-Webservice](https://www.bmf.gv.at/dam/jcr:7f3258d4-5d58-455d-9bfe-a352a4effd73/BMF_File_Upload_Webservice_2.pdf), Stand 04.03.2026 | [fileuploadService.wsdl](https://finanzonline.bmf.gv.at/fon/ws/fileuploadService.wsdl), [fileupload.xsd](https://finanzonline.bmf.gv.at/fon/ws/fileupload.xsd) |
| DataBox | [DataBox-Download-Webservice](https://www.bmf.gv.at/dam/jcr:02d9e9ec-a4f6-4c58-aa3d-aadb8946aed2/BMF_DataBox_Download_Webservice_2.pdf), Stand 29.10.2026 | [databoxService.wsdl](https://finanzonline.bmf.gv.at/fon/ws/databoxService.wsdl), [databox.xsd](https://finanzonline.bmf.gv.at/fon/ws/databox.xsd) |

Aufbau der Protokolle: [BMF, Allgemeines – Protokolle](https://www.bmf.gv.at/dam/jcr:204076c5-2d07-4ebe-88a6-88d2a6cfd4bd/BMF_Allgemeines_Protokolle.pdf), Stand 20.02.2020. Login, Liste, Dokument und Logout liefen am echten Server: [Prüfung mit dem öffentlichen Test-User](https://github.com/Speicherstadt/haben-at/issues/17#issuecomment-8077318365) vom 25.12.2026. Upload mit `T` und eigenem Webservice-Benutzer: [Test-Übermittlung vom 25.12.2026](https://github.com/Speicherstadt/haben-at/issues/17#issuecomment-8078261236).

Übersicht: [BMF, Informationen für Softwarehersteller](https://www.bmf.gv.at/services/finanzonline/informationen-fuer-softwarehersteller.html). Erlaubte Zeichen: W3C XML 1.0, Abschnitt 2.2.

Wo die Quellen voneinander abweichen, gilt die XSD: Die Liste der Arten in `fileupload.xsd` kennt BIL, IVF und JAB aus dem PDF nicht, dafür KDUEB, KDX, NOVASB und NOVASBAB. `erltyp` ist in `databox.xsd` Pflicht und darf leer sein.

## Offen

- **Zeitzone der Abfrage:** `ts_zust` kommt von FinanzOnline mit Zone, etwa `2026-12-07T05:42:48.066+01:00`. Für `ts_zust_von` und `ts_zust_bis` nennt das PDF die Form `YYYY-MM-DDThh:mm:ss` ohne Zone; das Paket schreibt österreichische Zeit. Dass FinanzOnline sie so liest, ist nicht belegt.
- **31 Tage:** FinanzOnline zählt volle vergangene Tage: Kurz vor Ablauf von 32 Tagen kam rc 0, kurz danach rc -5. Das Paket bleibt bei der engeren Grenze aus dem PDF.
- **Zeichensatz im CDATA:** Mit der Deklaration `iso-8859-1` und Umlauten als Zeichenreferenz nimmt FinanzOnline das XML an, so schreibt es `@haben/at-uva`. Die Deklaration `UTF-8` mit echten Umlauten lehnt es ab (rc -4, „Invalid UTF-8 middle byte 0xf6“). `iso-8859-1` mit echten Umlauten wie im Beispiel des File-Upload-PDF (S. 3) ist nicht geprüft.
- **Hersteller-ID:** beschlossen in [haben-at#3](https://github.com/Speicherstadt/haben-at/issues/3#issuecomment-7373068317) (ein Wert je Instanz, voreingestellt auf die eigene UID); vor dem ersten echten Versand beim BMF zu bestätigen. Beim Test-User reicht der Platzhalter `ATU12345678`.
- **Verhalten nach Fehl-Logins:** nicht geprüft, siehe [haben-at#17](https://github.com/Speicherstadt/haben-at/issues/17).
