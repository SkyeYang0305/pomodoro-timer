// ── 主应用：协调所有模块 ──────────────────────────────────────────────────

const MODE_INFO_MAP = {
  work: { name: '专注', color: '#ff6b6b' },
  short: { name: '短休息', color: '#51cf66' },
  long: { name: '长休息', color: '#51cf66' },
};

class PomodoroApp {
  constructor() {
    this.timer = new PomodoroTimer();
    this.tasks = new TaskManager();
    this.settings = new SettingsManager();
    this.stats = new StatsManager();

    // DOM 引用
    this.modeLabel = document.getElementById('mode-label');
    this.statsLabel = document.getElementById('stats-label');
    this.timeDisplay = document.getElementById('time-display');
    this.subLabel = document.getElementById('sub-label');
    this.countLabel = document.getElementById('count-label');
    this.mainBtn = document.getElementById('main-btn');
    this.resetBtn = document.getElementById('reset-btn');
    this.modeBtns = document.querySelectorAll('.mode-btn');
    this.topmostCheck = document.getElementById('topmost-check');
    this.titleEl = document.querySelector('title');

    this._bindTimerEvents();
    this._bindUIEvents();
    this._bindKeyboard();
  }

  async init() {
    // 加载数据
    const settings = await this.settings.load();
    this.timer.settings = settings;

    // 设置置顶
    if (settings.always_on_top) {
      this.topmostCheck.checked = true;
      try { await window.electronAPI.setAlwaysOnTop(true); } catch (e) {}
    }

    await this.stats.load();
    await this.tasks.init();

    // 设置变更回调
    this.settings.onChange = (newSettings) => {
      this.timer.settings = newSettings;
      if (this.timer.status === 'idle') {
        this.timer._resetTimeFromSettings();
        this._updateDisplay();
      }
    };

    // 统计更新回调
    this.stats.onUpdate = (s) => {
      this._updateStatsDisplay();
    };

    // 初始界面更新
    this.timer._resetTimeFromSettings();
    this._updateDisplay();
    this._updateStatsDisplay();
    this._updateModeUI();
    this._updateSubLabel();
  }

  // ── 计时器事件绑定 ──────────────────────────────────────────────────

  _bindTimerEvents() {
    this.timer.onTick = (timeLeft) => {
      this._updateDisplay();
    };

    this.timer.onSecond = (timeLeft) => {
      const mins = Math.floor(timeLeft / 60);
      const secs = Math.floor(timeLeft % 60);
      document.title = `🍅 ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} - 番茄钟`;
      try { window.electronAPI.updateTrayStatus('work'); } catch (e) {}
    };

    this.timer.onComplete = (mode) => {
      // 播放提示音
      if (this.settings.get('sound_enabled') !== false) {
        this._playNotificationSound();
      }

      // 系统通知
      const isWork = mode === 'work';
      try {
        window.electronAPI.showNotification({
          title: isWork ? '🍅 番茄完成！' : '☕ 休息结束！',
          body: isWork
            ? `太棒了！已完成 ${this.timer.pomodoroCount} 个番茄`
            : '休息结束，继续专注吧！',
        });
      } catch (e) {}

      // 统计
      if (isWork) {
        this.stats.recordPomodoro();
      }

      // 状态文字
      if (isWork) {
        this.subLabel.textContent = `✅ 完成！第 ${this.timer.pomodoroCount} 个番茄`;
        this.subLabel.style.color = '#6bcb77';
      } else {
        this.subLabel.textContent = '休息结束，继续专注！';
        this.subLabel.style.color = '#51cf66';
      }

      this.mainBtn.textContent = '开始';
      try { window.electronAPI.updateTrayStatus('idle'); } catch (e) {}
    };

    this.timer.onStatusChange = (status) => {
      if (status === 'running') {
        this.mainBtn.textContent = '暂停';
        const info = MODE_INFO_MAP[this.timer.mode];
        this.subLabel.textContent = info.name + '中...';
        this.subLabel.style.color = info.color;
        try {
          window.electronAPI.updateTrayStatus(this.timer.mode === 'work' ? 'work' : 'break');
        } catch (e) {}
      } else if (status === 'paused') {
        this.mainBtn.textContent = '继续';
        this.subLabel.textContent = '已暂停';
        this.subLabel.style.color = '#ffd43b';
        try { window.electronAPI.updateTrayStatus('idle'); } catch (e) {}
      } else if (status === 'idle') {
        this.mainBtn.textContent = '开始';
        this._updateSubLabel();
        try { window.electronAPI.updateTrayStatus('idle'); } catch (e) {}
      }
    };

    this.timer.onModeChange = (mode) => {
      this._updateModeUI();
      this._updateDisplay();
      document.title = '🍅 番茄钟';
      this.mainBtn.textContent = '开始';
      this._updateSubLabel();

      // 番茄计数
      if (mode === 'work') {
        const tomatoes = '🍅'.repeat(Math.min(this.timer.pomodoroCount, 10));
        this.countLabel.textContent = tomatoes;
      } else {
        this.countLabel.textContent = '';
      }
    };
  }

