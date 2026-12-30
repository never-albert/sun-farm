import {
  ANIMALS,
  CROPS,
  getBarnCapacityBonus,
  getBarnUpgradeCost,
  GRID_SIZE,
  ITEM_ORDER,
  ITEMS,
  MAX_BAKERY_QUEUE,
  MAX_ORDERS,
  ORDER_CUSTOMERS,
  RECIPES,
  SAVE_VERSION,
  SHOP_BUILDINGS,
  STORAGE_KEY,
  xpForLevel,
} from './config';
import type {
  ActionResult,
  AnimalKind,
  BuildableKind,
  BuildingInstance,
  CropId,
  FarmOrder,
  FloatingEvent,
  ItemId,
  OrderRequirement,
  SaveState,
  ToastEvent,
} from './types';

type StateListener = (state: SaveState) => void;
type ToastListener = (toast: ToastEvent) => void;
type FloatingListener = (ev: FloatingEvent) => void;

function createEmptyInventory(): Record<ItemId, number> {
  return {
    wheat: 0,
    strawberry: 0,
    carrot: 0,
    egg: 0,
    milk: 0,
    bread: 0,
    berry_pie: 0,
  };
}

function makeOrder(id: string, level: number): FarmOrder {
  const customer = ORDER_CUSTOMERS[Math.floor(Math.random() * ORDER_CUSTOMERS.length)];
  const roll = Math.random();
  const requirements: OrderRequirement[] = [];
  let title = 'Заказ соседа';

  if (roll < 0.24) {
    const qty = 2 + Math.floor(Math.random() * (2 + Math.min(level, 3)));
    requirements.push({ itemId: 'wheat', amount: qty });
    title = 'Золотая пшеница';
  } else if (roll < 0.44) {
    const qty = 2 + Math.floor(Math.random() * 3);
    requirements.push({ itemId: 'strawberry', amount: qty });
    title = 'Сладкая клубника';
  } else if (roll < 0.62) {
    requirements.push({ itemId: 'egg', amount: 2 });
    if (Math.random() < 0.5) {
      requirements.push({ itemId: 'milk', amount: 1 });
    }
    title = 'Фермерский завтрак';
  } else if (roll < 0.82) {
    requirements.push({ itemId: 'bread', amount: 1 });
    if (Math.random() < 0.5) {
      requirements.push({ itemId: 'milk', amount: 1 });
    }
    title = 'Свежая выпечка';
  } else {
    requirements.push({ itemId: 'berry_pie', amount: 1 });
    title = 'Праздничный пирог';
  }

  let value = 0;
  let totalItems = 0;
  for (let i = 0; i < requirements.length; i++) {
    const req = requirements[i];
    value += ITEMS[req.itemId].sellPrice * req.amount;
    totalItems += req.amount;
  }

  return {
    id,
    customer,
    title,
    requirements,
    coinReward: Math.round(value * 1.35) + 8,
    xpReward: 10 + totalItems * 4,
  };
}

