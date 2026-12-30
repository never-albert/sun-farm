import type {
  AnimalDef,
  AnimalKind,
  BuildableKind,
  BuildingDef,
  CropDef,
  CropId,
  ItemDef,
  ItemId,
  RecipeDef,
} from './types';

export const GRID_SIZE = 10;

// Classic 2:1 isometric diamond dimensions in world space
export const TILE_WIDTH = 96;
export const TILE_HEIGHT = 48;

export const STORAGE_KEY = 'sun_farm_save_v2';
export const SAVE_VERSION = 2;

export const ITEMS: Record<ItemId, ItemDef> = {
  wheat: {
    id: 'wheat',
    name: 'Пшеница',
    shortName: 'Пшен.',
    sellPrice: 4,
    color: '#ffd52e',
    badgeColor: '#c98e0c',
  },
  strawberry: {
    id: 'strawberry',
    name: 'Клубника',
    shortName: 'Клуб.',
    sellPrice: 7,
    color: '#f03e3e',
    badgeColor: '#b01c1c',
  },
  carrot: {
    id: 'carrot',
    name: 'Морковь',
    shortName: 'Морк.',
    sellPrice: 8,
    color: '#ff8226',
    badgeColor: '#c4510e',
  },
  egg: {
    id: 'egg',
    name: 'Яйца',
    shortName: 'Яйца',
    sellPrice: 12,
    color: '#fff4d6',
    badgeColor: '#c7a463',
  },
  milk: {
    id: 'milk',
    name: 'Молоко',
    shortName: 'Молок.',
    sellPrice: 16,
    color: '#e3f4ff',
    badgeColor: '#4895d6',
  },
  bread: {
    id: 'bread',
    name: 'Хлеб',
    shortName: 'Хлеб',
    sellPrice: 20,
    color: '#e09b3d',
    badgeColor: '#9c5f14',
  },
  berry_pie: {
    id: 'berry_pie',
    name: 'Ягодный пирог',
    shortName: 'Пирог',
    sellPrice: 42,
    color: '#d94862',
    badgeColor: '#942138',
  },
};

export const ITEM_ORDER: ItemId[] = [
  'wheat',
  'strawberry',
  'carrot',
  'egg',
  'milk',
  'bread',
  'berry_pie',
];

export const CROPS: Record<CropId, CropDef> = {
  wheat: {
    id: 'wheat',
    name: 'Пшеница',
    seedCost: 2,
    growSeconds: 12,
    yieldAmount: 2,
    xpReward: 4,
    unlockLevel: 1,
  },
  strawberry: {
    id: 'strawberry',
    name: 'Клубника',
    seedCost: 4,
    growSeconds: 18,
    yieldAmount: 2,
    xpReward: 6,
    unlockLevel: 1,
  },
  carrot: {
    id: 'carrot',
    name: 'Морковь',
    seedCost: 5,
    growSeconds: 24,
    yieldAmount: 2,
    xpReward: 8,
    unlockLevel: 1,
  },
};

export const CROP_ORDER: CropId[] = ['wheat', 'strawberry', 'carrot'];

export const ANIMALS: Record<AnimalKind, AnimalDef> = {
  chicken_pen: {
    kind: 'chicken_pen',
    name: 'Курятник',
    feedItem: 'wheat',
    feedAmount: 2,
    productItem: 'egg',
    productAmount: 2,
    produceSeconds: 22,
    xpReward: 10,
  },
  cow_pen: {
    kind: 'cow_pen',
    name: 'Загон коров',
    feedItem: 'carrot',
    feedAmount: 2,
    productItem: 'milk',
    productAmount: 2,
    produceSeconds: 30,
    xpReward: 14,
  },
};

export const RECIPES: RecipeDef[] = [
  {
    id: 'bread',
    name: 'Хлеб',
    building: 'bakery',
    craftSeconds: 18,
    ingredients: { wheat: 2 },
    outputAmount: 1,
    xpReward: 10,
    unlockLevel: 1,
  },
  {
    id: 'berry_pie',
    name: 'Ягодный пирог',
    building: 'bakery',
    craftSeconds: 30,
    ingredients: { wheat: 2, strawberry: 2, egg: 1 },
    outputAmount: 1,
    xpReward: 22,
    unlockLevel: 1,
  },
];

export const SHOP_BUILDINGS: Record<BuildableKind, BuildingDef> = {
  plot: {
    kind: 'plot',
    name: 'Грядка',
    description: 'Пшеница, клубника и морковь',
    baseCost: 15,
    costStep: 8,
    xpReward: 5,
    unlockLevel: 1,
    maxCount: 28,
  },
  chicken_pen: {
    kind: 'chicken_pen',
    name: 'Курятник',
    description: 'Кормите пшеницей — даёт яйца',
    baseCost: 45,
    costStep: 40,
    xpReward: 16,
    unlockLevel: 1,
    maxCount: 4,
  },
  cow_pen: {
    kind: 'cow_pen',
    name: 'Загон коров',
    description: 'Кормите морковью — даёт молоко',
    baseCost: 65,
    costStep: 55,
    xpReward: 22,
    unlockLevel: 1,
    maxCount: 4,
  },
  bakery: {
    kind: 'bakery',
    name: 'Пекарня',
    description: 'Печёт хлеб и ягодные пироги',
    baseCost: 75,
    costStep: 70,
    xpReward: 24,
    unlockLevel: 1,
    maxCount: 3,
  },
  barn: {
    kind: 'barn',
    name: 'Синий амбар',
    description: '+20 места на складе',
    baseCost: 55,
    costStep: 50,
    xpReward: 15,
    unlockLevel: 1,
    maxCount: 4,
  },
  tree: {
    kind: 'tree',
    name: 'Яблоня',
    description: 'Яркое дерево для уюта',
    baseCost: 12,
    costStep: 0,
    xpReward: 3,
    unlockLevel: 1,
    maxCount: 20,
  },
};

export const SHOP_ORDER: BuildableKind[] = [
  'plot',
  'chicken_pen',
  'cow_pen',
  'bakery',
  'barn',
  'tree',
];

export const ORDER_CUSTOMERS: string[] = [
  'Анна',
  'Миша',
  'Тётя Оля',
  'Дед Иван',
  'Пекарь Том',
  'Соседка Лиза',
];

export const MAX_BAKERY_QUEUE = 3;
export const MAX_ORDERS = 4;

export function xpForLevel(level: number): number {
  return 40 + (level - 1) * 35;
}

export function getBarnUpgradeCost(barnLevel: number): number {
  return 45 + (barnLevel - 1) * 40;
}

export function getBarnCapacityBonus(): number {
  return 20;
}
