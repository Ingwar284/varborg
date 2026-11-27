/**
 * The 20 common hazards of the Dark Master's Guide, Subsystem: Hazards
 * (PLAN step 96e, GAPS 347). One list feeds both the compendium content
 * (content/hazards/*.json, written by tools/build-hazards.mjs) and the
 * test that checks each one against the rules document.
 *
 * Fields, as on the hazard sheet:
 * damage [dice, type], condition [id, lasts kind, rounds or escape DR],
 * persistent [dice, type], spot/defend/disable [ability, DR],
 * method, area [shape, size in feet], frequency, after, foesKnow.
 */

export const HAZARDS = [
  {
    name: "Bear trap", img: "icons/svg/trap.svg",
    description: "Iron jaws on a chain, set under leaves, straw or a loose rug. Rat catchers and poachers leave them everywhere, and rarely remember where.",
    damage: ["d8", "piercing"], condition: ["restrained", "escapeEnd", "12"],
    spot: ["presence", 14], defend: ["agility", 12], disable: ["agility", 12],
    method: "Spring the jaws with a pole or a dropped stone.",
    area: ["square", 5], frequency: "once", after: "show"
  },
  {
    name: "Covered pit", img: "icons/svg/falling.svg",
    description: "A ten-foot shaft hidden under a lid of boards and dirt. The edges of the lid show as a faint seam in the floor.",
    damage: ["d6", "bludgeoning"], condition: ["prone"],
    spot: ["presence", 12], defend: ["agility", 12], disable: ["strength", 12],
    method: "Lay a plank across it, or nail the lid shut.",
    area: ["square", 5], frequency: "entry", after: "show"
  },
  {
    name: "Spiked pit", img: "icons/svg/falling.svg",
    description: "A covered pit with sharpened stakes at the bottom, some still dark with old blood.",
    damage: ["2d6", "piercing"], condition: ["prone"],
    spot: ["presence", 14], defend: ["agility", 12], disable: ["strength", 12],
    method: "Plank it over, or fill it with rubble.",
    area: ["square", 5], frequency: "entry", after: "show"
  },
  {
    name: "Rotten floor", img: "icons/svg/downgrade.svg",
    description: "Boards or flagstones over the cellar, the sewer or the Undercity, eaten through from below. The floor sounds hollow underfoot.",
    damage: ["2d6", "bludgeoning"], condition: ["prone"],
    spot: ["presence", 14], defend: ["agility", 14], disable: ["strength", 14],
    method: "Shore it up with beams, or test every board with a pole.",
    area: ["square", 10], frequency: "once", after: "show"
  },
  {
    name: "Scything blade", img: "icons/svg/thrust.svg",
    description: "A crescent blade on a pendulum, hidden in a slot in the wall and released by a loose flagstone. Fresh scratches mark the floor where it swings.",
    damage: ["2d6", "slashing"],
    spot: ["presence", 12], defend: ["agility", 14], disable: ["strength", 14],
    method: "Jam the pendulum's hinge with a spike or a crowbar.",
    area: ["square", 5], frequency: "entry", after: "stay"
  },
  {
    name: "Swinging log", img: "icons/svg/anchor.svg",
    description: "A log hung in the branches or the rafters, held back by a tripwire. It sweeps the path at chest height.",
    damage: ["2d6", "bludgeoning"], condition: ["prone"],
    spot: ["presence", 12], defend: ["agility", 12], disable: ["agility", 12],
    method: "Cut the trigger rope before anyone touches the wire.",
    area: ["square", 5], frequency: "once", after: "show"
  },
  {
    name: "Rope snare", img: "icons/svg/net.svg",
    description: "A noose of greased rope tied to a bent sapling or a counterweight. It snatches a foot and hauls its victim off the ground.",
    damage: ["d4", "bludgeoning"], condition: ["restrained", "escapeEnd", "12"],
    spot: ["presence", 14], defend: ["agility", 12], disable: ["agility", 10],
    method: "Spring it with a stick, or cut the noose.",
    area: ["square", 5], frequency: "once", after: "show"
  },
  {
    name: "Razor wire", img: "icons/svg/net.svg",
    description: "Fine wire strung across a dark passage at throat or shin height. It does not snap; it cuts.",
    damage: ["d6", "slashing"], persistent: ["d4", "bleed"],
    spot: ["presence", 16], defend: ["agility", 12], disable: ["agility", 10],
    method: "Find the anchors and cut the wire there.",
    area: ["line", 15], frequency: "entry", after: "show"
  },
  {
    name: "Dart wall", img: "icons/svg/poison.svg",
    description: "Rows of small holes in the walls, fed by spring tubes and set off by a pressure plate. The darts are tipped with a sticky black poison.",
    damage: ["d4", "piercing"], persistent: ["d4", "poison"],
    spot: ["presence", 14], defend: ["agility", 12], disable: ["agility", 14],
    method: "Wedge the pressure plate, or stop the holes with wax.",
    area: ["square", 10], frequency: "round", after: "stay"
  },
  {
    name: "Collapsing ceiling", img: "icons/svg/stoned.svg",
    description: "Cracked beams and loose stone held up by habit. A tread on the wrong board brings it down. Dust trickles from the cracks.",
    damage: ["3d6", "bludgeoning"], condition: ["prone"],
    spot: ["presence", 14], defend: ["agility", 14], disable: ["strength", 14],
    method: "Prop the beams before anyone crosses.",
    area: ["square", 10], frequency: "once", after: "show"
  },
  {
    name: "Gas leak", img: "icons/svg/fire.svg",
    description: "A cracked gas main behind the plaster, filling the room with a sweet, heavy smell. Any spark or flame sets it roaring.",
    damage: ["d6", "fire"], persistent: ["d4", "fire"],
    spot: ["presence", 12], defend: ["agility", 12], disable: ["agility", 12],
    method: "Find the valve and close it, or let it burn off from a safe distance.",
    area: ["square", 10], frequency: "round", after: "stay"
  },
  {
    name: "Acid drip", img: "icons/svg/acid.svg",
    description: "A rusted vat in the floor above weeps acid through the boards. The floor below is pitted and stained yellow.",
    damage: ["d6", "acid"], persistent: ["d4", "acid"],
    spot: ["presence", 14], defend: ["agility", 12], disable: ["agility", 12],
    method: "Plug the cracks in the vat with wax and rags.",
    area: ["square", 5], frequency: "round", after: "stay"
  },
  {
    name: "Choking gas", img: "icons/svg/biohazard.svg",
    description: "Vents in the walls hiss out a green-grey gas when the door shuts. It burns the throat and leaves the lungs heavy for days.",
    damage: ["d6", "poison"], condition: ["fatigued"],
    spot: ["presence", 12], defend: ["toughness", 12], disable: ["agility", 14],
    method: "Stop up the vents with wet cloth.",
    area: ["circle", 10], frequency: "round", after: "stay"
  },
  {
    name: "Sleep spores", img: "icons/svg/sleep.svg",
    description: "Pale fungus on the walls of a damp cellar. Brush it and it puffs out a cloud of spores that fogs the mind.",
    damage: ["", ""], condition: ["stupefied", "rounds", "d4"],
    spot: ["presence", 14], defend: ["toughness", 12], disable: ["agility", 12],
    method: "Burn the fungus, or cover it with wet sacking.",
    area: ["circle", 5], frequency: "entry", after: "stay"
  },
  {
    name: "Magnesium flare", img: "icons/svg/blind.svg",
    description: "A charge of flash powder under a tripwire. It goes off with a crack and a blinding white light that leaves the eyes swimming.",
    damage: ["d4", "fire"], condition: ["blinded", "rounds", "d4"],
    spot: ["presence", 14], defend: ["agility", 12], disable: ["agility", 12],
    method: "Pinch out the fuse.",
    area: ["circle", 10], frequency: "once", after: "show"
  },
  {
    name: "Thunder chimes", img: "icons/svg/deaf.svg",
    description: "Brass chimes on a wire, tuned by a gnome to ring loud enough to burst an ear. Everything nearby hears them.",
    damage: ["d6", "sonic"], condition: ["deafened", "encounter"],
    spot: ["presence", 12], defend: ["toughness", 12], disable: ["agility", 12],
    method: "Muffle the chimes with cloth, one by one.",
    area: ["square", 10], frequency: "round", after: "stay"
  },
  {
    name: "Warding glyph", img: "icons/svg/terror.svg",
    description: "A sigil scratched into a threshold, almost too faint to see. Crossing it opens the mind to something that should stay shut.",
    damage: ["2d6", "dark"], condition: ["frightened", "encounter"],
    spot: ["presence", 16], defend: ["sanity", 14], disable: ["sanity", 14],
    method: "Scratch out every line of the glyph without reading it.",
    area: ["square", 5], frequency: "once", after: "remove"
  },
  {
    name: "Black ice", img: "icons/svg/ice-aura.svg",
    description: "A glaze of ice on the cobbles, a stair or a roof, invisible in the dark.",
    damage: ["d4", "bludgeoning"], condition: ["prone"],
    spot: ["presence", 10], defend: ["agility", 12], disable: ["agility", 6],
    method: "Scatter ash, grit or salt on it.",
    area: ["square", 10], frequency: "entry", after: "show"
  },
  {
    name: "Galvanic plate", img: "icons/svg/lightning.svg",
    description: "A copper plate set into the floor, wired to a humming battery behind the wall. The air smells of storms.",
    damage: ["d8", "electricity"], condition: ["slowed"],
    spot: ["presence", 14], defend: ["agility", 12], disable: ["agility", 14],
    method: "Cut the copper lead without touching the plate.",
    area: ["square", 5], frequency: "round", after: "stay"
  },
  {
    name: "Clockwork crossbow", img: "icons/svg/dice-target.svg",
    description: "A wound-spring crossbow hidden in a niche, set to shoot whatever crosses its tripwire. Its owners know where to step.",
    damage: ["2d6", "piercing"],
    spot: ["presence", 14], defend: ["agility", 12], disable: ["agility", 14],
    method: "Jam the winding key, or turn it to face the wall.",
    area: ["square", 10], frequency: "round", after: "stay", foesKnow: true
  }
];

