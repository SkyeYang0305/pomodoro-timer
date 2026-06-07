// ── 计时器核心 ──────────────────────────────────────────────────────────

const MODE_WORK = 'work';
const MODE_SHORT = 'short';
const MODE_LONG = 'long';

const MODE_INFO = {
  [MODE_WORK]: { name: '专注', color: '#ff6b6b', colorDim: 'rgba(255,107,107,0.15)' },
  [MODE_SHORT]: { name: '短休息', color: '#51cf66', colorDim: 'rgba(81,207,102,0.15)' },
  [MODE_LONG]: { name: '长休息', color: '#51cf66', colorDim: 'rgba(81,207,102,0.15)' },
};

class PomodoroTimer {
  constructor() {
    this.mode = MODE_WORK;
    this.status = 'idle'; // idle | running | paused
    this.timeLeft = 25 * 60;
    this.totalTime = 25 * 60;
    this.pomodoroCount = 0;
    this.settings = {};
    this.lastTick = null;
    this.animFrameId = null;
    this.onTick = null;
    this.onComplete = null;
    this.onStatusChange = null;
    this.onModeChange = null;
    this.onSecond = null; // 每秒回调

    this.canvas = document.getElementById('timer-canvas');
    this.ctx = this.canvas.getContext('2d');
    this._drawCanvas();
  }

  // ── 计时器控制 ──────────────────────────────────────────────────────

  start() {
    if (this.timeLeft <= 0) {
      this._resetTimeFromSettings();
    }
    this.status = 'running';
    this.lastTick = performance.now();
    this._startLoop();
    if (this.onStatusChange) this.onStatusChange('running');
  }

  pause() {
    this.status = 'paused';
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    if (this.onStatusChange) this.onStatusChange('paused');
  }

  toggle() {
    if (this.status === 'running') this.pause();
    else this.start();
  }

  reset() {
    this.status = 'idle';
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    this.lastTick = null;
    this._resetTimeFromSettings();
    this._drawCanvas();
    if (this.onStatusChange) this.onStatusChange('idle');
  }

  switchMode(mode) {
    if (this.status === 'running') this.pause();
    this.mode = mode;
    this._resetTimeFromSettings();
    this._drawCanvas();
    if (this.onModeChange) this.onModeChange(mode);
  }

  // ── 内部循环 ────────────────────────────────────────────────────────

  _startLoop() {
    const tick = (now) => {
      if (this.status !== 'running') return;

      if (this.lastTick !== null) {
        const elapsed = (now - this.lastTick) / 1000;
        this.timeLeft = Math.max(0, this.timeLeft - elapsed);
      }
      this.lastTick = now;

      this._drawCanvas();
      if (this.onTick) this.onTick(this.timeLeft);
      if (this.onSecond) this.onSecond(this.timeLeft);

      if (this.timeLeft <= 0) {
        this._onComplete();
        return;
      }

      this.animFrameId = requestAnimationFrame(tick);
    };
    this.animFrameId = requestAnimationFrame(tick);
  }

  _onComplete() {
    this.status = 'idle';
    if (this.onComplete) this.onComplete(this.mode);

    if (this.mode === MODE_WORK) {
      this.pomodoroCount++;
      const interval = this.settings.long_break_interval || 4;
      const nextMode = (this.pomodoroCount % interval === 0) ? MODE_LONG : MODE_SHORT;
      this.switchMode(nextMode);
    } else {
      this.switchMode(MODE_WORK);
    }

    this._drawCanvas();
    if (this.onStatusChange) this.onStatusChange('idle');
  }

  _resetTimeFromSettings() {
    if (this.mode === MODE_WORK) this.timeLeft = this.settings.work_time || 25 * 60;
    else if (this.mode === MODE_SHORT) this.timeLeft = this.settings.short_break || 5 * 60;
    else this.timeLeft = this.settings.long_break || 15 * 60;
    this.totalTime = this.timeLeft;
  }

  // ── Canvas 绘制 ─────────────────────────────────────────────────────

  _drawCanvas() {
    const canvas = this.canvas;
    const ctx = this.ctx;
    const size = 280;
    const cx = size / 2;
    const cy = size / 2;
    const r = 118;
    const lineWidth = 10;

    ctx.clearRect(0, 0, size, size);

    // 背景圆环
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = '#2a3a5c';
    ctx.lineWidth = lineWidth;
    ctx.stroke();

    // 进度弧
    const progress = this.totalTime > 0 ? this.timeLeft / this.totalTime : 1;
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + (Math.PI * 2 * progress);

    // 渐变填充
    const info = MODE_INFO[this.mode] || MODE_INFO[MODE_WORK];
    const grad = ctx.createConicGradient(startAngle, cx, cy);
    grad.addColorStop(0, info.color);
    grad.addColorStop(1, info.color + 'cc');

    ctx.beginPath();
    ctx.arc(cx, cy, r, startAngle, endAngle);
    ctx.strokeStyle = grad;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.lineCap = 'butt';

    // 中心圆点
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fillStyle = info.color;
    ctx.fill();
  }
}
