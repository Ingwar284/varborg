/**
 * The Terrain elevation Region behaviour (GAPS 338).
 *
 * Only a Region with this behaviour (enabled) and a top elevation is
 * terrain: above the ground around it, raised; below it, sunken (a pit).
 * It is ground: walking onto it sets a token's elevation
 * (module/raised-ground.mjs) and the tactics view draws it as a raised block
 * (module/canvas/tactics-terrain.mjs). Other Regions (difficult terrain,
 * lasting areas, anything else) stay flat whatever their elevation.
 * The behaviour has no settings of its own: the height is the Region's top
 * elevation.
 */

import { regionGround, groundHeight, polygonArea } from "./rules/tactics-view.mjs";

/** The behaviour type, as listed in system.json. */
export const TERRAIN_TYPE = "terrainElevation";

/**
 * The ground height a Region sets (grid units): its top, when it has an
 * enabled Terrain elevation behaviour and a top that is a number (above 0
 * raised, below 0 sunken). Null for any other Region.
 */
export function terrainHeight(region) {
  const top = regionGround(region?.elevation?.top);
  if (top === null) return null;
  const behaviours = region.behaviors ?? [];
  return behaviours.some(behaviour => behaviour.type === TERRAIN_TYPE && !behaviour.disabled) ? top : null;
}

/** Each Region's area, remembered until its shape changes. */
const areas = new WeakMap();

/** A Region's area on the map (its outlines less its holes). */
export function regionArea(region) {
  const tree = region?.polygonTree;
  if (!tree) return 0;
  if (areas.has(tree)) return areas.get(tree);
  let area = 0;
  for (const node of tree) {
    if (!(node.points?.length >= 6)) continue;
    area += (node.isHole ? -1 : 1) * polygonArea(node.points);
  }
  areas.set(tree, area);
  return area;
}

/** A scene's Level from its id or itself; null for none. */
function levelOf(scene, level) {
  if (!level) return null;
  return typeof level === "string" ? (scene?.levels?.get?.(level) ?? null) : level;
}

/**
 * The floor of a Level (Foundry's scene Levels): its base elevation, the
 * height Foundry's Change Level puts a token at (its bottom, or 0 for a Level
 * with no bottom). The ground where no terrain Region says otherwise. 0
 * without a Level.
 */
export function levelFloor(scene, level) {
  const elevation = levelOf(scene, level)?.elevation;
  if (Number.isFinite(elevation?.base)) return elevation.base;
  return Number.isFinite(elevation?.bottom) ? elevation.bottom : 0;
}

/** Whether a height is within a Level (its bottom up to, not including, its top). */
function levelHolds(level, height) {
  const bottom = Number.isFinite(level?.elevation?.bottom) ? level.elevation.bottom : -Infinity;
  const top = Number.isFinite(level?.elevation?.top) ? level.elevation.top : Infinity;
  return (height >= bottom) && (height < top);
}

/**
 * The Level a height belongs to: `preferred` (the token's own) when it holds
 * that height, else the scene's Level that does, else `preferred`. So a step
 * onto another floor (Foundry's Change Level) is judged by that floor's ground.
 */
export function levelForHeight(scene, height, preferred = null) {
  const own = levelOf(scene, preferred);
  if (!scene?.levels?.size || !Number.isFinite(height) || (own && levelHolds(own, height))) return preferred;
  return scene.levels.find(level => levelHolds(level, height)) ?? preferred;
}

/** Whether a Region counts on a Level (a Region set to no Level counts on every one). */
function onLevel(region, level) {
  if (!level || typeof region.includedInLevel !== "function") return true;
  return region.includedInLevel(level);
}

/**
 * The terrain Regions of a scene (on a Level, when given), largest first
 * (so smaller ones nested in them are drawn over them).
 */
export function raisedRegionsOf(scene, level = null) {
  return (scene?.regions?.contents ?? [])
    .filter(region => terrainHeight(region) !== null && onLevel(region, level))
    .sort((a, b) => (regionArea(b) - regionArea(a)) || (terrainHeight(a) - terrainHeight(b)));
}

/**
 * The ground height (grid units) at a map point of a scene, on a Level when
 * given: from the smallest terrain Region there, else the Level's floor (0
 * without Levels).
 */
export function groundHeightAt(scene, point, level = null) {
  const holding = [];
  for (const region of raisedRegionsOf(scene, level)) {
    if (region.polygonTree?.testPoint(point)) holding.push({ height: terrainHeight(region), area: regionArea(region) });
  }
  return holding.length ? groundHeight(holding) : levelFloor(scene, level);
}

/** A point inside a Region (the middle of its first outline, or that outline's first corner). */
export function pointInside(region) {
  const node = [...(region.polygonTree ?? [])].find(entry => !entry.isHole && entry.points?.length >= 6);
  if (!node) return null;
  const points = node.points;
  const count = points.length / 2;
  let x = 0, y = 0;
  for (let i = 0; i < count; i++) { x += points[i * 2]; y += points[i * 2 + 1]; }
  const middle = { x: x / count, y: y / count };
  return region.polygonTree.testPoint(middle) ? middle : { x: points[0], y: points[1] };
}

/**
 * The ground around a terrain Region (grid units): the height of the
 * smallest larger terrain Region it sits in, else the Level's floor (0
 * without Levels). A raised block rises from it, a sunken one drops below it.
 */
export function surroundingHeight(scene, region, level = null) {
  const point = pointInside(region);
  if (!point) return levelFloor(scene, level);
  const own = regionArea(region);
  const holding = [];
  for (const other of raisedRegionsOf(scene, level)) {
    if (other === region || regionArea(other) <= own) continue;
    if (other.polygonTree?.testPoint(point)) holding.push({ height: terrainHeight(other), area: regionArea(other) });
  }
  return holding.length ? groundHeight(holding) : levelFloor(scene, level);
}

/** Register the behaviour type. Called once at init. */
export function registerTerrainElevation() {
  class TerrainElevationBehavior extends foundry.data.regionBehaviors.RegionBehaviorType {
    static LOCALIZATION_PREFIXES = ["VARBORG.TerrainElevation.Behavior"];

    /** No settings: the height is the Region's top elevation. */
    static defineSchema() {
      return {};
    }
  }
  CONFIG.RegionBehavior.dataModels[TERRAIN_TYPE] = TerrainElevationBehavior;
  CONFIG.RegionBehavior.typeIcons[TERRAIN_TYPE] = "fa-solid fa-mountain";
}
