/**
 * Token pictures made from an actor's art or name (designer request,
 * 22 November 2026): characters, foes, minions, vehicles, chests and
 * parties alike, but not actors inside a compendium. The choices are in module/rules/token-art.mjs.
 *
 * - A new actor with no token picture: a picture in the token art
 *   folder (a world setting) whose file name matches the name becomes its
 *   art and token; with none, it gets a name badge. Renaming an actor
 *   with a name badge looks again.
 * - When the art changes, the token is made from it inside
 *   Foundry's dynamic token ring, popping out over the ring when the art
 *   has a transparent background.
 * - A token picture chosen by hand is never replaced. The world setting
 *   "Make tokens from art" switches all of this off.
 *
 * The pictures are saved in the world's folder (var-borg-tokens), so only
 * a user who may upload files makes them: the one who made the change, or
 * else the active Dark Master. The actor's own (linked) tokens on scenes that
 * still show the old picture change with it.
 */

import {
  DEFAULT_TOKEN, TOKEN_SIZE, INNER_RADIUS, matchingPicture, initials, isCutout, visibleBox,
  portraitCrop, popOutPlacement, framed, tokenAction
} from "./rules/token-art.mjs";

const SYSTEM = "var-borg";
const ENABLED = "tokenArt";
const FOLDER = "tokenArtFolder";
const MADE_FLAG = "madeToken";
const OLD_IMG_OPTION = "varBorgOldImg";
/** An update that changes the art but makes the token itself (the Cut out token dialog). */
export const NO_TOKEN_OPTION = "varBorgNoToken";
/** Every actor type (designer request, 22 November 2026). */
const TYPES = new Set(["character", "foe", "npc", "minion", "vehicle", "chest", "hazard", "party"]);
const RING_ID = "varBorgEtched";

/** Called from the init hook. */
export function registerTokenArt() {
  game.settings.register(SYSTEM, ENABLED, {
    name: "VARBORG.Settings.TokenArt.Name",
    hint: "VARBORG.Settings.TokenArt.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  game.settings.register(SYSTEM, FOLDER, {
    name: "VARBORG.Settings.TokenArtFolder.Name",
    hint: "VARBORG.Settings.TokenArtFolder.Hint",
    scope: "world",
    config: true,
    type: String,
    filePicker: "folder",
    default: ""
  });

  registerEtchedRing();

  Hooks.on("preUpdateActor", (actor, changes, options) => {
    if ("img" in changes) options[OLD_IMG_OPTION] = actor.img;
  });
  Hooks.on("createActor", (actor, options, userId) => {
    react(actor, userId, { created: true });
  });
  Hooks.on("updateActor", (actor, changes, options, userId) => {
    const imgChanged = "img" in changes;
    const nameChanged = "name" in changes;
    if (!imgChanged && !nameChanged) return;
    if (options[NO_TOKEN_OPTION]) return;
    react(actor, userId, { imgChanged, nameChanged, oldImg: options[OLD_IMG_OPTION] });
  });
}

/**
 * The etched VÅR BORG ring (assets/token-ring, built by
 * tools/build-token-ring.ps1) joins Foundry's dynamic rings. It is the
 * standard Dynamic Token Ring (module/core-defaults.mjs).
 */
function registerEtchedRing() {
  Hooks.once("initializeDynamicTokenRingConfig", ring => {
    ring.addConfig(RING_ID, new foundry.canvas.placeables.tokens.DynamicRingData({
      id: RING_ID,
      label: "VARBORG.TokenRing.Etched",
      spritesheet: `systems/${SYSTEM}/assets/token-ring/etched-ring.json`
    }));
  });
}

/** Whether this computer makes the picture for a change by `userId`. */
function isMaker(userId) {
  const changer = game.users.get(userId);
  if (changer?.active && changer.can("FILES_UPLOAD")) return userId === game.user.id;
  return !!game.users.activeGM?.isSelf;
}

function enabled() {
  try { return game.settings.get(SYSTEM, ENABLED) !== false; } catch { return false; }
}

/** Decide and act on a created or changed actor. */
async function react(actor, userId, { created = false, imgChanged = false, nameChanged = false, oldImg } = {}) {
  if (actor.pack || !TYPES.has(actor.type) || !enabled() || !isMaker(userId)) return;
  const made = actor.prototypeToken.flags?.[SYSTEM]?.[MADE_FLAG] ?? {};
  const action = tokenAction({
    texture: actor.prototypeToken.texture.src || DEFAULT_TOKEN,
    madePath: made.path, madeKind: made.kind,
    img: actor.img || DEFAULT_TOKEN, oldImg,
    imgChanged, nameChanged: nameChanged || created
  });
  try {
    if (action === "art") await tokenFromArt(actor, oldImg);
    else if (action === "name") await tokenFromName(actor);
  } catch (error) {
    console.error("VÅR BORG | Could not make a token picture", error);
  }
}

