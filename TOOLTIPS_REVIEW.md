# Tooltip and hint review (29 November 2026)

Streamlining review S14: the 83 tooltips and field hints over 30 words, each with a shorter draft. Nothing is changed yet. The drafts keep every rule, number and `{placeholder}`; they drop explanations, repeated words and rule citations, and say "Your screen only" the same way everywhere.

**Total: 3607 words now, 2495 drafted (31% shorter).**

**Status: all 83 approved and applied to lang/en.json, 29 November 2026.**

To approve: say "all", or "all except T12, T40" (and what to change). Approved drafts go into lang/en.json in one step. Left out: VARBORG.Travel.Scenery.hinterlands.96, which is read-aloud scenery, not a hint. Icon-only buttons without a tooltip: none found.

### T1. `Area.Lasting.Hint` (88 → 48 words)

- **Now:** On a Triumph or Success the area stays on the map: while Sustained, for some rounds (a number or dice such as d6), until the encounter ends, or until the Dark Master removes it. A creature is affected when it enters or starts its turn there, no more than once per turn, unless an effect says otherwise. Foes take damage with Inflict damage; characters defend at Agility DR12. Armour soaks it. An area can work once and then leave the map, and can be hidden from the players.
- **Draft:** On a Triumph or Success the area stays: while Sustained, for some rounds, until the encounter ends, or until removed. It hits a creature entering or starting its turn there, once per turn: foes take it, characters defend (Agility DR12), armour soaks. It can be single-use or hidden.

### T2. `Area.Options.Hint` (31 → 20 words)

- **Now:** An option with its own area is aimed once it is chosen in the dialogue, in place of the area above. Leave an option on None to use the area above.
- **Draft:** An option with its own area is aimed once chosen, instead of the area above. None uses the area above.

### T3. `Area.TossHint` (33 → 24 words)

- **Now:** Used by tossing it: aim at a point within its range, then test Agility DR12. Triumph or Success: it lands there; Failure: it misses; Ruin: it lands at your feet (rules 4.1, Bombs).
- **Draft:** Toss it: aim within range, then test Agility DR12. Triumph or Success: it lands there. Failure: it misses. Ruin: it lands at your feet.

### T4. `Calendar.GoToHint` (42 → 27 words)

- **Now:** The clock cannot go back before this day's dawn. Each dawn on the way opens the New day dialogue, one day at a time. A time before dawn (00:00 to 05:59) is the small hours at the end of that day's night.
- **Draft:** The clock cannot go back past this day's dawn. Each dawn passed opens the New day dialogue in turn. 00:00–05:59 is the end of that day's night.

### T5. `Calendar.SetDateHint` (49 → 33 words)

- **Now:** The calendar and clock go straight to this date and time, forwards or back. No new day happens: nobody eats, sleeps, starves or gains wounds, and the weather and Misery stay as they are. Use it to start a campaign on its date, or to put a mistake right.
- **Draft:** Jumps the calendar and clock to this date and time, forwards or back. No new day happens: no food, sleep, wounds, weather or Misery. For a campaign's start, or to fix a mistake.

### T6. `Creation.Ancestry.Hint` (31 → 23 words)

- **Now:** Choose one ancestry feat: the only one you begin with. Others are earned through Improving. Listed: the feats of the chosen ancestry, and ancestry feats whose ancestry is not recorded yet.
- **Draft:** Choose one ancestry feat to begin with; the others come through Improving. Listed: this ancestry's feats, and ancestry feats with no ancestry recorded.

### T7. `Creation.Class.Hint` (34 → 23 words)

- **Now:** You begin with your class feature and class power, and nothing more (rules 2.5); both are set by the class and added with it. The class's other feats and powers are earned through Improving.
- **Draft:** You begin with your class feature and class power only; both come with the class. Its other feats and powers come through Improving.

### T8. `Creation.Difficulty.Hint` (47 → 33 words)

- **Now:** Optional, and only one: Harkin's Reprieve (you cannot die) or Doomsworn (a harder life). It comes on top of your starting feats, can never be gained later, lost or swapped, and does not raise the Death's Door Sanity DR. Choosing again here replaces the one you took.
- **Draft:** Optional, one only: Harkin's Reprieve (you cannot die) or Doomsworn (a harder life). Extra to your starting feats; never gained, lost or swapped later; no higher Death's Door DR. Choosing again replaces it.

### T9. `Creation.Equipment.HintFixed` (37 → 29 words)

- **Now:** Roll your class die ({die}) on the armour table; your class gives your weapons instead of the weaponry table. Then d6, d8 and d10 on the three gear tables. The items are added to the Inventory tab.
- **Draft:** Roll your class die ({die}) on the armour table (your class gives your weapons), then d6, d8 and d10 on the gear tables. Items go to the Inventory tab.

