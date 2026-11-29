# Streamlining review (29 November 2026)

An audit of how VÅR BORG feels at the table: how many chat cards it posts, how
wordy they are, how many buttons they show, and where play stalls. Nothing has
been changed yet. Each finding has a number (S1, S2 …) so the designer can
approve it on its own. No finding changes a rule. Rules questions are marked
**Question** and go to GAPS.md once the designer rules.

Status: **Open** (not yet decided), **Approved**, **Built**, **Declined**.

## How it was measured
- **Pass 1, play-through.** Run in the local test world "Var Borg Test" as the
  Dark Master. Each moment was played through the system's own functions and
  dialogs, and the cards were counted as they appeared in chat. Dice were fixed
  where a particular result was needed. Afterwards the world was put back
  exactly as it was: actors, token actors, settings, the clock, and the 69 test
  messages removed.
- **Pass 2, code sweep.** All 138 places in `module/` that post to chat
  (`ChatMessage.create`, `toMessage`, `postSmallCard`), sorted into Needed,
  Merge, Quieter, Drop and Spoiler.
- **Pass 3, wordiness.** Word counts of cards and dialogs in play, plus every
  tooltip and hint string in `lang/en.json`.
- **Pass 4, buttons.** Buttons per card in play, and whether Fortune could live
  in a right-click menu.
- **Pass 5, flow.** Dialogs, clicks and dead ends noticed along the way.

## Scoreboard (before)

| Moment | Cards | Words on the biggest card | Buttons | Dialogs |
|---|---|---|---|---|
| New day, quiet (6 characters) | 6 | 22 | 1 | 1 |
| New day after a day of play | 6 + 1 per actor with a daily use + 1 per condition that ends | 22 | 1 | 1 |
| **Downtime, 3 days, 6 characters** | **22** (2 after S1, S3, S4) | 48 | 1 | 1 (98 words) |
| Ability test (from the sheet) | 1 | 14–28 | 0–2 | 1 (81 words, 7 fields) |
| Initiative, 4 combatants | 4 (1 after S8) | 7 | 0 | 0 |
| Foe attacks, character defends and fails | 2 | 50 | 4 | 1 (95 words) |
| Character attack hits, damage dealt | 2 | 60 | 5 | 1 (108 words) |
| **Power with Ember (Deal the table)** | 2 | **~150** | 4 | 1 (90 words) |
| Foe's Gloom ability on an area | 2 | 91 | 1 per target | 0 |
| Turn passes, round starts | 0 | — | — | — |
| Combat ends (no ammunition used) | 0 | — | — | — |
| **One wound (0 HP, test failed)** | **4** (2 after S9) | 30 | 1 per card | 2 |
| Item posted to chat | 1 | 5 (weapon) to 219 (class) | 0 | 0 |
| Travel, one phase | 1 | 74 | 0 | 0 |
| Treasure / search a foe | 1 / 1 | 27 / 8 | 1 / 0 | 1 / 0 |

What works well already: plain tests are short. Fortune buttons only appear when
they can be used. Turns and rounds pass without any cards. Icon-only buttons all
have tooltips.

## Findings

### Too many cards

**S1. One dawn card for a new day.** *Built 29 Nov: a new day with a starving, a Doomed and a sleepless character went from 7 cards to 3 · L*
- **Where:** `days.mjs` `startDays`; `weather.mjs:282`, `misery.mjs:572`,
  `uses.mjs` `resetLimitedUses`, `timers.mjs:120/125` `endCondition`.
- **What happens:** a new day posts separate cards for dawn, weather and Misery,
  then one per actor whose daily uses come back, one per condition that ends, and
  one per character who didn't sleep.
- **Proposal:** one card with a section for each of these. Cards with a roll or
  button you must act on stay separate (the Doomed wound test, the starvation
  damage roll).

**S2. "Doomed, already at maximum wounds" every day.** *Built 29 Nov: no card when nothing changes; "Doomed Doomed" fixed · S*
- **Where:** `agony.mjs:155` `postDoomedWoundCard`.
- **What happens:** a card every morning saying nothing changes.
- **Proposal:** a line on the dawn card instead.
- **Also:** the heading reads "Nub Cinder-Snout is Doomed **Doomed**:", with the
  word twice.

**S3. Rest: one card per character.** *Built 29 Nov: one rest card with a row per character (healing, uses back, item effects); Infected damage keeps its own card, after it · M*
- **Where:** `rest.mjs:87`, `:225`, `:266`; Cartomancer readings from item hooks.
- **What happens:** a rest card, then a card for each character, then extra item
  cards (such as Readings and Second Breakfast).