  // ── UI 事件绑定 ────────────────────────────────────────────────────

  _bindUIEvents() {
    // 主按钮
    this.mainBtn.addEventListener('click', () => this.timer.toggle());

    // 重置按钮
    this.resetBtn.addEventListener('click', () => {
      this.timer.reset();
      this._updateDisplay();
      this.subLabel.textContent = '按 空格键 开始';
      this.subLabel.style.color = '';
    });

    // 模式切换
    this.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.modeBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const mode = btn.dataset.mode;
        this.timer.switchMode(mode);
      });
    });

    // 置顶
    this.topmostCheck.addEventListener('change', async () => {
      const val = this.topmostCheck.checked;
      this.settings.settings.always_on_top = val;
      try {
        await window.electronAPI.setAlwaysOnTop(val);
        await window.electronAPI.saveSettings(this.settings.settings);
      } catch (e) {}
      // 更新保存的 settings
    });

    // 窗口关闭通过 preload
    document.querySelector('title');
  }

  // ── 键盘快捷键 ──────────────────────────────────────────────────────

  _bindKeyboard() {
    document.addEventListener('keydown', (e) => {
      // 如果设置面板开着，不处理全局快捷键
      if (!document.getElementById('settings-overlay').classList.contains('hidden')) return;
      // 如果输入框有焦点，不处理
      if (document.activeElement === document.getElementById('task-input')) return;

      switch (e.key) {
        case ' ':
          e.preventDefault();
          this.timer.toggle();
          break;
        case 'r':
        case 'R':
          this.timer.reset();
          this._updateDisplay();
          this.subLabel.textContent = '按 空格键 开始';
          this.subLabel.style.color = '';
          break;
        case 'Escape':
          try { window.electronAPI.minimizeWindow(); } catch (e) {}
          break;
      }
    });
  }

  // ── UI 更新 ────────────────────────────────────────────────────────

  _updateDisplay() {
    const mins = Math.floor(this.timer.timeLeft / 60);
    const secs = Math.floor(this.timer.timeLeft % 60);
    this.timeDisplay.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  _updateStatsDisplay() {
    const d = this.stats.getDisplay();
    this.statsLabel.textContent = `今日: ${d.today}  |  累计: ${d.total}`;
  }

  _updateModeUI() {
    const mode = this.timer.mode;
    const info = MODE_INFO_MAP[mode] || MODE_INFO_MAP.work;

    this.modeLabel.textContent = info.name;
    this.modeLabel.style.color = info.color;

    // 模式按钮高亮
    this.modeBtns.forEach((btn) => {
      const isActive = btn.dataset.mode === mode;
      btn.classList.toggle('active', isActive);
      if (isActive) {
        btn.style.borderColor = info.color;
        btn.style.color = info.color;
      } else {
        btn.style.borderColor = '';
        btn.style.color = '';
      }
    });

    // 主按钮颜色随模式变化
    this.mainBtn.style.background = info.color;
  }

  _updateSubLabel() {
    const info = MODE_INFO_MAP[this.timer.mode];
    this.subLabel.textContent = `${info.name} — 按 空格键 开始`;
    this.subLabel.style.color = '';
  }

  // ── 提示音 ──────────────────────────────────────────────────────────

  _playNotificationSound() {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const playTone = (freq, duration, startTime) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.3, startTime);
        gain.gain.exponentialRampToValueAtTime(0.01, startTime + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(startTime);
        osc.stop(startTime + duration);
      };
      const now = audioCtx.currentTime;
      playTone(800, 0.15, now);
      playTone(1000, 0.15, now + 0.2);
      playTone(1200, 0.25, now + 0.4);
    } catch (e) { /* audio not supported */ }
  }
}

// ── 启动 ────────────────────────────────────────────────────────────────

const app = new PomodoroApp();
app.init();
