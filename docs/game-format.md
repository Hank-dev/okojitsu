# Spillformatet i ØkoJitsu

Dette er formatet alle spill i appen følger, også de som bare vises i en serie eller et seminar. Det gjelder både når du skriver et spill selv og når du lar en LLM gjøre det. Forklaringen er på norsk, men spillene skrives på engelsk.

Målet er at et spill skal være

- **lett å finne:** tittelen starter med posisjonen, og hver posisjon har ett fast navn
- **lett å forstå:** startposisjon, hva man bør fokusere på og hvordan man vinner står hver for seg
- **kort:** brukerne er trenere, så det opplagte utelates

## Et ferdig spill

> **Single Leg — Out to the Ankle and Put Hips Down** · Beginner friendly
>
> **Starting position:** Both players standing. The attacker holds a single leg at the knee.
>
> **Attacker**
> - Wins by: Making their hips touch the mat. Hands alone do not count.
> - Focus: Slide your grip from the knee out to the ankle, then put your partner down.
>
> **Defender**
> - Wins by: Pulling your leg completely free.
> - Focus: Stay on your feet and fight the attacker's hands.
>
> **Game rationale:** Shows how lifting and controlling the ankle brings the hips down to the mat.

## Mal

```text
Title:              Position — What You Do
Beginner friendly:  yes / no
Starting position:  1–2 sentences
Player 1 role:
  Wins by:          (or Task)
  Focus:            (only if the main line does not say it all)
  Constraints:      (only if needed)
Player 2 role:
  Wins by:          (or Task)
  Focus:            (only if the main line does not say it all)
  Constraints:      (only if needed)
Game rationale:     (only if it helps the coach)
Source:             (seminar, video or coach, with link if there is one)
```

## 1. Tittel

Mønsteret er `Position — What You Do`.

- Start med et posisjonsnavn fra tabellen under, skrevet nøyaktig slik.
- Bruk tankestrek med mellomrom på begge sider (` — `), og bare én.
- Skriv med stor forbokstav i viktige ord (Title Case).
- Si hva spilleren gjør, så like spill kan skilles fra hverandre. `Turtle — Break Them Down to a Hip` sier mer enn «Turtle — Control».
- En variant av posisjonen står etter komma: `Half Guard, Knee Shield — Get Both Feet Inside`.
- Hold tittelen under omtrent 60 tegn. To spill kan ikke ha samme tittel.
- Ikke ta med kilde, nummer, nivå eller emoji.

### Posisjonsnavn

Vi bruker de tradisjonelle jiu-jitsu-navnene, ikke omskrivninger. Et spill som starter i turtle heter alltid Turtle, aldri «all fours».