- **Proposal:** one rest card with a row per character: what they healed, what
  came back, and their item effects.

**S4. Downtime repeats a whole day's cards for each day.** *Built 29 Nov: one card for all the days; a 3-day Downtime went from 22 cards to 13 (the rest are S3) · M*
- **Where:** `startDays(…, count)`.
- **What happens:** 22 cards for 3 days with 6 characters.
- **Proposal:** one dawn card covering all the days ("Days 68–70"), with one line
  per day for weather and Misery.

**S5. Foes' daily uses coming back are announced, and they are spoilers.** *Built 29 Nov: announced only for actors a player owns · S*
- **Where:** `uses.mjs:300` `actorsForNewDay` covers every actor plus every
  unlinked token on every scene.
- **What happens:** players can read which abilities a foe has.
- **Proposal:** foes' uses come back without a message, or at most as a line
  whispered to the Dark Master.

**S6. The Ember and Gloom spend line duplicates the card.** *Built 29 Nov: power, spell and Gloom cards spend quietly; reaction powers and the panel still post a line · S*
- **Where:** `pools.mjs:245` `postSpend`.
- **What happens:** the power card already says "Paid 🟒1 from the Ember pool",
  and the Gloom card says "Paid ☾3".
- **Proposal:** no separate line when a power, spell or Gloom card shows the
  cost. Keep it for spends made from the pools panel.

**S7. Round-start weather bonus card.** *Built 29 Nov · S*
- **Where:** `pools.mjs:78` `postWeatherBonus`.
- **What happens:** a card every round on a Day of ember or gloom, although the
  pools panel shows the extra charges.
- **Proposal:** no card.

**S8. Initiative: one card per combatant.** *Built 29 Nov: rolling several at once posts one card with the order (hidden combatants on a Dark Master card); a single roll keeps Foundry's card · M*
- **Where:** Foundry's own `rollAll`.
- **What happens:** 4 cards for 4 combatants.
- **Proposal:** one "Initiative" card listing the order.

**S9. The wound chain posts 4 cards.** *Built 29 Nov, differently: the outcome, the Table of Agony button and its result go onto the wound test's own card (the player who rolled posted it, and the Dark Master may change any card), so 2 cards; the test card keeps its dice for Fortune (S21) · M*
- **Where:** `agony.mjs:99`, `:178`, `:229`; `ability-test.mjs`.
- **What happens:** the wound card, then the Toughness test card, then a "roll on
  the Table of Agony" card, then the result. That's 4 cards, 2 dialogs and 2 clicks.
- **Proposal:** the wound card grows instead. The test result is written onto it,
  then the Agony button, then the injury.

**S10. Small cards that could be quieter.** *Built 29 Nov, in part: a move and a used-up "next roll only" buff are notifications for the player, not chat lines. Kept in chat: raising a shield, taking cover and shuffling a deck (each costs an action the table should see), Glow starting and adrenaline ending (rare) · S*
- Moving that uses up an action posts a line each time (`movement.mjs:225`).
- Others: "next roll used" (`outcomes.mjs:660`), adrenaline ends
  (`effects.mjs:798`), Glow starts (`glow.mjs:42`), deck shuffled
  (`cards.mjs:320`).
- **Proposal:** fold each into the card that caused it, or show it as a
  notification. Check in play first which ones players miss.

### Too many words

**S11. Power card prints every outcome and the full description.** *Declined 29 Nov: the designer prefers power cards to show all results*
- **Where:** `dice/power.mjs` `rollPowerTest`, `powerOutcomeLines`.
- **What happens:** Deal the table, with a Failure, printed the outcomes for
  Triumph, Success, Failure and Ruin, plus the whole description. About 150 words.
- **Proposal:** show only the outcome that happened. The description and the
  other outcomes fold away (click to open). Same for spell cards.

**S12. The Encumbered reminder on every roll.** *Built 29 Nov, differently: shortened to "Encumbered: Bane." instead of a tooltip (it is built in 9 places) · S*
- **What happens:** "Encumbered: Bane on Strength and Agility tests." appears on
  every test, attack and defence.
- **Proposal:** move it to a tooltip on the "Bane" tag.

