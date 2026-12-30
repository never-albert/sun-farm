import {
  ANIMALS,
  CROP_ORDER,
  CROPS,
  getBarnUpgradeCost,
  ITEM_ORDER,
  ITEMS,
  MAX_BAKERY_QUEUE,
  RECIPES,
  SHOP_BUILDINGS,
  SHOP_ORDER,
  xpForLevel,
} from '../game/config';
import type { PlotMenuPayload } from '../game/FarmScene';
import type { GameStore } from '../game/store';
import type { AnimalKind, BuildableKind, BuildingInstance, CropId, ItemId } from '../game/types';

type ModalKind = 'shop' | 'orders' | 'barn' | 'menu' | null;

type DragTool =
  | { kind: 'harvest' }
  | { kind: 'plant'; cropId: CropId };

const ASSET_BASE = import.meta.env.BASE_URL + 'assets/';

function cropIconUrl(cropId: CropId): string {
  if (cropId === 'wheat') return ASSET_BASE + 'icon_wheat.png';
  if (cropId === 'strawberry') return ASSET_BASE + 'icon_strawberry.png';
  return ASSET_BASE + 'icon_carrot.png';
}

function formatSec(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return s + ' с';
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m + ' мин ' + (rem < 10 ? '0' : '') + rem + ' с';
}

function el(id: string): HTMLElement {
  return document.getElementById(id) as HTMLElement;
}

// Build an SVG path for an annular crescent arc centered at (cx, cy)
function buildCrescentPath(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startDeg: number,
  endDeg: number
): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const a1 = toRad(startDeg);
  const a2 = toRad(endDeg);

  const ox1 = cx + Math.cos(a1) * rOuter;
  const oy1 = cy + Math.sin(a1) * rOuter;
  const ox2 = cx + Math.cos(a2) * rOuter;
  const oy2 = cy + Math.sin(a2) * rOuter;

  const ix2 = cx + Math.cos(a2) * rInner;
  const iy2 = cy + Math.sin(a2) * rInner;
  const ix1 = cx + Math.cos(a1) * rInner;
  const iy1 = cy + Math.sin(a1) * rInner;

  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;

  return (
    'M ' +
    ox1.toFixed(1) +
    ' ' +
    oy1.toFixed(1) +
    ' A ' +
    rOuter +
    ' ' +
    rOuter +
    ' 0 ' +
    largeArc +
    ' 1 ' +
    ox2.toFixed(1) +
    ' ' +
    oy2.toFixed(1) +
    ' L ' +
    ix2.toFixed(1) +
    ' ' +
    iy2.toFixed(1) +
    ' A ' +
    rInner +
    ' ' +
    rInner +
    ' 0 ' +
    largeArc +
    ' 0 ' +
    ix1.toFixed(1) +
    ' ' +
    iy1.toFixed(1) +
    ' Z'
  );
}

export interface HudCallbacks {
  onStartPlacement: (kind: BuildableKind | null) => void;
  onCenterCamera: () => void;
  onSetInputLocked: (locked: boolean) => void;
  onClearPlotSelection: () => void;
  getGridAtScreen: (clientX: number, clientY: number) => { x: number; y: number } | null;
  onPlaySickleSlash: (gx: number, gy: number, cropId: CropId) => void;
  onPlayPlantBurst: (gx: number, gy: number, cropId: CropId) => void;
}

export class HudController {
  private store: GameStore;
  private callbacks: HudCallbacks;
  private activeModal: ModalKind = null;
  private selectedBuildingId: string | null = null;
  private activePlotMenu: PlotMenuPayload | null = null;
  private tickTimer: number | null = null;

  // Cached HUD DOM nodes to prevent innerHTML thrashing on iOS 12
  private invChipTexts: Partial<Record<ItemId, HTMLElement>> = {};
  private lastInvValues: Partial<Record<ItemId, number>> = {};
  private lastReadyHarvest = -1;
  private lastReadyOrders = -1;
  private growingTimeEl: HTMLElement | null = null;
  private growingFillEl: HTMLElement | null = null;

  // Tactile drag-swipe tool state (supports Mouse + Touch for iOS 12 Safari)
  private dragTool: DragTool | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragMoved = false;
  private dragTouchedIds: Record<string, boolean> = {};

