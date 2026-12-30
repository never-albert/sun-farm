export type ItemId =
  | 'wheat'
  | 'strawberry'
  | 'carrot'
  | 'egg'
  | 'milk'
  | 'bread'
  | 'berry_pie';

export type CropId = 'wheat' | 'strawberry' | 'carrot';

export type AnimalKind = 'chicken_pen' | 'cow_pen';

export type BuildingKind =
  | 'plot'
  | 'chicken_pen'
  | 'cow_pen'
  | 'bakery'
  | 'barn'
  | 'order_board'
  | 'tree';

export type BuildableKind =
  | 'plot'
  | 'chicken_pen'
  | 'cow_pen'
  | 'bakery'
  | 'barn'
  | 'tree';

export interface ItemDef {
  id: ItemId;
  name: string;
  shortName: string;
  sellPrice: number;
  color: string;
  badgeColor: string;
}

export interface CropDef {
  id: CropId;
  name: string;
  seedCost: number;
  growSeconds: number;
  yieldAmount: number;
  xpReward: number;
  unlockLevel: number;
}

export interface AnimalDef {
  kind: AnimalKind;
  name: string;
  feedItem: ItemId;
  feedAmount: number;
  productItem: ItemId;
  productAmount: number;
  produceSeconds: number;
  xpReward: number;
}

export interface RecipeDef {
  id: ItemId;
  name: string;
  building: 'bakery';
  craftSeconds: number;
  ingredients: Partial<Record<ItemId, number>>;
  outputAmount: number;
  xpReward: number;
  unlockLevel: number;
}

export interface BuildingDef {
  kind: BuildableKind;
  name: string;
  description: string;
  baseCost: number;
  costStep: number;
  xpReward: number;
  unlockLevel: number;
  maxCount: number;
}

export interface PlotState {
  cropId: CropId;
  plantedAt: number; // epoch ms
  readyAt: number; // epoch ms
}

export interface AnimalState {
  fedAt: number; // epoch ms
  readyAt: number; // epoch ms
}

export interface CraftJob {
  recipeId: ItemId;
  startedAt: number; // epoch ms
  readyAt: number; // epoch ms
}

export interface BuildingInstance {
  id: string;
  kind: BuildingKind;
  gx: number;
  gy: number;
  level: number;
  plot: PlotState | null;
  animal?: AnimalState | null;
  queue: CraftJob[];
}

export interface OrderRequirement {
  itemId: ItemId;
  amount: number;
}

export interface FarmOrder {
  id: string;
  customer: string;
  title: string;
  requirements: OrderRequirement[];
  coinReward: number;
  xpReward: number;
}

export interface SaveState {
  version: number;
  coins: number;
  xp: number;
  level: number;
  barnCapacity: number;
  inventory: Record<ItemId, number>;
  buildings: BuildingInstance[];
  orders: FarmOrder[];
  nextId: number;
  lastSavedAt: number;
}

export interface ToastEvent {
  text: string;
  kind: 'info' | 'success' | 'warn';
}

export interface FloatingEvent {
  gx: number;
  gy: number;
  text: string;
  color: string;
}

export interface ActionResult {
  ok: boolean;
  message?: string;
}