function createInitialState(): SaveState {
  const now = Date.now();
  const buildings: BuildingInstance[] = [
    // Classic blue barn at top edge (just like the screenshot!)
    { id: 'b_barn_1', kind: 'barn', gx: 2, gy: 0, level: 1, plot: null, queue: [] },
    // Order board near left entrance
    { id: 'b_board_1', kind: 'order_board', gx: 0, gy: 4, level: 1, plot: null, queue: [] },
    // Bakery machine on the right side
    { id: 'b_bakery_1', kind: 'bakery', gx: 8, gy: 3, level: 1, plot: null, queue: [] },
    // Fenced animal pens in the middle-upper area (cows & chickens like the screenshot!)
    {
      id: 'b_cow_1',
      kind: 'cow_pen',
      gx: 3,
      gy: 2,
      level: 1,
      plot: null,
      animal: { fedAt: now - 35000, readyAt: now - 1000 },
      queue: [],
    },
    {
      id: 'b_chick_1',
      kind: 'chicken_pen',
      gx: 5,
      gy: 2,
      level: 1,
      plot: null,
      animal: { fedAt: now - 25000, readyAt: now - 1000 },
      queue: [],
    },
    {
      id: 'b_chick_2',
      kind: 'chicken_pen',
      gx: 6,
      gy: 3,
      level: 1,
      plot: null,
      animal: null,
      queue: [],
    },
    // Cozy apple trees in corners
    { id: 'b_tree_1', kind: 'tree', gx: 9, gy: 0, level: 1, plot: null, queue: [] },
    { id: 'b_tree_2', kind: 'tree', gx: 9, gy: 8, level: 1, plot: null, queue: [] },
    // Lush crop patch in the center-bottom (golden wheat + red strawberries + carrots!)
    {
      id: 'b_plot_1',
      kind: 'plot',
      gx: 3,
      gy: 5,
      level: 1,
      plot: { cropId: 'strawberry', plantedAt: now - 25000, readyAt: now - 1000 },
      queue: [],
    },
    {
      id: 'b_plot_2',
      kind: 'plot',
      gx: 4,
      gy: 5,
      level: 1,
      plot: { cropId: 'strawberry', plantedAt: now - 25000, readyAt: now - 1000 },
      queue: [],
    },
    {
      id: 'b_plot_3',
      kind: 'plot',
      gx: 5,
      gy: 5,
      level: 1,
      plot: { cropId: 'wheat', plantedAt: now - 18000, readyAt: now - 1000 },
      queue: [],
    },
    {
      id: 'b_plot_4',
      kind: 'plot',
      gx: 6,
      gy: 5,
      level: 1,
      plot: { cropId: 'wheat', plantedAt: now - 18000, readyAt: now - 1000 },
      queue: [],
    },
    {
      id: 'b_plot_5',
      kind: 'plot',
      gx: 3,
      gy: 6,
      level: 1,
      plot: { cropId: 'carrot', plantedAt: now - 26000, readyAt: now - 1000 },
      queue: [],
    },
    {
      id: 'b_plot_6',
      kind: 'plot',
      gx: 4,
      gy: 6,
      level: 1,
      plot: { cropId: 'carrot', plantedAt: now - 8000, readyAt: now + 16000 },
      queue: [],
    },
    { id: 'b_plot_7', kind: 'plot', gx: 5, gy: 6, level: 1, plot: null, queue: [] },
    { id: 'b_plot_8', kind: 'plot', gx: 6, gy: 6, level: 1, plot: null, queue: [] },
  ];

  const orders: FarmOrder[] = [
    {
      id: 'o_1',
      customer: 'Анна',
      title: 'Сладкая клубника',
      requirements: [{ itemId: 'strawberry', amount: 3 }],
      coinReward: 34,
      xpReward: 18,
    },
    {
      id: 'o_2',
      customer: 'Миша',
      title: 'Фермерский завтрак',
      requirements: [
        { itemId: 'egg', amount: 2 },
        { itemId: 'milk', amount: 1 },
      ],
      coinReward: 58,
      xpReward: 26,
    },
    {
      id: 'o_3',
      customer: 'Тётя Оля',
      title: 'Тёплый хлеб',
      requirements: [{ itemId: 'bread', amount: 1 }],
      coinReward: 38,
      xpReward: 22,
    },
    {
      id: 'o_4',
      customer: 'Пекарь Том',
      title: 'Ягодный пирог',
      requirements: [{ itemId: 'berry_pie', amount: 1 }],
      coinReward: 68,
      xpReward: 34,
    },
  ];

  return {
    version: SAVE_VERSION,
    coins: 210,
    xp: 12,
    level: 1,
    barnCapacity: 40,
    inventory: {
      wheat: 4,
      strawberry: 2,
      carrot: 2,
      egg: 1,
      milk: 0,
      bread: 0,
      berry_pie: 0,
    },
    buildings,
    orders,
    nextId: 30,
    lastSavedAt: now,
  };
}

export class GameStore {
  private state: SaveState;
  private stateListeners: StateListener[] = [];
  private toastListeners: ToastListener[] = [];
  private floatingListeners: FloatingListener[] = [];

  constructor() {
    this.state = this.loadState();
    this.ensureOrders();
  }

  public getState(): SaveState {
    return this.state;
  }

  public onStateChange(listener: StateListener): () => void {
    this.stateListeners.push(listener);
    listener(this.state);
    return () => {
      this.stateListeners = this.stateListeners.filter((l) => l !== listener);
    };
  }

  public onToast(listener: ToastListener): () => void {
    this.toastListeners.push(listener);
    return () => {
      this.toastListeners = this.toastListeners.filter((l) => l !== listener);
    };
  }

  public onFloating(listener: FloatingListener): () => void {
    this.floatingListeners.push(listener);
    return () => {
      this.floatingListeners = this.floatingListeners.filter((l) => l !== listener);
    };
  }

