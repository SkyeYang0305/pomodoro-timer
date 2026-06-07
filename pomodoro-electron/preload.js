const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // 设置
  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),

  // 统计
  loadStats: () => ipcRenderer.invoke('stats:load'),
  saveStats: (stats) => ipcRenderer.invoke('stats:save', stats),

  // 任务
  loadTasks: () => ipcRenderer.invoke('tasks:load'),
  saveTasks: (tasks) => ipcRenderer.invoke('tasks:save', tasks),

  // 窗口
  setAlwaysOnTop: (val) => ipcRenderer.invoke('window:setAlwaysOnTop', val),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),

  // 通知
  showNotification: (opts) => ipcRenderer.invoke('notification:show', opts),

  // 托盘
  updateTrayStatus: (status) => ipcRenderer.invoke('tray:updateStatus', status),
});