/** The content file for a hazard (an Actor of type "hazard"). */
export function hazardDocument(hazard, index) {
  const [formula, type] = hazard.damage;
  const [condition = "", kind = "", rounds = ""] = hazard.condition ?? [];
  const [persistentFormula = "", persistentType = "fire"] = hazard.persistent ?? [];
  const test = ([ability, dr]) => ({ ability, dr });
  return {
    _id: `vbHz${String(index + 1).padStart(3, "0")}000000000`,
    name: hazard.name,
    type: "hazard",
    img: hazard.img,
    prototypeToken: {
      name: hazard.name,
      actorLink: false,
      disposition: 0,
      displayName: 30,
      displayBars: 0,
      bar1: { attribute: null },
      bar2: { attribute: null },
      sight: { enabled: false },
      texture: { src: hazard.img }
    },
    system: {
      description: hazard.description,
      damage: { formula, type, condition, lasts: { kind, rounds } },
      persistent: { formula: persistentFormula, type: persistentType },
      spot: test(hazard.spot),
      defend: test(hazard.defend),
      disable: { ...test(hazard.disable), method: hazard.method },
      area: { shape: hazard.area[0], size: hazard.area[1] },
      frequency: hazard.frequency,
      after: hazard.after,
      foesKnow: Boolean(hazard.foesKnow),
      disabled: false
    },
    items: [],
    effects: [],
    flags: {}
  };
}

