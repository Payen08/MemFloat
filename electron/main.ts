import {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  globalShortcut,
  Tray,
  Menu,
  nativeImage,
  screen,
  shell,
} from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import {
  loadWindowState,
  saveWindowState,
  loadAppData,
  saveAppData,
  WindowState,
} from './storage';
import { parseFile } from './fileParser';
import { synthesizeNeuralSpeech } from './ttsEngine';
import {
  downloadEcdictMini,
  ensureEcdictLoaded,
  importLocalEcdictCsv,
  installVocabBook,
  lookupEcdictWords,
  queryEcdictBook,
  searchEcdict,
  uninstallVocabBook,
} from './vocabEngine';

let mainWindow: BrowserWindow | null = null;
let studyPlanWindow: BrowserWindow | null = null;
const DEFAULT_STUDY_PLAN_URL = 'https://payen08.github.io/study-plan/';
let tray: Tray | null = null;
let windowState: WindowState = {
  width: 520,
  height: 400,
  alwaysOnTop: true,
  opacity: 0.96,
  collapsed: false,
};
let preManagerBounds: { x: number; y: number; width: number; height: number } | null = null;
let preLyricBounds: { x: number; y: number; width: number; height: number } | null = null;
let isLyricMode = false;
let saveBoundsTimer: NodeJS.Timeout | null = null;
const fileWatchers = new Map<string, fs.FSWatcher>();
const fileWatchTimers = new Map<string, NodeJS.Timeout>();

function clearAllFileWatchers() {
  for (const watcher of fileWatchers.values()) {
    try {
      watcher.close();
    } catch {
      // ignore close errors
    }
  }
  fileWatchers.clear();
  for (const timer of fileWatchTimers.values()) {
    clearTimeout(timer);
  }
  fileWatchTimers.clear();
}

function syncFileWatchers(paths: string[]) {
  const validSet = new Set(paths.filter((p) => typeof p === 'string' && p.trim().length > 0));

  // Remove stale watchers
  for (const [fp, watcher] of fileWatchers.entries()) {
    if (!validSet.has(fp)) {
      try {
        watcher.close();
      } catch {
        // ignore
      }
      fileWatchers.delete(fp);
    }
  }

  // Add new watchers
  for (const fp of validSet) {
    if (fileWatchers.has(fp) || !fs.existsSync(fp)) continue;
    try {
      const watcher = fs.watch(fp, { persistent: false }, () => {
        const existingTimer = fileWatchTimers.get(fp);
        if (existingTimer) clearTimeout(existingTimer);
        const timer = setTimeout(async () => {
          fileWatchTimers.delete(fp);
          if (!fs.existsSync(fp) || !mainWindow || mainWindow.isDestroyed()) return;
          try {
            const parsed = await parseFile(fp);
            mainWindow.webContents.send('file:changed', parsed);
          } catch (err) {
            console.warn('[FileWatch] Re-parse failed:', fp, err);
          }
        }, 450);
        fileWatchTimers.set(fp, timer);
      });
      watcher.on('error', () => {
        fileWatchers.delete(fp);
      });
      fileWatchers.set(fp, watcher);
    } catch (err) {
      console.warn('[FileWatch] Cannot watch:', fp, err);
    }
  }
}

interface ShortcutConfig {
  toggleWindow: string;
  nextItem: string;
  prevItem: string;
  toggleAnswer: string;
}

const DEFAULT_SHORTCUTS: ShortcutConfig = {
  toggleWindow: 'CommandOrControl+Shift+M',
  nextItem: 'CommandOrControl+Shift+Right',
  prevItem: 'CommandOrControl+Shift+Left',
  toggleAnswer: 'CommandOrControl+Shift+Space',
};

function createTrayIcon() {
  // Minimal 16x16 PNG data URL (blue rounded dot) so Tray never fails without external assets
  const pngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWUlEQVR42mP4z8BQz0BAwMDAwMDDwMDAwAikGRgY/jMwMDAwA2kGBgZGIB8k8J+BgeE/AwPDfwYGBkYGBgYGRqAGJAZUA1gN6AZkYGCY+B+oA8mA/wwMDAwAAK1mFQf7c3cTAAAAAElFTkSuQmCC';
  const img = nativeImage.createFromDataURL(`data:image/png;base64,${pngBase64}`);
  return img.resize({ width: 16, height: 16 });
}

function scheduleSaveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (saveBoundsTimer) clearTimeout(saveBoundsTimer);
  saveBoundsTimer = setTimeout(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const bounds = mainWindow.getBounds();
    if (!windowState.collapsed && !preManagerBounds) {
      windowState.x = bounds.x;
      windowState.y = bounds.y;
      windowState.width = bounds.width;
      windowState.height = bounds.height;
    } else if (windowState.collapsed) {
      windowState.x = bounds.x;
      windowState.y = bounds.y;
    }
    saveWindowState(windowState);
  }, 250);
}

function applyAlwaysOnTop(win: BrowserWindow, enabled: boolean) {
  if (enabled) {
    if (process.platform === 'darwin') {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      win.setAlwaysOnTop(true, 'screen-saver', 1);
    } else {
      win.setAlwaysOnTop(true, 'screen-saver');
    }
  } else {
    win.setAlwaysOnTop(false);
    if (process.platform === 'darwin') {
      win.setVisibleOnAllWorkspaces(false);
    }
  }
}

function createWindow() {
  windowState = loadWindowState();

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenW, height: screenH } = primaryDisplay.workAreaSize;

  const initWidth = windowState.collapsed ? 300 : Math.max(360, windowState.width || 520);
  const initHeight = windowState.collapsed ? 52 : Math.max(260, windowState.height || 400);
  const initX =
    typeof windowState.x === 'number' && windowState.x >= -100 && windowState.x < screenW - 80
      ? windowState.x
      : screenW - initWidth - 36;
  const initY =
    typeof windowState.y === 'number' && windowState.y >= 0 && windowState.y < screenH - 60
      ? windowState.y
      : 64;

  mainWindow = new BrowserWindow({
    x: initX,
    y: initY,
    width: initWidth,
    height: initHeight,
    minWidth: windowState.collapsed ? 240 : 340,
    minHeight: windowState.collapsed ? 48 : 240,
    frame: false,
    transparent: true,
    resizable: true,
    fullscreenable: false,
    alwaysOnTop: windowState.alwaysOnTop,
    skipTaskbar: false,
    hasShadow: true,
    roundedCorners: true,
    backgroundColor: '#00000000',
    visualEffectState: 'active',
    opacity: 1,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  });

  if (windowState.alwaysOnTop) {
    applyAlwaysOnTop(mainWindow, true);
  }

  const isDev = process.env.NODE_ENV === 'development';
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('move', scheduleSaveWindowState);
  mainWindow.on('resize', scheduleSaveWindowState);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerShortcuts(config: ShortcutConfig) {
  globalShortcut.unregisterAll();

  const safeRegister = (accelerator: string | undefined, handler: () => void) => {
    if (!accelerator || !accelerator.trim()) return;
    try {
      globalShortcut.register(accelerator.trim(), handler);
    } catch (err) {
      console.warn(`[Shortcut] Failed to register ${accelerator}:`, err);
    }
  };

  safeRegister(config.toggleWindow, () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createWindow();
      return;
    }
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  safeRegister(config.nextItem, () => {
    mainWindow?.webContents.send('shortcut:trigger', 'nextItem');
  });

  safeRegister(config.prevItem, () => {
    mainWindow?.webContents.send('shortcut:trigger', 'prevItem');
  });

  safeRegister(config.toggleAnswer, () => {
    mainWindow?.webContents.send('shortcut:trigger', 'toggleAnswer');
  });
}