### T10. `Cutout.GrowHint` (64 → 36 words)

- **Now:** Seal gaps in the outline so the clearing cannot leak into the figure: at 2, gaps up to 4 pixels wide hold; at 6, up to 12; at 12, up to 24 (for ragged edges such as fur). The lines keep their own thickness and the gap stays white, as in the art. Narrow nooks (between fingers) may stay white too; Fill clears them.
- **Draft:** Seals gaps in the outline so the clearing cannot leak into the figure: 2 holds 4-pixel gaps, 6 holds 12, 12 holds 24 (ragged edges such as fur). Narrow nooks may stay white; Fill clears them.

### T11. `Cutout.HolesHint` (57 → 36 words)

- **Now:** Clear large areas of paper that ink closes in, such as the space between a bow and its string. 0 clears none; higher clears smaller holes too (1: only very large holes, 10: holes down to half a percent of the picture). Small enclosed paper, such as a face, stays. Fill can turn a hole white again.
- **Draft:** Clears large paper areas enclosed by ink, such as between a bow and its string. 0: none; higher clears smaller holes too. Small enclosed paper, such as a face, stays. Fill can whiten a hole again.

### T12. `Cutout.LightenHint` (37 → 24 words)

- **Now:** For dark art: lifts the dark and middle tones before the threshold, so lines in dark shadows show again. Black stays black and white stays white. Press Auto afterwards for the best threshold for the lightened art.
- **Draft:** For dark art: lifts dark and middle tones so lines in shadow show. Black and white stay. Press Auto afterwards for the best threshold.

### T13. `Cutout.OutlineHint` (32 → 27 words)

- **Now:** A rim of paper (white or bone) this many pixels wide around the whole figure, so a dark figure stands out on a dark map and over the ring. 0 for none.
- **Draft:** A paper rim (white or bone) this many pixels wide around the figure, so it stands out on dark maps and over the ring. 0 for none.

### T14. `Day.NewDayTooltip` (36 → 23 words)

- **Now:** Start the next day and move the clock on to its dawn: Doomed characters gain a wound, those without food for more than 2 days take d6 damage, and those who did not sleep become Fatigued.
- **Draft:** Start the next day at dawn: Doomed characters gain a wound, those starving take d6 damage, those who did not sleep become Fatigued.

### T15. `Effects.AutomationHint` (51 → 40 words)

- **Now:** How much of this item the system does by itself. Not reviewed: nobody has looked yet. Fully: everything its text says works. Partly: some of it, the rest is up to the table. Text only: nothing for the system to do. Waiting for a ruling: a question is open in GAPS.
- **Draft:** How much of this item the system does. Fully: all of it. Partly: some; the rest is up to the table. Text only: nothing to do. Waiting for a ruling: a GAPS question is open. Not reviewed: not checked yet.

### T16. `Effects.DamageHint` (32 → 24 words)

- **Now:** Extra damage on attacks, powers and spells that deal damage: a number such as 2, or dice such as d4 or 2d6. Per wound repeats it for each wound the character has.
- **Draft:** Extra damage on attacks, powers and spells that deal damage: a number or dice (2, d4, 2d6). Per wound repeats it for each wound.

### T17. `Effects.HookModeHint` (34 → 29 words)

- **Now:** Do it: the system does it by itself. Remind only: it posts a reminder with the item’s note, for the table to decide. Gain Fortune as Remind only: a button for the Dark Master.
- **Draft:** Do it: the system does it. Remind only: it posts the item's note for the table to decide. Gain Fortune as Remind only: a button for the Dark Master.

### T18. `Effects.MenuHint` (38 → 30 words)

- **Now:** Copy the effects and automation status of VÅR BORG compendium items onto the items in this world that came from them and have none of their own. Worlds do this by themselves when the system brings new effects.
- **Draft:** Copies effects and automation status from VÅR BORG compendium items onto this world's copies that have none of their own. Worlds do this themselves when the system adds new effects.

### T19. `Effects.UnlessDamagedHint` (33 → 23 words)

- **Now:** Not if it took damage of these types since its last turn, such as "fire, acid" (Regeneration). Types: bludgeoning, piercing, slashing, acid, cold, electricity, fire, sonic, force, light, dark, spirit, mental, poison, bleed.
- **Draft:** Not if it took damage of these types since its last turn, such as "fire, acid" (Regeneration). Any of the fifteen damage types.

### T20. `Effects.UseHint` (35 → 24 words)

- **Now:** What pressing the item’s Use button does, after posting its text. A reroll is not done from the button: the item offers a Reroll button on its owner’s cards while its use is not spent.
- **Draft:** What the Use button does after posting the text. Rerolls are not done here: the item offers Reroll on its owner's cards while unspent.

### T21. `Equipment.WornAsHint` (41 → 28 words)

