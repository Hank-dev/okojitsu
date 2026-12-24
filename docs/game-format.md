# Spillformatet i ØkoJitsu

Dette er Eiriks format for spill i biblioteket. Alle spill i standardvisningen (Simplified) følger det. Econaut-spillene skrives om etter hvert, og nye spill skrives slik fra start. Det gjelder både når du skriver et spill selv og når du lar en LLM gjøre det. Forklaringen er på norsk, men spillene skrives på engelsk.

Målet er at et spill skal være

- **lett å finne:** tittelen starter med posisjonen, og hver posisjon har ett fast navn
- **lett å forstå:** startposisjon, oppgaver og hvordan man vinner står hver for seg
- **kort:** brukerne er trenere, så det opplagte utelates
- **komplett:** det treneren har skrevet, skal ikke gå tapt når et spill skrives om (se punkt 7)

## Et ferdig spill

> **Single Leg — Out to the Ankle and Put Hips Down**
>
> **Starting position:** Both players standing. The attacker holds a single leg at the knee.
>
> **Attacker**
> - Task: Move your partner around and slide your grip from the knee out to the ankle, into either armpit or any other ankle grip. Then put them down.
> - Wins by: Making their hips touch the mat. Hands alone do not count.
> - Constraints: Get out to the ankle before you finish.
> - Task focus: You can take them to their hands first.
>
> **Defender**
> - Task: Stay balanced and use your hands to fight the attacker's hands.
> - Wins by: Pulling your leg completely free.
>
> **Game rationale:** Adds the takedown to the movement from the knee to the ankle. Shows how lifting and controlling the ankle brings the hips down to the mat.

## Mal

