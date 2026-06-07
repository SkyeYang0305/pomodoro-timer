const { app, BrowserWindow, Tray, Menu, ipcMain, Notification, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const CONFIG_DIR = path.join(app.getPath('home'), '.pomodoro');
const SETTINGS_FILE = path.join(CONFIG_DIR, 'settings.json');
const STATS_FILE = path.join(CONFIG_DIR, 'stats.json');
const TASKS_FILE = path.join(CONFIG_DIR, 'tasks.json');

const DEFAULT_SETTINGS = {
  work_time: 25 * 60,
  short_break: 5 * 60,
  long_break: 15 * 60,
  long_break_interval: 4,
  sound_enabled: true,
  always_on_top: false,
};

let mainWindow = null;
let tray = null;
let isQuitting = false;

// ── 文件 IO ────────────────────────────────────────────────────────────

function ensureConfigDir() {
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }
}

function readJSON(file, defaultVal) {
  try {
    if (fs.existsSync(file)) {
      const data = fs.readFileSync(file, 'utf-8');
      return JSON.parse(data);
    }
  } catch (e) {
    console.error('Read error:', file, e.message);
  }
  return defaultVal;
}

function writeJSON(file, data) {
  try {
    ensureConfigDir();
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch (e) {
    console.error('Write error:', file, e.message);
    return false;
  }
}

// ── 窗口管理 ────────────────────────────────────────────────────────────

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 440,
    height: 620,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    title: '🍅 番茄钟',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    backgroundColor: '#1a1a2e',
    show: false,
  });

  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // 关闭时最小化到托盘
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ── 系统托盘 ────────────────────────────────────────────────────────────

const TRAY_ICONS = {
  idle: path.join(__dirname, 'assets', 'icon-idle.png'),
  work: path.join(__dirname, 'assets', 'icon.png'),
  break: path.join(__dirname, 'assets', 'icon-break.png'),
};

function createTray() {
  tray = new Tray(TRAY_ICONS.idle);
  updateTrayMenu('idle');
}

function updateTrayMenu(status) {
  if (!tray) return;

  const iconPath = TRAY_ICONS[status] || TRAY_ICONS.idle;
  tray.setImage(iconPath);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '显示番茄钟',
      click: () => { if (mainWindow) mainWindow.show(); },
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        isQuitting = true;
        if (tray) tray.destroy();
        app.quit();
      },
    },
  ]);
  tray.setToolTip('🍅 番茄钟');
  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => { if (mainWindow) mainWindow.show(); });
}

// ── IPC 处理 ───────────────────────────────────────────────────────────

function setupIPC() {
  // 设置
  ipcMain.handle('settings:load', () => {
    const s = readJSON(SETTINGS_FILE, {});
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      if (s[k] === undefined) s[k] = v;
    }
    return s;
  });

  ipcMain.handle('settings:save', (_, settings) => {
    return writeJSON(SETTINGS_FILE, settings);
  });

  // 统计
  ipcMain.handle('stats:load', () => {
    return readJSON(STATS_FILE, { today: 0, total: 0, history: {} });
  });

  ipcMain.handle('stats:save', (_, stats) => {
    return writeJSON(STATS_FILE, stats);
  });

  // 任务
  ipcMain.handle('tasks:load', () => {
    return readJSON(TASKS_FILE, []);
  });

  ipcMain.handle('tasks:save', (_, tasks) => {
    return writeJSON(TASKS_FILE, tasks);
  });

  // 置顶
  ipcMain.handle('window:setAlwaysOnTop', (_, val) => {
    if (mainWindow) mainWindow.setAlwaysOnTop(val);
  });

  // 通知
  ipcMain.handle('notification:show', (_, { title, body }) => {
    if (Notification.isSupported()) {
      const n = new Notification({ title, body, icon: path.join(__dirname, 'assets', 'icon.png') });
      n.show();
      n.on('click', () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      });
    }
  });

  // 托盘状态更新
  ipcMain.handle('tray:updateStatus', (_, status) => {
    updateTrayMenu(status);
  });

  // 窗口控制
  ipcMain.handle('window:minimize', () => {
    if (mainWindow) mainWindow.hide();
  });
}

// ── 应用启动 ────────────────────────────────────────────────────────────

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.setAppUserModelId('com.pomodoro.timer');

  app.whenReady().then(() => {
    ensureConfigDir();
    setupIPC();
    createWindow();
    createTray();

    app.on('activate', () => {
      if (mainWindow === null) createWindow();
      else mainWindow.show();
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
