import { GRID_SIZE, TILE_HEIGHT, TILE_WIDTH } from './config';

export interface Point2D {
  x: number;
  y: number;
}

export function gridToWorld(gx: number, gy: number): Point2D {
  return {
    x: (gx - gy) * (TILE_WIDTH / 2),
    y: (gx + gy) * (TILE_HEIGHT / 2),
  };
}

export function worldToGrid(wx: number, wy: number): Point2D {
  const halfW = TILE_WIDTH / 2;
  const halfH = TILE_HEIGHT / 2;
  const gx = (wx / halfW + wy / halfH) / 2;
  const gy = (wy / halfH - wx / halfW) / 2;
  return {
    x: Math.floor(gx),
    y: Math.floor(gy),
  };
}

export function isInGrid(gx: number, gy: number): boolean {
  return gx >= 0 && gy >= 0 && gx < GRID_SIZE && gy < GRID_SIZE;
}