| Navn i tittelen | Når det brukes |
|---|---|
| Standing | Begge står, uten en mer bestemt start. |
| Standing Over/Under | Stående clinch med en arm over og en under. «Over/Under» alene betyr som regel en guardpassering. |
| Standing Front Headlock | Front headlock mens begge står. |
| Single Leg | Begge står, og angriperen holder ett bein. |
| Rear Body Lock | Begge står, og angriperen er bak med body lock. |
| Front Headlock | Front headlock på bakken. Brukes også når forsvareren er i turtle; skriv «turtle» i startposisjonen. |
| Turtle | Turtle, også når forsvareren er oppe på én hånd og ett kne. |
| Back Taking | Alt som handler om å komme til ryggen, uansett hvor man starter. |
| Back Control | Angriperen har allerede begge hooks eller body triangle. Det gjelder også om en arm er fanget under hooken. |
| Mount | Mount. |
| Pin | All annen toppkontroll enn mount, for eksempel side control. |
| Supine Guard | Bunnspilleren ligger på ryggen i åpen guard, vanligvis mot en stående partner, og det er ikke viktig hvor føttene er. |
| Inside Position | Begge føttene er mellom partnerens knær, vanligvis med grep om anklene, og den starten er viktig for spillet. |
| Seated Guard | Bunnspilleren sitter. |
| Butterfly Guard | Bunnspilleren sitter i butterfly guard. |
| Closed Guard | Closed guard. |
| Reverse Closed Guard | Angriperen har beina lukket rundt overkroppen, med hodet mot partnerens hofter. |
| Half Guard | Half guard. Med knee shield: `Half Guard, Knee Shield`. |
| Passing Half Guard | Half guard der spillet mest handler om at toppspilleren skal passere. |
| Quarter Guard | En løsere variant av half guard. |
| K-Guard | K-guard. |
| De La Riva | De La Riva guard. |
| Reverse X | Reverse X-guard. |
| Knee Cut | Toppspilleren har et kne på vei gjennom. |
| Double Under | Toppspilleren har begge armene under beina, eller jobber for å komme dit. |
| Leg Drag | Toppspilleren har dratt partnerens bein over til siden. |
| Double Seated Leg Drag | Begge sitter, og angriperen har partneren i en leg drag. |
| Double Seated | Begge sitter i nøytral start, med én fot inne og én ute. |
| Straight Ashi | Se beinlåsposisjonene under. |
| Outside Ashi | Se beinlåsposisjonene under. |
| Cross Ashi | Se beinlåsposisjonene under. |
| Inside Ashi | Se beinlåsposisjonene under. |
| 50/50 | 50/50. 90/10 regnes som en slags 50/50. |
| Any Ashi | Angriperen velger selv hvilken beinlåsposisjon de starter i. |
| Both Ankles | Angriperen har kontroll på begge anklene. |
| Knee Bar | Spillet handler om å fullføre en knee bar. |
| Armbar | Spillet starter i eller like før en armbar. |
| Kimura | Spillet starter med et kimuragrep. |
| Triangle | Spillet starter i eller like før en triangle. |
| Scramble | En jevn start der ingen har overtaket. |
| Open Round | En vanlig runde uten bestemt start. |

Mangler posisjonen? Bli enige om navnet først. Legg det så til i tabellen her og i listen `POSITIONS` i `tests/gameFormat.test.ts`.

### Beinlåsposisjonene

Tittelen bruker ashi-navnet fordi det er kort. Startposisjonen og resten av teksten skrives med det økologiske navnet.

| I tittelen | I startposisjonen |
|---|---|
| Straight Ashi | straight entanglement (aldri «standard entanglement») |
| Outside Ashi | outside entanglement |
| Cross Ashi | cross entanglement |
| Inside Ashi | inside entanglement |
| 50/50 | 50/50 |

Inside ashi og cross ashi er **ikke** samme posisjon. Inside ashi er heller ikke det samme som Inside Position: motstanderens bein er reapet hardt over mens begge føttene er på innsiden. Det er den sterkeste beinlåsposisjonen og brukes sjelden, så skriv ikke «inside ashi» bare fordi begge føttene er inne. 411 er en mer spesifikk cross ashi. Cross ashi med kontroll på det sekundære beinet heter **double trouble**.

Siden bytter navnene selv når spillet vises. Til vanlig står ashi-navnet i hele spillet. Lenken «Explain the positions» bytter til det økologiske navnet, med en kort forklaring første gang posisjonen nevnes, og «I have autism and know the ashi names» bytter tilbake. For at det skal virke:

- Skriv navnet på posisjonen («Switch to cross entanglement»), ikke en omskrivning av den («Cross their leg over your body with both feet inside»).
- Ikke forklar posisjonen i spillet. Forklaringene ligger i `src/positionNames.ts`.

### Grepet på hælen

Tærne i armhulen og håndleddet under hælen heter alltid **false grip**. Ikke bruk andre navn i spillet, som «heel hook grip» eller «capture the toes». Søket kjenner begge navnene. Skal grepet tas uten å koble hendene, skriv «a false grip with one arm». Må du skille mellom sidene, skriv «inside false grip» og «outside false grip».

## 2. Startposisjon

Beskriv starten så to utøvere kan stille seg opp uten å spørre.

