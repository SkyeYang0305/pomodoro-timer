"""
番茄钟桌面应用 —— Pomodoro Timer
纯 Python tkinter 实现，零外部依赖
"""

import tkinter as tk
from tkinter import ttk, font as tkfont
import time
import math
import threading
import json
import os
from datetime import datetime

try:
    import winsound
    HAS_WINSOUND = True
except ImportError:
    HAS_WINSOUND = False

# ── 配置 ──────────────────────────────────────────────────────────────
CONFIG_DIR = os.path.join(os.path.expanduser("~"), ".pomodoro")
CONFIG_FILE = os.path.join(CONFIG_DIR, "settings.json")
STATS_FILE = os.path.join(CONFIG_DIR, "stats.json")

DEFAULT_SETTINGS = {
    "work_time": 25 * 60,
    "short_break": 5 * 60,
    "long_break": 15 * 60,
    "long_break_interval": 4,
    "sound_enabled": True,
    "always_on_top": False,
}

# ── 调色板 ────────────────────────────────────────────────────────────
COLORS = {
    "bg": "#2B2B2B",
    "fg": "#FFFFFF",
    "accent": "#FF6347",
    "accent2": "#4ECDC4",
    "accent3": "#FFD93D",
    "work": "#FF6347",
    "break": "#4ECDC4",
    "card": "#363636",
    "card2": "#3D3D3D",
    "text_secondary": "#AAAAAA",
    "button_bg": "#4A4A4A",
    "button_hover": "#5A5A5A",
    "success": "#6BCB77",
}

MODE_WORK = "work"
MODE_SHORT = "short"
MODE_LONG = "long"

MODE_NAMES = {
    MODE_WORK: "专注",
    MODE_SHORT: "短休息",
    MODE_LONG: "长休息",
}

MODE_COLORS = {
    MODE_WORK: COLORS["work"],
    MODE_SHORT: COLORS["break"],
    MODE_LONG: COLORS["break"],
}

STATUS_IDLE = "idle"
STATUS_RUNNING = "running"
STATUS_PAUSED = "paused"


def load_settings():
    try:
        with open(CONFIG_FILE, "r") as f:
            s = json.load(f)
        for k, v in DEFAULT_SETTINGS.items():
            s.setdefault(k, v)
        return s
    except Exception:
        return dict(DEFAULT_SETTINGS)


def save_settings(s):
    os.makedirs(CONFIG_DIR, exist_ok=True)
    with open(CONFIG_FILE, "w") as f:
        json.dump(s, f, indent=2)


def load_stats():
    try:
        with open(STATS_FILE, "r") as f:
            return json.load(f)
    except Exception:
        return {"today": 0, "total": 0, "history": {}}


def save_stats(stats):
    os.makedirs(CONFIG_DIR, exist_ok=True)
    with open(STATS_FILE, "w") as f:
        json.dump(stats, f, indent=2)


# ══════════════════════════════════════════════════════════════════════
#  主应用
# ══════════════════════════════════════════════════════════════════════

