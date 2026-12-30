import Phaser from 'phaser';
import './styles.css';
import { FarmScene } from './game/FarmScene';
import { GameStore } from './game/store';
import type { BuildableKind, CropId } from './game/types';
import { HudController } from './ui/hud';

// Cap DPR to 1.5 on touch devices (e.g. iPad mini 4 Retina 2048x1536 -> 44% fewer pixels,
// still razor-sharp at 326 PPI) and 2.0 on desktop.
const IS_TOUCH =
  'ontouchstart' in window ||
  (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
const MAX_DPR = IS_TOUCH ? 1.5 : 2;
const DPR = Math.min(window.devicePixelRatio || 1, MAX_DPR);

// Prevent iOS 12 Safari from intercepting 2-finger pinch gestures as page zoom
const preventGesture = (e: Event): void => {
  e.preventDefault();
};
document.addEventListener('gesturestart', preventGesture, { passive: false });
document.addEventListener('gesturechange', preventGesture, { passive: false });
document.addEventListener('gestureend', preventGesture, { passive: false });

const store = new GameStore();
let sceneRef: FarmScene | null = null;

const hud = new HudController(store, {
  onStartPlacement: (kind: BuildableKind | null) => {
    if (sceneRef) {
      sceneRef.setPlacementMode(kind);
    }
  },
  onCenterCamera: () => {
    if (sceneRef) {
      sceneRef.centerCamera();
    }
  },
  onSetInputLocked: (locked: boolean) => {
    if (sceneRef) {
      sceneRef.setInputLocked(locked);
    }
  },
  onClearPlotSelection: () => {
    if (sceneRef) {
      sceneRef.setSelectedPlot(null);
    }
  },
  getGridAtScreen: (clientX: number, clientY: number) => {
    return sceneRef ? sceneRef.getGridAtScreen(clientX, clientY) : null;
  },
  onPlaySickleSlash: (gx: number, gy: number, cropId: CropId) => {
    if (sceneRef) {
      sceneRef.playSickleSlash(gx, gy, cropId);
    }
  },
  onPlayPlantBurst: (gx: number, gy: number, cropId: CropId) => {
    if (sceneRef) {
      sceneRef.playPlantBurst(gx, gy, cropId);
    }
  },
});

sceneRef = new FarmScene(
  store,
  {
    onSelectBuilding: (building) => {
      hud.selectBuilding(building);
    },
    onOpenPlotMenu: (payload) => {
      hud.openPlotMenu(payload);
    },
    onClosePlotMenu: () => {
      hud.closePlotMenu();
    },
    onOpenOrderBoard: () => {
      hud.openModal('orders');
    },
    onOpenBarn: () => {
      hud.openModal('barn');
    },
    onPlacementDone: () => {
      hud.showPlacementBanner(null);
    },
  },
  DPR
);

const container = document.getElementById('phaser-container') as HTMLElement;

// Phaser.AUTO uses WebGL 1.0 GPU acceleration on iPad mini 4 (PowerVR GX6450)
// and falls back to Canvas automatically if WebGL is unavailable.
const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: container,
  backgroundColor: '#8ec938',
  banner: false,
  disableContextMenu: true,
  roundPixels: true,
  audio: {
    noAudio: true,
  },
  scale: {
    mode: Phaser.Scale.NONE,
    width: Math.floor(window.innerWidth * DPR),
    height: Math.floor(window.innerHeight * DPR),
  },
  fps: {
    target: 60,
    min: 20,
    forceSetTimeOut: false,
  },
  render: {
    antialias: true,
    pixelArt: false,
    transparent: false,
    powerPreference: 'default',
    batchSize: 512,
  },
  scene: [sceneRef],
};

const game = new Phaser.Game(config);

function syncCanvasCssSize(): void {
  const cssW = window.innerWidth;
  const cssH = window.innerHeight;
  game.scale.resize(Math.floor(cssW * DPR), Math.floor(cssH * DPR));
  if (game.canvas) {
    game.canvas.style.width = cssW + 'px';
    game.canvas.style.height = cssH + 'px';
  }
}

syncCanvasCssSize();

let resizeTimer: number | null = null;
const scheduleResize = (): void => {
  if (resizeTimer !== null) {
    window.clearTimeout(resizeTimer);
  }
  resizeTimer = window.setTimeout(() => {
    resizeTimer = null;
    syncCanvasCssSize();
  }, 120);
};

window.addEventListener('resize', scheduleResize);
window.addEventListener('orientationchange', scheduleResize);

// Persist immediately when switching tabs / locking iPad screen
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    store.saveState();
  }
});

window.addEventListener('beforeunload', () => {
  store.saveState();
});