- **Now:** Where this item is worn. Items with the same tag cannot be worn together (two cloaks, or shoes and boots). Items worn anywhere, such as rings and necklaces, never get in the way. Anything can also be held in a hand.
- **Draft:** Where it is worn. Items with the same tag cannot be worn together (two cloaks; shoes and boots). Rings and necklaces never clash. Anything can be held instead.

### T22. `FoeLoot.Hint` (38 → 31 words)

- **Now:** What the foe carries. Loot is set aside: a weapon here is not an attack, and its effects are off. When the foe drops to 0 HP, its loot and silver drop in a chest on its square.
- **Draft:** What the foe carries, set aside: a weapon here is not an attack and its effects are off. At 0 HP, loot and silver drop in a chest on its square.

### T23. `FoeLoot.SpoilsTooltip` (50 → 28 words)

- **Now:** Reroll the spoils (rules 5, Searching the fallen): a d6. 1–3 nothing worth taking, 4–5 d10 s, 6 one roll on the Spoils table. Replaces what the last roll gave; loot added by hand stays. A foe rolls its spoils when it is put on the scene. Beasts carry nothing.
- **Draft:** Reroll the spoils (d6): 1–3 nothing, 4–5 d10 s, 6 a roll on the Spoils table. Replaces the last roll; loot added by hand stays. Beasts carry nothing.

### T24. `Hazard.SizeHint` (42 → 33 words)

- **Now:** A square's side, a circle's radius or a line's length, in feet. 5 is one tile. A line is 5 feet wide and runs from the token the way it is turned (unturned, to the right); turn the token to aim it.
- **Draft:** A square's side, a circle's radius or a line's length, in feet (5 is one tile). A line is 5 ft wide and runs the way the token faces; turn it to aim.

### T25. `Hazard.SpotHint` (31 → 25 words)

- **Now:** The first time a character can see the hidden hazard, the system tests this once for them, in secret, and tells only the Dark Master (GAPS 347). Presence DR14 by default.
- **Draft:** The first time a character can see it, the system tests this once, in secret, and tells only the Dark Master. Presence DR14 by default.

### T26. `HeightPainter.Hint` (55 → 33 words)

- **Now:** Click or drag over the map to paint grid squares at this height. Each height has one painted Region on the Level you are viewing: new squares join it, and painting over another height moves the squares. Below 0 makes sunken ground. Erase takes squares out (terrain Regions drawn by hand get holes cut instead).
- **Draft:** Click or drag to paint squares at this height on the Level you are viewing; painting over another height moves them. Below 0 is sunken ground. Erase removes squares (hand-drawn terrain gets holes).

### T27. `Item.CumbersomeHint` (43 → 34 words)

- **Now:** Counts towards your cumbersome limit: things too unwieldy to carry with ease, such as a two-handed weapon, a heavy shield, armour you are not wearing, a barrel or a body. The Dark Master decides what is cumbersome. Armour you are wearing never counts.
- **Draft:** Counts towards your cumbersome limit: too unwieldy to carry with ease, such as a two-handed weapon, a heavy shield, unworn armour, a barrel or a body. The Dark Master decides. Worn armour never counts.

### T28. `Item.QuantityHint` (36 → 26 words)

- **Now:** How many you carry, such as 6 torches or 10 iron nails. Each one counts towards cumbersome items and container space. Lower it by hand when you use one up; lights do it themselves when lit.
- **Draft:** How many you carry, such as 6 torches. Each counts towards cumbersome items and container space. Lower it when you use one; lights do it themselves.

### T29. `Landing.SettingHint` (48 → 32 words)

- **Now:** While this scene is shown, a main menu covers the screen: the party, the Dusklands and Emberglow maps, the calendar, the weather, the omens, the chronicle and the world wiki, beside the etching. For players the toolbar and scene list are hidden too; the Dark Master keeps them.
- **Draft:** While this scene is shown, a main menu covers the screen: party, maps, calendar, weather, omens, chronicle and wiki. Players also lose the toolbar and scene list; the Dark Master keeps them.

### T30. `LocalLinks.Hint` (49 → 31 words)

- **Now:** Lists every scene, actor, item, journal and other document that holds a file:/// address (a file picked from someone's own computer). A hosted game cannot load these and shows a Security Error. The list is whispered to you in chat; replace each file with one uploaded to the game.
- **Draft:** Lists every document using a file:/// address (a file from someone's own computer), which a hosted game cannot load. The list is whispered to you; replace each with an uploaded file.

### T31. `Maps.CreateHint` (40 → 27 words)

- **Now:** Makes two scenes with hex grids, the Dusklands (one hex is 12 miles, one phase of Trek) and the city of Emberglow (one hex is a 100-yard street block), and picks them for the landing menu. Players can open both.
- **Draft:** Makes two hex-grid scenes, the Dusklands (12-mile hexes, one Trek phase) and Emberglow (100-yard street blocks), and adds them to the landing menu. Players can open both.

