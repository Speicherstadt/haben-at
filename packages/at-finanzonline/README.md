# @haben/at-finanzonline

Client für die SOAP-Webservices von FinanzOnline (BMF): Session, File Upload und DataBox Download, ohne Datenbank und ohne Bezug auf die App. Gemeinsame Basis für UVA und spätere Anbringen ([haben-at#17](https://github.com/Speicherstadt/haben-at/issues/17)).

- `finanzOnline({ fetch?, timeoutMs?, jetzt? })` mit `mitSession(zugang, arbeit)`: meldet an, ruft `arbeit` mit der Session auf und versucht danach genau einmal abzumelden, auch nach einem Fehler oder einer Ausnahme. Scheitert der Logout, steht das in `abmeldung`, das Ergebnis der Arbeit bleibt. Umleitungen folgt der Client nicht. Die Session kann:
    - `upload(art, uebermittlung, data)`: `data` geht als CDATA; Zeichen, die XML 1.0 nicht erlaubt, lehnt das Paket ab, und CR oder CRLF liest FinanzOnline wie jeder XML-Parser als LF. `T` ist eine Test-Übermittlung, die nicht als eingebracht gilt. rc 0 heißt nur „formal angenommen“, eingebracht ist erst, was das Protokoll in der DataBox bestätigt. Ohne verlässliche Antwort (Abbruch, HTTP-Fehler, unlesbar) ist offen, ob die Daten angekommen sind.
    - `databox({ erltyp?, von?, bis? })`: ohne Zeitraum nur ungelesene Inhalte. Ein Zeitraum darf höchstens 31 Tage zurückreichen (mit 1 Stunde und 5 Minuten Puffer für die Uhr von FinanzOnline und die Zeitumstellung) und wird in Abschnitte von höchstens 7 Tagen zerlegt; ein Ende in der Zukunft gilt als jetzt. Die Stunde, die es im Herbst zweimal gibt, fragt es als ganze Stunde ab. Was schon vorher nicht passt, meldet das Paket als technischen Fehler, ohne Request.
    - `databoxEintrag(applkey)`: das Dokument als Bytes. FinanzOnline markiert es damit als gelesen, auch im Portal und für andere Programme.
- Jedes Ergebnis ist ein `FonErgebnis`: `ok`, `fachlich` (Returncode und Meldung), `zugang` (Login mit rc -4), `wartung` (rc -2) oder `technisch` (rc -3, SOAP-Fault, HTTP-Fehler, keine Verbindung, unlesbare Antwort).
- `fonZugang({ tid, benid, pin, herstellerid })`: Die PIN geht nur in den Login-Request. Sie liegt nicht am Objekt, `JSON.stringify`, `String` und `inspect` zeigen sie nicht; Fault und Meldungen von FinanzOnline werden geschwärzt. Der Zugang ist eingefroren, eine Kopie hat keine PIN. Was `arbeit` zurückgibt oder wirft, reicht das Paket unverändert weiter; das ist Sache des Aufrufers.
- `fakeFinanzOnline()`: **nicht echt**, ein nachgebauter Server für Entwicklung und Tests; es wird nichts übermittelt.

Nichts wird automatisch wiederholt. Ein Login mit rc -4 könnte wie beim USP nach vier Fehlversuchen das Konto sperren; einen neuen Versuch startet erst die Person. Den Zähler der Fehlversuche („1 von 4“) und den Status „Zugang prüfen“ führt die App, weil sie gespeichert werden müssen; das Paket meldet dafür `zugang`. Bei Wartung meldet das Paket nur. Bricht ein Upload ab, kann er trotzdem angekommen sein.

Den Webservice-Benutzer legt der FinanzOnline-Teilnehmer in der Benutzerverwaltung an („Webservices“); er hat TID, BENID und PIN. Das BMF und die FinanzOnline-Hotline helfen bei technischen Problemen mit Webservices ausdrücklich nicht.

## Quellen

Geprüft am 14.12.2026; Endpunkte, Namensräume, SOAPAction und Felder stehen in `src/soap.ts` und den Diensten daneben.

| Dienst | Beschreibung des BMF | WSDL und XSD |
| --- | --- | --- |
| Session | [Session-Webservice](https://www.bmf.gv.at/dam/jcr:570753b2-d511-4194-a03e-33f0ac7371ec/BMF_Session_Webservice_2.pdf), Stand 06.11.2019 | [sessionService.wsdl](https://finanzonline.bmf.gv.at/fonws/ws/sessionService.wsdl), [session.xsd](https://finanzonline.bmf.gv.at/fonws/ws/session.xsd) |
| File Upload | [File-Upload-Webservice](https://www.bmf.gv.at/dam/jcr:7f3258d4-5d58-455d-9bfe-a352a4effd73/BMF_File_Upload_Webservice_2.pdf), Stand 04.03.2026 | [fileuploadService.wsdl](https://finanzonline.bmf.gv.at/fon/ws/fileuploadService.wsdl), [fileupload.xsd](https://finanzonline.bmf.gv.at/fon/ws/fileupload.xsd) |
| DataBox | [DataBox-Download-Webservice](https://www.bmf.gv.at/dam/jcr:02d9e9ec-a4f6-4c58-aa3d-aadb8946aed2/BMF_DataBox_Download_Webservice_2.pdf), Stand 29.10.2026 | [databoxService.wsdl](https://finanzonline.bmf.gv.at/fon/ws/databoxService.wsdl), [databox.xsd](https://finanzonline.bmf.gv.at/fon/ws/databox.xsd) |

Übersicht: [BMF, Informationen für Softwarehersteller](https://www.bmf.gv.at/services/finanzonline/informationen-fuer-softwarehersteller.html).

Wo die Quellen voneinander abweichen, gilt die XSD: Die Liste der Arten in `fileupload.xsd` kennt BIL, IVF und JAB aus dem PDF nicht, dafür KDUEB, KDX, NOVASB und NOVASBAB. `erltyp` ist in `databox.xsd` Pflicht und darf leer sein.

## Offen

- **Zeitzone der DataBox:** Die Zeitpunkte haben laut PDF die Form `YYYY-MM-DDThh:mm:ss` ohne Zone. Das Paket schreibt österreichische Zeit; mit einer Test-Übermittlung zu bestätigen.
- **Hersteller-ID:** beschlossen in [haben-at#3](https://github.com/Speicherstadt/haben-at/issues/3#issuecomment-7373068317) (ein Wert je Instanz, voreingestellt auf die eigene UID); vor dem ersten echten Versand beim BMF zu bestätigen.
- **31 Tage:** ob FinanzOnline nach Datum oder Zeitpunkt prüft („aktuelle Datum - 31 Tage“).
- **Zeichensatz im CDATA:** ob FinanzOnline eine Deklaration `iso-8859-1` im UTF-8-Request annimmt.
- **Protokoll der UVA in der DataBox und das Verhalten nach Fehl-Logins:** siehe „Offen“ in [haben-at#17](https://github.com/Speicherstadt/haben-at/issues/17).