/** A file name for a hazard: "bear-trap.json". */
export function hazardFileName(hazard) {
  return `${hazard.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`;
}

const FREQUENCY_TEXT = { entry: "Each time", once: "Once", round: "Once per round", day: "Once per day" };
const AFTER_TEXT = { stay: "stays hidden", show: "shown once sprung", remove: "gone once sprung" };
const LASTS_TEXT = {
  rounds: rounds => ` for ${rounds} rounds`,
  encounter: () => " until the end of the encounter",
  startOfTurn: () => " until the start of its next turn",
  nextDay: () => " until the next day begins",
  escapeStart: dr => ` (escape DR${dr} at the start of each of its turns)`,
  escapeEnd: dr => ` (escape DR${dr} at the end of each of its turns)`
};
const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
const conditionName = id => (id === "deathsDoor" ? "Death's Door" : capital(id));

/**
 * A hazard's entry on the Dark Master's Guide page, as plain lines (the
 * rules document holds the same lines; a test checks they match).
 */
export function hazardLines(hazard) {
  const [formula, type] = hazard.damage;
  const [condition, kind, rounds] = hazard.condition ?? [];
  const [persistentFormula, persistentType] = hazard.persistent ?? [];
  const area = { circle: `${hazard.area[1]}' radius`, line: `${hazard.area[1]}' line` }[hazard.area[0]] ?? `${hazard.area[1]}' square`;
  const test = ([ability, dr]) => `${capital(ability)} DR${dr}`;
  const onFail = [];
  if (condition) onFail.push(`${conditionName(condition)}${kind ? LASTS_TEXT[kind](rounds) : ""}`);
  if (persistentFormula) onFail.push(`${persistentFormula} persistent ${persistentType} damage`);
  const effect = [formula ? `${formula} ${type} damage.` : "No damage."];
  if (onFail.length) effect.push(`On a Failure or Ruin: ${onFail.join(" and ")}.`);
  if (hazard.foesKnow) effect.push("Foes know it and never set it off.");
  return [
    `*Hazard* · ${area} · ${FREQUENCY_TEXT[hazard.frequency]} · ${capital(AFTER_TEXT[hazard.after])}`,
    hazard.description,
    `**Spot** ${test(hazard.spot)} · **Defend** ${test(hazard.defend)} · **Disable** ${test(hazard.disable)}: ${hazard.method}`,
    `**Effect** ${effect.join(" ")}`
  ];
}