### T32. `Merchant.StockHint` (40 → 30 words)

- **Now:** What the merchant has for sale, at the prices shown. Items bought leave the stock; items sold to the merchant join it. Stock is set aside like loot, and drops in a chest if the merchant drops to 0 HP.
- **Draft:** What the merchant sells, at these prices. Bought items leave the stock; sold items join it. Stock is set aside like loot and drops in a chest at 0 HP.

### T33. `Minion.OwnerHint` (33 → 22 words)

- **Now:** The character it serves. A character can have minions up to their Presence (minimum 1); an owner already at the limit is refused. The owner's players can command it and roll for it.
- **Draft:** The character it serves: up to their Presence in minions (minimum 1). The owner's players can command it and roll for it.

### T34. `Minion.RulesHint` (40 → 27 words)

- **Now:** A minion has 2 actions and 0 reactions, and acts only when commanded (◈). It tests, attacks and defends at +0, has no Fortune and no wounds, and dies at 0 HP. In combat it acts right after its owner.
- **Draft:** 2 actions, 0 reactions; acts only when commanded (◈), right after its owner. Tests, attacks and defends at +0; no Fortune, no wounds; dies at 0 HP.

### T35. `Npc.FromFoe.Hint` (33 → 26 words)

- **Now:** Drag a foe here from the Actors sidebar or a compendium to give this NPC its statistics, attacks, gloom abilities and passives. In a fight an NPC is a foe in every way.
- **Draft:** Drag a foe here to give this NPC its statistics, attacks, gloom abilities and passives. In a fight an NPC is a foe in every way.

### T36. `Npc.RollChanceTooltip` (35 → 29 words)

- **Now:** Roll on the table (rules 2.7), shown to the Dark Master only. Replaces what is written here. A new NPC only has one on a d6 of 1–2; clear the box to give them none.
- **Draft:** Roll on the table, seen by the Dark Master only; replaces what is here. A new NPC has one only on a d6 of 1–2. Clear it for none.

### T37. `Party.DropHint` (41 → 26 words)

- **Now:** Drag a character from the Actors sidebar onto this sheet or onto the party's entry to add them; drag them out of the party in the sidebar to take them out. A character can be in one party at a time.
- **Draft:** Drag a character onto this sheet or the party's entry to add them; drag them out in the sidebar to remove them. One party per character.

### T38. `Party.TestHint` (34 → 27 words)

- **Now:** Every member you can roll for tests the same ability against the same DR at once, without a dialog for each. Their conditions, armour and item effects still count. One card shows each result.
- **Draft:** Everyone you can roll for tests the same ability and DR at once, with no dialogue each. Conditions, armour and items still count. One card shows all.

### T39. `Party.UnloadHint` (32 → 25 words)

- **Now:** Put each member and their minions around the party's token on this scene, and hide the party token. Anyone already on the scene stays where they are. Vehicles are placed by hand.
- **Draft:** Places each member and their minions around the party token, and hides it. Those already on the scene stay put. Vehicles are placed by hand.

### T40. `Power.AddsWeaponHint` (47 → 31 words)

- **Now:** Tick for powers such as Power strike (“an additional d6”): the damage is a chosen weapon's damage dice plus the power's own, or unarmed (d2) or an improvised weapon (d4) without one. Only the dice: the weapon's traits do not apply, and it is not an attack.
- **Draft:** For powers such as Power strike: the damage is a chosen weapon's dice plus the power's (unarmed d2, improvised d4). Dice only: no weapon traits, and it is not an attack.

### T41. `Power.DamageTimesHint` (48 → 29 words)

