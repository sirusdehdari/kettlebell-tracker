# Karta över Kettlebell Tracker

Uppslagsfil för att hitta rätt ställe utan att läsa om projektet. Slå upp ämnet här och gå direkt till taggen. Varje ställe i koden har en kommentar med `KARTA:` följt av ett namn, sist på raden där funktionen, konstanten eller CSS-avsnittet definieras; sök efter hela taggen för att hitta det. Hänvisa aldrig med radnummer.

Kontroll efter varje ändring (ska ge 0 fel): `node verktyg/karta-koll.js` från repots rot.
Tester: `node test/test-migration.js . <backup.json>` och `node test/check-integrity.js`. Felinjicering (långsam, en process i taget): `node test/mutate.js . <backup.json>`. Användarens riktiga export ligger utanför repot och får aldrig läggas in i det.

## Dokument och mappar

| Var | Innehåll | Sök så här |
|---|---|---|
| `index.html` | Skalet: topprad, `#view`, flikrad, modal, skriptordning | KARTA:html-skal |
| `js/app.js` | Lagring, migrering, alla vyer, redigering, händelser (cirka 1 450 rader, läs bara taggade block) | KARTA-taggar nedan |
| `js/muscles.js` | Muskellista, utrustning, positioner, kategorier, dagnamn | KARTA:muskelgrupper |
| `js/seed-movements.js` | Rörelsebiblioteket (muskeltaggar per rörelse) | KARTA:rorelser |
| `js/seed-activities.js` | Aktiviteter: extraövningar, plyometri, sport | KARTA:aktiviteter |
| `js/seed-program.js` | Övningar, Program 1-seed, Program 2, programuppdateringar | KARTA:ovningar |
| `js/coverage.js` | Muskelberäkningar per övning, dag och vecka | KARTA:dagens-muskler |
| `js/warnings.js` | Regelbaserade varningar | KARTA:varningar |
| `js/bodymap.js` | Kroppskartans SVG (fram och bak bredvid varandra) och färgläggning | KARTA:kroppskarta-svg |
| `js/icons.js` | Linjeikoner i stället för emoji (flikrad, veckolista, dagssida, varningar) | KARTA:ikoner |
| `css/style.css` | All stil, i avsnitt | KARTA:css-sida |
| `sw.js` | Service worker: förhandslagring och nätet först | KARTA:sw-cache |
| `manifest.json` | PWA-manifest (namn, ikoner, start-url) | |
| `icons/` | Appikoner | |
| `test/` | Tester och verktyg som kör appen i Node | KARTA:test-migrering |
| `verktyg/karta-koll.js` | Kontrollen av den här kartan | |
| `BESLUT.md` | Beslut B1 och framåt | rubriker `## B<nr>` |
| `../PWA-DEVELOPMENT-GUIDE.md` | Hur appen byggdes och publiceras (utanför repot) | rubriker |
| `../kettlebell_program_spec.md` | Ursprunglig specifikation (utanför repot, delvis inaktuell) | rubriker |

## Lagring och sparande
- Beslut: B1, B6.
- Kod: KARTA:lagring-nycklar (nycklarna), KARTA:lasa-data, KARTA:spara-data, KARTA:lasmeddelande (oläsbar data, låst läge), KARTA:appbyte-omladdning (läser om vid appbyte, behåller osparade ändringar), KARTA:ui-val (senaste flik, per enhet).
- Test: `test/test-migration.js`, testerna om "unreadable", "locked", "failed save".

## Schemaversion och migrering
- Beslut: B1, B2, B4.
- Kod: KARTA:schemaversion, KARTA:migrering (ordningen i den styr allt), KARTA:aldre-versions-andringar, KARTA:normalisera-dagar, KARTA:laga-referenser, KARTA:legacy-spegel, KARTA:ny-installation.
- Test: `test/test-migration.js` (v1 till v3, v2 till v3, riktig backup, idempotens, äldre versions ändringar).

## Programuppdateringar (ändra program som redan finns på telefonen)
- Beslut: B3, B9 (ingen ny uppdatering i grafikarbetet).
- Kod: KARTA:programuppdateringar-data (stegen), KARTA:programuppdateringar (körs en gång per installation), KARTA:programuppdatering-steg (stegtyperna).
- Test: `test/test-migration.js` ("already opened the programs release", "only acts where the day still looks as expected", "seed week already includes"), `test/check-integrity.js` (stegens id:n), `test/mutate.js`.

## Seed-bibliotek och nya biblioteksposter
- Beslut: B1.
- Kod: KARTA:rorelser, KARTA:ovningar, KARTA:aktiviteter, KARTA:seed-sammanslagning (lägger till nya poster en gång via `seededIds`/`seedVersion`; aktiviteters fält och how-to hämtas alltid från seed).
- Test: `test/check-integrity.js`, `test/test-migration.js` ("newly shipped seed item").

