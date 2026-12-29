export interface Weapon { name: string; damage: number; reach: number; cooldown: number; push: number; color: string }
const w = (name: string, damage: number, reach: number, cooldown: number, push: number, color: string): Weapon => ({ name, damage, reach, cooldown, push, color });
export const WEAPONS = [
  w('Fists', 1, 3, 0.4, 3, '#d9a77f'), w('Flint Dagger', 3, 2.8, 0.3, 2, '#8d939c'), w('Ember Sword', 6, 3.4, 0.7, 5, '#ff7a3d'),
  w('Reed Spear', 4, 4.8, 0.9, 6, '#b9a45a'), w('Stone Maul', 9, 3, 1.5, 11, '#6d7078'), w('Healing Draught', 0, 0, 8, 0, '#e2597a'),
];
export const DRAUGHT = 5, HEAL = 8;
