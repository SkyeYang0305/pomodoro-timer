// ── 统计管理 ──────────────────────────────────────────────────────────

class StatsManager {
  constructor() {
    this.stats = { today: 0, total: 0, history: {} };
    this.onUpdate = null;
  }

  async load() {
    try {
      this.stats = await window.electronAPI.loadStats();
      if (!this.stats.history) this.stats.history = {};
      // 计算今日
      const todayKey = this._todayKey();
      this.stats.today = this.stats.history[todayKey] || 0;
    } catch (e) {
      this.stats = { today: 0, total: 0, history: {} };
    }
    return this.stats;
  }

  recordPomodoro() {
    const todayKey = this._todayKey();
    this.stats.total = (this.stats.total || 0) + 1;
    this.stats.history[todayKey] = (this.stats.history[todayKey] || 0) + 1;
    this.stats.today = this.stats.history[todayKey];

    try {
      window.electronAPI.saveStats(this.stats);
    } catch (e) { /* ignore */ }

    if (this.onUpdate) this.onUpdate(this.stats);
  }

  getDisplay() {
    return {
      today: this.stats.today || 0,
      total: this.stats.total || 0,
    };
  }

  _todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
}