class PomodoroApp:
    def __init__(self):
        self.root = tk.Tk()
        self.root.title("番茄钟")
        self.root.geometry("420x560")
        self.root.configure(bg=COLORS["bg"])
        self.root.resizable(False, False)

        # 加载配置
        self.settings = load_settings()
        self.stats = load_stats()

        # 计时器状态
        self.mode = MODE_WORK
        self.status = STATUS_IDLE
        self.time_left = self.settings["work_time"]
        self.total_time = self.settings["work_time"]
        self.pomodoro_count = 0
        self.current_session = 0
        self._timer_id = None
        self._last_tick = None

        # 任务列表
        self.tasks = []
        self._load_tasks()

        # 设置窗口图标和置顶
        self.root.attributes("-topmost", self.settings.get("always_on_top", False))

        # ── 构建 UI ──
        self._build_ui()

        # 绑定快捷键
        self.root.bind("<space>", lambda e: self.toggle())
        self.root.bind("<r>", lambda e: self.reset())
        self.root.bind("<Escape>", lambda e: self.minimize_window())
        self.root.bind("<s>", lambda e: self._show_settings())

        # 窗口关闭事件
        self.root.protocol("WM_DELETE_WINDOW", self.minimize_window)

        # 更新统计显示
        self._update_stats_display()

        # 初始显示
        self._update_display()

    # ── UI 构建 ──────────────────────────────────────────────────────

    def _build_ui(self):
        # 主容器
        self.main_frame = tk.Frame(self.root, bg=COLORS["bg"])
        self.main_frame.pack(fill=tk.BOTH, expand=True, padx=20, pady=20)

        # ─ 顶部：模式指示 + 统计 ─
        self.top_frame = tk.Frame(self.main_frame, bg=COLORS["bg"])
        self.top_frame.pack(fill=tk.X, pady=(0, 10))

        self.mode_label = tk.Label(
            self.top_frame,
            text="专注",
            font=("Microsoft YaHei UI", 14, "bold"),
            fg=MODE_COLORS[self.mode],
            bg=COLORS["bg"],
        )
        self.mode_label.pack(side=tk.LEFT)

        self.stats_label = tk.Label(
            self.top_frame,
            text="今日: 0",
            font=("Microsoft YaHei UI", 11),
            fg=COLORS["text_secondary"],
            bg=COLORS["bg"],
        )
        self.stats_label.pack(side=tk.RIGHT)

        # ─ 圆形计时器 Canvas ─
        self.canvas_size = 280
        self.canvas = tk.Canvas(
            self.main_frame,
            width=self.canvas_size,
            height=self.canvas_size,
            bg=COLORS["bg"],
            highlightthickness=0,
        )
        self.canvas.pack(pady=(5, 5))

        cx = cy = self.canvas_size // 2
        r = 120
        self._arc_r = r

        # 背景圆环
        self.bg_arc = self.canvas.create_oval(
            cx - r, cy - r, cx + r, cy + r,
            outline=COLORS["card"],
            width=10,
        )

        # 进度圆环（初始满）
        self.progress_arc = self.canvas.create_arc(
            cx - r, cy - r, cx + r, cy + r,
            start=90, extent=360,
            outline=COLORS["accent"],
            width=10,
            style=tk.ARC,
        )

        # 中间时间文字
        self.time_display = tk.Label(
            self.main_frame,
            text="25:00",
            font=("Microsoft YaHei UI", 56, "bold"),
            fg=COLORS["fg"],
            bg=COLORS["bg"],
        )
        self.time_display.pack()

        # 副标题（当前状态）
        self.sub_label = tk.Label(
            self.main_frame,
            text="按 空格键 开始",
            font=("Microsoft YaHei UI", 12),
            fg=COLORS["text_secondary"],
            bg=COLORS["bg"],
        )
        self.sub_label.pack(pady=(0, 5))

        # 番茄计数
        self.count_label = tk.Label(
            self.main_frame,
            text="",
            font=("Microsoft YaHei UI", 16),
            fg=COLORS["accent3"],
            bg=COLORS["bg"],
        )
        self.count_label.pack(pady=(0, 5))

        # ─ 按钮组 ─
        self.btn_frame = tk.Frame(self.main_frame, bg=COLORS["bg"])
        self.btn_frame.pack(pady=(5, 10))

        self.start_btn = self._make_button(
            self.btn_frame, "开始", self.toggle, COLORS["accent"], width=10
        )
        self.start_btn.pack(side=tk.LEFT, padx=5)

        self.reset_btn = self._make_button(
            self.btn_frame, "重置", self.reset, COLORS["button_bg"], width=10
        )
        self.reset_btn.pack(side=tk.LEFT, padx=5)

        # 模式切换
        self.mode_btn_frame = tk.Frame(self.main_frame, bg=COLORS["bg"])
        self.mode_btn_frame.pack(pady=(0, 10))

        for mode_key, label in [("work", "专注"), ("short", "短休"), ("long", "长休")]:
            btn = tk.Button(
                self.mode_btn_frame,
                text=label,
                font=("Microsoft YaHei UI", 10),
                width=6,
                bg=COLORS["card"],
                fg=COLORS["text_secondary"],
                activebackground=COLORS["button_hover"],
                activeforeground=COLORS["fg"],
                bd=0,
                padx=8,
                pady=4,
                cursor="hand2",
                command=lambda m=mode_key: self._switch_mode(m),
            )
            btn.pack(side=tk.LEFT, padx=3)
            if mode_key == MODE_WORK:
                self._work_mode_btn = btn

        # ─ 任务区 ─
        self._build_task_area()

        # ─ 底部设置按钮 ─
        self.bottom_frame = tk.Frame(self.main_frame, bg=COLORS["bg"])
        self.bottom_frame.pack(fill=tk.X, pady=(5, 0))

        self.settings_btn = self._make_icon_button(
            self.bottom_frame, "⚙ 设置", self._show_settings
        )
        self.settings_btn.pack(side=tk.LEFT)

        self.always_on_top_var = tk.BooleanVar(value=self.settings.get("always_on_top", False))
        self.top_btn = tk.Checkbutton(
            self.bottom_frame,
            text="置顶",
            variable=self.always_on_top_var,
            font=("Microsoft YaHei UI", 9),
            fg=COLORS["text_secondary"],
            bg=COLORS["bg"],
            selectcolor=COLORS["card"],
            activebackground=COLORS["bg"],
            activeforeground=COLORS["fg"],
            cursor="hand2",
            command=self._toggle_topmost,
        )
        self.top_btn.pack(side=tk.RIGHT)

    def _build_task_area(self):
        """任务列表区域"""
        task_frame = tk.Frame(self.main_frame, bg=COLORS["bg"])
        task_frame.pack(fill=tk.X, pady=(0, 5))

        tk.Label(
            task_frame,
            text="📋 任务",
            font=("Microsoft YaHei UI", 11, "bold"),
            fg=COLORS["text_secondary"],
            bg=COLORS["bg"],
        ).pack(anchor=tk.W)

        self.task_input_frame = tk.Frame(task_frame, bg=COLORS["bg"])
        self.task_input_frame.pack(fill=tk.X, pady=(3, 0))

        self.task_entry = tk.Entry(
            self.task_input_frame,
            font=("Microsoft YaHei UI", 11),
            bg=COLORS["card"],
            fg=COLORS["fg"],
            insertbackground=COLORS["fg"],
            bd=0,
            relief=tk.FLAT,
            highlightthickness=1,
            highlightbackground=COLORS["card2"],
            highlightcolor=COLORS["accent"],
        )
        self.task_entry.pack(side=tk.LEFT, fill=tk.X, expand=True, ipadx=8, ipady=6)
        self.task_entry.bind("<Return>", self._add_task)

        add_btn = tk.Button(
            self.task_input_frame,
            text="＋",
            font=("Microsoft YaHei UI", 14),
            bg=COLORS["accent"],
            fg=COLORS["fg"],
            bd=0,
            padx=10,
            cursor="hand2",
            command=self._add_task,
        )
        add_btn.pack(side=tk.RIGHT, padx=(5, 0))

        # 任务列表容器
        self.task_list_frame = tk.Frame(task_frame, bg=COLORS["bg"])
        self.task_list_frame.pack(fill=tk.X, pady=(3, 0))

        self._redraw_tasks()

    # ── 工具方法 ──────────────────────────────────────────────────────

    def _make_button(self, parent, text, cmd, color, width=None):
        btn = tk.Button(
            parent,
            text=text,
            font=("Microsoft YaHei UI", 12, "bold"),
            bg=color,
            fg=COLORS["fg"],
            activebackground=COLORS["button_hover"],
            activeforeground=COLORS["fg"],
            bd=0,
            padx=20,
            pady=8,
            cursor="hand2",
            command=cmd,
        )
        if width:
            btn.config(width=width)
        return btn

    def _make_icon_button(self, parent, text, cmd):
        return tk.Button(
            parent,
            text=text,
            font=("Microsoft YaHei UI", 9),
            bg=COLORS["bg"],
            fg=COLORS["text_secondary"],
            activebackground=COLORS["card"],
            activeforeground=COLORS["fg"],
            bd=0,
            cursor="hand2",
            command=cmd,
        )

    def _update_display(self):
        """更新计时器显示"""
        minutes = self.time_left // 60
        seconds = self.time_left % 60
        self.time_display.config(text=f"{minutes:02d}:{seconds:02d}")

        # 更新进度弧
        if self.total_time > 0:
            progress = self.time_left / self.total_time
        else:
            progress = 1

        extent = -360 * progress
        self.canvas.itemconfig(self.progress_arc, extent=extent)

        # 窗口标题显示剩余时间
        if self.status == STATUS_RUNNING:
            self.root.title(f"🍅 {minutes:02d}:{seconds:02d} - 番茄钟")
        else:
            self.root.title("🍅 番茄钟")

    def _update_stats_display(self):
        today = self.stats.get("today", 0)
        total = self.stats.get("total", 0)
        self.stats_label.config(text=f"今日: {today}  |  累计: {total}")

    def _update_mode_display(self):
        """更新模式相关显示"""
        color = MODE_COLORS.get(self.mode, COLORS["accent"])
        name = MODE_NAMES.get(self.mode, "专注")
        self.mode_label.config(text=name, fg=color)
        self.canvas.itemconfig(self.progress_arc, outline=color)

        # 更新番茄计数
        if self.mode == MODE_WORK:
            self.count_label.config(text="🍅 " * self.pomodoro_count)
        else:
            self.count_label.config(text="")

    def _beep(self):
        """播放提示音"""
        if not self.settings.get("sound_enabled", True):
            return
        if HAS_WINSOUND:
            for freq, dur in [(800, 200), (1000, 200), (1200, 300)]:
                winsound.Beep(freq, dur)
        else:
            self.root.bell()

    # ── 计时器逻辑 ────────────────────────────────────────────────────

    def _tick(self):
        """计时器滴答"""
        if self.status != STATUS_RUNNING:
            return

        now = time.monotonic()
        if self._last_tick is not None:
            elapsed = now - self._last_tick
            self.time_left = max(0, self.time_left - elapsed)
        self._last_tick = now

        self._update_display()

        if self.time_left <= 0:
            self._on_timer_complete()
            return

        # 更新标题栏
        mins = self.time_left // 60
        secs = self.time_left % 60
        self.root.title(f"🍅 {mins:02d}:{secs:02d} - 番茄钟")

        self._timer_id = self.root.after(200, self._tick)

    def _on_timer_complete(self):
        """计时结束"""
        self.status = STATUS_IDLE
        self._beep()

        # 窗口置前
        self.root.deiconify()
        self.root.lift()
        self.root.focus_force()

        if self.mode == MODE_WORK:
            # 完成一个番茄
            self.pomodoro_count += 1
            self.current_session += 1
            self.stats["total"] = self.stats.get("total", 0) + 1
            today_key = datetime.now().strftime("%Y-%m-%d")
            history = self.stats.get("history", {})
            history[today_key] = history.get(today_key, 0) + 1
            self.stats["today"] = history[today_key]
            self.stats["history"] = history
            save_stats(self.stats)
            self._update_stats_display()

            # 显示完成提示
            self.sub_label.config(text=f"✅ 完成！第 {self.pomodoro_count} 个番茄", fg=COLORS["success"])

            # 自动切换到休息
            interval = self.settings.get("long_break_interval", 4)
            if self.pomodoro_count % interval == 0:
                self._switch_mode(MODE_LONG)
            else:
                self._switch_mode(MODE_SHORT)
        else:
            self.sub_label.config(text="休息结束，继续专注！", fg=COLORS["accent2"])
            self._switch_mode(MODE_WORK)

        self.start_btn.config(text="开始")
        self._update_display()

    # ── 控制 ──────────────────────────────────────────────────────────

    def toggle(self):
        """开始/暂停"""
        if self.status == STATUS_RUNNING:
            self.pause()
        else:
            self.start()

    def start(self):
        if self.time_left <= 0:
            # 重设时间
            if self.mode == MODE_WORK:
                self.time_left = self.settings["work_time"]
            elif self.mode == MODE_SHORT:
                self.time_left = self.settings["short_break"]
            else:
                self.time_left = self.settings["long_break"]
            self.total_time = self.time_left

        self.status = STATUS_RUNNING
        self._last_tick = time.monotonic()
        self.start_btn.config(text="暂停")
        self.sub_label.config(text="专注中..." if self.mode == MODE_WORK else "休息中...")
        self._tick()

    def pause(self):
        self.status = STATUS_PAUSED
        self.start_btn.config(text="继续")
        self.sub_label.config(text="已暂停")
        if self._timer_id:
            self.root.after_cancel(self._timer_id)
            self._timer_id = None

    def reset(self):
        self.status = STATUS_IDLE
        if self._timer_id:
            self.root.after_cancel(self._timer_id)
            self._timer_id = None
        self._last_tick = None

        if self.mode == MODE_WORK:
            self.time_left = self.settings["work_time"]
        elif self.mode == MODE_SHORT:
            self.time_left = self.settings["short_break"]
        else:
            self.time_left = self.settings["long_break"]
        self.total_time = self.time_left

        self.start_btn.config(text="开始")
        self.sub_label.config(text="按 空格键 开始")
        self._update_display()

    def _switch_mode(self, mode):
        """切换模式"""
        if self.status == STATUS_RUNNING:
            self.pause()

        self.mode = mode
        if mode == MODE_WORK:
            self.time_left = self.settings["work_time"]
        elif mode == MODE_SHORT:
            self.time_left = self.settings["short_break"]
        else:
            self.time_left = self.settings["long_break"]
        self.total_time = self.time_left

        self._update_mode_display()
        self._update_display()

        name = MODE_NAMES.get(mode, "")
        self.sub_label.config(text=f"{name} — 按 空格键 开始")
        self.start_btn.config(text="开始")
        self.status = STATUS_IDLE

    # ── 任务管理 ──────────────────────────────────────────────────────

    def _add_task(self, event=None):
        text = self.task_entry.get().strip()
        if not text:
            return
        if not hasattr(self, '_task_id_counter'):
            self._task_id_counter = 0
        self._task_id_counter += 1
        self.tasks.append({"id": self._task_id_counter, "text": text, "done": False})
        self.task_entry.delete(0, tk.END)
        self._save_tasks()
        self._redraw_tasks()

    def _toggle_task(self, task_id):
        for t in self.tasks:
            if t["id"] == task_id:
                t["done"] = not t["done"]
                break
        self._save_tasks()
        self._redraw_tasks()

    def _delete_task(self, task_id):
        self.tasks = [t for t in self.tasks if t["id"] != task_id]
        self._save_tasks()
        self._redraw_tasks()

    def _redraw_tasks(self):
        for w in self.task_list_frame.winfo_children():
            w.destroy()
        self._task_vars = []

        if not self.tasks:
            empty = tk.Label(
                self.task_list_frame,
                text="还没有任务，输入后回车添加",
                font=("Microsoft YaHei UI", 9),
                fg=COLORS["text_secondary"],
                bg=COLORS["bg"],
            )
            empty.pack(pady=(4, 0))
            return

        for t in self.tasks[-8:]:  # 最多显示 8 条
            row = tk.Frame(self.task_list_frame, bg=COLORS["bg"])
            row.pack(fill=tk.X, pady=1)

            var = tk.BooleanVar(value=t["done"])
            self._task_vars.append(var)

            cb = tk.Checkbutton(
                row,
                text="",
                variable=var,
                command=lambda tid=t["id"]: self._toggle_task(tid),
                bg=COLORS["bg"],
                activebackground=COLORS["bg"],
                cursor="hand2",
            )
            cb.pack(side=tk.LEFT)

            fg = COLORS["text_secondary"] if t["done"] else COLORS["fg"]
            text = ("✓ " if t["done"] else "") + t["text"]
            lbl = tk.Label(
                row,
                text=text,
                font=("Microsoft YaHei UI", 10),
                fg=fg,
                bg=COLORS["bg"],
                anchor=tk.W,
            )
            lbl.pack(side=tk.LEFT, fill=tk.X, expand=True)

            del_btn = tk.Button(
                row,
                text="✕",
                font=("Microsoft YaHei UI", 8),
                bg=COLORS["bg"],
                fg=COLORS["text_secondary"],
                bd=0,
                cursor="hand2",
                command=lambda tid=t["id"]: self._delete_task(tid),
            )
            del_btn.pack(side=tk.RIGHT)

    def _save_tasks(self):
        try:
            path = os.path.join(CONFIG_DIR, "tasks.json")
            with open(path, "w") as f:
                json.dump(self.tasks, f)
        except Exception:
            pass

    def _load_tasks(self):
        try:
            path = os.path.join(CONFIG_DIR, "tasks.json")
            with open(path, "r") as f:
                self.tasks = json.load(f)
        except Exception:
            self.tasks = []

    # ── 设置 ──────────────────────────────────────────────────────────

    def _show_settings(self):
        if hasattr(self, '_settings_window') and self._settings_window.winfo_exists():
            self._settings_window.lift()
            return

        w = tk.Toplevel(self.root)
        w.title("设置")
        w.geometry("380x340")
        w.configure(bg=COLORS["bg"])
        w.resizable(False, False)
        w.transient(self.root)
        w.grab_set()
        self._settings_window = w

        frame = tk.Frame(w, bg=COLORS["bg"], padx=25, pady=20)
        frame.pack(fill=tk.BOTH, expand=True)

        fields = [
            ("work_time", "专注时长 (分钟)", self.settings["work_time"] // 60, 1, 120),
            ("short_break", "短休息 (分钟)", self.settings["short_break"] // 60, 1, 30),
            ("long_break", "长休息 (分钟)", self.settings["long_break"] // 60, 1, 60),
            ("long_break_interval", "长休息间隔 (个番茄)", self.settings["long_break_interval"], 1, 10),
        ]

        self._settings_vars = {}
        for i, (key, label, default, minv, maxv) in enumerate(fields):
            tk.Label(
                frame, text=label,
                font=("Microsoft YaHei UI", 10),
                fg=COLORS["fg"], bg=COLORS["bg"],
            ).grid(row=i, column=0, sticky=tk.W, pady=(0, 8))

            var = tk.IntVar(value=default)
            self._settings_vars[key] = var

            spin = tk.Spinbox(
                frame, from_=minv, to=maxv, textvariable=var,
                width=6,
                font=("Microsoft YaHei UI", 10),
                bg=COLORS["card"], fg=COLORS["fg"],
                buttonbackground=COLORS["card2"],
                bd=0,
                relief=tk.FLAT,
            )
            spin.grid(row=i, column=1, sticky=tk.W, pady=(0, 8), padx=(10, 0))

        # 声音开关
        sound_var = tk.BooleanVar(value=self.settings.get("sound_enabled", True))
        tk.Checkbutton(
            frame, text="启用提示音", variable=sound_var,
            font=("Microsoft YaHei UI", 10),
            fg=COLORS["fg"], bg=COLORS["bg"],
            selectcolor=COLORS["card"],
            activebackground=COLORS["bg"],
            activeforeground=COLORS["fg"],
            cursor="hand2",
        ).grid(row=len(fields), column=0, columnspan=2, sticky=tk.W, pady=(5, 15))

        def save():
            for key, var in self._settings_vars.items():
                if key == "long_break_interval":
                    self.settings[key] = var.get()
                else:
                    self.settings[key] = var.get() * 60
            self.settings["sound_enabled"] = sound_var.get()
            save_settings(self.settings)
            self.reset()
            self._update_mode_display()
            w.destroy()

        tk.Button(
            frame, text="保存",
            font=("Microsoft YaHei UI", 11, "bold"),
            bg=COLORS["accent"], fg=COLORS["fg"],
            bd=0, padx=20, pady=6, cursor="hand2",
            command=save,
        ).grid(row=len(fields) + 1, column=0, columnspan=2, pady=(10, 0))

    # ── 杂项 ──────────────────────────────────────────────────────────

    def _toggle_topmost(self):
        val = self.always_on_top_var.get()
        self.root.attributes("-topmost", val)
        self.settings["always_on_top"] = val
        save_settings(self.settings)

    def minimize_window(self):
        self.root.iconify()

    def run(self):
        self.root.mainloop()


# ══════════════════════════════════════════════════════════════════════
#  启动
# ══════════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    app = PomodoroApp()
    app.run()