  constructor(store: GameStore, callbacks: HudCallbacks) {
    this.store = store;
    this.callbacks = callbacks;
    this.initInventoryStrip();
    this.bindEvents();
    this.bindGlobalDragListeners();

    this.store.onStateChange(() => {
      this.renderHud();
      if (this.activeModal) {
        this.renderModal();
      }
      if (this.selectedBuildingId) {
        this.renderContextPanel();
      }
    });

    this.store.onToast((toast) => {
      this.showToast(toast.text, toast.kind);
    });

    this.tickTimer = window.setInterval(() => {
      if (document.hidden) return;
      this.updateReadyBadges();
      if (this.selectedBuildingId) {
        this.renderContextPanel();
      }
      if (this.activePlotMenu && this.activePlotMenu.mode === 'growing') {
        this.updateGrowingBubbleInPlace();
      }
    }, 500);
  }

  private initInventoryStrip(): void {
    const strip = el('hud-inventory');
    strip.innerHTML = '';
    for (let i = 0; i < ITEM_ORDER.length; i++) {
      const id = ITEM_ORDER[i];
      const def = ITEMS[id];
      const chip = document.createElement('div');
      chip.className = 'inv-chip';
      const dot = document.createElement('span');
      dot.className = 'inv-dot';
      dot.style.backgroundColor = def.color;
      const txt = document.createElement('span');
      txt.textContent = def.shortName + ' 0';
      chip.appendChild(dot);
      chip.appendChild(txt);
      strip.appendChild(chip);
      this.invChipTexts[id] = txt;
      this.lastInvValues[id] = -1;
    }
  }