- Skriv én til to korte setninger: hvem som er hvor, og hvilke grep de har hvis det betyr noe.
- Skriv den alltid helt ut. Aldri «Same as the previous game».
- Bruk ett navn per posisjon. Ikke list opp andre navn, for eksempel «cross ashi, saddle, 411».
- Hvis starten er en annen posisjon enn tittelen sier, må den nevnes. `Back Taking — From Crab Ride to the Back` starter med «Crab ride. …», og da finner søket den også.

Søket finner likevel vanlige alternative navn: «saddle» og «411» gir Cross Ashi, «SLX» gir Straight Ashi, «cross lead leg» gir Leg Drag, og «heel hook grip» gir spill med false grip. De ligger i `POSITION_SEARCH_NAMES` i `src/library.ts`, og nye alternative navn legges til der.

## 3. Spillerne

Hver spiller har en rolle og én hovedlinje (`Wins by` eller `Task`). Under den kan det stå et valgfritt «Focus».

**Rolle:** `Attacker` / `Defender` eller `Top player` / `Bottom player`. Bruk `Both players` én gang når begge gjør det samme.

**Hovedlinjen** er alltid enten terminal eller continuous:

- **Wins by** (terminal): spilleren vinner i det øyeblikket noe er oppnådd. Start med -ing-form, så linjen leses som én setning: «Wins by making their hips touch the mat.»
- **Task** (continuous): spilleren har en løpende oppgave uten nullstilling. Skriv i imperativ (bydeform): «Task: Stay behind both elbows.»

De to spillerne kan ha hver sin type. Ofte er den ene continuous og den andre terminal.

Slik skriver du linjen:

- Terminal (`Wins by`): start med -ing-form («Making …», «Getting …», «Pulling …»).
- Continuous (`Task`): start med imperativ («Stay …», «Keep …», «Hold …»).
- Linjen må gi mening alene, for kortene i biblioteket viser startposisjonen og denne linjen, men ikke «Focus».
- Er det flere måter å vinne på, skill dem med «or». Må flere ting være på plass samtidig, så si det: «…, all at the same time.»
- Når et grep er seieren, skriv «no finish» rett i linjen: «Getting a false grip, no finish.» Ikke lag en constraint av det.
- Den må kunne sees av en som ser på. Skriv hva som teller, og hva som ikke teller hvis det er lett å misforstå.
- Ikke skriv «until the round ends», «as long as you can» eller «as many times as you can». Det ligger allerede i «Task».

| Ikke slik | Slik |
|---|---|
| Getting them down. | Wins by: Making their hips touch the mat. Hands alone do not count. |
| Control. | Task: Stay behind both elbows. |
| Holding all three. | Wins by: Connecting your hands under both elbows, with your chest connected and the hips covered. |

**Focus** står under hovedlinjen og er det spilleren bør fokusere på. Det er **valgfritt**: bruk det bare når veien til målet ikke er opplagt.

- Trengs ikke når hovedlinjen sier alt. I «Have More Grips Than Them» holder det med «Task: Have more grips than your partner.»
- Trengs når spilleren må gjøre noe bestemt først, eller når et råd gjør spillet bedre: «Slide your grip from the knee out to the ankle and put your partner down, then go for whichever win opens up.»
- Skriv én eller to korte oppfordringer. Ikke gjenta hovedlinjen med andre ord.
- Regler hører ikke hjemme her. De er constraints.

## 4. Constraints

Ta bare med regler som forandrer spillet, og sett dem på spilleren de gjelder: «Do not connect your hands.», «No chest-to-chest.», «Only one hook at a time.» De fleste spillere trenger ingen, og sjelden mer enn én.

Utelat det trenere bestemmer selv:

- bytte roller eller partner
- hvor lenge runden varer
- at man starter på nytt etter en seier

**Sikkerhetsregler skal være med**, men korte: «Do not rip the heel.» eller «Put them down before you entangle, to protect their knees.»

Et råd som ikke er en regel, hører hjemme i «Focus»: «Keep driving their hands to the mat so they cannot fight your grips.»

## 5. Game rationale

