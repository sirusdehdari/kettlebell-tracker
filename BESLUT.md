# Beslut

Beslut som styr appen, med datum. Nya beslut läggs sist med nästa nummer. Kartan (`KARTA.md`) hänvisar hit med numret.

## B1 Datan ligger i telefonen och ändras bara genom migrering (2026-07)
All data finns i telefonens localStorage under en nyckel. Seed-filerna är bara startvärden för en ny installation. En ändring av datans form görs som en migrering i `loadState`/`migrateState`, aldrig genom att läsa in seed-filerna på nytt, eftersom det skulle radera användarens egna ändringar.

## B2 Program 1 är telefonens eget schema, Program 2 byggs en gång (2026-11-16)
Vid uppgraderingen till två program blev det befintliga schemat Program 1, oförändrat. Program 2 byggs en gång från Program 1, med nya kettlebellkomplex och samma vikter. En senare ändring av Program 2:s seed-data når därför inte en telefon som redan har migrerat.

## B3 Programändringar på befintlig data går via PROGRAM_UPDATES (2026-11-16)
En ändring som ska nå program som redan finns på telefonen skrivs som villkorade steg i `PROGRAM_UPDATES`. Varje uppdatering körs en gång per installation och registreras i `meta.appliedUpdates`. Ett steg ändrar bara om dagen fortfarande ser ut som väntat. Seed-filerna ska sluta i samma läge, och `SCHEMA_VERSION` höjs så att resultatet sparas med en kopia av datan före ändringen.

## B4 schedule speglar Program 1 (2026-11-16)
Nyckeln `schedule` sparas som en kopia av Program 1, så att en äldre version av appen kan läsa datan efter en återställning. Ändringar som den äldre versionen gör i `schedule` tas över av `adoptLegacyScheduleEdits`.

## B5 Inga snatches eller enhandsvändningar i programmen än (2026-11-16)
Användaren har inte lärt sig snatch eller one-hand clean. Inget program får innehålla dem, och inte heller övningar som kräver en enhandsvändning upp i rack. Armhävningar på kettlebells undviks i Program 2, eftersom de ger ont i höger axel.

## B6 Blandade filversioner stoppas med ett meddelande (2026-11-16)
Service workern hämtar filer en och en, så en dålig uppkoppling kan blanda filer från två versioner. Startskyddet överst i `js/app.js` stoppar då appen innan någon data rörs och visar ett meddelande. Allt nytt som `app.js` behöver från en annan fil ska läggas in i skyddet.

## B7 Service workern hämtar nätet först (2026-07, ändrat 2026-11-16)
Uppkopplad hämtar appen alltid senaste filerna och sparar dem för offlinebruk på gymmet. Förhandslagringen vid installation går förbi webbläsarens HTTP-cache (`cache: 'reload'`). `CACHE_NAME` höjs när en version ändrar filer som behöver bytas ut samtidigt.

## B8 Inga överscroll-regler på body (2026-11-16)
`overscroll-behavior: none` ligger bara på `html`. På `body` hindrade regeln mushjulet från att scrolla sidan på datorn.

## B9 Grafikarbetet ändrar inte användarens program (2026-12-27)
Användaren bad om förbättringar av grafiken med kravet att det nuvarande kettlebellprogrammet inte ändras. Arbetet lägger därför inte till någon `PROGRAM_UPDATES`, höjer inte `SCHEMA_VERSION` och ändrar inte övningar, vikter, dagar, extraövningar eller noteringar i Program 1 eller Program 2. Ändringar i hur data visas, och i varningar som beräknas vid visning, är tillåtna. En ändring av biblioteksdata som påverkar kroppskartan, till exempel nya muskeltaggar, frågas om först.

## B10 Adduktorer läggs inte till som muskel (2026-12-27)
Användaren valde att avstå. Copenhagen-plankan märks fortsatt som sneda magmuskler, med sätet och magen som sekundära muskler, och muskellistan i `js/muscles.js` är oförändrad.