**S13. Lines that say what a button or line already says.** *Built 29 Nov: all six; the foe damage card also shows damage once · S*
- Attack card: "You hit. Deal damage." directly above the **Inflict 7 damage** button.
- Defence card: "You are hit. Take damage." above **Take 2 damage**. "Damage
  (d6): 2" and "Damage taken: 2" both appear when nothing lowered the damage.
- Defence heading: "Defence against Searing touch" then "against Firedamp
  Wraith's Searing touch". The weapon is named twice.
- Foe attack card: "Foes do not roll. The target tests Agility to defend."
  appears on every attack.
- Agony result: "Skull fracture" then "Skull fracture, bane on all tests". Also
  "A lasting injury, shown in Conditions. The Dark Master removes it when it heals
  or ends."
- Travel card: "Omen (ongoing)" printed twice.
- **Proposal:** cut each to one line. Explanations move to tooltips.

**S14. Tooltips and hints.** *Built 29 Nov: all 83 drafts in TOOLTIPS_REVIEW.md approved and applied (3,607 → 2,495 words) · M*
- **What happens:** 595 tooltip and hint strings with 11,768 words between them.
  83 are over 30 words and 13 are over 50. The longest are settings hints (up to
  94 words: Raised ground, Uses frequency, Lasting areas). Some tooltips cite
  rules ("Roll on the table (rules 2.7)").
- **Proposal:** a trim pass. Aim for tooltips under 20 words and settings hints
  under 40, and drop rule citations from tooltips.

**S15. Item cards are missing what players want.** *Built 29 Nov: equipment leads with the sheet's stats line; a description over 80 words folds under Description · S*
- **What happens:** posting a weapon shows "No description." without its damage,
  range or properties. A class card posts 219 words of flavour text.
- **Proposal:** weapon, armour and shield cards lead with a stats line. Long
  flavour text folds away.

### Buttons

**S16. Used buttons stay on the card, greyed out.** *Built 29 Nov: `tidyCard` in chat-card.mjs hides buttons already switched off when a card is drawn · S*
- **What happens:** after Inflict, the attack card keeps 4 greyed buttons forever.
- **Proposal:** remove buttons once the card is settled. The Fortune log line
  stays as a record.