  public emitToast(text: string, kind: ToastEvent['kind'] = 'info'): void {
    for (let i = 0; i < this.toastListeners.length; i++) {
      this.toastListeners[i]({ text, kind });
    }
  }

  private emitFloating(gx: number, gy: number, text: string, color: string): void {
    for (let i = 0; i < this.floatingListeners.length; i++) {
      this.floatingListeners[i]({ gx, gy, text, color });
    }
  }

  private emitState(): void {
    this.state.lastSavedAt = Date.now();
    this.saveState();
    for (let i = 0; i < this.stateListeners.length; i++) {
      this.stateListeners[i](this.state);
    }
  }

  private loadState(): SaveState {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return createInitialState();
      }
      const parsed = JSON.parse(raw) as Partial<SaveState>;
      if (!parsed || parsed.version !== SAVE_VERSION || !Array.isArray(parsed.buildings)) {
        return createInitialState();
      }
      const baseInv = createEmptyInventory();
      if (parsed.inventory) {
        for (let i = 0; i < ITEM_ORDER.length; i++) {
          const id = ITEM_ORDER[i];
          const val = parsed.inventory[id];
          baseInv[id] = typeof val === 'number' && val >= 0 ? Math.floor(val) : 0;
        }
      }
      return {
        version: SAVE_VERSION,
        coins: typeof parsed.coins === 'number' ? Math.max(0, Math.floor(parsed.coins)) : 210,
        xp: typeof parsed.xp === 'number' ? Math.max(0, Math.floor(parsed.xp)) : 0,
        level: typeof parsed.level === 'number' ? Math.max(1, Math.floor(parsed.level)) : 1,
        barnCapacity:
          typeof parsed.barnCapacity === 'number' ? Math.max(20, Math.floor(parsed.barnCapacity)) : 40,
        inventory: baseInv,
        buildings: parsed.buildings,
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        nextId: typeof parsed.nextId === 'number' ? parsed.nextId : 30,
        lastSavedAt: typeof parsed.lastSavedAt === 'number' ? parsed.lastSavedAt : Date.now(),
      };
    } catch (_err) {
      return createInitialState();
    }
  }

  public saveState(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (_err) {
      // Ignore quota / private browsing errors on older iOS Safari
    }
  }

  public resetGame(): void {
    this.state = createInitialState();
    this.emitState();
    this.emitToast('Ферма сброшена к начальному состоянию', 'info');
  }

  public getStorageUsed(): number {
    let total = 0;
    for (let i = 0; i < ITEM_ORDER.length; i++) {
      total += this.state.inventory[ITEM_ORDER[i]] || 0;
    }
    return total;
  }

  public getFreeSpace(): number {
    return Math.max(0, this.state.barnCapacity - this.getStorageUsed());
  }

  public getBuildingAt(gx: number, gy: number): BuildingInstance | null {
    for (let i = 0; i < this.state.buildings.length; i++) {
      const b = this.state.buildings[i];
      if (b.gx === gx && b.gy === gy) {
        return b;
      }
    }
    return null;
  }

  public getBuildingById(id: string): BuildingInstance | null {
    for (let i = 0; i < this.state.buildings.length; i++) {
      if (this.state.buildings[i].id === id) {
        return this.state.buildings[i];
      }
    }
    return null;
  }

  public getFirstBuildingOfKind(kind: BuildingInstance['kind']): BuildingInstance | null {
    for (let i = 0; i < this.state.buildings.length; i++) {
      if (this.state.buildings[i].kind === kind) {
        return this.state.buildings[i];
      }
    }
    return null;
  }

  public countBuildings(kind: BuildingInstance['kind']): number {
    let count = 0;
    for (let i = 0; i < this.state.buildings.length; i++) {
      if (this.state.buildings[i].kind === kind) {
        count++;
      }
    }
    return count;
  }

  public getShopCost(kind: BuildableKind): number {
    const def = SHOP_BUILDINGS[kind];
    const count = this.countBuildings(kind);
    const starterCount = kind === 'plot' ? 8 : kind === 'chicken_pen' ? 2 : 1;
    return def.baseCost + Math.max(0, count - starterCount) * def.costStep;
  }

  public isTileFree(gx: number, gy: number): boolean {
    if (gx < 0 || gy < 0 || gx >= GRID_SIZE || gy >= GRID_SIZE) {
      return false;
    }
    return this.getBuildingAt(gx, gy) === null;
  }

  private addXp(amount: number): void {
    this.state.xp += amount;
    let needed = xpForLevel(this.state.level);
    while (this.state.xp >= needed) {
      this.state.xp -= needed;
      this.state.level += 1;
      const bonus = 30 + this.state.level * 12;
      this.state.coins += bonus;
      this.emitToast(
        'Уровень ' + this.state.level + '! Бонус +' + bonus + ' монет',
        'success'
      );
      needed = xpForLevel(this.state.level);
    }
  }

  private ensureOrders(): void {
    while (this.state.orders.length < MAX_ORDERS) {
      const id = 'o_' + this.state.nextId++;
      this.state.orders.push(makeOrder(id, this.state.level));
    }
  }

  public plantCrop(buildingId: string, cropId: CropId): ActionResult {
    const b = this.getBuildingById(buildingId);
    if (!b || b.kind !== 'plot') {
      return { ok: false, message: 'Грядка не найдена' };
    }
    if (b.plot) {
      return { ok: false, message: 'На грядке уже растёт культура' };
    }
    const crop = CROPS[cropId];
    if (this.state.coins < crop.seedCost) {
      this.emitToast('Не хватает монет на семена', 'warn');
      return { ok: false, message: 'Не хватает монет' };
    }
    const now = Date.now();
    this.state.coins -= crop.seedCost;
    b.plot = {
      cropId,
      plantedAt: now,
      readyAt: now + crop.growSeconds * 1000,
    };
    this.emitFloating(b.gx, b.gy, '-' + crop.seedCost + '$', '#ffe066');
    this.emitState();
    return { ok: true };
  }

  public harvestPlot(buildingId: string): ActionResult {
    const b = this.getBuildingById(buildingId);
    if (!b || b.kind !== 'plot' || !b.plot) {
      return { ok: false, message: 'Нечего собирать' };
    }
    const now = Date.now();
    if (now < b.plot.readyAt) {
      return { ok: false, message: 'Урожай ещё не созрел' };
    }
    const crop = CROPS[b.plot.cropId];
    if (this.getFreeSpace() < crop.yieldAmount) {
      this.emitToast('Амбар полон! Продайте товары или расширьте его', 'warn');
      return { ok: false, message: 'Амбар полон' };
    }
    this.state.inventory[crop.id] += crop.yieldAmount;
    b.plot = null;
    this.addXp(crop.xpReward);
    this.emitFloating(b.gx, b.gy, '+' + crop.yieldAmount + ' ' + ITEMS[crop.id].shortName, '#ffffff');
    this.emitState();
    return { ok: true };
  }

  public feedAnimal(buildingId: string): ActionResult {
    const b = this.getBuildingById(buildingId);
    if (!b || (b.kind !== 'chicken_pen' && b.kind !== 'cow_pen')) {
      return { ok: false, message: 'Загон не найден' };
    }
    if (b.animal) {
      return { ok: false, message: 'Животные уже накормлены' };
    }
    const def = ANIMALS[b.kind as AnimalKind];
    if ((this.state.inventory[def.feedItem] || 0) < def.feedAmount) {
      this.emitToast(
        'Нужно: ' + ITEMS[def.feedItem].name + ' x' + def.feedAmount,
        'warn'
      );
      return { ok: false, message: 'Не хватает корма' };
    }
    this.state.inventory[def.feedItem] -= def.feedAmount;
    const now = Date.now();
    b.animal = {
      fedAt: now,
      readyAt: now + def.produceSeconds * 1000,
    };
    this.emitFloating(b.gx, b.gy, 'Накормлены!', '#b9f6ca');
    this.emitState();
    return { ok: true };
  }

  public collectAnimal(buildingId: string): ActionResult {
    const b = this.getBuildingById(buildingId);
    if (!b || (b.kind !== 'chicken_pen' && b.kind !== 'cow_pen') || !b.animal) {
      return { ok: false, message: 'Нечего собирать' };
    }
    const now = Date.now();
    if (now < b.animal.readyAt) {
      return { ok: false, message: 'Ещё не готово' };
    }
    const def = ANIMALS[b.kind as AnimalKind];
    if (this.getFreeSpace() < def.productAmount) {
      this.emitToast('Амбар полон! Освободите место', 'warn');
      return { ok: false, message: 'Амбар полон' };
    }
    this.state.inventory[def.productItem] += def.productAmount;
    b.animal = null;
    this.addXp(def.xpReward);
    this.emitFloating(
      b.gx,
      b.gy,
      '+' + def.productAmount + ' ' + ITEMS[def.productItem].shortName,
      '#fff9d6'
    );
    this.emitState();
    return { ok: true };
  }

  public collectAllReady(): number {
    const now = Date.now();
    let collected = 0;
    for (let i = 0; i < this.state.buildings.length; i++) {
      const b = this.state.buildings[i];
      if (b.kind === 'plot' && b.plot && now >= b.plot.readyAt) {
        if (this.harvestPlot(b.id).ok) collected++;
      } else if (
        (b.kind === 'chicken_pen' || b.kind === 'cow_pen') &&
        b.animal &&
        now >= b.animal.readyAt
      ) {
        if (this.collectAnimal(b.id).ok) collected++;
      } else if (b.kind === 'bakery' && b.queue.length > 0 && now >= b.queue[0].readyAt) {
        if (this.collectBakery(b.id).ok) collected++;
      }
    }
    if (collected > 0) {
      this.emitToast('Собрано объектов: ' + collected, 'success');
    } else {
      this.emitToast('Пока нет готового урожая или продуктов', 'info');
    }
    return collected;
  }

  public startRecipe(buildingId: string, recipeId: ItemId): ActionResult {
    const b = this.getBuildingById(buildingId);
    if (!b || b.kind !== 'bakery') {
      return { ok: false, message: 'Пекарня не найдена' };
    }
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe) {
      return { ok: false, message: 'Рецепт не найден' };
    }
    if (b.queue.length >= MAX_BAKERY_QUEUE) {
      this.emitToast('Очередь пекарни заполнена', 'warn');
      return { ok: false, message: 'Очередь заполнена' };
    }

    const reqKeys = Object.keys(recipe.ingredients) as ItemId[];
    for (let i = 0; i < reqKeys.length; i++) {
      const id = reqKeys[i];
      const need = recipe.ingredients[id] || 0;
      if ((this.state.inventory[id] || 0) < need) {
        this.emitToast('Не хватает: ' + ITEMS[id].name, 'warn');
        return { ok: false, message: 'Не хватает ингредиентов' };
      }
    }

    for (let i = 0; i < reqKeys.length; i++) {
      const id = reqKeys[i];
      const need = recipe.ingredients[id] || 0;
      this.state.inventory[id] -= need;
    }

    const now = Date.now();
    const lastReady =
      b.queue.length > 0 ? Math.max(now, b.queue[b.queue.length - 1].readyAt) : now;
    b.queue.push({
      recipeId,
      startedAt: lastReady,
      readyAt: lastReady + recipe.craftSeconds * 1000,
    });
    this.emitFloating(b.gx, b.gy, 'Печётся: ' + recipe.name, '#ffe5c2');
    this.emitState();
    return { ok: true };
  }

  public collectBakery(buildingId: string): ActionResult {
    const b = this.getBuildingById(buildingId);
    if (!b || b.kind !== 'bakery' || b.queue.length === 0) {
      return { ok: false, message: 'Нет готовой выпечки' };
    }
    const now = Date.now();
    const first = b.queue[0];
    if (now < first.readyAt) {
      return { ok: false, message: 'Ещё печётся' };
    }
    const recipe = RECIPES.find((r) => r.id === first.recipeId);
    if (!recipe) {
      b.queue.shift();
      this.emitState();
      return { ok: false, message: 'Неизвестный рецепт' };
    }
    if (this.getFreeSpace() < recipe.outputAmount) {
      this.emitToast('Амбар полон! Освободите место', 'warn');
      return { ok: false, message: 'Амбар полон' };
    }
    b.queue.shift();
    this.state.inventory[recipe.id] += recipe.outputAmount;
    this.addXp(recipe.xpReward);
    this.emitFloating(b.gx, b.gy, '+' + recipe.outputAmount + ' ' + ITEMS[recipe.id].shortName, '#ffffff');
    this.emitState();
    return { ok: true };
  }

  public placeBuilding(kind: BuildableKind, gx: number, gy: number): ActionResult {
    if (!this.isTileFree(gx, gy)) {
      this.emitToast('Клетка уже занята', 'warn');
      return { ok: false, message: 'Клетка занята' };
    }
    const def = SHOP_BUILDINGS[kind];
    if (this.countBuildings(kind) >= def.maxCount) {
      this.emitToast('Достигнут лимит построек: ' + def.name, 'warn');
      return { ok: false, message: 'Лимит построек' };
    }
    const cost = this.getShopCost(kind);
    if (this.state.coins < cost) {
      this.emitToast('Не хватает монет', 'warn');
      return { ok: false, message: 'Не хватает монет' };
    }
    this.state.coins -= cost;
    this.state.buildings.push({
      id: 'b_' + kind + '_' + this.state.nextId++,
      kind,
      gx,
      gy,
      level: 1,
      plot: null,
      animal: null,
      queue: [],
    });
    if (kind === 'barn') {
      this.state.barnCapacity += getBarnCapacityBonus();
    }
    this.addXp(def.xpReward);
    this.emitFloating(gx, gy, '+' + def.name, '#b9f6ca');
    this.emitToast('Построено: ' + def.name, 'success');
    this.emitState();
    return { ok: true };
  }

  public upgradeBarn(): ActionResult {
    const cost = getBarnUpgradeCost(Math.floor(this.state.barnCapacity / 20));
    if (this.state.coins < cost) {
      this.emitToast('Не хватает монет для улучшения', 'warn');
      return { ok: false, message: 'Не хватает монет' };
    }
    this.state.coins -= cost;
    this.state.barnCapacity += getBarnCapacityBonus();
    this.addXp(15);
    this.emitToast('Амбар расширен до ' + this.state.barnCapacity, 'success');
    this.emitState();
    return { ok: true };
  }

  public sellItem(itemId: ItemId, amount: number): ActionResult {
    const have = this.state.inventory[itemId] || 0;
    const qty = Math.min(have, Math.max(1, amount));
    if (have < 1) {
      return { ok: false, message: 'Нет товара' };
    }
    const coins = ITEMS[itemId].sellPrice * qty;
    this.state.inventory[itemId] -= qty;
    this.state.coins += coins;
    this.emitToast('Продано: ' + ITEMS[itemId].name + ' x' + qty + ' (+' + coins + '$)', 'success');
    this.emitState();
    return { ok: true };
  }

  public canFulfillOrder(order: FarmOrder): boolean {
    for (let i = 0; i < order.requirements.length; i++) {
      const req = order.requirements[i];
      if ((this.state.inventory[req.itemId] || 0) < req.amount) {
        return false;
      }
    }
    return true;
  }

  public fulfillOrder(orderId: string): ActionResult {
    const idx = this.state.orders.findIndex((o) => o.id === orderId);
    if (idx === -1) {
      return { ok: false, message: 'Заказ не найден' };
    }
    const order = this.state.orders[idx];
    if (!this.canFulfillOrder(order)) {
      this.emitToast('Не хватает товаров для заказа', 'warn');
      return { ok: false, message: 'Не хватает товаров' };
    }
    for (let i = 0; i < order.requirements.length; i++) {
      const req = order.requirements[i];
      this.state.inventory[req.itemId] -= req.amount;
    }
    this.state.coins += order.coinReward;
    this.state.orders.splice(idx, 1);
    this.ensureOrders();
    this.addXp(order.xpReward);
    this.emitToast('Заказ выполнен! +' + order.coinReward + '$', 'success');
    this.emitState();
    return { ok: true };
  }

  public skipOrder(orderId: string): ActionResult {
    const idx = this.state.orders.findIndex((o) => o.id === orderId);
    if (idx === -1) {
      return { ok: false };
    }
    this.state.orders.splice(idx, 1);
    this.ensureOrders();
    this.emitToast('Заказ заменён на новый', 'info');
    this.emitState();
    return { ok: true };
  }

  public getReadyHarvestCount(): number {
    const now = Date.now();
    let count = 0;
    for (let i = 0; i < this.state.buildings.length; i++) {
      const b = this.state.buildings[i];
      if (b.kind === 'plot' && b.plot && now >= b.plot.readyAt) {
        count++;
      } else if (
        (b.kind === 'chicken_pen' || b.kind === 'cow_pen') &&
        b.animal &&
        now >= b.animal.readyAt
      ) {
        count++;
      } else if (b.kind === 'bakery' && b.queue.length > 0 && now >= b.queue[0].readyAt) {
        count++;
      }
    }
    return count;
  }

  public getReadyOrderCount(): number {
    let count = 0;
    for (let i = 0; i < this.state.orders.length; i++) {
      if (this.canFulfillOrder(this.state.orders[i])) {
        count++;
      }
    }
    return count;
  }
}
