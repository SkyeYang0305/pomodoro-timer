// ── 设置管理 ──────────────────────────────────────────────────────────

class SettingsManager {
  constructor() {
    this.settings = {};
    this.onChange = null;
    this._overlay = document.getElementById('settings-overlay');
    this._panel = document.getElementById('settings-panel');
    this._initElements();
  }

  _initElements() {
    this._workInput = document.getElementById('s-work');
    this._shortInput = document.getElementById('s-short');
    this._longInput = document.getElementById('s-long');
    this._intervalInput = document.getElementById('s-interval');
    this._soundCheck = document.getElementById('s-sound');

    document.getElementById('settings-btn').addEventListener('click', () => this.show());
    document.getElementById('settings-save').addEventListener('click', () => this.save());
    document.getElementById('settings-cancel').addEventListener('click', () => this.hide());
    this._overlay.addEventListener('click', (e) => {
      if (e.target === this._overlay) this.hide();
    });

    // 键盘关闭
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this._overlay.classList.contains('hidden')) {
        this.hide();
      }
    });
  }

  async load() {
    try {
      this.settings = await window.electronAPI.loadSettings();
    } catch (e) {
      this.settings = {
        work_time: 25 * 60,
        short_break: 5 * 60,
        long_break: 15 * 60,
        long_break_interval: 4,
        sound_enabled: true,
        always_on_top: false,
      };
    }
    return this.settings;
  }

  show() {
    this._workInput.value = Math.round((this.settings.work_time || 1500) / 60);
    this._shortInput.value = Math.round((this.settings.short_break || 300) / 60);
    this._longInput.value = Math.round((this.settings.long_break || 900) / 60);
    this._intervalInput.value = this.settings.long_break_interval || 4;
    this._soundCheck.checked = this.settings.sound_enabled !== false;
    this._overlay.classList.remove('hidden');
  }

  hide() {
    this._overlay.classList.add('hidden');
  }

  async save() {
    this.settings.work_time = Math.max(60, parseInt(this._workInput.value) || 25) * 60;
    this.settings.short_break = Math.max(60, parseInt(this._shortInput.value) || 5) * 60;
    this.settings.long_break = Math.max(60, parseInt(this._longInput.value) || 15) * 60;
    this.settings.long_break_interval = Math.max(1, parseInt(this._intervalInput.value) || 4);
    this.settings.sound_enabled = this._soundCheck.checked;

    try {
      await window.electronAPI.saveSettings(this.settings);
    } catch (e) { /* ignore */ }

    this.hide();
    if (this.onChange) this.onChange(this.settings);
  }

  get(key) {
    return this.settings[key];
  }
}