/* -------------------------------------------- */
/*  From the name                               */
/* -------------------------------------------- */

/** Use a matching picture from the token art folder as art, else a name badge. */
async function tokenFromName(actor) {
  const found = await findByName(actor.name);
  // The new art makes the token in turn (updateActor).
  if (found) return actor.update({ img: found });
  const canvasEl = paperCircle();
  const ctx = canvasEl.getContext("2d");
  const half = TOKEN_SIZE / 2;
  const text = initials(actor.name);
  const font = '"VB UnifrakturMaguntia", "Old English Text MT", serif';
  try { await document.fonts.load(`200px ${font}`); } catch { /* the fallback font serves */ }
  let size = text.length > 1 ? 150 : 190;
  ctx.font = `${size}px ${font}`;
  const widest = INNER_RADIUS * half * 1.5;
  while (ctx.measureText(text).width > widest && size > 40) ctx.font = `${size -= 8}px ${font}`;
  ctx.fillStyle = "#141210";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, half, half + (size * 0.06));
  const path = await save(canvasEl, actor);
  if (path) await useToken(actor, path, "badge");
}

/** The picture in the token art folder whose file name is this name, or null. */
async function findByName(name) {
  let folder = "";
  try { folder = game.settings.get(SYSTEM, FOLDER); } catch { /* no setting */ }
  if (!folder) return null;
  try {
    const listing = await foundry.applications.apps.FilePicker.implementation.browse("data", folder);
    return matchingPicture(name, listing.files);
  } catch (error) {
    console.warn("VÅR BORG | Could not look in the token art folder", error);
    return null;
  }
}

/* -------------------------------------------- */
/*  From the art                                */
/* -------------------------------------------- */

/** Make the token from the actor art: popping out, or cropped to the circle. */
async function tokenFromArt(actor, oldImg) {
  const src = actor.img;
  let picture;
  try { picture = await loadPicture(src); } catch { picture = null; }
  const canvasEl = picture ? drawFromArt(picture) : null;
  const path = canvasEl ? await save(canvasEl, actor) : null;
  // Art that cannot be read here (another website): the art itself, in the ring.
  await useToken(actor, path ?? src, "art", oldImg);
}

/**
 * Make the token from a picture already in hand (an image or a canvas),
 * such as a cut-out from the Cut out token dialog (module/cutout-dialog.mjs).
 * @param {{x?: number, y?: number, zoom?: number}} [framing]  Moved and resized by hand (see drawFromArt).
 * @returns {Promise<boolean>}  Whether the token was made.
 */
export async function tokenFromPicture(actor, picture, framing) {
  const canvasEl = drawFromArt(picture, framing);
  const path = canvasEl ? await save(canvasEl, actor) : null;
  if (!path) return false;
  await useToken(actor, path, "art");
  return true;
}

/**
 * Draw the token picture from loaded art (an image or a canvas), or null
 * when the art cannot be read.
 * @param {{x?: number, y?: number, zoom?: number}} [framing]  Moved by x and y
 *   token pixels and made zoom times as large: a figure that pops out around
 *   its feet, other art around the middle of the circle.
 */