```text
Title:              Position — What You Do
Starting position:  1–2 sentences
Player 1 role:
  Task:
  Wins by:
  Constraints:      (only if needed)
  Task focus:       (cues and priorities, if the coach has any)
Player 2 role:
  Task:
  Wins by:
  Constraints:      (only if needed)
  Task focus:       (cues and priorities, if the coach has any)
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
| Supine Guard | Bunnspilleren ligger på ryggen mot en stående partner, og det er ikke viktig hvor føttene er. |
| Inside Position | Begge føttene er mellom partnerens knær, vanligvis med grep om anklene, og den starten er viktig for spillet. |
| Seated Guard | Bunnspilleren sitter. |
| Butterfly Guard | Bunnspilleren sitter i butterfly guard. |
| Closed Guard | Closed guard. |
| Half Guard | Half guard. Med knee shield: `Half Guard, Knee Shield`. |
| Quarter Guard | En løsere variant av half guard. |
| K-Guard | K-guard. |
| De La Riva | De La Riva guard. |
| Knee Cut | Toppspilleren har et kne på vei gjennom. |
| Double Under | Toppspilleren har begge armene under beina. |
| Leg Drag | Toppspilleren har dratt partnerens bein over til siden. |
| Double Seated Leg Drag | Leg drag mens begge sitter. |
| Double Seated | Begge sitter i nøytral start, med én fot inne og én ute. |
| Straight Ashi | Se beinlåsposisjonene under. |
| Outside Ashi | Se beinlåsposisjonene under. |
| Cross Ashi | Se beinlåsposisjonene under. |
| Inside Ashi | Se beinlåsposisjonene under. |
| 50/50 | 50/50. 90/10 regnes som en slags 50/50. |
| Armbar | Spillet starter i eller like før en armbar. |
| Kimura | Spillet starter med et kimuragrep. |
| Triangle | Spillet starter i eller like før en triangle. |
| Reverse X | Bunnspilleren er i reverse X. |
| Leg Entanglement | En beinlås der utøverne velger posisjonen selv, eller der den ikke er bestemt. |
| Open Round | En hel runde uten en bestemt start. |

Mangler posisjonen? Bli enige om navnet først. Legg det så til i tabellen her og i listen `POSITIONS` i `tests/gameFormat.test.ts`.

### Beinlåsposisjonene

Tittelen bruker ashi-navnet fordi det er kort. Startposisjonen bruker det økologiske navnet.

| I tittelen | I startposisjonen |
|---|---|
| Straight Ashi | straight entanglement (aldri «standard entanglement») |
| Outside Ashi | outside entanglement |
| Cross Ashi | cross entanglement |
| Inside Ashi | inside entanglement |
| 50/50 | 50/50 |

Inside ashi og cross ashi er **ikke** samme posisjon. 411 er en mer spesifikk cross ashi.

## 2. Startposisjon

Beskriv starten så to utøvere kan stille seg opp uten å spørre.

- Skriv én til to korte setninger: hvem som er hvor, og hvilke grep de har hvis det betyr noe.
- Skriv den alltid helt ut. Aldri «Same as the previous game».
- Bruk ett navn per posisjon. Ikke list opp andre navn, for eksempel «cross ashi, saddle, 411».
- Finnes det flere starter å veksle mellom, står alle her.
- Hvis starten er en annen posisjon enn tittelen sier, må den nevnes. `Back Taking — From Crab Ride to the Back` starter med «Crab ride. …», og da finner søket den også.

Søket finner likevel vanlige alternative navn: «saddle» og «411» gir Cross Ashi, og «SLX» gir Straight Ashi. De ligger i `POSITION_SEARCH_NAMES` i `src/library.ts`, og nye alternative navn legges til der.

## 3. Spillerne

Hver spiller har en rolle og én oppgave. Spillere som kan vinne runden, har også én linje om hvordan.

**Rolle:** `Attacker` / `Defender` eller `Top player` / `Bottom player`. Bruk `Both players` med én felles oppgave når begge gjør det samme.

**Task** sier hva spilleren skal gjøre. Skriv det som en kort oppfordring, gjerne rundt ti ord: «Break your partner down to a hip and keep them there.»

**Wins by** sier nøyaktig hva som avgjør runden.

- Start med -ing-form: «Making …», «Getting …», «Pulling …».
- Linjen må gi mening alene, for kortene i biblioteket viser startposisjonen og denne linjen, men ikke oppgaven. Uten «Wins by» viser kortet oppgaven.
- Den må kunne sees av en som ser på. Skriv hva som teller, og hva som ikke teller hvis det er lett å misforstå.
- **Kan ikke spilleren vinne, skal det ikke stå noen «Wins by».** Det gjelder når spilleren bare holder på noe, eller når kilden sier «continuous» eller «no win condition». Da må oppgaven si alt spilleren skal gjøre, gjerne med «for as long as you can». Ikke lag en seier som ingen trener har skrevet eller godkjent.
- Ikke gjenta oppgaven ord for ord.

| Ikke slik | Slik |
|---|---|
| Getting them down. | Making their hips touch the mat. Hands alone do not count. |
| Control. | Ingen «Wins by». Oppgaven sier det: «Stay behind both elbows.» |
| Holding all three. | Connecting your hands under both elbows, chest connected and hips covered. |

## 4. Constraints

Ta bare med regler som forandrer spillet, og sett dem på spilleren de gjelder: «Do not connect your hands.», «No chest-to-chest.», «Only one hook at a time.» Mange spillere trenger ingen, men behold alle regler treneren har satt.

Utelat det trenere bestemmer selv:

- bytte roller eller partner
- hvor lenge runden varer
- at man starter på nytt etter en seier

**Sikkerhetsregler skal være med**, men korte: «Do not rip the heel.» eller «Put them down before you entangle, to protect their knees.»

Et tips som ikke er en regel, står i «Task focus»: «Keep driving their hands to the mat so they cannot fight your connections.» Det gjelder også prioriteringer og sitater fra treneren. Feltet er valgfritt i nye spill, men et task focus treneren har skrevet, blir med videre.

## 5. Game rationale

Valgfritt. Skriv én eller to korte setninger hvis de hjelper treneren å forstå hvorfor spillet virker, eller hvordan det kan tilpasses. La feltet stå tomt heller enn å gjenta reglene.

## 6. Nivå

Nivåene (`beginner`, `intermediate`, `advanced`, `all-levels`) er de samme som før. Nivået står i sitt eget felt, aldri i tittelen eller teksten.

## 7. Skrive om et spill uten å miste noe

Teksten til trenerne har informasjon som ikke skal forsvinne fordi formatet er kortere. Hver opplysning får en fast plass:

| I den gamle teksten | I formatet |
|---|---|
| Hva spilleren skal gjøre | Task |
| Hva som avgjør runden, og hva som ikke teller | Wins by |
| Regler, begrensninger og sikkerhet | Constraints |
| Tips, prioriteringer og sitater | Task focus |
| Hvorfor spillet virker, og hvordan det kan tilpasses | Game rationale |
| Kildehenvisninger, tidskoder og «neste spill» | Progression & scaling |

- Et task focus eller en regel kan bare fjernes når det samme fortsatt står et annet sted i spillet.
- Det som sto flere steder, sies én gang.
- Bytte av roller, omstart og rundetid utelates (se punkt 4).
- Er en regel uklar, spør treneren. Ikke gjett.
- Hele den gamle teksten ligger i `src/data/originalGameTexts.json` og vises under «Original text» nederst på spillet. Den gamle tittelen ligger i `src/data/formerGameTitles.json`, så søket fortsatt finner den. Legg spillet til i begge når du skriver det om.

## 8. Serier

Knytt spill sammen bare når de faktisk bygger på hverandre. Hvert spill i serien må fortsatt kunne leses alene, med full startposisjon og egne regler.

## 9. Legge til et spill

Søk alltid etter posisjonen i biblioteket først. Finnes det allerede et spill med de samme reglene, er det bedre å forbedre det enn å lage et nytt.

### På nettsiden

Krever administratortilgang. Åpne Game Library og velg **Create game**.

| Felt | Hva du skriver |
|---|---|
| Title | Tittelen, etter mønsteret over |
| Category (optional) | Der spillet hører hjemme. «Lands in» under feltet viser hvor det havner. |
| Level | Nivået |
| Round type | `Terminal`: man vinner ved å oppnå noe. `Continuous`: man holder på noe så lenge som mulig. `Mixed`: spillerne har hver sin type. |
| Source | Seminar, video eller trener |
| Starting position | Startposisjonen |
| Player role, Task objective, Wins by | Rolle og oppgave for hver spiller. «Wins by» bare for spillere som kan vinne. |
| Constraints & focus | Regler for den spilleren, og eventuelt et tips |
| Game rationale | Under «Coaching notes & metadata», hvis det trengs |

La «Win & reset» stå tomt. «Shared constraints» er for regler som gjelder begge, og «Progression & scaling» for kilde- og progresjonsnotater.

**Siden kontrollerer ikke formatet.** Den krever bare tittel, startposisjon, rolle og oppgave. Den sier ikke fra om en feil posisjon i tittelen eller en «Wins by» som mangler der spilleren kan vinne. Serier kan ikke settes opp i skjemaet.

### I koden

1. Legg spillet til i `src/data/games.json`.
2. Øk `totalGames` og tallet for kategorien i `src/data/games-meta.json`.
3. Kjør `npm run build`, og deretter `npm test`. Ikke kjør dem samtidig.
4. Åpne spillet i biblioteket og se at det ligger på riktig sted.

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
      "objective": "Stay behind both of your partner's elbows and keep them between your arms and legs.",
      "winCondition": "",
      "constraints": ["Only one hook at a time."],
      "taskFocus": ["Keep driving their hands to the mat so they cannot fight your connections."]
    },
    {
      "role": "Defender",
      "objective": "Stand up or turn around.",
      "winCondition": "Standing with both hands off the mat, or facing your partner.",
      "constraints": []
    }
  ],
  "constraints": [],
  "designRationale": "",
  "instructionsEdited": true,
  "tags": ["turtle", "back-control", "stay-behind", "hooks"],
  "skills": ["connection", "immobilize"],
  "progression": null,
  "sourceUrl": null
}
```