  public destroy(): void {
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
    }
  }

  private bindEvents(): void {
    el('btn-shop').addEventListener('click', () => this.openModal('shop'));
    el('btn-orders').addEventListener('click', () => this.openModal('orders'));
    el('btn-barn').addEventListener('click', () => this.openModal('barn'));
    el('btn-barn-top').addEventListener('click', () => this.openModal('barn'));
    el('btn-barn-plus').addEventListener('click', () => this.openModal('barn'));
    el('btn-reset').addEventListener('click', () => this.openModal('menu'));
    el('btn-close-modal').addEventListener('click', () => this.closeModal());
    el('btn-close-context').addEventListener('click', () => this.closeContext());

    el('btn-bakery').addEventListener('click', () => {
      const bakery = this.store.getFirstBuildingOfKind('bakery');
      if (bakery) {
        this.selectBuilding(bakery);
      } else {
        this.openModal('shop');
      }
    });

    el('btn-center').addEventListener('click', () => {
      this.closePlotMenu();
      this.callbacks.onCenterCamera();
    });

    el('btn-cancel-build').addEventListener('click', () => {
      this.callbacks.onStartPlacement(null);
      el('placement-banner').classList.add('hidden');
    });

    el('modal-overlay').addEventListener('click', (ev) => {
      if (ev.target === el('modal-overlay')) {
        this.closeModal();
      }
    });
  }

  private bindGlobalDragListeners(): void {
    const onMove = (clientX: number, clientY: number) => {
      if (!this.dragTool) return;
      const dx = clientX - this.dragStartX;
      const dy = clientY - this.dragStartY;
      if (!this.dragMoved && Math.sqrt(dx * dx + dy * dy) > 8) {
        this.dragMoved = true;
        // Fade out crescent menu while sweeping over plots!
        el('radial-menu').classList.add('hidden');
      }

      const ghost = el('drag-ghost');
      ghost.style.left = clientX + 'px';
      ghost.style.top = clientY + 'px';
      if (this.dragTool.kind === 'harvest') {
        const tilt = Math.max(-35, Math.min(35, dx * 0.25));
        ghost.style.webkitTransform = 'rotate(' + tilt.toFixed(0) + 'deg) scale(1.08)';
        ghost.style.transform = 'rotate(' + tilt.toFixed(0) + 'deg) scale(1.08)';
      }

      if (this.dragMoved) {
        this.applyToolAtScreen(clientX, clientY);
      }
    };

    const onEnd = () => {
      if (!this.dragTool) return;
      const tool = this.dragTool;
      const wasTap = !this.dragMoved;
      const targetBuilding = this.activePlotMenu ? this.activePlotMenu.building : null;

      this.dragTool = null;
      this.dragTouchedIds = {};
      el('drag-ghost').classList.add('hidden');
      el('drag-ghost').style.webkitTransform = '';
      el('drag-ghost').style.transform = '';
      this.callbacks.onSetInputLocked(false);

      if (wasTap && targetBuilding) {
        this.applyToolToBuilding(tool, targetBuilding);
      }

      this.closePlotMenu();
    };

    window.addEventListener('mousemove', (e) => {
      if (this.dragTool) {
        e.preventDefault();
        onMove(e.clientX, e.clientY);
      }
    });
    window.addEventListener('mouseup', () => {
      onEnd();
    });

    window.addEventListener(
      'touchmove',
      (e) => {
        if (this.dragTool && e.touches.length > 0) {
          e.preventDefault();
          onMove(e.touches[0].clientX, e.touches[0].clientY);
        }
      },
      { passive: false }
    );
    window.addEventListener('touchend', () => {
      onEnd();
    });
    window.addEventListener('touchcancel', () => {
      onEnd();
    });
  }

  private startToolDrag(tool: DragTool, clientX: number, clientY: number): void {
    this.dragTool = tool;
    this.dragStartX = clientX;
    this.dragStartY = clientY;
    this.dragMoved = false;
    this.dragTouchedIds = {};
    this.callbacks.onSetInputLocked(true);

    const ghost = el('drag-ghost');
    let img = document.getElementById('drag-ghost-img') as HTMLImageElement | null;
    if (!img) {
      img = document.createElement('img');
      img.id = 'drag-ghost-img';
      img.alt = '';
      ghost.appendChild(img);
    }
    img.src = tool.kind === 'harvest' ? ASSET_BASE + 'icon_sickle.png' : cropIconUrl(tool.cropId);
    ghost.style.left = clientX + 'px';
    ghost.style.top = clientY + 'px';
    ghost.classList.remove('hidden');
  }

  private applyToolAtScreen(clientX: number, clientY: number): void {
    if (!this.dragTool) return;
    const tile = this.callbacks.getGridAtScreen(clientX, clientY);
    if (!tile) return;
    const b = this.store.getBuildingAt(tile.x, tile.y);
    if (!b || b.kind !== 'plot') return;
    if (this.dragTouchedIds[b.id]) return;

    const applied = this.applyToolToBuilding(this.dragTool, b);
    if (applied) {
      this.dragTouchedIds[b.id] = true;
    }
  }

  private applyToolToBuilding(tool: DragTool, b: BuildingInstance): boolean {
    if (b.kind !== 'plot') return false;
    if (tool.kind === 'harvest') {
      if (!b.plot || Date.now() < b.plot.readyAt) return false;
      const cropId = b.plot.cropId;
      const res = this.store.harvestPlot(b.id);
      if (res.ok) {
        this.callbacks.onPlaySickleSlash(b.gx, b.gy, cropId);
        return true;
      }
      return false;
    }

    if (b.plot) return false;
    const res = this.store.plantCrop(b.id, tool.cropId);
    if (res.ok) {
      this.callbacks.onPlayPlantBurst(b.gx, b.gy, tool.cropId);
      return true;
    }
    return false;
  }

  public openPlotMenu(payload: PlotMenuPayload): void {
    this.closeModal();
    this.closeContext();
    this.activePlotMenu = payload;
    this.renderPlotMenu();
  }

  public closePlotMenu(): void {
    this.activePlotMenu = null;
    this.growingTimeEl = null;
    this.growingFillEl = null;
    const radial = el('radial-menu');
    radial.classList.add('hidden');
    radial.innerHTML = '';
    this.callbacks.onClearPlotSelection();
  }

  private updateGrowingBubbleInPlace(): void {
    if (!this.activePlotMenu || this.activePlotMenu.mode !== 'growing') return;
    const b = this.store.getBuildingById(this.activePlotMenu.building.id);
    if (!b || !b.plot) {
      this.closePlotMenu();
      return;
    }
    const now = Date.now();
    if (now >= b.plot.readyAt) {
      this.activePlotMenu.mode = 'harvest';
      this.renderPlotMenu();
      return;
    }
    const total = Math.max(1, b.plot.readyAt - b.plot.plantedAt);
    const elapsed = Math.max(0, Math.min(total, now - b.plot.plantedAt));
    const pct = Math.round((elapsed / total) * 100);
    if (this.growingTimeEl) {
      this.growingTimeEl.textContent = 'Осталось: ' + formatSec(b.plot.readyAt - now);
    }
    if (this.growingFillEl) {
      this.growingFillEl.style.width = pct + '%';
    }
  }

  private renderPlotMenu(): void {
    const radial = el('radial-menu');
    if (!this.activePlotMenu) {
      radial.classList.add('hidden');
      return;
    }

    const b = this.store.getBuildingById(this.activePlotMenu.building.id);
    if (!b || b.kind !== 'plot') {
      this.closePlotMenu();
      return;
    }

    const now = Date.now();
    // Auto-switch from growing to harvest if crop just ripened while bubble was open!
    if (this.activePlotMenu.mode === 'growing' && b.plot && now >= b.plot.readyAt) {
      this.activePlotMenu.mode = 'harvest';
    }

    // Keep crescent comfortably inside viewport bounds
    const padX = 148;
    const padTop = 160;
    const x = Math.max(padX, Math.min(window.innerWidth - padX, this.activePlotMenu.screenX));
    const y = Math.max(padTop, Math.min(window.innerHeight - 90, this.activePlotMenu.screenY));
    radial.style.left = x + 'px';
    radial.style.top = y + 'px';
    radial.innerHTML = '';
    radial.classList.remove('hidden');

    if (this.activePlotMenu.mode === 'growing' && b.plot) {
      const crop = CROPS[b.plot.cropId];
      const total = Math.max(1, b.plot.readyAt - b.plot.plantedAt);
      const elapsed = Math.max(0, Math.min(total, now - b.plot.plantedAt));
      const pct = Math.round((elapsed / total) * 100);
      const rem = b.plot.readyAt - now;

      const bubble = document.createElement('div');
      bubble.className = 'growing-bubble';
      bubble.innerHTML =
        '<div class="growing-row">' +
        '<img src="' +
        cropIconUrl(b.plot.cropId) +
        '" alt="" />' +
        '<div><div class="growing-name">' +
        crop.name +
        '</div><div class="growing-time">Осталось: ' +
        formatSec(rem) +
        '</div></div></div>' +
        '<div class="growing-track"><div class="growing-fill" style="width:' +
        pct +
        '%"></div></div>';
      this.growingTimeEl = bubble.querySelector('.growing-time');
      this.growingFillEl = bubble.querySelector('.growing-fill');
      radial.appendChild(bubble);
      return;
    }

    this.growingTimeEl = null;
    this.growingFillEl = null;

    const wrap = document.createElement('div');
    wrap.className = 'crescent-wrap';

    if (this.activePlotMenu.mode === 'harvest') {
      // Sleek semi-transparent black crescent moon arching above-left of the ripe plot
      const svgW = 240;
      const svgH = 190;
      const cx = 120;
      const cy = 152;
      wrap.style.left = -cx + 'px';
      wrap.style.top = -cy + 'px';
      wrap.style.width = svgW + 'px';
      wrap.style.height = svgH + 'px';

      const arcD = buildCrescentPath(cx, cy, 44, 134, -158, -52);
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('class', 'crescent-svg');
      svg.setAttribute('width', String(svgW));
      svg.setAttribute('height', String(svgH));
      svg.setAttribute('viewBox', '0 0 ' + svgW + ' ' + svgH);

      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', arcD);
      path.setAttribute('fill', 'rgba(12, 14, 18, 0.72)');
      path.setAttribute('stroke', 'rgba(255, 250, 228, 0.85)');
      path.setAttribute('stroke-width', '2.6');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);

      // Iconic Hay Day curved golden drag arrow pointing from sickle onto the ripe plot
      const arrow = document.createElementNS(svgNS, 'path');
      arrow.setAttribute('d', 'M 108 100 Q 124 114 122 134');
      arrow.setAttribute('fill', 'none');
      arrow.setAttribute('stroke', '#ffaa1d');
      arrow.setAttribute('stroke-width', '5');
      arrow.setAttribute('stroke-linecap', 'round');
      svg.appendChild(arrow);

      const arrowHead = document.createElementNS(svgNS, 'polygon');
      arrowHead.setAttribute('points', '114,129 130,130 121,143');
      arrowHead.setAttribute('fill', '#ffaa1d');
      arrowHead.setAttribute('stroke', '#5c2d06');
      arrowHead.setAttribute('stroke-width', '1.5');
      svg.appendChild(arrowHead);

      wrap.appendChild(svg);

      // Sickle button positioned at the heart of the crescent (-105 deg, r=89)
      const rad = (-105 * Math.PI) / 180;
      const sx = cx + Math.cos(rad) * 89;
      const sy = cy + Math.sin(rad) * 89;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'crescent-item crescent-sickle';
      btn.id = 'radial-sickle-btn';
      btn.style.left = sx + 'px';
      btn.style.top = sy + 'px';
      btn.title = 'Проведите серпом по грядкам или нажмите';
      btn.innerHTML = '<img src="' + ASSET_BASE + 'icon_sickle.png" alt="Серп" />';

      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.startToolDrag({ kind: 'harvest' }, e.clientX, e.clientY);
      });
      btn.addEventListener(
        'touchstart',
        (e) => {
          if (e.touches.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            this.startToolDrag({ kind: 'harvest' }, e.touches[0].clientX, e.touches[0].clientY);
          }
        },
        { passive: false }
      );
      wrap.appendChild(btn);

      const hint = document.createElement('div');
      hint.className = 'crescent-hint';
      hint.style.top = '10px';
      hint.textContent = 'Проведите серпом';
      wrap.appendChild(hint);

      radial.appendChild(wrap);
      return;
    }

    // PLANT MODE: Wide semi-transparent black crescent arching over the empty plot with 3 crops
    const svgW = 290;
    const svgH = 200;
    const cx = 145;
    const cy = 160;
    wrap.style.left = -cx + 'px';
    wrap.style.top = -cy + 'px';
    wrap.style.width = svgW + 'px';
    wrap.style.height = svgH + 'px';

    const arcD = buildCrescentPath(cx, cy, 46, 138, -166, -14);
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'crescent-svg');
    svg.setAttribute('width', String(svgW));
    svg.setAttribute('height', String(svgH));
    svg.setAttribute('viewBox', '0 0 ' + svgW + ' ' + svgH);

    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', arcD);
    path.setAttribute('fill', 'rgba(12, 14, 18, 0.74)');
    path.setAttribute('stroke', 'rgba(255, 250, 228, 0.85)');
    path.setAttribute('stroke-width', '2.6');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);

    wrap.appendChild(svg);

    const coins = this.store.getState().coins;
    const angles = [-136, -90, -44];
    for (let i = 0; i < CROP_ORDER.length; i++) {
      const cropId = CROP_ORDER[i];
      const crop = CROPS[cropId];
      const rad = (angles[i] * Math.PI) / 180;
      const ix = cx + Math.cos(rad) * 92;
      const iy = cy + Math.sin(rad) * 92;
      const canAfford = coins >= crop.seedCost;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'crescent-item' + (canAfford ? '' : ' disabled');
      btn.setAttribute('data-crop', cropId);
      btn.style.left = ix + 'px';
      btn.style.top = iy + 'px';
      btn.title = crop.name + ' (' + crop.seedCost + '$, рост ' + crop.growSeconds + 'с)';
      btn.innerHTML =
        '<img src="' +
        cropIconUrl(cropId) +
        '" alt="' +
        crop.name +
        '" /><span class="crescent-price">' +
        crop.seedCost +
        '$</span>';

      if (canAfford) {
        btn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.startToolDrag({ kind: 'plant', cropId }, e.clientX, e.clientY);
        });
        btn.addEventListener(
          'touchstart',
          (e) => {
            if (e.touches.length > 0) {
              e.preventDefault();
              e.stopPropagation();
              this.startToolDrag(
                { kind: 'plant', cropId },
                e.touches[0].clientX,
                e.touches[0].clientY
              );
            }
          },
          { passive: false }
        );
      } else {
        btn.addEventListener('click', () => {
          this.store.emitToast('Не хватает монет на ' + crop.name, 'warn');
        });
      }

      wrap.appendChild(btn);
    }

    const hint = document.createElement('div');
    hint.className = 'crescent-hint';
    hint.style.top = '-6px';
    hint.textContent = 'Посадить (или проведите)';
    wrap.appendChild(hint);

    radial.appendChild(wrap);
  }

  private updateReadyBadges(): void {
    const readyHarvest = this.store.getReadyHarvestCount();
    if (readyHarvest !== this.lastReadyHarvest) {
      this.lastReadyHarvest = readyHarvest;
      const readyEl = el('hud-ready-count');
      readyEl.textContent = String(readyHarvest);
      if (readyHarvest > 0) {
        readyEl.classList.remove('hidden');
      } else {
        readyEl.classList.add('hidden');
      }
    }

    const readyOrders = this.store.getReadyOrderCount();
    if (readyOrders !== this.lastReadyOrders) {
      this.lastReadyOrders = readyOrders;
      const ordEl = el('hud-orders-count');
      ordEl.textContent = String(readyOrders);
      if (readyOrders > 0) {
        ordEl.classList.remove('hidden');
      } else {
        ordEl.classList.add('hidden');
      }
    }
  }

  public showPlacementBanner(kind: BuildableKind | null): void {
    const banner = el('placement-banner');
    if (!kind) {
      banner.classList.add('hidden');
      return;
    }
    el('placement-label').textContent =
      'Выберите клетку: ' + SHOP_BUILDINGS[kind].name;
    banner.classList.remove('hidden');
  }

  public openModal(kind: ModalKind): void {
    this.closeContext();
    this.closePlotMenu();
    this.activeModal = kind;
    if (!kind) {
      el('modal-overlay').classList.add('hidden');
      return;
    }
    el('modal-overlay').classList.remove('hidden');
    this.renderModal();
  }

  public closeModal(): void {
    this.activeModal = null;
    el('modal-overlay').classList.add('hidden');
  }

  public selectBuilding(building: BuildingInstance): void {
    this.closeModal();
    this.closePlotMenu();
    this.selectedBuildingId = building.id;
    el('context-panel').classList.remove('hidden');
    this.renderContextPanel();
  }

  public closeContext(): void {
    this.selectedBuildingId = null;
    el('context-panel').classList.add('hidden');
  }

  private renderHud(): void {
    const state = this.store.getState();
    const needXp = xpForLevel(state.level);
    const pct = Math.min(100, Math.round((state.xp / needXp) * 100));

    el('hud-level').textContent = String(state.level);
    el('hud-xp-fill').style.width = pct + '%';
    el('hud-xp-text').textContent = state.xp + ' / ' + needXp;
    el('hud-coins').textContent = String(state.coins);
    el('hud-storage').textContent = this.store.getStorageUsed() + '/' + state.barnCapacity;

    this.updateReadyBadges();

    for (let i = 0; i < ITEM_ORDER.length; i++) {
      const id = ITEM_ORDER[i];
      const qty = state.inventory[id] || 0;
      if (this.lastInvValues[id] !== qty) {
        this.lastInvValues[id] = qty;
        const txt = this.invChipTexts[id];
        if (txt) {
          txt.textContent = ITEMS[id].shortName + ' ' + qty;
        }
      }
    }
  }

  private renderContextPanel(): void {
    if (!this.selectedBuildingId) return;
    const b = this.store.getBuildingById(this.selectedBuildingId);
    if (!b) {
      this.closeContext();
      return;
    }

    const title = el('context-title');
    const body = el('context-body');
    body.innerHTML = '';

    if (b.kind === 'chicken_pen' || b.kind === 'cow_pen') {
      const def = ANIMALS[b.kind as AnimalKind];
      title.textContent = def.name;
      const card = document.createElement('div');
      card.className = 'action-card';

      if (!b.animal) {
        const have = this.store.getState().inventory[def.feedItem] || 0;
        const info = document.createElement('div');
        info.className = 'card-info';
        info.innerHTML =
          '<div class="card-title">Покормить животных</div><div class="card-meta">Корм: ' +
          ITEMS[def.feedItem].name +
          ' ' +
          have +
          '/' +
          def.feedAmount +
          ' → +' +
          def.productAmount +
          ' ' +
          ITEMS[def.productItem].name +
          ' (' +
          def.produceSeconds +
          ' с)</div>';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-primary';
        btn.textContent = 'Покормить';
        btn.disabled = have < def.feedAmount;
        btn.addEventListener('click', () => {
          const res = this.store.feedAnimal(b.id);
          if (res.ok) this.closeContext();
        });

        card.appendChild(info);
        card.appendChild(btn);
      } else {
        const rem = b.animal.readyAt - Date.now();
        const info = document.createElement('div');
        info.className = 'card-info';
        info.innerHTML =
          '<div class="card-title">' +
          ITEMS[def.productItem].name +
          '</div><div class="card-meta">' +
          (rem <= 0 ? 'Можно собирать!' : 'Осталось: ' + formatSec(rem)) +
          '</div>';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-primary';
        btn.textContent = rem <= 0 ? 'Собрать' : 'Ждём';
        btn.disabled = rem > 0;
        btn.addEventListener('click', () => {
          const res = this.store.collectAnimal(b.id);
          if (res.ok) this.closeContext();
        });

        card.appendChild(info);
        card.appendChild(btn);
      }

      body.appendChild(card);
      return;
    }

    if (b.kind === 'bakery') {
      title.textContent = 'Пекарня (' + b.queue.length + '/' + MAX_BAKERY_QUEUE + ')';
      const now = Date.now();
      if (b.queue.length > 0) {
        const first = b.queue[0];
        const rem = first.readyAt - now;
        const item = ITEMS[first.recipeId];
        const status = document.createElement('div');
        status.className = 'action-card';
        status.innerHTML =
          '<div class="card-info"><div class="card-title">Сейчас: ' +
          item.name +
          '</div><div class="card-meta">' +
          (rem <= 0 ? 'Готово! Можно забрать' : 'Осталось: ' + formatSec(rem)) +
          '</div></div>';

        const collectBtn = document.createElement('button');
        collectBtn.type = 'button';
        collectBtn.className = 'btn-primary';
        collectBtn.textContent = rem <= 0 ? 'Забрать' : 'Печётся';
        collectBtn.disabled = rem > 0;
        collectBtn.addEventListener('click', () => {
          this.store.collectBakery(b.id);
        });
        status.appendChild(collectBtn);
        body.appendChild(status);
      }

      const inv = this.store.getState().inventory;
      for (let i = 0; i < RECIPES.length; i++) {
        const recipe = RECIPES[i];
        const reqKeys = Object.keys(recipe.ingredients) as ItemId[];
        let canMake = b.queue.length < MAX_BAKERY_QUEUE;
        const reqParts: string[] = [];
        for (let j = 0; j < reqKeys.length; j++) {
          const id = reqKeys[j];
          const need = recipe.ingredients[id] || 0;
          const have = inv[id] || 0;
          if (have < need) canMake = false;
          reqParts.push(ITEMS[id].shortName + ' ' + have + '/' + need);
        }

        const card = document.createElement('div');
        card.className = 'action-card';
        const info = document.createElement('div');
        info.className = 'card-info';
        info.innerHTML =
          '<div class="card-title">' +
          recipe.name +
          '</div><div class="card-meta">' +
          reqParts.join(', ') +
          ' · ' +
          recipe.craftSeconds +
          ' с</div>';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-primary';
        btn.textContent = 'Испечь';
        btn.disabled = !canMake;
        btn.addEventListener('click', () => {
          this.store.startRecipe(b.id, recipe.id);
        });

        card.appendChild(info);
        card.appendChild(btn);
        body.appendChild(card);
      }
    }
  }

  private renderModal(): void {
    const title = el('modal-title');
    const body = el('modal-body');
    body.innerHTML = '';

    if (this.activeModal === 'shop') {
      title.textContent = 'Магазин построек';
      const coins = this.store.getState().coins;
      for (let i = 0; i < SHOP_ORDER.length; i++) {
        const kind = SHOP_ORDER[i];
        const def = SHOP_BUILDINGS[kind];
        const count = this.store.countBuildings(kind);
        const cost = this.store.getShopCost(kind);
        const maxed = count >= def.maxCount;

        const card = document.createElement('div');
        card.className = 'action-card';
        card.innerHTML =
          '<div class="card-info"><div class="card-title">' +
          def.name +
          ' (' +
          count +
          '/' +
          def.maxCount +
          ')</div><div class="card-meta">' +
          def.description +
          '</div></div>';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-primary';
        btn.textContent = maxed ? 'Макс.' : cost + '$';
        btn.disabled = maxed || coins < cost;
        btn.addEventListener('click', () => {
          this.closeModal();
          this.callbacks.onStartPlacement(kind);
          this.showPlacementBanner(kind);
        });

        card.appendChild(btn);
        body.appendChild(card);
      }
      return;
    }

    if (this.activeModal === 'orders') {
      title.textContent = 'Доска заказов';
      const state = this.store.getState();
      for (let i = 0; i < state.orders.length; i++) {
        const order = state.orders[i];
        const canDo = this.store.canFulfillOrder(order);
        const parts: string[] = [];
        for (let j = 0; j < order.requirements.length; j++) {
          const req = order.requirements[j];
          const have = state.inventory[req.itemId] || 0;
          parts.push(ITEMS[req.itemId].name + ' ' + have + '/' + req.amount);
        }

        const card = document.createElement('div');
        card.className = 'action-card';
        const info = document.createElement('div');
        info.className = 'card-info';
        info.innerHTML =
          '<div class="card-title">' +
          order.customer +
          ' — ' +
          order.title +
          '</div><div class="card-meta">' +
          parts.join(', ') +
          '<br/>Награда: +' +
          order.coinReward +
          '$, +' +
          order.xpReward +
          ' XP</div>';

        const actions = document.createElement('div');
        actions.style.display = 'flex';
        actions.style.flexDirection = 'column';

        const sendBtn = document.createElement('button');
        sendBtn.type = 'button';
        sendBtn.className = 'btn-primary';
        sendBtn.textContent = 'Отправить';
        sendBtn.disabled = !canDo;
        sendBtn.style.marginBottom = '5px';
        sendBtn.addEventListener('click', () => {
          this.store.fulfillOrder(order.id);
        });

        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'btn-small';
        skipBtn.textContent = 'Заменить';
        skipBtn.addEventListener('click', () => {
          this.store.skipOrder(order.id);
        });

        actions.appendChild(sendBtn);
        actions.appendChild(skipBtn);
        card.appendChild(info);
        card.appendChild(actions);
        body.appendChild(card);
      }
      return;
    }

    if (this.activeModal === 'barn') {
      const state = this.store.getState();
      const used = this.store.getStorageUsed();
      title.textContent = 'Амбар (' + used + '/' + state.barnCapacity + ')';

      const upgCost = getBarnUpgradeCost(Math.floor(state.barnCapacity / 20));
      const upgCard = document.createElement('div');
      upgCard.className = 'action-card';
      upgCard.innerHTML =
        '<div class="card-info"><div class="card-title">Расширить склад</div><div class="card-meta">+20 места в амбаре</div></div>';
      const upgBtn = document.createElement('button');
      upgBtn.type = 'button';
      upgBtn.className = 'btn-primary';
      upgBtn.textContent = upgCost + '$';
      upgBtn.disabled = state.coins < upgCost;
      upgBtn.addEventListener('click', () => {
        this.store.upgradeBarn();
      });
      upgCard.appendChild(upgBtn);
      body.appendChild(upgCard);

      for (let i = 0; i < ITEM_ORDER.length; i++) {
        const id = ITEM_ORDER[i];
        const def = ITEMS[id];
        const qty = state.inventory[id] || 0;
        const card = document.createElement('div');
        card.className = 'action-card';
        card.innerHTML =
          '<div class="card-info"><div class="card-title">' +
          def.name +
          ': ' +
          qty +
          ' шт.</div><div class="card-meta">Цена продажи: ' +
          def.sellPrice +
          '$ за шт.</div></div>';

        const sellBtn = document.createElement('button');
        sellBtn.type = 'button';
        sellBtn.className = 'btn-small';
        sellBtn.textContent = 'Продать 1';
        sellBtn.disabled = qty < 1;
        sellBtn.addEventListener('click', () => {
          this.store.sellItem(id, 1);
        });
        card.appendChild(sellBtn);
        body.appendChild(card);
      }
      return;
    }

    if (this.activeModal === 'menu') {
      title.textContent = 'Sun Farm — Меню';
      const card = document.createElement('div');
      card.className = 'action-card';
      card.innerHTML =
        '<div class="card-info"><div class="card-title">Управление как в Hay Day</div><div class="card-meta">Нажмите на спелую грядку — появится серп (проведите им по грядкам!). Нажмите на пустую грядку — выберите или протяните семена по грядкам.</div></div>';
      body.appendChild(card);

      const resetCard = document.createElement('div');
      resetCard.className = 'action-card';
      resetCard.innerHTML =
        '<div class="card-info"><div class="card-title">Начать заново</div><div class="card-meta">Полностью сбросить ферму</div></div>';
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'btn-danger';
      resetBtn.textContent = 'Сбросить';
      resetBtn.addEventListener('click', () => {
        if (window.confirm('Точно сбросить весь прогресс фермы?')) {
          this.store.resetGame();
          this.closeModal();
        }
      });
      resetCard.appendChild(resetBtn);
      body.appendChild(resetCard);
    }
  }

  private showToast(text: string, kind: 'info' | 'success' | 'warn'): void {
    const container = el('toast-container');
    const div = document.createElement('div');
    div.className =
      'toast ' + (kind === 'success' ? 'toast-success' : kind === 'warn' ? 'toast-warn' : '');
    div.textContent = text;
    container.appendChild(div);
    window.setTimeout(() => {
      if (div.parentNode) {
        div.parentNode.removeChild(div);
      }
    }, 2600);
  }
}
