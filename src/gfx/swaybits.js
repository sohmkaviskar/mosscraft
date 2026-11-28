// Layout of the last byte ("flags") of the 16-byte chunk vertex. Pure functions, shared by the
// mesher (which writes it) and the tests.
//
//   bits 0-1  animation (existing): 0 none, 1 water, 2 lava, 3 fire
//   bit  2    no-mipmap marker (existing)
//   bits 3-4  sway type: 0 none, 1 water surface, 2 leaf, 3 plant
//   bit  5    free end: set on the upper vertices of a plant so its base stays fixed
//   bits 6-7  reserved, always 0
export const SWAY = Object.freeze({ NONE: 0, WATER: 1, LEAF: 2, PLANT: 3 });
export const NOMIP_BIT = 4;
export const FREE_END_BIT = 32;

export function packFlags(anim, nomip = false, swayType = SWAY.NONE, freeEnd = false) {
  return (anim & 3) | (nomip ? NOMIP_BIT : 0) | ((swayType & 3) << 3) | (freeEnd ? FREE_END_BIT : 0);
}
export const unpackAnim = (f) => f & 3;
export const unpackNomip = (f) => (f & NOMIP_BIT) !== 0;
export const unpackSway = (f) => (f >> 3) & 3;
export const unpackFreeEnd = (f) => (f & FREE_END_BIT) !== 0;