Valgfritt. Skriv én eller to korte setninger hvis de hjelper treneren å forstå hvorfor spillet virker, eller hvordan det kan tilpasses. La feltet stå tomt heller enn å gjenta reglene. Et godt eksempel er: «Trying to do things that are not tactically optimal gets you used to novel situations.»

## 6. Beginner friendly

Dette er det eneste nivået et spill kan ha. Det betyr at spillet *også* passer for nybegynnere, ikke at det bare er for dem.

Bruk det når spillet har

- en fast startposisjon
- lite variasjon og ett eller to enkle mål
- ingen heel hook-avslutning (et false grip kan være greit)

Er du i tvil, la det være.

## 7. Serier

Knytt spill sammen bare når de faktisk bygger på hverandre. Hvert spill i serien må fortsatt kunne leses alene, med full startposisjon og egne regler.

Et spill som er fjernet fra biblioteket, vises fortsatt som et trinn i serien sin og i seminaret eller videoen det kommer fra. Det dukker ikke opp i søk eller som eget spill. Det følger likevel hele formatet.

I et seminar har spillet samme tittel som ellers. Vises det bare i et seminar, skal reglene være slik det ble spilt der.

## 8. Legge til et spill

Søk alltid etter posisjonen i biblioteket først. Finnes det allerede et spill med de samme reglene, er det bedre å forbedre det enn å lage et nytt.

### På nettsiden

Krever administratortilgang. Åpne Game Library og velg **Create game**.

| Felt | Hva du skriver |
|---|---|
| Title | Tittelen, etter mønsteret over |
| Category (optional) | Der spillet hører hjemme. «Lands in» under feltet viser hvor det havner. |
| Beginner friendly | Kryss av hvis det passer |
| Source | Seminar, video eller trener |
| Starting position | Startposisjonen |
| Player role | Rollen, én per spiller |
| Win condition | Terminal (wins by) eller continuous (task), for hver spiller |
| Wins by / Task | Terminal i -ing-form, continuous i imperativ |
| Focus (optional) | Hva spilleren bør fokusere på. La det stå tomt når hovedlinjen sier alt. |
| Constraints | Regler for den spilleren |
| Game rationale | Under «Coaching notes & metadata», hvis det trengs |

La «Win & reset», «Shared constraints» og «Progression & scaling» stå tomme til vanlig.

**Siden kontrollerer ikke formatet.** Den krever bare tittel, startposisjon, rolle og vinnkondisjon. Den sier ikke fra om en feil posisjon i tittelen eller en uklar vinnkondisjon. Serier kan ikke settes opp i skjemaet. Spillet havner i subkategorien som passer til posisjonen tittelen starter med, så skriv posisjonsnavnet riktig.

### I koden

1. Legg spillet til i `src/data/games.json`.
2. Øk `totalGames` og tallet for kategorien i `src/data/games-meta.json`.
3. Legg id-en inn i riktig subkategori i `SIMPLIFIED_SECTIONS` i `src/finderCuration.ts`. Et spill som er steg i en serie, kan også stå alene i en annen subkategori. Inndelingen er forklart i `docs/game-finder.md`.
4. Kjør `npm run build`, og deretter `npm test`. Ikke kjør dem samtidig.
5. Åpne spillet i biblioteket og se at det ligger på riktig sted.

```json
{
  "id": "turtle-stay-behind",
  "title": "Turtle — Stay Behind the Elbows",
  "category": "turtle",
  "source": "Turtle Games",
  "level": "beginner",
  "type": "mixed",
  "startingPosition": "Defender in turtle. The attacker is chest-to-back with the hands connected around the shoulders.",
  "players": [
    {
      "role": "Attacker",
      "objective": "Keep their elbows between your arms and legs, and keep driving their hands to the mat so they cannot fight your grips.",
      "winCondition": "Stay behind both elbows.",
      "winType": "continuous",
      "constraints": ["Only one hook at a time."]
    },
    {
      "role": "Defender",
      "objective": "",
      "winCondition": "Standing with both hands off the mat, or facing your partner.",
      "winType": "terminal",
      "constraints": []
    }
  ],
  "constraints": [],
  "designRationale": "",
  "tags": ["turtle", "back-control", "stay-behind", "hooks", "beginner-friendly"],
  "skills": ["connection", "immobilize"],
  "progression": null,
  "sourceUrl": null
}
```