## Program 1 och Program 2
- Beslut: B2, B5, B9.
- Kod: KARTA:program-1-seed (bara ny installation), KARTA:program-2-komplex, KARTA:program-2-extra (Copenhagen och Nordic på måndag), KARTA:program-2-dagnoter, KARTA:bygg-program-2.
- Test: `test/check-integrity.js` (Program 2-regler: inga snatches, inga enhandsvändningar), `test/show-week.js` (skriver ut veckorna efter laddning).

## Startskydd mot blandade versioner
- Beslut: B6.
- Kod: KARTA:startskydd, KARTA:seedfiler-hor-ihop.
- Test: `test/test-migration.js` ("mixes in an earlier release", "seed and helper files from the programs release").

## Navigering och flikrad
- Kod: KARTA:navigeringslage, KARTA:rendera, KARTA:flikrad, KARTA:flikrad-hitta (fungerar även under gammal index.html), KARTA:uppstart, KARTA:handelser.
- Stil: KARTA:css-flikrad, KARTA:css-toppfalt, KARTA:css-sida (scroll, se B8), KARTA:css-bred-skarm (två spalter på dagssidan och i muskelvyn från 900 px; `render` sätter `body[data-view]`).

## Veckovy
- Kod: KARTA:veckovy, KARTA:dagtyp-ikoner (ikonetiketter per dag, sporter med namn), KARTA:dagtyp-etikett (samma sak som text, används som skärmläsartext och i test).
- Stil: KARTA:css-veckovy.
- Test: `test/test-migration.js` ("week list").

## Dagssida
- Kod: KARTA:dagssida (numrerade övningar, inga snabbborttagningsknappar; borttagning sker i redigeringen), KARTA:how-to, KARTA:kg-reps-falt, KARTA:spara-kg-reps, KARTA:kroppsvikt-utan-kg, KARTA:rensa-anteckningar, KARTA:sparvarning.
- Stil: KARTA:css-dagssida.
- Test: `test/test-migration.js` ("bodyweight-only", "kg memos").

## Redigering
- Kod: KARTA:redigera-komplex, KARTA:redigera-aktiviteter, KARTA:redigera-ovning, KARTA:redigera-rorelse, KARTA:ordnad-valjare, KARTA:modal.
- Stil: KARTA:css-modal, KARTA:css-valjare.

## Muskler och kroppskarta
- Kod: KARTA:muskelgrupper, KARTA:ovningens-muskler, KARTA:dagens-muskler, KARTA:veckotackning, KARTA:programvy-data, KARTA:muskelvy, KARTA:kroppskarta-svg, KARTA:kroppskarta-farg, KARTA:kroppskarta-forklaring, KARTA:muskel-bidrag och KARTA:muskel-ruta (tryck på en muskel: vad tränar den), KARTA:vecko-niva (färgskalan för hela veckan: dagar som primär plus halva dagar som sekundär).
- Stil: KARTA:css-kroppskarta (färgskalan heter `--heat-1` till `--heat-4` i `:root`).
- Test: `test/check-integrity.js` (varje muskel har en yta i kartan).

## Varningar
- Kod: KARTA:varningar, KARTA:varning-dubbel (komplexet räknas som en enhet), KARTA:varning-lucka, KARTA:varning-belastning, KARTA:varning-intilliggande, KARTA:varningsmarke.
- Test: `test/test-migration.js` ("warnings and muscle coverage run").

## Ikoner
- Kod: KARTA:ikoner (ritningarna), KARTA:ikon (gör SVG av ett namn). Toppradens kettlebell ligger direkt i KARTA:html-skal.
- Stil: KARTA:css-allmant (`.icon`), KARTA:css-flikrad.
- En ny fil som `js/app.js` behöver ska in i `index.html`, KARTA:sw-filer, KARTA:startskydd och testernas fillistor (B6).

## Mer-fliken, väntande ändringar, export och import
- Kod: KARTA:mer-vy, KARTA:vantande-andringar, KARTA:export, KARTA:import.
- Stil: KARTA:css-vantande, KARTA:css-allmant.
- Test: `test/test-migration.js` ("import").

## Service worker och publicering
- Beslut: B7.
- Kod: KARTA:sw-cache, KARTA:sw-filer (varje fil måste finnas), KARTA:sw-install, KARTA:sw-hamtning.
- Publicering: push till `main`; GitHub Pages serverar repots rot.
- Test: `test/test-migration.js` ("service worker installs fresh files").

## Tester och verktyg
- Kod: KARTA:test-migrering, KARTA:test-integritet, KARTA:test-mutationer, KARTA:test-visa-vecka, KARTA:dagar.

## Nästa steg
Läge 2026-12-27: kartan, ny kroppskarta, ikoner, dagssida, varningar, veckans färgskala och datorlayout är klara. Kvar: adduktorer som muskel (ändrar muskeltaggar i biblioteket, frågas först enligt B9) och de inaktuella väntande ändringarna under More.

## Så hålls kartan uppdaterad
1. Ändras koden ändras kartan i samma commit: ny funktion får rad och tagg, flyttad funktion flyttad rad, borttagen funktion borttagen rad och tagg.
2. Saknar kartan ett ämne läggs en rad till så snart det märks.
3. `node verktyg/karta-koll.js` ska ge 0 fel innan något committas.