| Felt | Regel |
|---|---|
| `id` | Unik, små bokstaver med bindestrek. Endres aldri, heller ikke når tittelen endres, for lagrede økter viser til den. |
| `category` | `standing`, `guard`, `guard-passing`, `stand-up`, `pinning`, `turtle`, `back-control`, `submissions`, `leg-locks` eller `whole-space`. Må være fylt ut her. |
| `level` | `beginner`, `intermediate`, `advanced` eller `all-levels` |
| `type` | `terminal`, `continuous` eller `mixed` |
| `objective` / `winCondition` | «Task» og «Wins by». `winCondition` er tom når spilleren ikke kan vinne. |
| `constraints` | Regler for spilleren. Listen på selve spillet er for regler som gjelder begge, for eksempel «Stay connected.» |
| `taskFocus` | Valgfritt tips til spilleren, ikke en regel. Kan utelates. |
| `instructionsEdited` | `true` for spill i dette formatet. Da vises teksten akkurat slik den står her. |
| `skills` | Én eller flere av `connection`, `distance`, `destabilize`, `segment`, `isolate`, `immobilize` |
| `progression` | `null`, eller plassen i en serie. Oppdater da også `prevId`, `nextId` og `totalSteps` på de andre spillene i serien. |

- `tests/gameFormat.test.ts` sjekker blant annet posisjonsnavn, like titler, «Wins by» og at originalteksten er tatt vare på. Den kan ikke sjekke om spillet gir mening på matta.
- Hvis en test sier at posisjonen ikke stemmer, legg spillet til i `POSITION_OVERRIDES` i `src/primaryPosition.ts`.
- Slett aldri et spill fra `games.json`. Ta det ut av biblioteket i `src/retiredGames.ts`, for lagrede økter kan fortsatt bruke det.
- Et spill som er endret på nettsiden, ligger i databasen og går foran versjonen i `games.json`.

## 10. Til LLM-er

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
- [ ] Hver spiller har én kort oppgave
- [ ] «Wins by» gir mening alene og kan sees av en som ser på, og står bare på spillere som kan vinne
- [ ] Bare regler som forandrer spillet er med, og sikkerhetsreglene er korte
- [ ] Ingenting treneren har skrevet, er borte, og uklare regler er tatt opp med treneren
- [ ] Ingen andre spill i biblioteket har de samme reglene
- [ ] En trener har godkjent spillet