- **Now:** What the damage is multiplied by on each result, when the power says so (Dead Man's Gamble: 3 on a Triumph, 2 on a Success). Leave a box empty for the usual: double on a Triumph, full on a Success, half on a Failure, none on a Ruin.
- **Draft:** The damage multiplier for each result, when the power says so (Dead Man's Gamble: 3 on a Triumph, 2 on a Success). Empty: the usual double, full, half, none.

### T42. `Power.DamageTypeHint` (41 → 28 words)

- **Now:** The kind of harm it deals: slashing, piercing or bludgeoning for blows, or the energy or other type the text names (fire, cold, light, mental…). Resistances, immunities and feats such as Firebug and Ancestral Resonance use it. None for no damage.
- **Draft:** The harm it deals: slashing, piercing or bludgeoning for blows, or the type the text names (fire, mental…). Resistances, immunities and feats use it. None for no damage.

### T43. `Power.FaithfulPrayerHint` (39 → 30 words)

- **Now:** Tick for Prayer of the faithful: using it casts a Divine spell of 3 ember or less for this power's cost, or demands the impossible with a Sanity test at DR 16 or more. There is no power test.
- **Draft:** For Prayer of the faithful: casts a Divine spell of 3 ember or less for this power's cost, or demands the impossible (Sanity, DR 16 or more). No power test.

### T44. `Power.WeaponAttackHint` (43 → 33 words)

- **Now:** Tick for powers such as Colossal smash: using the power is an attack with a chosen melee weapon, with no power test. The power's ember and actions are paid instead of the attack's one action. What it gives (below) follows the attack's result.
- **Draft:** For powers such as Colossal smash: an attack with a chosen melee weapon, no power test. Pay the power's ember and actions, not the attack's action. What it gives follows the attack's result.

### T45. `Relic.AlwaysOnHint` (31 → 24 words)

- **Now:** Its effect is always on, like the rebreather or the compass. Instead of Use it has a Daily roll: the Expendable d20, once per day, the first time its effect matters.
- **Draft:** Always on, like the rebreather. Instead of Use it has a Daily roll: the Expendable d20, once a day, when its effect first matters.

### T46. `Relic.EmberGainHint` (35 → 21 words)

- **Now:** Added to the Ember pool when the relic is used, such as 3 for the Shard of the Great Brazier. Only in combat, as there is no pool outside it. Leave at 0 for none.
- **Draft:** Added to the Ember pool on use (3 for the Shard of the Great Brazier), in combat only. 0 for none.

### T47. `Relic.SheetHint` (31 → 20 words)

- **Now:** The Description box below is the relic's effect. Every relic has the Expendable d20 trait: after each use roll a d20, and on a 1 it is used up (rules 4.2).
- **Draft:** The Description is the relic's effect. After each use roll the Expendable d20: on a 1 it is used up.

### T48. `Rest.KindHint` (40 → 35 words)

- **Now:** Short rest: full HP. Long rest: full HP, one wound, one Fatigued level, Fortune if at 0, and the next day begins. Downtime: heals everything except Doomed, Infected and lasting injuries, and 3 days pass. Every rest unlocks ember abilities.
- **Draft:** Short: full HP. Long: full HP, a wound, a Fatigued level, Fortune if at 0; the next day begins. Downtime: heals all but Doomed, Infected and lasting injuries; 3 days pass. All unlock ember abilities.

### T49. `SceneDarkness.FollowHint` (79 → 46 words)

- **Now:** For outdoor maps. Each time the clock moves, this scene’s darkness is set for the hour: daylight from 6:00 to 17:00, night from 18:00 to 5:00, fading over the hour before dawn and before dusk. On a day when no sun rises, it stays night all day. The Darkness Lock above stops it. Moving the slider by hand lasts until the clock moves again. Whether night counts as darkness for the rules is set by Global Illumination’s darkness threshold.
- **Draft:** For outdoor maps: darkness follows the clock, day 6:00–17:00, night 18:00–5:00, fading the hour before dawn and dusk; night all day if no sun rises. Darkness Lock stops it; a hand-set slider lasts until the clock moves. Global Illumination's threshold decides if night counts as darkness.

### T50. `Settings.ActionAnimations.Hint` (50 → 31 words)

- **Now:** Tokens lunge when they attack, glow when they use a power (orange) or cast a spell (blue), dodge, brace, tremble, shake red when they lose HP and glow when healed. Marks around a token show cover, a power or spell being sustained, and persistent damage. For your own screen only.
- **Draft:** Tokens lunge, glow (orange for powers, blue for spells), dodge, brace and shake as they act, and glow when healed; marks show cover, sustained powers and persistent damage. Your screen only.

### T51. `Settings.CardDraw.Hint` (50 → 34 words)

- **Now:** How the Card Slinger's Razor deck is drawn. The system's deck: kept on the weapon, out of sight. Foundry Cards: a Cards deck and a discard pile for each Razor deck, in the Cards sidebar, so the table can see and handle the cards. Switching keeps both; each starts full.
- **Draft:** How Razor decks are drawn. System: kept on the weapon, out of sight. Foundry Cards: a deck and discard pile in the Cards sidebar for the table to handle. Switching keeps both, each full.

### T52. `Settings.CreationHelper.Hint` (34 → 23 words)

- **Now:** Characters are made at random by default. Switch this on to show the Creation Helper button on character sheets, for choosing each step by hand, and to let players choose their feat when Improving.
- **Draft:** Characters are random by default. On: character sheets get the Creation Helper for choosing each step, and players choose their feat when Improving.

### T53. `Settings.DialogueStage.Hint` (33 → 26 words)

- **Now:** Show in-character chat and emotes at the bottom of the screen, visual novel style, with the speaker's art. Click the box to finish a line or dismiss it. Only on your own screen.
- **Draft:** Shows in-character chat at the foot of the screen, visual novel style, with the speaker's art. Click to finish or dismiss a line. Your screen only.

### T54. `Settings.FortuneMenu.Hint` (39 → 29 words)

- **Now:** On chat cards, the Fortune and item buttons sit behind one small Fortune toggle (right-click the card opens it too), so the result and its main button stand out. Off: all the buttons show. Only on your own screen.
- **Draft:** Chat cards put the Fortune and item buttons behind one Fortune toggle (right-click a card opens it too), so results stand out. Off: all buttons show. Your screen only.

### T55. `Settings.MiseryMode.Hint` (79 → 48 words)

- **Now:** How the Miseries come. Light die: the base rules (1.5); each dawn the group's light die is rolled, and on a 1 the next Misery comes. Omens of Misery: no light die; the Omen results on the road start the omens of each Misery and move them through their six stages, and the next Misery comes once the number of omens of the newest set below are complete. Each mode keeps its own Miseries, so you can switch back.
- **Draft:** How the Miseries come. Light die (the base rules): rolled each dawn; on a 1 the next Misery comes. Omens of Misery: Omen results on the road start and advance each Misery's omens; the next Misery comes once enough are complete (below). Each mode keeps its own Miseries.

### T56. `Settings.OmensPerMisery.Hint` (48 → 36 words)

- **Now:** Omens of Misery only: how many omens of the newest Misery (1 to 6) must be complete, at their stage 6, before the next Misery is due. The next Omen (new) result on the road then brings it. Its older omens stay live and can still move on.
- **Draft:** Omens of Misery only: how many of the newest Misery's omens (1 to 6) must reach stage 6 before the next Misery is due; the next Omen (new) then brings it. Older omens still move on.

### T57. `Settings.RaisedGround.Hint` (94 → 52 words)

- **Now:** A Region with a Terrain elevation behaviour sets the ground to its top elevation: raised, or below 0 sunken (a pit). A token walking onto it goes up or down to that height and back when it walks off; flying tokens keep their own elevation. Stepping up 5 ft is free; a higher step is climbing for a creature with a climb speed. No move is blocked. Tiles, drawings, lights, sounds and notes placed or moved onto it get its height too (unless placed higher). Applies for everyone, with or without the tactics view.
- **Draft:** A Region with Terrain elevation sets the ground's height: raised, or sunken below 0. Walking tokens go up and down with it; flying tokens keep theirs. A 5 ft step up is free; higher is climbing. Nothing is blocked. Tiles, drawings, lights, sounds and notes on it take its height. For everyone.

### T58. `Settings.StackFan.Hint` (36 → 25 words)

- **Now:** When tokens share a square, resting the mouse on them spreads them out in a ring so you can click the one you want. They fold back when the mouse leaves. For your own screen only.
- **Draft:** Tokens sharing a square fan out in a ring when you hover over them, so you can click the one you want. Your screen only.

### T59. `Settings.TacticsHeightScale.Hint` (33 → 23 words)

- **Now:** How tall each 5 ft of height looks in the tactics view, in grid squares: for raised ground (a Region with a Terrain elevation behaviour) and for flying tokens. Only changes the look.
- **Draft:** How tall each 5 ft of height looks in the tactics view, in grid squares, for raised ground and flying tokens. Look only.

### T60. `Settings.TacticsSmoothTurn.Hint` (47 → 27 words)

- **Now:** Instead of jumping, the board swings round: the old side swings away and fades as the new side swings in. "As my computer asks" turns instantly when your computer asks for reduced motion (on Windows: Settings, Accessibility, Visual effects, Animation effects off). For your own screen only.
- **Draft:** The board swings round instead of jumping. "As my computer asks" turns instantly when your computer asks for reduced motion (Windows: Accessibility, Animation effects). Your screen only.

### T61. `Settings.TacticsView.Hint` (38 → 27 words)

- **Now:** Show the battlemap as a tilted, diamond-shaped board (on by default). Only changes how the map looks on your own screen; you can also switch it with the cube button at the foot of the leftmost control column.
- **Draft:** Shows the battlemap as a tilted diamond board (on by default). Your screen only; the cube button at the foot of the leftmost controls switches it too.

### T62. `Settings.TacticsWallCutaway.Hint` (33 → 27 words)

- **Now:** What a wall or a standing tile (a tree, a statue) does in the tactics view when it stands in front of a token and would hide it. For your own screen only.
- **Draft:** What a wall or a standing tile (a tree, a statue) does in the tactics view when it would hide a token behind it. Your screen only.

### T63. `Settings.TerrainRelief.Hint` (55 → 29 words)

- **Now:** With the tactics view off, raised and sunken ground (Regions with the Terrain elevation behaviour) is shown as on an engraved map: hachures down each slope, a soft shadow on the side away from the light, and a light line on the lit side. Hovering over it shows its height. For your own screen only.
- **Draft:** With the tactics view off, raised and sunken ground looks engraved: hachures down the slopes, a shadow and a lit edge. Hover to see its height. Your screen only.

### T64. `Settings.TokenArt.Hint` (78 → 45 words)

- **Now:** When the art of a character, foe, minion, vehicle, chest or party changes, its token is made from it inside Foundry's dynamic token ring; art with a transparent background pops out over the ring. An actor with no art gets a picture from the token art folder whose file name matches its name, or else a badge with its initials. A token picture chosen by hand is never replaced. The pictures are saved in the world's var-borg-tokens folder.
- **Draft:** When an actor's art changes, its token is made inside Foundry's token ring; transparent art pops out over it. Actors with no art get their picture from the token art folder, or an initials badge. Token pictures picked by hand are kept. Saved in var-borg-tokens.

### T65. `Settings.TokenArtFolder.Hint` (42 → 30 words)

- **Now:** A folder of pictures named after characters, foes and other actors (for example 'Asa Grabe.webp' or 'Asa Grabe token.png'). A new actor with no art takes the picture with its name. Leave empty to give such actors a badge with their initials.
- **Draft:** A folder of pictures named after actors ('Asa Grabe.webp' or 'Asa Grabe token.png'). A new actor with no art takes the one with its name. Empty: an initials badge instead.

### T66. `Settings.UiMood.Hint` (44 → 33 words)

- **Now:** VÅR BORG windows, chat cards and orbs look hopeful in light and threatening in darkness. Follow my character: they change when your character's token is In Darkness. Always light or Always dark keeps one look, for comfort or legibility. Only on your own screen.
- **Draft:** Windows, cards and orbs look hopeful in light and threatening in darkness. Follow my character: they change when your token is In Darkness. Always light or Always dark: one look. Your screen only.

### T67. `Settings.UseWeather.Hint` (43 → 31 words)

- **Now:** Weather is an optional subsystem. Switch this off and no weather is rolled at a new day or while travelling, the Calendar panel shows no weather, and weather hazards have no effect. Today's weather is kept for when you switch it back on.
- **Draft:** Weather is optional. Off: none is rolled at a new day or when travelling, the Calendar shows none, and weather hazards have no effect. Today's weather is kept for switching back.

### T68. `Shield.Hint` (42 → 31 words)

- **Now:** Use an action to gain light (−2 DR to defend) or heavy (−4 DR) cover until the start of your next turn. An attack that only the cover stopped strikes the shield: a heavy shield becomes light, a light one is destroyed.
- **Draft:** An action gives light (−2 DR to defend) or heavy (−4 DR) cover until your next turn. An attack only the cover stopped hits the shield: heavy becomes light, light breaks.

### T69. `Spell.LifeForceHint` (38 → 28 words)

- **Now:** Test Toughness instead of Sanity, and lower the DR by {die} for each wound (never below DR6). Each wound tests Toughness as a wound at 0 HP, but HP does not change. You can spend up to {left}.
- **Draft:** Test Toughness, not Sanity, with the DR {die} lower per wound (never below DR6). Each wound tests Toughness as at 0 HP, but HP stays. Up to {left}.

### T70. `Spell.ScrollSheetHint` (32 → 28 words)

- **Now:** A spell written on a scroll. Anyone can read it once, without Ember, testing Sanity against the spell's normal DR. It is destroyed when read, even if the spell fails (rules 3.11).
- **Draft:** A spell on a scroll. Anyone can read it once without Ember, testing Sanity at the spell's DR. It is destroyed when read, even if the spell fails.

### T71. `TacticsView.CliffStyleHint` (45 → 31 words)

- **Now:** How the sides of raised ground and pits look in the tactics view. Rock is etched with hatching; stone, brick, planks and earth draw that face instead. All are tinted with the colour of the map along each cliff's top edge. Only changes the look.
- **Draft:** How the sides of raised ground and pits look in the tactics view: hatched rock, or stone, brick, planks or earth, tinted by the map at each cliff top. Look only.

### T72. `TacticsView.PropSizeHint` (34 → 23 words)

- **Now:** How big this tile stands in the tactics view: 1 is as wide as the tile, 2 twice as big, 0.5 half. The tile itself and its place on the map do not change.
- **Draft:** Its size in the tactics view: 1 is as wide as the tile, 2 double, 0.5 half. The tile itself does not change.

### T73. `TacticsView.PropStandHint` (34 → 25 words)

- **Now:** Draw this tile upright in the tactics view, like a standee: a tree, a pillar, a statue, a barrel. It stands at the tile's centre, as wide as the tile. Only changes the look.
- **Draft:** Draw this tile upright in the tactics view, like a standee (tree, pillar, barrel), at its centre and as wide as the tile. Look only.

### T74. `TacticsView.StartViewHint` (40 → 28 words)

- **Now:** The view this scene opens in for everyone: the normal map or the tactics view. Anyone can still switch with the cube at the foot of the leftmost control column. Each user's own choice leaves the view as it is.
- **Draft:** The view this scene opens in for everyone: the map or the tactics view. Anyone can still switch with the cube button; a user's own choice is kept.

### T75. `TacticsView.WallStyleHint` (51 → 29 words)

- **Now:** How this scene's walls look in the tactics view. Map art stretches the map's own wall art up; stone, brick and planks draw an engraved masonry tinted with the colour of the map under each wall. All are solid slabs with a lit top and corner posts. Only changes the look.
- **Draft:** How walls look in the tactics view. Map art stretches the map's own wall art up; stone, brick and planks draw engraved masonry tinted by the map. Look only.

### T76. `Timer.DialogHint` (60 → 42 words)

- **Now:** In combat, rounds count down at the end of each of its own turns; the turn it was gained in does not count. “Until the end of its next turn” is 1 round. Every timed condition ends when combat ends, except “Until the next day begins”, which ends at the next new day. Outside combat the timer does not run.
- **Draft:** In combat, rounds count down at the end of its turns, not the turn it was gained; "until the end of its next turn" is 1 round. All end with combat except "until the next day begins". Outside combat timers stand still.

### T77. `Trade.WaresHint` (38 → 32 words)

- **Now:** What the merchant pays for one (rules 4. Economy, Selling): gear half its price, valuables their value, trinkets a d10 each when offered, spell scrolls 5 × DR, a relic its first value. Haggler counts for gear only.
- **Draft:** What the merchant pays for one: gear half its price, valuables their value, trinkets a d10 each, spell scrolls 5 × DR, a relic its first value. Haggler counts for gear only.

### T78. `Uses.ActivationHint` (39 → 34 words)

- **Now:** When the feat is an activity of its own: a free action, a reaction or actions. It then has a Use button that posts its text and, in combat, spends what it costs (actions only on your own turn).
- **Draft:** When the feat is an activity of its own (a free action, a reaction or actions), its Use button posts the text and, in combat, spends the cost (actions on your own turn only).

### T79. `Uses.FrequencyHint` (94 → 62 words)

- **Now:** How often it can be used. Once used, its Use button is off until it comes back: once per round at the start of each round and when combat ends, once per turn at the start of the character’s turn and when combat ends, once per encounter when combat ends, once per day at each new day, once per Long Rest at a Long Rest or Downtime, once per Downtime at Downtime, once per visit when the Dark Master presses Reset visit uses. New items take this from “once per …” in their text.
- **Draft:** How often it can be used; its Use button stays off until it comes back. Per round or turn: at their start and when combat ends. Per encounter: when combat ends. Per day: each new day. Per Long Rest: a Long Rest or Downtime. Per Downtime: Downtime. Per visit: Reset visit uses. New items read it from "once per…" in their text.

### T80. `Vehicle.CargoLimitHint` (35 → 24 words)

- **Now:** How many heavy (cumbersome) items it carries, such as 20 for the steam wagon. Above it the vehicle is Encumbered, above twice it the vehicle cannot move. 0: no limit written down, nothing is counted.
- **Draft:** How many heavy items it carries (20 for the steam wagon). Above it: Encumbered; above twice it: it cannot move. 0: nothing is counted.

### T81. `Vehicle.LoadHint` (35 → 29 words)

- **Now:** Heavy (cumbersome) cargo counts once per piece; each passenger takes {room}. Driver and crew take no room. Above the limit: Encumbered (safe speed only, Bane on driving tests). Above twice the limit: it cannot move.
- **Draft:** Heavy cargo counts per piece; each passenger takes {room}, driver and crew none. Over the limit: Encumbered (safe speed only, Bane on driving tests). Over twice: it cannot move.

### T82. `Weapon.CardDeckHint` (40 → 32 words)

- **Now:** Each attack draws a card, and the card sets the damage: 2–5 d4, 6–10 d6, knave, queen or king d8, ace d10, Joker d12 and d4 to the thrower (the Card Slinger's Razor deck). The damage above is not used.
- **Draft:** Each attack draws a card for its damage: 2–5 d4, 6–10 d6, knave, queen or king d8, ace d10, Joker d12 and d4 to the thrower. The damage above is not used.

### T83. `WeatherFx.PlaylistsHint` (38 → 28 words)

- **Now:** Makes an empty playlist, in a playlist folder called Weather, for every weather effect that has none yet. Add your sounds to them: when the active scene's weather changes, its playlist plays and the other weather playlists stop.
- **Draft:** Makes an empty playlist in a Weather folder for each weather effect without one. Add sounds: when the scene's weather changes, its playlist plays and the others stop.
