import Phaser from 'phaser';
import { GRID_SIZE, TILE_HEIGHT, TILE_WIDTH } from './config';
import { gridToWorld, isInGrid, worldToGrid } from './iso';
import type { GameStore } from './store';
import { generateProceduralTextures, TEX_SCALE } from './textures';
import type { BuildableKind, BuildingInstance, CropId } from './types';

export type PlotMenuMode = 'harvest' | 'plant' | 'growing';

export interface PlotMenuPayload {
  building: BuildingInstance;
  mode: PlotMenuMode;
  screenX: number;
  screenY: number;
}

export interface SceneCallbacks {
  onSelectBuilding: (building: BuildingInstance) => void;
  onOpenPlotMenu: (payload: PlotMenuPayload) => void;
  onClosePlotMenu: () => void;
  onOpenOrderBoard: () => void;
  onOpenBarn: () => void;
  onPlacementDone: () => void;
}

interface BuildingVisual {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image | null;
  label: Phaser.GameObjects.Text;
  badge: Phaser.GameObjects.Text;
  currentTexture: string;
  lastLabelText: string;
  lastBadgeText: string;
}

interface SpriteSpec {
  displayWidth: number;
  anchorY: number;
  offsetY: number;
  shadowW?: number;
  shadowY?: number;
}

const SPRITE_SCALE = 1 / TEX_SCALE;

function formatSeconds(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  if (sec < 60) {
    return sec + 'с';
  }
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m + ':' + (s < 10 ? '0' : '') + s;
}

function getSpriteSpec(kind: BuildingInstance['kind']): SpriteSpec {
  switch (kind) {
    case 'plot':
      return { displayWidth: TILE_WIDTH * 1.07, anchorY: 0.64, offsetY: 6 };
    case 'chicken_pen':
      return { displayWidth: TILE_WIDTH * 1.38, anchorY: 0.64, offsetY: 8 };
    case 'cow_pen':
      return { displayWidth: TILE_WIDTH * 1.42, anchorY: 0.64, offsetY: 8 };
    case 'barn':
      return {
        displayWidth: TILE_WIDTH * 1.68,
        anchorY: 0.78,
        offsetY: 16,
        shadowW: 155,
        shadowY: 8,
      };
    case 'bakery':
      return {
        displayWidth: TILE_WIDTH * 1.62,
        anchorY: 0.78,
        offsetY: 16,
        shadowW: 148,
        shadowY: 8,
      };
    case 'order_board':
      return { displayWidth: 96, anchorY: 0.78, offsetY: 6 };
    case 'tree':
      return {
        displayWidth: 118,
        anchorY: 0.86,
        offsetY: 10,
        shadowW: 84,
        shadowY: 4,
      };
  }
}

export class FarmScene extends Phaser.Scene {
  private store: GameStore;
  private callbacks: SceneCallbacks;
  private dpr: number;
  private visuals: Record<string, BuildingVisual> = {};
  private gridOverlay!: Phaser.GameObjects.Graphics;
  private selectionGraphics!: Phaser.GameObjects.Graphics;
  private hoverGraphics!: Phaser.GameObjects.Graphics;
  private placementKind: BuildableKind | null = null;
  private hoverTile: { x: number; y: number } | null = null;
  private selectedPlotTile: { x: number; y: number } | null = null;
  private inputLocked = false;

  // Native DOM Touch & Mouse pan / pinch-zoom / inertia state (rock-solid on iPad iOS 12.3)
  private isPanning = false;
  private panMoved = false;
  private panStartClientX = 0;
  private panStartClientY = 0;
  private panLastClientX = 0;
  private panLastClientY = 0;
  private panLastTime = 0;
  private velWorldX = 0;
  private velWorldY = 0;

  private isPinching = false;
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private pinchWorldAnchorX = 0;
  private pinchWorldAnchorY = 0;

  private cleanupDomListeners?: () => void;
  private unsubscribeState?: () => void;
  private unsubscribeFloating?: () => void;

  constructor(store: GameStore, callbacks: SceneCallbacks, dpr: number) {
    super('FarmScene');
    this.store = store;
    this.callbacks = callbacks;
    this.dpr = dpr;
  }