**S17. Fortune in a right-click menu.** *Built 29 Nov as a player setting, Fortune behind an icon (on by default): a card's Fortune and item buttons sit behind one Fortune (n) toggle, and right-clicking the card offers Spend Fortune…; off shows all the buttons. Found while building it: Fortune's Lower damage by d6 rolled 0 since step 50d (its name clashed with the item effects'); fixed · M*
- **What happens:** a failed defence shows 4 buttons, 3 of them Fortune. A hit
  shows 5.
- **This is possible.** Foundry v14 builds each chat card's right-click menu with
  the `getChatMessageContextOptions` hook (checked in Foundry 14.369). The system
  can add one entry per Fortune spend and per item spend (Bend Fate, Intercept,
  Riffle …), each shown only when it applies. The entries would use the same list
  as the buttons today (`fortuneSection` / `availableSpends`, `fortune.mjs:163`)
  and the same code when pressed (`fortune.mjs:206`).
- **Drawbacks:** players don't see what is on offer, right-click is clumsy on
  tablets, and the menu also holds Foundry's own entries (Delete, Reveal …).
- **Proposal:** the card keeps its main button (Inflict / Take damage / Defend).
  Fortune and item spends move behind one small **Fortune** icon on the card,
  which opens the same menu as right-click. Build it on the defence card first
  and compare at the table.

**S18. Gloom area buttons repeat names.** *Built 29 Nov: one button per character, named as its token · S*
- **Where:** `dice/gloom.mjs:101`.
- **What happens:** when several tokens on the map belong to one character, the
  card shows "Test as Clementine" three times.
- **Proposal:** one button per character. Buttons also name the token rather
  than the actor.

### Flow

**S19. Every test opens a dialog.** *Already done by step 99 C1 (28 Nov), kept as is: a roll dialog with nothing to pick is skipped and Shift-click forces it open; ability tests always open for the DR. The finding was wrong: the dialogs measured had something to pick*
- **What happens:** the test dialog has 81 words and 7 fields, the attack dialog
  108 words. It opens even when the default DR and no Boon or Bane is what you
  want.
- **Proposal:** Shift-click rolls at once with the defaults. Step 99 C1 already
  skips dialogs when nothing can be picked.

**S20. Foe HP shown to everyone.** *Built 29 Nov (GAPS 360): players see Healthy / Bruised / Bloodied / Wounded / Dead · S*
- **Where:** the damage card (`defence.mjs` / foe damage card).
- **What happens:** the card is public and shows "HP 15 → 8 (of 15)" for foes.
- **Proposal:** show foe HP only to the Dark Master. Players see the damage dealt
  and words such as "bloodied".

**S21. Fortune on tests the system asks for.** *Built 29 Nov (GAPS 359): undo where it can, a button where it cannot, and a paused rest · L*
- **Where:** `rollAbilityTest` callers in `agony.mjs`, `panic.mjs`,
  `persistent.mjs`, `hazards.mjs`, `rest.mjs`, `medicine.mjs` …
- **What happens:** tests the system asks for (wound test, Panic, persistent
  damage, hazards, rest interruption, medicine) are rolled with `fortune: false`,
  so they offer no Fortune reroll. Tests from the sheet do.
- **Ruling:** yes (GAPS 359). **Bigger than first thought:** each of these
  tests acts on its result at once (a failed wound test posts the Agony card, a
  passed persistent test ends the damage). A Fortune reroll must undo that and
  do what the new result gives, as for other cards (GAPS 103, 219), so each
  caller needs that work, not just `fortune: true`.

## Pass 6: character creation, travel and merchants (29 November 2026)

Played through in the test world as a player and the Dark Master would, then
put back as it was (three throwaway actors removed, Scabble's silver and items,
the day, the clock and the chat restored).

| Moment | Windows and dialogs | Clicks | Cards | Notes |
|---|---|---|---|---|
| New blank character | the sheet (101 buttons) | 1 | 1 | "starts with 1 Fortune" |
| Random character (header dice icon) | 2 dialogs | 3 | 2 | sheet redrawn 24 times |
| Choose ancestry and class, roll the rest | 2 dialogs | 3 | 1 | sheet redrawn 23 times |
| Creation Helper, abilities to class | 1 window (889 words) | about 9 | 6 | the setting is off by default |
| Travel, one phase | the Overland panel (82 words) | 1 | 1 (about 30 words) | clear plan line |
| Travel through a night | + New day dialog | 2 | 2 | |
| Merchant: open, buy, buy from a stack, sell | the shop (57 words) + 1 quantity dialog | 4 | 3 | one card per trade |

What works well: random characters are quick; the Creation Helper narrows the
ancestry feats to the chosen ancestry (97 → 9); the Overland panel previews
each phase; the shop is short and shows every price.

### Character creation

**S22. "Wipe everything?" on a blank sheet.** *Built 29 Nov: the three starting weapons no longer count as something to wipe · S*
- **Where:** `random-character.mjs`, the Random character and Choose
  ancestry and class header buttons.
- **What happens:** a brand-new character still asks "Roll a fully new
  character? Everything on the sheet is wiped: every item, feat…", with
  nothing to wipe.
- **Proposal:** skip the question when the sheet is untouched (abilities 0,
  only the three default attacks).

**S23. A stale Fortune card for every new character.** *Built 29 Nov: still rolled, no card · S*
- **Where:** `fortune.mjs` `postStartingFortune` (GAPS 110).
- **What happens:** making a character posts "X starts with 1 Fortune (d3)".
  A random character then rolls Fortune again and says so on its own card,
  so the first card is wrong a moment later.
- **Proposal:** keep the roll, drop the card; the sheet shows the Fortune,
  and the random character's card already lists it.

**S24. Two dialogs for "Choose ancestry and class".** *Built 29 Nov: the wipe warning is in the one dialog · S*
- **What happens:** pick ancestry and class, press Roll the rest, then a
  second dialog warns that the sheet is wiped.
- **Proposal:** put the warning in the first dialog (when the sheet is not
  blank, S22), so it is one dialog.

**S25. A sentence twice in the Autodidactism choice.** *Built 29 Nov · S*
- **What happens:** "Spells from other lists are cast with Bane." appears
  twice: once from lang/en.json (Choices.spellList), once from the Hedge
  Mage feature's own note.
- **Proposal:** drop it from the lang text; the feature's note keeps it.

**S26. The sheet redraws 24 times while a character is built.** *Built 29 Nov: a random character draws the open sheet once at the end (24 → 2 redraws) · M*
- **What happens:** each step of a random character (abilities, ancestry,
  feats, background, class, equipment) redraws the open sheet; on a slow
  computer it flickers and stalls.
- **Proposal:** build the character with the sheet's redraws held back, and
  redraw once at the end.

**S27. The Creation Helper posts six cards, one of them bare.** *Built 29 Nov: the wealth roll is on the background card (five cards) · S*
- **What happens:** abilities, ancestry, a wealth roll that reads only "70"
  (its title is in the roll's flavour), background (which says "Wealth: …"
  again), class, and class power and spell.
- **Proposal:** the wealth roll goes onto the background card. Six cards for
  six steps is otherwise fair; one summary card at the end is an option.

### Travel

**S28. An encounter on the road is a dead end.** *Built 29 Nov: a Build the encounter button (Dark Master only) opens the encounter builder at that difficulty · M*
- **What happens:** the travel card says "Standard encounter (5 points).
  Roll the encounter type and the type of creature on the Combat Tables."
  The system's encounter builder does exactly that, but nothing links to it.
- **Proposal:** a button on the card that opens the encounter builder set to
  that difficulty (Dark Master only).

**S29. The dawn card comes before the night's travel card.** *Built 29 Nov: the New day questions come first, then the night's card, then the dawn card · S*
- **What happens:** travelling the Night phase ends at dawn: the New day
  dialog and the dawn card come first, then "The Night phase is spent on the
  road", so the chat reads backwards.
- **Proposal:** post the travel card, then start the new day.

**S30. Question: travelling all night, but "slept" is ticked.** *Built 29 Nov (GAPS 361): after a Night phase on the road, Slept starts unticked, with a line saying why · S*
- **What happens:** after a Night phase spent on the road, the New day
  dialog ticks Slept for everyone, so nobody becomes Fatigued unless the
  Dark Master unticks them.
- **Question:** should travelling through the night untick Slept by
  default? It decides Fatigue (rules 3.16), so it needs a ruling (GAPS).

### Merchants

**S31. One card per purchase or sale.** *Built 29 Nov: one receipt card per customer, merchant and day, growing while it is among the last 10 messages; seen live 29 Nov: a sale and two purchases made one receipt with the right silver · M*
- **What happens:** every Buy and Sell posts "X buys Y from Z for N s".
  A shopping trip of ten items is ten cards.
- **Proposal:** one receipt card per visit that grows with each trade
  (bought, sold, silver now), updated while the shop stays open.

**S32. The sell list hides what is held or worn.** *Built 29 Nov: marked "in hand" or "worn", and selling one asks first · S*
- **What happens:** Scabble's two Heavy shields show as two identical rows;
  one is in his left hand. Selling the wrong one is one click, with no
  question.
- **Proposal:** mark held and worn items in the sell list ("in hand",
  "worn"), and ask before selling one.

## Pass 2: every chat post, sorted

138 calls in total. The ones not listed here are **Needed**: rolls, results
someone acts on, or buttons.

- **Merge:**
  - New day: `days.mjs` `startDays`, `postLine`; `weather.mjs` `postWeatherCard`;
    `misery.mjs` `postMiseryCard`; `uses.mjs` `resetAndAnnounce`;
    `timers.mjs` `endCondition`.
  - Rest: `rest.mjs` `rest`, `restFor`, `infectionDamage`; `reading.mjs`
    `postReadingCard` (at rest).
  - Wound: `agony.mjs` `postWoundCard`, `woundTest`, `rollAgony`.
  - Initiative.
  - Sustained power: `outcomes.mjs` `endSustainedOutcomes` into the power card.
- **Drop:** `pools.mjs` `postSpend` (when a card shows the cost),
  `postWeatherBonus`.
- **Quieter (whisper or notification):** `movement.mjs` `spendForMove`,
  `outcomes.mjs` `useUpNextRoll`, `effects.mjs` `endAdrenaline`, `glow.mjs`
  `startGlow`, `cards.mjs` `shuffleDeckAction`, `dice/defence.mjs` `raiseShield`
  / `takeCover` (could be a token marker instead).
- **Spoiler:** `uses.mjs` `resetAndAnnounce` for foes; the foe damage card (HP).
- **Already whispered (fine):** `field-journal.mjs`, `local-links.mjs`.

## Suggested order for building
Start with the quick wins that cut the most noise: S6, S7, S2, S5, S16, S12, S13.
Then the merged cards: S1 and S4 (dawn), S3 (rest), S9 (wound), S8 (initiative).
Then S11 (power card), S17 (try the Fortune menu), S19 (Shift-click). S14 and
S15 can be done whenever there's time. S20 and S21 wait for the designer's
answer.
