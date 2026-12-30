import Phaser from 'phaser';
import './styles.css';
import { FarmScene } from './game/FarmScene';
import { GameStore } from './game/store';
import type { BuildableKind, CropId } from './game/types';
import { HudController } from './ui/hud';

// Render at native Retina resolution capped at 2x for crisp sprites on iPad mini 4 (iOS 12)
const DPR = Math.min(window.devicePixelRatio || 1, 2);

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

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.CANVAS,
  parent: container,
  backgroundColor: '#8ec938',
  roundPixels: true,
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
window.addEventListener('resize', () => {
  syncCanvasCssSize();
});

// Persist immediately when switching tabs / locking iPad screen
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    store.saveState();
  }
});

window.addEventListener('beforeunload', () => {
  store.saveState();
});
