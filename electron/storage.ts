import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';

export interface WindowState {
  x?: number;
  y?: number;
  width: number;
  height: number;
  alwaysOnTop: boolean;
  opacity: number;
  collapsed: boolean;
  expandedBounds?: { x: number; y: number; width: number; height: number };
}

const DEFAULT_WINDOW_STATE: WindowState = {
  width: 520,
  height: 400,
  alwaysOnTop: true,
  opacity: 0.96,
  collapsed: false,
};

function getDataDir(): string {
  const dir = path.join(app.getPath('userData'), 'memfloat-data');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function getWindowStatePath(): string {
  return path.join(getDataDir(), 'window-state.json');
}

export function getAppDataPath(): string {
  return path.join(getDataDir(), 'app-data.json');
}

export function loadWindowState(): WindowState {
  try {
    const filePath = getWindowStatePath();
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      return { ...DEFAULT_WINDOW_STATE, ...JSON.parse(raw) };
    }
  } catch (err) {
    console.error('[Storage] Failed to load window state:', err);
  }
  return { ...DEFAULT_WINDOW_STATE };
}

export function saveWindowState(state: WindowState): void {
  try {
    const filePath = getWindowStatePath();
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf-8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.error('[Storage] Failed to save window state:', err);
  }
}

export function loadAppData(): Record<string, unknown> | null {
  try {
    const filePath = getAppDataPath();
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(raw) as Record<string, unknown>;
    }
  } catch (err) {
    console.error('[Storage] Failed to load app data:', err);
  }
  return null;
}

export function saveAppData(data: Record<string, unknown>): boolean {
  try {
    const filePath = getAppDataPath();
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, filePath);
    return true;
  } catch (err) {
    console.error('[Storage] Failed to save app data:', err);
    return false;
  }
}