function setupTray() {
  try {
    tray = new Tray(createTrayIcon());
    tray.setToolTip('MemFloat 桌面记忆工具');
    const contextMenu = Menu.buildFromTemplate([
      {
        label: '显示 / 隐藏悬浮窗',
        click: () => {
          if (!mainWindow) return;
          if (mainWindow.isVisible()) mainWindow.hide();
          else {
            mainWindow.show();
            mainWindow.focus();
          }
        },
      },
      {
        label: '切换窗口置顶',
        type: 'checkbox',
        checked: windowState.alwaysOnTop,
        click: (item) => {
          if (!mainWindow) return;
          windowState.alwaysOnTop = item.checked;
          applyAlwaysOnTop(mainWindow, item.checked);
          saveWindowState(windowState);
          mainWindow.webContents.send('window:alwaysOnTopChanged', item.checked);
        },
      },
      { type: 'separator' },
      {
        label: '退出 MemFloat',
        click: () => app.quit(),
      },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('click', () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        createWindow();
        return;
      }
      if (mainWindow.isVisible()) mainWindow.hide();
      else {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  } catch (err) {
    console.warn('[Tray] Setup skipped:', err);
  }
}

function setupIPC() {
  ipcMain.handle('window:getState', () => windowState);

  ipcMain.handle('window:setAlwaysOnTop', (_event, flag: boolean) => {
    if (!mainWindow) return false;
    windowState.alwaysOnTop = flag;
    applyAlwaysOnTop(mainWindow, flag);
    saveWindowState(windowState);
    return flag;
  });

  ipcMain.handle('window:setOpacity', (_event, opacity: number) => {
    if (!mainWindow) return 1;
    const clamped = Math.min(1, Math.max(0, opacity));
    windowState.opacity = clamped;
    saveWindowState(windowState);
    return clamped;
  });

  ipcMain.handle('window:setVibrancy', (_event, mode: 'none' | 'hud' | 'under-window' | 'popover') => {
    if (!mainWindow || process.platform !== 'darwin') return false;
    try {
      mainWindow.setVibrancy(mode === 'none' ? null : mode);
      return true;
    } catch (err) {
      console.warn('[Vibrancy] Failed:', err);
      return false;
    }
  });

  ipcMain.handle('window:setHasShadow', (_event, hasShadow: boolean) => {
    if (!mainWindow) return false;
    mainWindow.setHasShadow(hasShadow);
    return hasShadow;
  });

  ipcMain.handle('window:setLyricMode', (_event, enabled: boolean) => {
    if (!mainWindow) return false;
    const bounds = mainWindow.getBounds();
    if (enabled && !isLyricMode) {
      preLyricBounds = { ...bounds };
      isLyricMode = true;
      mainWindow.setHasShadow(false);
      mainWindow.setMinimumSize(280, 76);
      applyAlwaysOnTop(mainWindow, true);
      mainWindow.setBounds(
        {
          x: bounds.x,
          y: bounds.y,
          width: Math.max(bounds.width, 620),
          height: 128,
        },
        true
      );
    } else if (!enabled && isLyricMode) {
      isLyricMode = false;
      mainWindow.setHasShadow(true);
      mainWindow.setMinimumSize(340, 240);
      if (preLyricBounds) {
        mainWindow.setBounds(
          {
            x: bounds.x,
            y: bounds.y,
            width: Math.max(360, preLyricBounds.width),
            height: Math.max(260, preLyricBounds.height),
          },
          true
        );
        preLyricBounds = null;
      }
      applyAlwaysOnTop(mainWindow, windowState.alwaysOnTop);
    }
    return isLyricMode;
  });

  ipcMain.handle('window:setCollapsed', (_event, collapsed: boolean) => {
    if (!mainWindow) return false;
    const bounds = mainWindow.getBounds();
    if (collapsed && !windowState.collapsed) {
      windowState.expandedBounds = { ...bounds };
      windowState.collapsed = true;
      mainWindow.setMinimumSize(240, 56);
      mainWindow.setBounds({ x: bounds.x, y: bounds.y, width: 340, height: 64 }, true);
    } else if (!collapsed && windowState.collapsed) {
      windowState.collapsed = false;
      mainWindow.setMinimumSize(340, 240);
      const restore = windowState.expandedBounds || {
        x: bounds.x,
        y: bounds.y,
        width: 520,
        height: 400,
      };
      mainWindow.setBounds(
        {
          x: bounds.x,
          y: bounds.y,
          width: Math.max(360, restore.width),
          height: Math.max(260, restore.height),
        },
        true
      );
    }
    saveWindowState(windowState);
    return windowState.collapsed;
  });

  ipcMain.handle('window:setModalMode', (_event, open: boolean) => {
    if (!mainWindow) return;
    if (open) {
      if (!preManagerBounds) {
        const current = mainWindow.getBounds();
        preManagerBounds = windowState.collapsed && windowState.expandedBounds
          ? { ...windowState.expandedBounds }
          : { ...current };
      }
      const bounds = mainWindow.getBounds();
      const targetW = Math.max(bounds.width, 860);
      const targetH = Math.max(bounds.height, 600);
      mainWindow.setMinimumSize(640, 460);
      mainWindow.setBounds({
        x: Math.max(20, bounds.x - Math.round((targetW - bounds.width) / 2)),
        y: Math.max(20, bounds.y - Math.round((targetH - bounds.height) / 3)),
        width: targetW,
        height: targetH,
      }, true);
    } else if (preManagerBounds) {
      mainWindow.setMinimumSize(windowState.collapsed ? 240 : 340, windowState.collapsed ? 48 : 240);
      if (windowState.collapsed) {
        mainWindow.setBounds({
          x: preManagerBounds.x,
          y: preManagerBounds.y,
          width: 320,
          height: 52,
        }, true);
      } else {
        mainWindow.setBounds(preManagerBounds, true);
      }
      preManagerBounds = null;
    }
  });

  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.handle('window:hide', () => {
    mainWindow?.hide();
  });

  ipcMain.handle('window:close', () => {
    app.quit();
  });

  ipcMain.handle('system:setAutoLaunch', (_event, enabled: boolean) => {
    try {
      app.setLoginItemSettings({ openAtLogin: enabled });
      return true;
    } catch (err) {
      console.error('[AutoLaunch] Failed:', err);
      return false;
    }
  });

  ipcMain.handle('system:registerShortcuts', (_event, config: ShortcutConfig) => {
    registerShortcuts({ ...DEFAULT_SHORTCUTS, ...config });
    return true;
  });

  ipcMain.handle('data:load', () => {
    return loadAppData();
  });

  ipcMain.handle('data:save', (_event, data: Record<string, unknown>) => {
    return saveAppData(data);
  });

  ipcMain.handle('file:importDialog', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '导入背诵资料',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '支持的文档', extensions: ['pdf', 'docx', 'txt', 'md', 'markdown'] },
        { name: '全部文件', extensions: ['*'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;

    const parsed = [];
    for (const fp of result.filePaths) {
      parsed.push(await parseFile(fp));
    }
    return parsed;
  });

  ipcMain.handle('file:parsePath', async (_event, filePath: string) => {
    return parseFile(filePath);
  });

  ipcMain.handle('file:watchPaths', (_event, paths: string[]) => {
    syncFileWatchers(Array.isArray(paths) ? paths : []);
    return true;
  });

  ipcMain.handle(
    'tts:synthesize',
    async (_event, payload: { text: string; voice: string; rate: number }) => {
      return synthesizeNeuralSpeech(payload.text, payload.voice, payload.rate);
    }
  );

  ipcMain.handle('backup:export', async (_event, jsonPayload: string) => {
    if (!mainWindow) return { ok: false };
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出 MemFloat 学习数据备份',
      defaultPath: `memfloat-backup-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON 备份文件', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false };
    fs.writeFileSync(result.filePath, jsonPayload, 'utf-8');
    return { ok: true, filePath: result.filePath };
  });

  ipcMain.handle('backup:import', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '恢复 MemFloat 学习数据备份',
      properties: ['openFile'],
      filters: [{ name: 'JSON 备份文件', extensions: ['json'] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const raw = fs.readFileSync(result.filePaths[0], 'utf-8');
    return raw;
  });

  // ECDICT Vocabulary IPC
  ipcMain.handle('vocab:getStatus', async () => {
    return ensureEcdictLoaded();
  });

  ipcMain.handle('vocab:downloadEcdict', async () => {
    return downloadEcdictMini();
  });

  ipcMain.handle('vocab:importCsv', async () => {
    if (!mainWindow) return { ok: false, message: '窗口未就绪' };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择 ECDICT 词典 CSV 文件（ecdict.csv / stardict.csv / ecdict.mini.csv）',
      properties: ['openFile'],
      filters: [
        { name: 'ECDICT CSV 词典', extensions: ['csv'] },
        { name: '全部文件', extensions: ['*'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, message: '已取消导入' };
    }
    return importLocalEcdictCsv(result.filePaths[0]);
  });

  ipcMain.handle(
    'vocab:queryBook',
    async (_event, payload: { book: string; limit?: number; offset?: number }) => {
      return queryEcdictBook(payload.book, payload.limit, payload.offset);
    }
  );

  ipcMain.handle(
    'vocab:search',
    async (_event, payload: { query: string; limit?: number }) => {
      return searchEcdict(payload.query, payload.limit);
    }
  );

  ipcMain.handle('vocab:lookupWords', async (_event, words: string[]) => {
    return lookupEcdictWords(Array.isArray(words) ? words : []);
  });

  ipcMain.handle('vocab:installBook', async (_event, bookId: string) => {
    return installVocabBook(bookId);
  });

  ipcMain.handle('vocab:uninstallBook', async (_event, bookId: string) => {
    return uninstallVocabBook(bookId);
  });

  // Embedded full StudyPlan Pro window (zero-rewrite integration with persistent session)
  ipcMain.handle('studyPlan:open', async (_event, customUrl?: string) => {
    const targetUrl =
      typeof customUrl === 'string' && /^https?:\/\//i.test(customUrl.trim())
        ? customUrl.trim()
        : DEFAULT_STUDY_PLAN_URL;

    if (studyPlanWindow && !studyPlanWindow.isDestroyed()) {
      if (studyPlanWindow.isMinimized()) studyPlanWindow.restore();
      const currentUrl = studyPlanWindow.webContents.getURL();
      if (customUrl && currentUrl && !currentUrl.startsWith(targetUrl)) {
        studyPlanWindow.loadURL(targetUrl);
      }
      studyPlanWindow.show();
      studyPlanWindow.focus();
      return { ok: true, url: targetUrl };
    }

    const primaryDisplay = screen.getPrimaryDisplay();
    const { width: screenW, height: screenH } = primaryDisplay.workAreaSize;
    const winW = Math.min(1260, Math.max(960, screenW - 120));
    const winH = Math.min(840, Math.max(660, screenH - 80));

    studyPlanWindow = new BrowserWindow({
      width: winW,
      height: winH,
      minWidth: 760,
      minHeight: 540,
      title: '冲刺计划 Pro · Study Plan',
      titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
      autoHideMenuBar: true,
      backgroundColor: '#f8fafc',
      webPreferences: {
        partition: 'persist:study-plan',
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    studyPlanWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) {
        shell.openExternal(url);
      }
      return { action: 'deny' };
    });

    studyPlanWindow.loadURL(targetUrl);
    studyPlanWindow.on('closed', () => {
      studyPlanWindow = null;
    });

    return { ok: true, url: targetUrl };
  });

  ipcMain.handle('studyPlan:getSyncId', async () => {
    if (!studyPlanWindow || studyPlanWindow.isDestroyed()) return null;
    try {
      const id = await studyPlanWindow.webContents.executeJavaScript(
        'window.localStorage.getItem("study_sync_id")',
        true
      );
      return typeof id === 'string' && id.trim() ? id.trim() : null;
    } catch {
      return null;
    }
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

const showOrCreateMainWindow = () => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
  } else {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
  if (process.platform === 'darwin') {
    app.focus({ steal: true });
  }
};

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showOrCreateMainWindow();
  });

  app.whenReady().then(() => {
    setupIPC();
    createWindow();
    setupTray();
    registerShortcuts(DEFAULT_SHORTCUTS);

    app.on('activate', () => {
      showOrCreateMainWindow();
    });
  });
}

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  clearAllFileWatchers();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
