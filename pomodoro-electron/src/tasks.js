// ── 任务管理 ──────────────────────────────────────────────────────────

class TaskManager {
  constructor() {
    this.tasks = [];
    this.idCounter = 0;
    this.container = document.getElementById('task-list');
    this.input = document.getElementById('task-input');
    this.addBtn = document.getElementById('task-add-btn');
  }

  async init() {
    try {
      this.tasks = await window.electronAPI.loadTasks();
      if (!Array.isArray(this.tasks)) this.tasks = [];
      this.idCounter = this.tasks.reduce((max, t) => Math.max(max, t.id || 0), 0) + 1;
    } catch (e) {
      this.tasks = [];
    }
    this._render();
    this._bindEvents();
  }

  _bindEvents() {
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.add();
    });
    this.addBtn.addEventListener('click', () => this.add());
  }

  add() {
    const text = this.input.value.trim();
    if (!text) return;
    this.tasks.push({ id: this.idCounter++, text, done: false });
    this.input.value = '';
    this._save();
    this._render();
  }

  toggle(id) {
    const task = this.tasks.find(t => t.id === id);
    if (task) {
      task.done = !task.done;
      this._save();
      this._render();
    }
  }

  remove(id) {
    this.tasks = this.tasks.filter(t => t.id !== id);
    this._save();
    this._render();
  }

  _save() {
    try {
      window.electronAPI.saveTasks(this.tasks);
    } catch (e) { /* ignore */ }
  }

  _render() {
    this.container.innerHTML = '';

    if (this.tasks.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'task-empty';
      empty.textContent = '还没有任务，输入后回车添加';
      this.container.appendChild(empty);
      return;
    }

    // 显示最近 8 条
    const recent = this.tasks.slice(-8);
    for (const task of recent) {
      const row = document.createElement('div');
      row.className = 'task-row';

      const check = document.createElement('input');
      check.type = 'checkbox';
      check.className = 'task-check';
      check.checked = task.done;
      check.addEventListener('change', () => this.toggle(task.id));

      const text = document.createElement('span');
      text.className = 'task-text' + (task.done ? ' done' : '');
      text.textContent = task.text;

      const delBtn = document.createElement('button');
      delBtn.className = 'task-del';
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', () => this.remove(task.id));

      row.appendChild(check);
      row.appendChild(text);
      row.appendChild(delBtn);
      this.container.appendChild(row);
    }
  }
}