  public preload(): void {
    const base = import.meta.env.BASE_URL + 'assets/';
    this.load.image('grass_meadow', base + 'grass_meadow.jpg');
    this.load.image('scenery_farmhouse', base + 'farmhouse.png');
    this.load.image('scenery_pond', base + 'pond.png');
    this.load.image('b_barn', base + 'barn.png');
    this.load.image('b_bakery', base + 'bakery.png');
    this.load.image('b_cow_pen', base + 'cow_pen.png');
    this.load.image('b_chicken_pen', base + 'chicken_pen.png');
    this.load.image('b_tree', base + 'tree.png');
    this.load.image('plot_empty', base + 'plot_soil.png');
    this.load.image('plot_sprout', base + 'plot_sprout.png');
    this.load.image('plot_wheat_ripe', base + 'plot_wheat.png');
    this.load.image('plot_strawberry_ripe', base + 'plot_strawberry.png');
    this.load.image('plot_carrot_ripe', base + 'plot_carrot.png');
    this.load.image('icon_sickle', base + 'icon_sickle.png');
    this.load.image('icon_wheat', base + 'icon_wheat.png');
    this.load.image('icon_strawberry', base + 'icon_strawberry.png');
    this.load.image('icon_carrot', base + 'icon_carrot.png');
  }

  public setPlacementMode(kind: BuildableKind | null): void {
    this.placementKind = kind;
    this.hoverTile = null;
    if (kind) {
      this.setSelectedPlot(null);
      this.callbacks.onClosePlotMenu();
    }
    this.redrawPlacementGrid();
    this.redrawHighlight();
  }

  public setInputLocked(locked: boolean): void {
    this.inputLocked = locked;
    if (locked) {
      this.isPanning = false;
      this.panMoved = false;
      this.isPinching = false;
      this.velWorldX = 0;
      this.velWorldY = 0;
    }
  }

  public setSelectedPlot(tile: { x: number; y: number } | null): void {
    this.selectedPlotTile = tile;
    this.redrawSelection();
  }

  private clientToCanvas(clientX: number, clientY: number): { x: number; y: number } | null {
    if (!this.game || !this.game.canvas) return null;
    const rect = this.game.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const scaleX = this.game.canvas.width / rect.width;
    const scaleY = this.game.canvas.height / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }

  private clientToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
    const pt = this.clientToCanvas(clientX, clientY);
    if (!pt) return null;
    const wp = this.cameras.main.getWorldPoint(pt.x, pt.y);
    return { x: wp.x, y: wp.y };
  }

  public gridToScreen(gx: number, gy: number): { x: number; y: number } {
    const cam = this.cameras.main;
    const rect = this.game.canvas.getBoundingClientRect();
    const scaleX = this.game.canvas.width / Math.max(1, rect.width);
    const scaleY = this.game.canvas.height / Math.max(1, rect.height);
    const p = gridToWorld(gx, gy);
    const wx = p.x;
    const wy = p.y + TILE_HEIGHT / 2;
    const sx = (wx - cam.worldView.x) * cam.zoom;
    const sy = (wy - cam.worldView.y) * cam.zoom;
    return {
      x: rect.left + sx / scaleX,
      y: rect.top + sy / scaleY,
    };
  }

  public getGridAtScreen(clientX: number, clientY: number): { x: number; y: number } | null {
    const wp = this.clientToWorld(clientX, clientY);
    if (!wp) return null;
    const g = worldToGrid(wp.x, wp.y);
    if (!isInGrid(g.x, g.y)) return null;
    return g;
  }

  public playSickleSlash(gx: number, gy: number, cropId: CropId): void {
    const p = gridToWorld(gx, gy);
    const cx = p.x;
    const cy = p.y + TILE_HEIGHT / 2;

    const sickle = this.add.image(cx - 26, cy - 16, 'icon_sickle');
    sickle.setDisplaySize(54, 58);
    sickle.setDepth(950);
    sickle.setAngle(-55);
    sickle.setAlpha(0.95);

    this.tweens.add({
      targets: sickle,
      x: cx + 28,
      y: cy + 4,
      angle: 45,
      alpha: 0,
      duration: 280,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        sickle.destroy();
      },
    });

    this.playHarvestBurst(gx, gy, cropId);
    this.bouncePlotAt(gx, gy);
  }

  public playHarvestBurst(gx: number, gy: number, cropId: CropId): void {
    const p = gridToWorld(gx, gy);
    const cx = p.x;
    const cy = p.y + TILE_HEIGHT / 2 - 8;

    const iconKey =
      cropId === 'wheat'
        ? 'icon_wheat'
        : cropId === 'strawberry'
        ? 'icon_strawberry'
        : 'icon_carrot';
    const popIcon = this.add.image(cx, cy, iconKey);
    popIcon.setDisplaySize(34, 34);
    popIcon.setDepth(960);

    this.tweens.add({
      targets: popIcon,
      y: cy - 52,
      scaleX: popIcon.scaleX * 1.15,
      scaleY: popIcon.scaleY * 1.15,
      alpha: 0,
      duration: 620,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        popIcon.destroy();
      },
    });

    const color =
      cropId === 'wheat' ? 0xffdc38 : cropId === 'strawberry' ? 0xff4545 : 0xff8a24;
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI * 2 * i) / 6 + Math.random() * 0.4;
      const dist = 18 + Math.random() * 20;
      const dot = this.add.circle(cx, cy, 3.2, color);
      dot.setDepth(940);
      this.tweens.add({
        targets: dot,
        x: cx + Math.cos(ang) * dist,
        y: cy + Math.sin(ang) * dist * 0.6 - 14,
        alpha: 0,
        scale: 0.2,
        duration: 420,
        ease: 'Quad.easeOut',
        onComplete: () => dot.destroy(),
      });
    }
  }

  public playPlantBurst(gx: number, gy: number, cropId: CropId): void {
    const p = gridToWorld(gx, gy);
    const cx = p.x;
    const cy = p.y + TILE_HEIGHT / 2;

    const dotColor =
      cropId === 'wheat' ? 0xffe066 : cropId === 'strawberry' ? 0x72db48 : 0xff9e44;
    for (let i = 0; i < 5; i++) {
      const ang = (Math.PI * 2 * i) / 5;
      const dot = this.add.circle(cx, cy, 2.8, dotColor);
      dot.setDepth(940);
      this.tweens.add({
        targets: dot,
        x: cx + Math.cos(ang) * 20,
        y: cy + Math.sin(ang) * 10 - 10,
        alpha: 0,
        duration: 340,
        ease: 'Quad.easeOut',
        onComplete: () => dot.destroy(),
      });
    }

    this.bouncePlotAt(gx, gy);
  }

  private bouncePlotAt(gx: number, gy: number): void {
    const b = this.store.getBuildingAt(gx, gy);
    if (!b) return;
    const vis = this.visuals[b.id];
    if (!vis) return;
    const baseScaleX = vis.sprite.scaleX;
    const baseScaleY = vis.sprite.scaleY;
    this.tweens.killTweensOf(vis.sprite);
    vis.sprite.setScale(baseScaleX * 1.09, baseScaleY * 0.92);
    this.tweens.add({
      targets: vis.sprite,
      scaleX: baseScaleX,
      scaleY: baseScaleY,
      duration: 210,
      ease: 'Back.easeOut',
    });
  }

  public centerCamera(): void {
    this.velWorldX = 0;
    this.velWorldY = 0;
    const center = gridToWorld(GRID_SIZE / 2 - 0.6, GRID_SIZE / 2 - 1.3);
    this.cameras.main.centerOn(center.x, center.y - 26);
    const cssW = window.innerWidth;
    const cssH = window.innerHeight;
    const baseZoom = Math.min(cssW / 920, cssH / 580, 1.12);
    this.cameras.main.setZoom(Math.max(0.62, baseZoom) * this.dpr);
  }

  public create(): void {
    generateProceduralTextures(this);

    this.cameras.main.setBackgroundColor('#8ec938');

    // Right-sized seamless painterly meadow TileSprite (covers full clamped camera with less GPU fill)
    const meadow = this.add.tileSprite(0, 220, 2400, 1800, 'grass_meadow');
    meadow.setTileScale(0.55, 0.55);
    meadow.setDepth(-500);

    this.placeScenicLandmarks();

    this.gridOverlay = this.add.graphics();
    this.gridOverlay.setDepth(-5);

    this.selectionGraphics = this.add.graphics();
    this.selectionGraphics.setDepth(45);

    this.hoverGraphics = this.add.graphics();
    this.hoverGraphics.setDepth(50);

    this.centerCamera();
    this.setupNativeCameraInput();
    this.syncBuildings();

    this.unsubscribeState = this.store.onStateChange(() => {
      this.syncBuildings();
    });

    this.unsubscribeFloating = this.store.onFloating((ev) => {
      this.spawnFloatingText(ev.gx, ev.gy, ev.text, ev.color);
    });

    // Lightweight 500ms timer for countdowns & crop growth stages
    this.time.addEvent({
      delay: 500,
      loop: true,
      callback: () => {
        if (!document.hidden) {
          this.updateTimersAndTextures();
        }
      },
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.cleanupDomListeners) this.cleanupDomListeners();
      if (this.unsubscribeState) this.unsubscribeState();
      if (this.unsubscribeFloating) this.unsubscribeFloating();
    });
  }

  public update(_time: number, delta: number): void {
    // Smooth momentum glide after touch/mouse swipe release
    if (!this.isPanning && !this.isPinching && (this.velWorldX !== 0 || this.velWorldY !== 0)) {
      const dt = Math.min(delta, 50) / 16.6667;
      this.cameras.main.scrollX += this.velWorldX * dt;
      this.cameras.main.scrollY += this.velWorldY * dt;
      this.clampCamera();

      const decay = Math.pow(0.88, dt);
      this.velWorldX *= decay;
      this.velWorldY *= decay;
      if (Math.abs(this.velWorldX) < 0.08 && Math.abs(this.velWorldY) < 0.08) {
        this.velWorldX = 0;
        this.velWorldY = 0;
      }
    }
  }

  private placeScenicLandmarks(): void {
    const addPaintedProp = (
      gx: number,
      gy: number,
      key: string,
      displayW: number,
      anchorY: number,
      shadowW?: number
    ): void => {
      const p = gridToWorld(gx, gy);
      const depth = Math.floor(gx + gy) + 10;

      if (shadowW) {
        const sh = this.add.image(p.x, p.y + TILE_HEIGHT / 2 + 8, 'soft_shadow');
        sh.setDisplaySize(shadowW, shadowW * 0.52);
        sh.setDepth(depth - 1);
      }

      const img = this.add.image(p.x, p.y + TILE_HEIGHT / 2 + 10, key);
      const ratio = img.height / Math.max(1, img.width);
      img.setDisplaySize(displayW, displayW * ratio);
      img.setOrigin(0.5, anchorY);
      img.setDepth(depth);
    };

    addPaintedProp(-0.6, 1.3, 'scenery_farmhouse', 235, 0.82, 225);
    addPaintedProp(-1.8, 4.7, 'scenery_pond', 265, 0.62);

    const borderTrees = [
      [-2.3, -0.3, 128],
      [1.2, -1.7, 120],
      [6.4, -1.5, 126],
      [10.4, 1.2, 130],
      [10.7, 5.1, 124],
      [9.9, 9.1, 128],
      [1.0, 9.8, 122],
      [5.2, 10.4, 126],
      [-2.6, 7.6, 124],
    ];
    for (let i = 0; i < borderTrees.length; i++) {
      const t = borderTrees[i];
      addPaintedProp(t[0], t[1], 'b_tree', t[2], 0.86, t[2] * 0.72);
    }
  }

  private redrawSelection(): void {
    this.selectionGraphics.clear();
    if (!this.selectedPlotTile) return;
    const g = this.selectedPlotTile;
    const p = gridToWorld(g.x, g.y);
    const cx = p.x;
    const cy = p.y + TILE_HEIGHT / 2;

    this.selectionGraphics.lineStyle(3, 0xfff4b0, 0.95);
    this.selectionGraphics.fillStyle(0xffffff, 0.14);
    this.selectionGraphics.beginPath();
    this.selectionGraphics.moveTo(cx, cy - TILE_HEIGHT / 2);
    this.selectionGraphics.lineTo(cx + TILE_WIDTH / 2, cy);
    this.selectionGraphics.lineTo(cx, cy + TILE_HEIGHT / 2);
    this.selectionGraphics.lineTo(cx - TILE_WIDTH / 2, cy);
    this.selectionGraphics.closePath();
    this.selectionGraphics.fillPath();
    this.selectionGraphics.strokePath();
  }

  private redrawPlacementGrid(): void {
    this.gridOverlay.clear();
    if (!this.placementKind) {
      return;
    }
    this.gridOverlay.lineStyle(1.5, 0xffffff, 0.48);
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      for (let gy = 0; gy < GRID_SIZE; gy++) {
        const p = gridToWorld(gx, gy);
        const cx = p.x;
        const cy = p.y + TILE_HEIGHT / 2;
        this.gridOverlay.beginPath();
        this.gridOverlay.moveTo(cx, cy - TILE_HEIGHT / 2);
        this.gridOverlay.lineTo(cx + TILE_WIDTH / 2, cy);
        this.gridOverlay.lineTo(cx, cy + TILE_HEIGHT / 2);
        this.gridOverlay.lineTo(cx - TILE_WIDTH / 2, cy);
        this.gridOverlay.closePath();
        this.gridOverlay.strokePath();
      }
    }
  }

  // Direct DOM Touch + Mouse camera controller:
  // Works reliably on iPad mini 4 (iOS 12.3 Safari) where Pointer Events don't exist
  // and touch-action:none is incomplete without passive:false preventDefault().
  private setupNativeCameraInput(): void {
    const canvas = this.game.canvas;
    const minZoom = 0.52 * this.dpr;
    const maxZoom = 1.9 * this.dpr;

    const getCssToCanvasScale = (): { sx: number; sy: number } => {
      const rect = canvas.getBoundingClientRect();
      return {
        sx: canvas.width / Math.max(1, rect.width),
        sy: canvas.height / Math.max(1, rect.height),
      };
    };

    const beginPan = (clientX: number, clientY: number): void => {
      this.isPanning = true;
      this.isPinching = false;
      this.panMoved = false;
      this.panStartClientX = clientX;
      this.panStartClientY = clientY;
      this.panLastClientX = clientX;
      this.panLastClientY = clientY;
      this.panLastTime = Date.now();
      this.velWorldX = 0;
      this.velWorldY = 0;
    };

    const movePan = (clientX: number, clientY: number): void => {
      const totalDx = clientX - this.panStartClientX;
      const totalDy = clientY - this.panStartClientY;
      if (!this.panMoved && Math.abs(totalDx) + Math.abs(totalDy) > 10) {
        this.panMoved = true;
        this.closePlotSelection();
      }

      if (this.panMoved) {
        const stepDx = clientX - this.panLastClientX;
        const stepDy = clientY - this.panLastClientY;
        const { sx, sy } = getCssToCanvasScale();
        const z = this.cameras.main.zoom;
        const worldDx = (-stepDx * sx) / z;
        const worldDy = (-stepDy * sy) / z;

        this.cameras.main.scrollX += worldDx;
        this.cameras.main.scrollY += worldDy;
        this.clampCamera();

        const now = Date.now();
        const dt = Math.max(8, now - this.panLastTime);
        const norm = 16.6667 / dt;
        // Blend velocity for smooth iOS-like momentum
        this.velWorldX = this.velWorldX * 0.45 + worldDx * norm * 0.55;
        this.velWorldY = this.velWorldY * 0.45 + worldDy * norm * 0.55;
        this.panLastTime = now;
      }

      this.panLastClientX = clientX;
      this.panLastClientY = clientY;
    };

    const beginPinch = (t1: Touch, t2: Touch): void => {
      this.isPinching = true;
      this.isPanning = false;
      this.panMoved = true;
      this.velWorldX = 0;
      this.velWorldY = 0;
      this.closePlotSelection();

      const dx = t2.clientX - t1.clientX;
      const dy = t2.clientY - t1.clientY;
      this.pinchStartDist = Math.max(10, Math.sqrt(dx * dx + dy * dy));
      this.pinchStartZoom = this.cameras.main.zoom;

      const midX = (t1.clientX + t2.clientX) * 0.5;
      const midY = (t1.clientY + t2.clientY) * 0.5;
      const anchor = this.clientToWorld(midX, midY);
      if (anchor) {
        this.pinchWorldAnchorX = anchor.x;
        this.pinchWorldAnchorY = anchor.y;
      }
    };

    const movePinch = (t1: Touch, t2: Touch): void => {
      const dx = t2.clientX - t1.clientX;
      const dy = t2.clientY - t1.clientY;
      const dist = Math.max(10, Math.sqrt(dx * dx + dy * dy));
      const nextZoom = Phaser.Math.Clamp(
        this.pinchStartZoom * (dist / this.pinchStartDist),
        minZoom,
        maxZoom
      );

      const cam = this.cameras.main;
      cam.setZoom(nextZoom);

      // Keep the world point under the two fingers anchored while zooming
      const midX = (t1.clientX + t2.clientX) * 0.5;
      const midY = (t1.clientY + t2.clientY) * 0.5;
      const after = this.clientToWorld(midX, midY);
      if (after) {
        cam.scrollX += this.pinchWorldAnchorX - after.x;
        cam.scrollY += this.pinchWorldAnchorY - after.y;
        this.clampCamera();
      }
    };

    const updatePlacementHover = (clientX: number, clientY: number): void => {
      if (!this.placementKind) return;
      const g = this.getGridAtScreen(clientX, clientY);
      this.hoverTile = g;
      this.redrawHighlight();
    };

    // --- TOUCH EVENTS (iPad mini / iOS 12.3 Safari) ---
    const onTouchStart = (e: TouchEvent): void => {
      if (this.inputLocked) return;
      e.preventDefault();
      if (e.touches.length >= 2) {
        beginPinch(e.touches[0], e.touches[1]);
      } else if (e.touches.length === 1) {
        beginPan(e.touches[0].clientX, e.touches[0].clientY);
        updatePlacementHover(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    const onTouchMove = (e: TouchEvent): void => {
      if (this.inputLocked) return;
      e.preventDefault();
      if (e.touches.length >= 2) {
        if (!this.isPinching) {
          beginPinch(e.touches[0], e.touches[1]);
        } else {
          movePinch(e.touches[0], e.touches[1]);
        }
      } else if (e.touches.length === 1 && this.isPanning) {
        movePan(e.touches[0].clientX, e.touches[0].clientY);
        updatePlacementHover(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    const onTouchEnd = (e: TouchEvent): void => {
      if (this.inputLocked) return;
      e.preventDefault();
      if (e.touches.length >= 2) {
        beginPinch(e.touches[0], e.touches[1]);
        return;
      }
      if (e.touches.length === 1) {
        // Transition smoothly from 2-finger pinch to 1-finger pan without jumping
        beginPan(e.touches[0].clientX, e.touches[0].clientY);
        this.panMoved = true;
        return;
      }

      // All fingers lifted
      if (this.isPanning && !this.panMoved && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        this.velWorldX = 0;
        this.velWorldY = 0;
        this.handleTapAtClient(t.clientX, t.clientY);
      } else if (Date.now() - this.panLastTime > 90) {
        // Finger paused before lifting — don't glide
        this.velWorldX = 0;
        this.velWorldY = 0;
      }
      this.isPanning = false;
      this.isPinching = false;
    };

    // --- MOUSE & WHEEL EVENTS (Desktop) ---
    const onMouseDown = (e: MouseEvent): void => {
      if (this.inputLocked || e.button !== 0) return;
      beginPan(e.clientX, e.clientY);
    };

    const onMouseMove = (e: MouseEvent): void => {
      if (this.inputLocked) return;
      if (this.isPanning) {
        movePan(e.clientX, e.clientY);
      }
      updatePlacementHover(e.clientX, e.clientY);
    };

    const onMouseUp = (e: MouseEvent): void => {
      if (this.inputLocked) return;
      if (this.isPanning) {
        if (!this.panMoved) {
          this.velWorldX = 0;
          this.velWorldY = 0;
          this.handleTapAtClient(e.clientX, e.clientY);
        } else if (Date.now() - this.panLastTime > 90) {
          this.velWorldX = 0;
          this.velWorldY = 0;
        }
      }
      this.isPanning = false;
    };

    const onWheel = (e: WheelEvent): void => {
      if (this.inputLocked) return;
      e.preventDefault();
      const before = this.clientToWorld(e.clientX, e.clientY);
      const nextZoom = Phaser.Math.Clamp(
        this.cameras.main.zoom + (e.deltaY > 0 ? -0.1 : 0.1) * this.dpr,
        minZoom,
        maxZoom
      );
      this.cameras.main.setZoom(nextZoom);
      if (before) {
        const after = this.clientToWorld(e.clientX, e.clientY);
        if (after) {
          this.cameras.main.scrollX += before.x - after.x;
          this.cameras.main.scrollY += before.y - after.y;
          this.clampCamera();
        }
      }
      this.closePlotSelection();
    };

    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    this.cleanupDomListeners = () => {
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }

  private closePlotSelection(): void {
    if (this.selectedPlotTile) {
      this.setSelectedPlot(null);
      this.callbacks.onClosePlotMenu();
    }
  }

  private clampCamera(): void {
    const c = this.cameras.main;
    c.scrollX = Phaser.Math.Clamp(c.scrollX, -980, 560);
    c.scrollY = Phaser.Math.Clamp(c.scrollY, -460, 480);
  }

  private handleTapAtClient(clientX: number, clientY: number): void {
    const g = this.getGridAtScreen(clientX, clientY);
    if (!g) {
      this.closePlotSelection();
      return;
    }

    if (this.placementKind) {
      const res = this.store.placeBuilding(this.placementKind, g.x, g.y);
      if (res.ok) {
        this.placementKind = null;
        this.hoverTile = null;
        this.redrawPlacementGrid();
        this.redrawHighlight();
        this.callbacks.onPlacementDone();
      }
      return;
    }

    const building = this.store.getBuildingAt(g.x, g.y);
    if (!building) {
      this.closePlotSelection();
      return;
    }

    if (building.kind === 'plot') {
      const now = Date.now();
      let mode: PlotMenuMode = 'plant';
      if (building.plot) {
        mode = now >= building.plot.readyAt ? 'harvest' : 'growing';
      }
      this.setSelectedPlot({ x: building.gx, y: building.gy });
      const screen = this.gridToScreen(building.gx, building.gy);
      this.callbacks.onOpenPlotMenu({
        building,
        mode,
        screenX: screen.x,
        screenY: screen.y,
      });
      return;
    }

    this.closePlotSelection();

    const now = Date.now();
    if (
      (building.kind === 'chicken_pen' || building.kind === 'cow_pen') &&
      building.animal &&
      now >= building.animal.readyAt
    ) {
      this.store.collectAnimal(building.id);
      return;
    }

    if (building.kind === 'bakery' && building.queue.length > 0 && now >= building.queue[0].readyAt) {
      this.store.collectBakery(building.id);
      return;
    }

    if (building.kind === 'order_board') {
      this.callbacks.onOpenOrderBoard();
      return;
    }

    if (building.kind === 'barn') {
      this.callbacks.onOpenBarn();
      return;
    }

    if (
      building.kind === 'bakery' ||
      building.kind === 'chicken_pen' ||
      building.kind === 'cow_pen'
    ) {
      this.callbacks.onSelectBuilding(building);
    }
  }

  private redrawHighlight(): void {
    this.hoverGraphics.clear();
    if (!this.placementKind || !this.hoverTile) {
      return;
    }
    const g = this.hoverTile;
    const p = gridToWorld(g.x, g.y);
    const free = this.store.isTileFree(g.x, g.y);
    const cx = p.x;
    const cy = p.y + TILE_HEIGHT / 2;

    this.hoverGraphics.fillStyle(free ? 0x57e344 : 0xf03e3e, 0.38);
    this.hoverGraphics.lineStyle(2.5, free ? 0xffffff : 0xffccd2, 0.95);
    this.hoverGraphics.beginPath();
    this.hoverGraphics.moveTo(cx, cy - TILE_HEIGHT / 2);
    this.hoverGraphics.lineTo(cx + TILE_WIDTH / 2, cy);
    this.hoverGraphics.lineTo(cx, cy + TILE_HEIGHT / 2);
    this.hoverGraphics.lineTo(cx - TILE_WIDTH / 2, cy);
    this.hoverGraphics.closePath();
    this.hoverGraphics.fillPath();
    this.hoverGraphics.strokePath();
  }

  private resolveTextureKey(b: BuildingInstance, now: number): string {
    if (b.kind === 'barn') return 'b_barn';
    if (b.kind === 'bakery') return 'b_bakery';
    if (b.kind === 'order_board') return 'b_order_board';
    if (b.kind === 'chicken_pen') return 'b_chicken_pen';
    if (b.kind === 'cow_pen') return 'b_cow_pen';
    if (b.kind === 'tree') return 'b_tree';

    if (!b.plot) return 'plot_empty';
    const total = Math.max(1, b.plot.readyAt - b.plot.plantedAt);
    const progress = (now - b.plot.plantedAt) / total;
    if (progress < 0.65) {
      return 'plot_sprout';
    }
    if (b.plot.cropId === 'wheat') return 'plot_wheat_ripe';
    if (b.plot.cropId === 'strawberry') return 'plot_strawberry_ripe';
    return 'plot_carrot_ripe';
  }

  private applySpriteSizing(
    sprite: Phaser.GameObjects.Image,
    spec: SpriteSpec
  ): void {
    const texW = sprite.texture.getSourceImage().width || 100;
    const texH = sprite.texture.getSourceImage().height || 100;
    const ratio = texH / Math.max(1, texW);
    sprite.setDisplaySize(spec.displayWidth, spec.displayWidth * ratio);
    sprite.setOrigin(0.5, spec.anchorY);
  }

  private syncBuildings(): void {
    const state = this.store.getState();
    const alive: Record<string, boolean> = {};
    const now = Date.now();

    for (let i = 0; i < state.buildings.length; i++) {
      const b = state.buildings[i];
      alive[b.id] = true;
      const p = gridToWorld(b.gx, b.gy);
      const texKey = this.resolveTextureKey(b, now);
      const spec = getSpriteSpec(b.kind);
      const depth = b.gx + b.gy + 12;

      let vis = this.visuals[b.id];
      if (!vis) {
        let shadow: Phaser.GameObjects.Image | null = null;
        if (spec.shadowW) {
          shadow = this.add.image(
            p.x,
            p.y + TILE_HEIGHT / 2 + (spec.shadowY || 6),
            'soft_shadow'
          );
          shadow.setDisplaySize(spec.shadowW, spec.shadowW * 0.5);
          shadow.setDepth(depth - 1);
        }

        const sprite = this.add.image(p.x, p.y + TILE_HEIGHT / 2 + spec.offsetY, texKey);
        this.applySpriteSizing(sprite, spec);
        sprite.setDepth(depth);

        const label = this.add.text(p.x, p.y - 14, '', {
          fontFamily: '-apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif',
          fontSize: '20px',
          fontStyle: 'bold',
          color: '#ffffff',
          backgroundColor: 'rgba(24, 24, 28, 0.78)',
          padding: { x: 8, y: 3 },
        });
        label.setScale(SPRITE_SCALE);
        label.setOrigin(0.5, 0.5);
        label.setDepth(depth + 200);
        label.setVisible(false);

        const badge = this.add.text(p.x, p.y - 20, '', {
          fontFamily: '-apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif',
          fontSize: '20px',
          fontStyle: 'bold',
          color: '#3f2311',
          backgroundColor: '#ffe14d',
          padding: { x: 8, y: 3 },
        });
        badge.setScale(SPRITE_SCALE);
        badge.setOrigin(0.5, 0.5);
        badge.setDepth(depth + 201);
        badge.setVisible(false);

        vis = {
          sprite,
          shadow,
          label,
          badge,
          currentTexture: texKey,
          lastLabelText: '',
          lastBadgeText: '',
        };
        this.visuals[b.id] = vis;
      } else {
        vis.sprite.setPosition(p.x, p.y + TILE_HEIGHT / 2 + spec.offsetY);
        vis.sprite.setDepth(depth);
        if (vis.shadow) {
          vis.shadow.setPosition(p.x, p.y + TILE_HEIGHT / 2 + (spec.shadowY || 6));
          vis.shadow.setDepth(depth - 1);
        }
        if (vis.currentTexture !== texKey) {
          vis.sprite.setTexture(texKey);
          this.applySpriteSizing(vis.sprite, spec);
          vis.currentTexture = texKey;
        }
      }
    }

    const existingIds = Object.keys(this.visuals);
    for (let i = 0; i < existingIds.length; i++) {
      const id = existingIds[i];
      if (!alive[id]) {
        this.visuals[id].sprite.destroy();
        if (this.visuals[id].shadow) this.visuals[id].shadow!.destroy();
        this.visuals[id].label.destroy();
        this.visuals[id].badge.destroy();
        delete this.visuals[id];
      }
    }

    this.updateTimersAndTextures();
  }

  private setLabelCached(vis: BuildingVisual, text: string, y: number): void {
    if (vis.lastLabelText !== text) {
      vis.label.setText(text);
      vis.lastLabelText = text;
    }
    if (vis.label.y !== y) {
      vis.label.setY(y);
    }
    if (!vis.label.visible) {
      vis.label.setVisible(true);
    }
  }

  private setBadgeCached(vis: BuildingVisual, text: string, y: number): void {
    if (vis.lastBadgeText !== text) {
      vis.badge.setText(text);
      vis.lastBadgeText = text;
    }
    if (vis.badge.y !== y) {
      vis.badge.setY(y);
    }
    if (!vis.badge.visible) {
      vis.badge.setVisible(true);
    }
  }

  private updateTimersAndTextures(): void {
    const state = this.store.getState();
    const now = Date.now();

    for (let i = 0; i < state.buildings.length; i++) {
      const b = state.buildings[i];
      const vis = this.visuals[b.id];
      if (!vis) continue;

      const texKey = this.resolveTextureKey(b, now);
      if (vis.currentTexture !== texKey) {
        vis.sprite.setTexture(texKey);
        this.applySpriteSizing(vis.sprite, getSpriteSpec(b.kind));
        vis.currentTexture = texKey;
      }

      if (b.kind === 'plot') {
        if (vis.badge.visible) vis.badge.setVisible(false);
        if (!b.plot || now >= b.plot.readyAt) {
          if (vis.label.visible) vis.label.setVisible(false);
        } else {
          this.setLabelCached(vis, formatSeconds(b.plot.readyAt - now), vis.sprite.y - 24);
        }
      } else if (b.kind === 'chicken_pen' || b.kind === 'cow_pen') {
        if (!b.animal) {
          if (vis.label.visible) vis.label.setVisible(false);
          this.setBadgeCached(vis, 'Корм', vis.sprite.y - 44);
        } else if (now >= b.animal.readyAt) {
          if (vis.label.visible) vis.label.setVisible(false);
          this.setBadgeCached(
            vis,
            b.kind === 'chicken_pen' ? 'Яйца ✓' : 'Молоко ✓',
            vis.sprite.y - 48
          );
        } else {
          if (vis.badge.visible) vis.badge.setVisible(false);
          this.setLabelCached(vis, formatSeconds(b.animal.readyAt - now), vis.sprite.y - 44);
        }
      } else if (b.kind === 'bakery') {
        if (b.queue.length === 0) {
          if (vis.label.visible) vis.label.setVisible(false);
          if (vis.badge.visible) vis.badge.setVisible(false);
        } else if (now >= b.queue[0].readyAt) {
          if (vis.label.visible) vis.label.setVisible(false);
          this.setBadgeCached(vis, 'Хлеб ✓', vis.sprite.y - 98);
        } else {
          if (vis.badge.visible) vis.badge.setVisible(false);
          this.setLabelCached(
            vis,
            formatSeconds(b.queue[0].readyAt - now) + ' (' + b.queue.length + ')',
            vis.sprite.y - 94
          );
        }
      } else if (b.kind === 'order_board') {
        const readyOrders = this.store.getReadyOrderCount();
        if (vis.label.visible) vis.label.setVisible(false);
        if (readyOrders > 0) {
          this.setBadgeCached(vis, 'Заказы: ' + readyOrders, vis.sprite.y - 56);
        } else if (vis.badge.visible) {
          vis.badge.setVisible(false);
        }
      } else {
        if (vis.label.visible) vis.label.setVisible(false);
        if (vis.badge.visible) vis.badge.setVisible(false);
      }
    }
  }

  private spawnFloatingText(gx: number, gy: number, text: string, color: string): void {
    const p = gridToWorld(gx, gy);
    const t = this.add.text(p.x, p.y - 16, text, {
      fontFamily: '-apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif',
      fontSize: '26px',
      fontStyle: 'bold',
      color,
      stroke: '#2c190a',
      strokeThickness: 6,
    });
    t.setScale(SPRITE_SCALE);
    t.setOrigin(0.5, 0.5);
    t.setDepth(1000);

    this.tweens.add({
      targets: t,
      y: p.y - 66,
      alpha: 0,
      duration: 950,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        t.destroy();
      },
    });
  }
}