| Felt | Regel |
|---|---|
| `id` | Unik, små bokstaver med bindestrek. Endres aldri, heller ikke når tittelen endres, for lagrede økter viser til den. |
| `category` | `standing`, `guard`, `guard-passing`, `stand-up`, `pinning`, `turtle`, `back-control`, `submissions`, `leg-locks` eller `whole-space`. Må være fylt ut her. |
| `level` | `beginner` når spillet har taggen `beginner-friendly`, ellers `intermediate`. Vises ikke, men styrer øktgeneratoren. |
| `objective` | «Focus». Tom tekst (`""`) når hovedlinjen sier alt. |
| `winCondition` | Hovedlinjen, uten «Wins by» eller «Task» foran |
| `winType` | `terminal` («Wins by») eller `continuous` («Task»), for hver spiller |
| `type` | Det samme som `winType` når spillerne har samme type, ellers `mixed` |
| `constraints` | Regler for spilleren. Listen på selve spillet er for regler som gjelder begge, og er vanligvis tom. |
| `skills` | Én eller flere av `connection`, `distance`, `destabilize`, `segment`, `isolate`, `immobilize` |
| `progression` | `null`, eller plassen i en serie. Oppdater da også `prevId`, `nextId` og `totalSteps` på de andre spillene i serien. |

- `tests/gameFormat.test.ts` sjekker blant annet posisjonsnavn, like titler, vinnkondisjoner og Beginner friendly. Den kan ikke sjekke om spillet gir mening på matta.
- Hvis en test sier at posisjonen ikke stemmer, legg spillet til i `POSITION_OVERRIDES` i `src/primaryPosition.ts`.
- Endrer du tittelen på et spill som er med i et seminar, endre den også i `src/data/seminars.json`. Testen sier fra hvis de er ulike.
- Slett aldri et spill fra `games.json`. Ta det ut av biblioteket i `src/retiredGames.ts`, for lagrede økter kan fortsatt bruke det.
- Et spill som er endret på nettsiden, ligger i databasen og går foran versjonen i `games.json`.

## 9. Til LLM-er

LLM-er misforstår ofte jiu-jitsu. Følg derfor disse reglene:

1. **Spør når du er i tvil.** Det gjelder særlig hvilken posisjon spillet starter i, hvem som er øverst, hva som teller som seier og hva et uttrykk betyr. Ikke gjett.
2. **Ikke finn på regler.** Hold deg til det treneren eller kilden sier. Mangler det noe, spør om det.
3. **Ikke bytt ut posisjoner med noe som ligner.** Inside ashi er ikke cross ashi. Crab ride er ikke back control før begge hooks eller body triangle er på plass.
4. **Forkort uten å endre spillet.** Hvem som gjør hva, hva som teller og sikkerhetsreglene må bli med.
5. **Vis forslaget i malen over først**, sammen med det du er usikker på. Legg det inn når treneren har godkjent det.
6. **Si fra om spillet er uklart eller finnes fra før.** Vi har heller færre, tydelige spill enn mange like.

## Sjekkliste

- [ ] Tittelen starter med et navn fra tabellen og sier hva man gjør
- [ ] Startposisjonen er skrevet helt ut, med ett navn per posisjon
- [ ] Hver hovedlinje er merket terminal eller continuous: -ing-form etter «Wins by», imperativ etter «Task»
- [ ] Grepet på hælen heter false grip, og «no finish» står i vinnkondisjonen når grepet er seieren
- [ ] «Focus» er bare med når det sier noe mer enn hovedlinjen
- [ ] Hovedlinjen gir mening alene og kan sees av en som ser på
- [ ] Bare regler som forandrer spillet er med, og sikkerhetsreglene er korte
- [ ] Beginner friendly er bare brukt når det passer
- [ ] Ingen andre spill i biblioteket har de samme reglene
- [ ] En trener har godkjent spillet