export function drawFromArt(picture, framing) {
  const width = picture.naturalWidth || picture.width || TOKEN_SIZE;
  const height = picture.naturalHeight || picture.height || TOKEN_SIZE;
  const probe = document.createElement("canvas");
  probe.width = width;
  probe.height = height;
  const probeCtx = probe.getContext("2d", { willReadFrequently: true });
  probeCtx.drawImage(picture, 0, 0, width, height);
  let data;
  try { data = probeCtx.getImageData(0, 0, width, height).data; } catch { return null; }

  const alphas = new Uint8Array(width * height);
  for (let i = 0; i < alphas.length; i++) alphas[i] = data[(i * 4) + 3];
  const edge = [];
  for (let x = 0; x < width; x++) edge.push(alphas[x], alphas[((height - 1) * width) + x]);
  for (let y = 0; y < height; y++) edge.push(alphas[y * width], alphas[(y * width) + width - 1]);

  const out = document.createElement("canvas");
  out.width = out.height = TOKEN_SIZE;
  const ctx = out.getContext("2d");
  const half = TOKEN_SIZE / 2;
  const radius = INNER_RADIUS * half;
  ctx.imageSmoothingQuality = "high";

  if (isCutout(edge)) {
    const box = visibleBox(alphas, width, height) ?? { x: 0, y: 0, width, height };
    const auto = popOutPlacement(box);
    const place = framed(auto, framing, { x: auto.x + (auto.width / 2), y: auto.y + auto.height });
    // The bottom half stays inside the circle; above the middle it breaks out.
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, radius, 0, Math.PI * 2);
    ctx.rect(0, 0, TOKEN_SIZE, half);
    ctx.clip("nonzero");
    ctx.drawImage(probe, box.x, box.y, box.width, box.height, place.x, place.y, place.width, place.height);
    ctx.restore();
    return out;
  }

  const crop = portraitCrop(width, height);
  ctx.beginPath();
  ctx.arc(half, half, radius, 0, Math.PI * 2);
  ctx.clip();
  // The whole art, placed so the crop fills the circle; framing moves it within.
  const scale = (radius * 2) / crop.size;
  const whole = framed({
    x: half - radius - (crop.x * scale), y: half - radius - (crop.y * scale),
    width: width * scale, height: height * scale
  }, framing, { x: half, y: half });
  ctx.drawImage(probe, whole.x, whole.y, whole.width, whole.height);
  return out;
}

/** Load a picture so its pixels can be read. */
export function loadPicture(src) {
  return new Promise((resolve, reject) => {
    const picture = new Image();
    picture.crossOrigin = "anonymous";
    picture.onload = () => resolve(picture);
    picture.onerror = reject;
    picture.src = src;
  });
}

/* -------------------------------------------- */
/*  Saving and using                            */
/* -------------------------------------------- */

/** A blank token picture with the bone-paper circle of a name badge. */
function paperCircle() {
  const out = document.createElement("canvas");
  out.width = out.height = TOKEN_SIZE;
  const ctx = out.getContext("2d");
  const half = TOKEN_SIZE / 2;
  const radius = INNER_RADIUS * half;
  ctx.beginPath();
  ctx.arc(half, half, radius, 0, Math.PI * 2);
  ctx.fillStyle = "#ece4d2";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(half, half, radius * 0.9, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(20, 18, 16, .5)";
  ctx.stroke();
  return out;
}

/** Save a token picture in the world's folder; its path, or null. */
export async function save(canvasEl, actor) {
  try {
    const blob = await new Promise(resolve => canvasEl.toBlob(resolve, "image/webp", 0.9));
    if (!blob) return null;
    // A new name each time, so no computer shows an old copy.
    return await uploadToWorld(new File([blob], `${actor.id}-${Date.now()}.webp`, { type: "image/webp" }));
  } catch (error) {
    console.warn("VÅR BORG | Could not save a token picture", error);
    return null;
  }
}

/**
 * Upload a file to the world's var-borg-tokens folder (made when missing),
 * such as art pasted into the Cut out token dialog; its path, or null.
 */
export async function uploadToWorld(file) {
  const FilePicker = foundry.applications.apps.FilePicker.implementation;
  const folder = `worlds/${game.world.id}/var-borg-tokens`;
  try {
    try { await FilePicker.browse("data", folder); }
    catch { await FilePicker.createDirectory("data", folder, { notify: false }); }
    const result = await FilePicker.upload("data", folder, file, {}, { notify: false });
    return result?.path ?? null;
  } catch (error) {
    console.warn("VÅR BORG | Could not upload a picture", error);
    return null;
  }
}

/**
 * Give the actor's prototype token, and its tokens on scenes that
 * still show its old picture, the new picture in a dynamic ring.
 */
async function useToken(actor, path, kind, oldImg) {
  const before = actor.prototypeToken.texture.src;
  const madeBefore = actor.prototypeToken.flags?.[SYSTEM]?.[MADE_FLAG]?.path;
  const look = {
    "texture.src": path,
    "ring.enabled": true,
    "ring.subject.texture": path
  };
  await actor.update({
    ...Object.fromEntries(Object.entries(look).map(([key, value]) => [`prototypeToken.${key}`, value])),
    [`prototypeToken.flags.${SYSTEM}.${MADE_FLAG}`]: { path, kind }
  });

  const old = new Set([before, madeBefore, oldImg, DEFAULT_TOKEN].filter(Boolean));
  for (const scene of game.scenes) {
    const updates = scene.tokens
      .filter(token => token.actorId === actor.id && token.actorLink && old.has(token.texture.src) && token.isOwner)
      .map(token => ({ _id: token.id, ...look }));
    if (updates.length) await scene.updateEmbeddedDocuments("Token", updates).catch(() => null);
  }
}
