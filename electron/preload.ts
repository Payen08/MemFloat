import { contextBridge, ipcRenderer } from 'electron';

export interface ElectronAPI {
  getWindowState: () => Promise<{
    alwaysOnTop: boolean;
    opacity: number;
    collapsed: boolean;
  }>;
  setAlwaysOnTop: (flag: boolean) => Promise<boolean>;
  setOpacity: (opacity: number) => Promise<number>;
  setVibrancy: (mode: 'none' | 'hud' | 'under-window' | 'popover') => Promise<boolean>;
  setHasShadow: (hasShadow: boolean) => Promise<boolean>;
  setCollapsed: (collapsed: boolean) => Promise<boolean>;
  setLyricMode: (enabled: boolean) => Promise<boolean>;
  setModalMode: (open: boolean) => Promise<void>;
  minimizeWindow: () => Promise<void>;
  hideWindow: () => Promise<void>;
  closeApp: () => Promise<void>;
  setAutoLaunch: (enabled: boolean) => Promise<boolean>;
  registerShortcuts: (config: {
    toggleWindow: string;
    nextItem: string;
    prevItem: string;
    toggleAnswer: string;
  }) => Promise<boolean>;
  loadData: () => Promise<Record<string, unknown> | null>;
  saveData: (data: Record<string, unknown>) => Promise<boolean>;
  importFileDialog: () => Promise<
    Array<{ title: string; content: string; sourceType: 'pdf' | 'docx' | 'txt' | 'md'; filePath: string }> | null
  >;
  parseFilePath: (
    filePath: string
  ) => Promise<{ title: string; content: string; sourceType: 'pdf' | 'docx' | 'txt' | 'md'; filePath: string }>;
  watchFiles: (paths: string[]) => Promise<boolean>;
  onFileChanged: (
    callback: (payload: {
      title: string;
      content: string;
      sourceType: 'pdf' | 'docx' | 'txt' | 'md';
      filePath: string;
    }) => void
  ) => () => void;
  synthesizeTts: (payload: { text: string; voice: string; rate: number }) => Promise<string>;
  exportBackup: (jsonPayload: string) => Promise<{ ok: boolean; filePath?: string }>;
  importBackup: () => Promise<string | null>;
  onShortcut: (callback: (action: string) => void) => () => void;
  onAlwaysOnTopChanged: (callback: (flag: boolean) => void) => () => void;
  vocabGetStatus: () => Promise<unknown>;
  vocabDownloadEcdict: () => Promise<unknown>;
  vocabImportCsv: () => Promise<unknown>;
  vocabQueryBook: (payload: { book: string; limit?: number; offset?: number }) => Promise<unknown>;
  vocabSearch: (payload: { query: string; limit?: number }) => Promise<unknown>;
  vocabLookupWords: (words: string[]) => Promise<unknown>;
  vocabInstallBook: (bookId: string) => Promise<unknown>;
  vocabUninstallBook: (bookId: string) => Promise<unknown>;
  openStudyPlanWindow: (url?: string) => Promise<{ ok: boolean; url: string }>;
  getStudyPlanSyncId: () => Promise<string | null>;
}

const api: ElectronAPI = {
  getWindowState: () => ipcRenderer.invoke('window:getState'),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('window:setAlwaysOnTop', flag),
  setOpacity: (opacity) => ipcRenderer.invoke('window:setOpacity', opacity),
  setVibrancy: (mode) => ipcRenderer.invoke('window:setVibrancy', mode),
  setHasShadow: (hasShadow) => ipcRenderer.invoke('window:setHasShadow', hasShadow),
  setCollapsed: (collapsed) => ipcRenderer.invoke('window:setCollapsed', collapsed),
  setLyricMode: (enabled) => ipcRenderer.invoke('window:setLyricMode', enabled),
  setModalMode: (open) => ipcRenderer.invoke('window:setModalMode', open),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  hideWindow: () => ipcRenderer.invoke('window:hide'),
  closeApp: () => ipcRenderer.invoke('window:close'),
  setAutoLaunch: (enabled) => ipcRenderer.invoke('system:setAutoLaunch', enabled),
  registerShortcuts: (config) => ipcRenderer.invoke('system:registerShortcuts', config),
  loadData: () => ipcRenderer.invoke('data:load'),
  saveData: (data) => ipcRenderer.invoke('data:save', data),
  importFileDialog: () => ipcRenderer.invoke('file:importDialog'),
  parseFilePath: (filePath) => ipcRenderer.invoke('file:parsePath', filePath),
  watchFiles: (paths) => ipcRenderer.invoke('file:watchPaths', paths),
  onFileChanged: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: {
        title: string;
        content: string;
        sourceType: 'pdf' | 'docx' | 'txt' | 'md';
        filePath: string;
      }
    ) => callback(payload);
    ipcRenderer.on('file:changed', listener);
    return () => ipcRenderer.removeListener('file:changed', listener);
  },
  synthesizeTts: (payload) => ipcRenderer.invoke('tts:synthesize', payload),
  exportBackup: (jsonPayload) => ipcRenderer.invoke('backup:export', jsonPayload),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  onShortcut: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, action: string) => callback(action);
    ipcRenderer.on('shortcut:trigger', listener);
    return () => ipcRenderer.removeListener('shortcut:trigger', listener);
  },
  onAlwaysOnTopChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, flag: boolean) => callback(flag);
    ipcRenderer.on('window:alwaysOnTopChanged', listener);
    return () => ipcRenderer.removeListener('window:alwaysOnTopChanged', listener);
  },
  vocabGetStatus: () => ipcRenderer.invoke('vocab:getStatus'),
  vocabDownloadEcdict: () => ipcRenderer.invoke('vocab:downloadEcdict'),
  vocabImportCsv: () => ipcRenderer.invoke('vocab:importCsv'),
  vocabQueryBook: (payload) => ipcRenderer.invoke('vocab:queryBook', payload),
  vocabSearch: (payload) => ipcRenderer.invoke('vocab:search', payload),
  vocabLookupWords: (words) => ipcRenderer.invoke('vocab:lookupWords', words),
  vocabInstallBook: (bookId) => ipcRenderer.invoke('vocab:installBook', bookId),
  vocabUninstallBook: (bookId) => ipcRenderer.invoke('vocab:uninstallBook', bookId),
  openStudyPlanWindow: (url) => ipcRenderer.invoke('studyPlan:open', url),
  getStudyPlanSyncId: () => ipcRenderer.invoke('studyPlan:getSyncId'),
};

contextBridge.exposeInMainWorld('electronAPI', api);
