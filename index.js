"use strict";

const STORAGE_KEY = "clock-all-in-one-v1";
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const VIEW_NAMES = ["Overview", "Alarms", "Timers", "Stopwatch", "Focus", "World clock", "Settings", "About"];
const VIEW_IDS = ["dashboard", "alarms", "timers", "stopwatch", "focus", "world", "settings", "about"];
const RINGTONES = {
  "soft-bells": { label: "Soft bells", notes: [[523, .22, "sine"], [659, .22, "sine"], [784, .34, "sine"], [0, .08], [659, .28, "sine"]] },
  "bright-chime": { label: "Bright chime", notes: [[880, .22, "sine"], [1175, .28, "sine"], [988, .36, "sine"], [0, .09], [1175, .3, "sine"]] },
  "digital-pulse": { label: "Digital pulse", notes: [[740, .12, "square"], [0, .08], [740, .12, "square"], [0, .08], [988, .24, "square"], [0, .1], [740, .3, "square"]] },
  sunrise: { label: "Sunrise", notes: [[392, .18, "triangle"], [494, .18, "triangle"], [587, .18, "triangle"], [698, .28, "sine"], [880, .4, "sine"]] },
  woodblock: { label: "Woodblock", notes: [[660, .09, "triangle"], [0, .08], [523, .09, "triangle"], [0, .08], [660, .09, "triangle"], [0, .08], [784, .18, "triangle"]] },
  "deep-tone": { label: "Deep tone", notes: [[220, .36, "sine"], [277, .36, "sine"], [330, .5, "sine"], [0, .12], [277, .38, "sine"]] }
};
const TIME_ZONES = [
  { zone: "America/New_York", city: "New York", country: "United States" },
  { zone: "America/Los_Angeles", city: "Los Angeles", country: "United States" },
  { zone: "Europe/London", city: "London", country: "United Kingdom" },
  { zone: "Europe/Paris", city: "Paris", country: "France" },
  { zone: "Asia/Dubai", city: "Dubai", country: "United Arab Emirates" },
  { zone: "Asia/Kolkata", city: "Mumbai", country: "India" },
  { zone: "Asia/Singapore", city: "Singapore", country: "Singapore" },
  { zone: "Asia/Tokyo", city: "Tokyo", country: "Japan" },
  { zone: "Australia/Sydney", city: "Sydney", country: "Australia" },
  { zone: "Pacific/Honolulu", city: "Honolulu", country: "United States" }
];
const MODES = {
  focus: { label: "FOCUS SESSION", title: "Focus" },
  shortBreak: { label: "SHORT BREAK", title: "Short break" },
  longBreak: { label: "LONG BREAK", title: "Long break" }
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const elements = {
  digitalTime: $("#digitalTime"),
  dateLine: $("#dateLine"),
  timezoneLabel: $("#timezoneLabel"),
  clockHands: { hour: $("#hour"), minute: $("#minute"), second: $("#second") },
  toastRegion: $("#toastRegion"),
  shortcutDialog: $("#shortcutDialog")
};
let stateLoadError = false;

function createDefaultState() {
  return {
    settings: {
      theme: "dark",
      accent: "#b7a2ff",
      opacity: 22,
      blur: 4,
      brightness: 55,
      timeFormat: "12",
      animate: true,
      compact: false,
      sound: true,
      notifications: false,
      ringtone: "soft-bells",
      ringtoneVolume: 55,
      background: "default"
    },
    alarms: [],
    snoozes: [],
    timers: [],
    focusDurations: { focus: 25, shortBreak: 5, longBreak: 15 },
    focus: { mode: "focus", remainingMs: 25 * 60_000, endsAt: null, running: false },
    stopwatch: { elapsedMs: 0, startedAt: null, laps: [] },
    clocks: ["America/New_York", "Europe/London", "Asia/Tokyo"],
    history: [],
    customBackground: null,
    miniClock: { visible: false, minimized: false, left: null, top: null }
  };
}

function loadState() {
  const defaults = createDefaultState();
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return defaults;
    const parsed = JSON.parse(stored);
    return {
      ...defaults,
      ...parsed,
      settings: { ...defaults.settings, ...(parsed.settings || {}) },
      focusDurations: { ...defaults.focusDurations, ...(parsed.focusDurations || {}) },
      focus: { ...defaults.focus, ...(parsed.focus || {}) },
      stopwatch: { ...defaults.stopwatch, ...(parsed.stopwatch || {}) },
      miniClock: { ...defaults.miniClock, ...(parsed.miniClock || {}) },
      alarms: Array.isArray(parsed.alarms) ? parsed.alarms : [],
      snoozes: Array.isArray(parsed.snoozes) ? parsed.snoozes : [],
      timers: Array.isArray(parsed.timers) ? parsed.timers : [],
      clocks: Array.isArray(parsed.clocks) ? parsed.clocks : defaults.clocks,
      history: Array.isArray(parsed.history) ? parsed.history : []
    };
  } catch (error) {
    console.error("Could not load saved clock preferences.", error);
    stateLoadError = true;
    return defaults;
  }
}

let state = loadState();
let activeView = "dashboard";
let pendingRingtone = state.settings.ringtone;
let lastAlarmCheck = Date.now() - 60_000;
let lastWorldSecond = -1;
let lastTimerDisplaySecond = -1;
let lastSecondTick = Math.floor(Date.now() / 1000);
let calendarCursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let calendarSelected = new Date();
let lastCalendarDate = "";
let digitalClockFormat = "";
let digitalClockFormatter;
let miniClockFormat = "";
let miniClockFormatter;
const localTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Device time";
let audioContext;
let soundErrorShown = false;
let runtimeWorker = null;
let miniClockCanvas;
let miniClockCanvasContext;
let miniClockStream;
let miniClockFrameTimer;
let toastId = 0;
const firedTimers = new Set();
const firedSnoozes = new Set();

function saveState(showError = true) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    $("#storageStatus").textContent = "Settings save automatically on this device.";
    syncRuntimeWorker();
    return true;
  } catch (error) {
    console.error("Could not save clock data.", error);
    const status = $("#storageStatus");
    if (status) status.textContent = "Could not save. This device may be out of storage space.";
    if (showError) showToast("Could not save your changes. Check this browser’s available storage.");
    return false;
  }
}

function showToast(message, actionLabel, action) {
  const toast = document.createElement("div");
  toast.className = "toast";
  const text = document.createElement("span");
  text.textContent = message;
  toast.append(text);
  if (actionLabel && typeof action === "function") {
    const button = document.createElement("button");
    button.className = "text-button";
    button.style.marginLeft = "12px";
    button.textContent = actionLabel;
    button.addEventListener("click", () => {
      action();
      toast.remove();
    }, { once: true });
    toast.append(button);
  }
  elements.toastRegion.append(toast);
  const id = ++toastId;
  window.setTimeout(() => {
    if (id <= toastId) toast.remove();
  }, 6_000);
  return toast;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDuration(milliseconds, includeCentiseconds = false) {
  const total = Math.max(0, Math.floor(milliseconds));
  const centiseconds = Math.floor((total % 1000) / 10);
  const totalSeconds = Math.floor(total / 1000);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  const main = hours > 0
    ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${String(totalMinutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  return includeCentiseconds ? `${main}.${String(centiseconds).padStart(2, "0")}` : main;
}

function formatTime(date, options = {}) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    hour12: state.settings.timeFormat === "12",
    ...options
  }).format(date);
}

function getTimerRemaining(timer, now = Date.now()) {
  if (timer.completed) return 0;
  if (timer.running && Number.isFinite(timer.endsAt)) return Math.max(0, timer.endsAt - now);
  return Math.max(0, timer.remainingMs || 0);
}

function getFocusRemaining(now = Date.now()) {
  const focus = state.focus;
  if (focus.running && Number.isFinite(focus.endsAt)) return Math.max(0, focus.endsAt - now);
  return Math.max(0, focus.remainingMs || 0);
}

function applySettings() {
  const settings = state.settings;
  if (!RINGTONES[settings.ringtone]) settings.ringtone = "soft-bells";
  if (!Number.isFinite(settings.ringtoneVolume)) settings.ringtoneVolume = 55;
  settings.ringtoneVolume = Math.max(0, Math.min(100, settings.ringtoneVolume));
  document.body.dataset.theme = settings.theme;
  document.body.classList.toggle("no-animations", !settings.animate);
  document.body.classList.toggle("compact", settings.compact);
  document.documentElement.style.setProperty("--accent", settings.accent);
  const color = settings.accent.match(/^#([0-9a-f]{6})$/i);
  if (color) {
    const hex = color[1];
    const rgb = [0, 2, 4].map(index => parseInt(hex.slice(index, index + 2), 16)).join(", ");
    document.documentElement.style.setProperty("--accent-rgb", rgb);
  }
  document.documentElement.style.setProperty("--glass-opacity", String(settings.opacity / 100));
  document.documentElement.style.setProperty("--blur", `${settings.blur}px`);
  const overlayOpacity = settings.theme === "light"
    ? settings.brightness / 100
    : (100 - settings.brightness) / 100;
  const overlayColor = settings.theme === "light" ? "242, 240, 249" : settings.theme === "amoled" ? "0, 0, 0" : "10, 10, 19";
  document.documentElement.style.setProperty("--background-overlay", `rgba(${overlayColor}, ${overlayOpacity})`);
  const background = settings.background === "gradient"
    ? "linear-gradient(140deg, #191448, #6e2aa5 58%, #e74591)"
    : state.customBackground || "url(\"bg.jpg\")";
  document.documentElement.style.setProperty("--background-image", background);

  $("#themeSetting").value = settings.theme;
  $("#accentSetting").value = settings.accent;
  $("#opacitySetting").value = settings.opacity;
  $("#blurSetting").value = settings.blur;
  $("#brightnessSetting").value = settings.brightness;
  $("#timeFormatSetting").value = settings.timeFormat;
  $("#animationSetting").checked = settings.animate;
  $("#compactSetting").checked = settings.compact;
  $("#soundSetting").checked = settings.sound;
  $("#notificationSetting").checked = settings.notifications;
  $("#ringtoneSetting").value = settings.ringtone;
  $("#ringtoneVolumeSetting").value = settings.ringtoneVolume;
  $("#opacityValue").textContent = `${settings.opacity}%`;
  $("#blurValue").textContent = `${settings.blur} px`;
  $("#brightnessValue").textContent = `${settings.brightness}%`;
  $("#ringtoneVolumeValue").textContent = `${settings.ringtoneVolume}%`;
  $$("[data-background]").forEach(button => button.classList.toggle("selected", button.dataset.background === settings.background));
  applyMiniClockState();
}

function applyMiniClockState() {
  const widget = $("#miniClockWidget");
  if (!widget) return;
  widget.hidden = !state.miniClock.visible;
  widget.classList.toggle("is-minimized", state.miniClock.minimized);
  $("#minimizeMiniClock").textContent = state.miniClock.minimized ? "□" : "−";
  $("#minimizeMiniClock").setAttribute("aria-label", state.miniClock.minimized ? "Restore mini clock" : "Minimize mini clock");
  if (Number.isFinite(state.miniClock.left) && Number.isFinite(state.miniClock.top)) {
    state.miniClock.left = Math.max(0, Math.min(window.innerWidth - widget.offsetWidth, state.miniClock.left));
    state.miniClock.top = Math.max(0, Math.min(window.innerHeight - 55, state.miniClock.top));
    widget.style.left = `${state.miniClock.left}px`;
    widget.style.top = `${state.miniClock.top}px`;
    widget.style.right = "auto";
    widget.style.bottom = "auto";
  }
}

function updateClock(now = new Date()) {
  if (digitalClockFormat !== state.settings.timeFormat) {
    digitalClockFormat = state.settings.timeFormat;
    digitalClockFormatter = new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: state.settings.timeFormat === "12"
    });
    miniClockFormat = state.settings.timeFormat;
    miniClockFormatter = new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: state.settings.timeFormat === "12"
    });
  }
  const parts = digitalClockFormatter.formatToParts(now);
  const hours = parts.find(part => part.type === "hour")?.value || "00";
  const minutes = parts.find(part => part.type === "minute")?.value || "00";
  const seconds = parts.find(part => part.type === "second")?.value || "00";
  const dayPeriod = parts.find(part => part.type === "dayPeriod")?.value;
  elements.digitalTime.innerHTML = `${escapeHtml(hours)}:${escapeHtml(minutes)}<span>:${escapeHtml(seconds)}${dayPeriod ? ` ${escapeHtml(dayPeriod)}` : ""}</span>`;
  if (localDateKey(now) !== lastCalendarDate) {
    elements.dateLine.textContent = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(now);
    elements.timezoneLabel.textContent = localTimezone.replaceAll("_", " ");
    $("#miniClockDate").textContent = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(now);
  }
  const hourAngle = (now.getHours() % 12) * 30 + now.getMinutes() * 0.5 + now.getSeconds() / 120;
  const minuteAngle = now.getMinutes() * 6 + now.getSeconds() * 0.1;
  const secondAngle = now.getSeconds() * 6 + (state.settings.animate ? now.getMilliseconds() * 0.006 : 0);
  elements.clockHands.hour.style.transform = `rotate(${hourAngle}deg)`;
  elements.clockHands.minute.style.transform = `rotate(${minuteAngle}deg)`;
  elements.clockHands.second.style.transform = `rotate(${secondAngle}deg)`;
  const hour = now.getHours();
  $("#dayProgress").textContent = hour < 12 ? "A fresh day is unfolding" : hour < 18 ? "Your day is underway" : "Take a moment to wind down";
  $("#miniClockTime").textContent = miniClockFormatter.format(now);
  const todayKey = localDateKey(now);
  if (todayKey !== lastCalendarDate) {
    if (lastCalendarDate && localDateKey(calendarSelected) === lastCalendarDate) {
      calendarSelected = new Date(now);
      calendarCursor = new Date(now.getFullYear(), now.getMonth(), 1);
    }
    lastCalendarDate = todayKey;
    renderCalendar();
  }
  if (now.getSeconds() !== lastWorldSecond) {
    lastWorldSecond = now.getSeconds();
    renderWorldClocks(now);
  }
}

function renderCalendar() {
  const year = calendarCursor.getFullYear();
  const month = calendarCursor.getMonth();
  $("#calendarMonth").textContent = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(calendarCursor);
  const leadingDays = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cellCount = Math.ceil((leadingDays + daysInMonth) / 7) * 7;
  const todayKey = localDateKey();
  $("#calendarDays").innerHTML = Array.from({ length: cellCount }, (_, index) => {
    const date = new Date(year, month, index - leadingDays + 1);
    const key = localDateKey(date);
    const classes = [
      "calendar-day",
      date.getMonth() === month ? "" : "outside-month",
      key === todayKey ? "today" : "",
      key === localDateKey(calendarSelected) ? "selected" : ""
    ].filter(Boolean).join(" ");
    const label = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(date);
    return `<button class="${classes}" data-calendar-date="${key}" aria-label="${escapeHtml(label)}" aria-pressed="${key === localDateKey(calendarSelected)}">${date.getDate()}</button>`;
  }).join("");
  const selectedKey = localDateKey(calendarSelected);
  $("#calendarSelection").textContent = selectedKey === todayKey
    ? `Today · ${new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(calendarSelected)}`
    : new Intl.DateTimeFormat(undefined, { weekday: "long", month: "short", day: "numeric" }).format(calendarSelected);
}

function renderAlarms() {
  const list = $("#alarmList");
  const alarms = [...state.alarms].sort((a, b) => a.time.localeCompare(b.time));
  $("#alarmCount").textContent = String(alarms.filter(alarm => alarm.enabled).length);
  $("#alarmListCount").textContent = `${alarms.length} ${alarms.length === 1 ? "alarm" : "alarms"}`;
  if (!alarms.length) {
    list.className = "item-list empty-state";
    list.textContent = "No alarms yet. Add one to get started.";
    renderUpcoming();
    return;
  }
  list.className = "item-list";
  list.innerHTML = alarms.map(alarm => {
    const days = alarm.days?.length ? alarm.days.slice().sort((a, b) => (a + 6) % 7 - (b + 6) % 7).map(day => DAY_NAMES[day]).join(" · ") : "Once";
    return `<article class="alarm-item ${alarm.enabled ? "" : "is-disabled"}">
      <div class="alarm-main"><div class="alarm-time">${escapeHtml(formatAlarm(alarm.time))}</div><span class="alarm-details">${escapeHtml(alarm.label || "Alarm")} · ${escapeHtml(days)}</span></div>
      <div class="item-actions"><button class="toggle-switch alarm-toggle" data-id="${escapeHtml(alarm.id)}" aria-label="${alarm.enabled ? "Disable" : "Enable"} ${escapeHtml(alarm.label || "alarm")}" aria-pressed="${Boolean(alarm.enabled)}"></button><button class="small-action delete delete-alarm" data-id="${escapeHtml(alarm.id)}" aria-label="Delete alarm">×</button></div>
    </article>`;
  }).join("");
  renderUpcoming();
}

function formatAlarm(time) {
  const [hours, minutes] = time.split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return formatTime(date);
}

function nextAlarmDate(alarm, from = new Date()) {
  const [hours, minutes] = alarm.time.split(":").map(Number);
  for (let offset = 0; offset < 8; offset += 1) {
    const candidate = new Date(from);
    candidate.setDate(from.getDate() + offset);
    candidate.setHours(hours, minutes, 0, 0);
    if (candidate <= from) continue;
    if (!alarm.days?.length || alarm.days.includes(candidate.getDay())) return candidate;
  }
  return null;
}

function startRuntimeWorker() {
  if (typeof Worker !== "function") return;
  try {
    runtimeWorker = new Worker("./runtime-worker.js");
    runtimeWorker.addEventListener("message", event => {
      if (event.data?.type !== "deadline") return;
      const now = Date.now();
      updateTimers(now);
      updateFocus(now);
      checkAlarms(now);
      syncRuntimeWorker();
    });
    runtimeWorker.addEventListener("error", event => {
      console.error("Background deadline worker stopped; using page timer fallback.", event.message);
      runtimeWorker?.terminate();
      runtimeWorker = null;
      showToast("Background wake-ups are unavailable. Timers still use accurate timestamps while this page is open.");
    });
  } catch (error) {
    runtimeWorker = null;
    console.error("Could not start the background deadline worker.", error);
  }
}

function syncRuntimeWorker() {
  if (!runtimeWorker) return;
  const deadlines = [];
  state.timers.forEach(timer => {
    if (timer.running && Number.isFinite(timer.endsAt)) deadlines.push({ id: timer.id, at: timer.endsAt, kind: "timer" });
  });
  if (state.focus.running && Number.isFinite(state.focus.endsAt)) {
    deadlines.push({ id: "focus", at: state.focus.endsAt, kind: "focus" });
  }
  state.snoozes.forEach(snooze => {
    if (Number.isFinite(snooze.dueAt)) deadlines.push({ id: snooze.id, at: snooze.dueAt, kind: "snooze" });
  });
  state.alarms.forEach(alarm => {
    if (!alarm.enabled) return;
    const next = nextAlarmDate(alarm);
    if (next) deadlines.push({ id: alarm.id, at: next.getTime(), kind: "alarm" });
  });
  try {
    runtimeWorker.postMessage({ type: "schedule", deadlines });
  } catch (error) {
    console.error("Could not update background deadlines.", error);
  }
}

function renderUpcoming() {
  const active = state.alarms.filter(alarm => alarm.enabled)
    .map(alarm => ({ alarm, next: nextAlarmDate(alarm) }))
    .filter(item => item.next)
    .sort((a, b) => a.next - b.next)
    .slice(0, 3);
  const container = $("#upcomingAlarms");
  if (!active.length) {
    container.innerHTML = '<div class="empty-copy">No alarms set. Make room for a reminder when you need one.</div>';
    return;
  }
  container.innerHTML = active.map(({ alarm, next }) => {
    const relative = next.toDateString() === new Date().toDateString() ? "Today" : next.toDateString() === new Date(Date.now() + 86_400_000).toDateString() ? "Tomorrow" : new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(next);
    return `<div class="upcoming-item"><span class="upcoming-symbol">◉</span><div><strong>${escapeHtml(alarm.label || "Alarm")}</strong><small>${relative}</small></div><span class="upcoming-time">${escapeHtml(formatAlarm(alarm.time))}</span></div>`;
  }).join("");
}

function renderTimers(now = Date.now()) {
  const timers = [...state.timers].sort((a, b) => Number(a.completed) - Number(b.completed) || (a.endsAt || Infinity) - (b.endsAt || Infinity));
  const list = $("#timerList");
  $("#timerCount").textContent = String(timers.filter(timer => timer.running).length);
  $("#timerListCount").textContent = `${timers.filter(timer => !timer.completed).length} active`;
  if (!timers.length) {
    list.className = "item-list empty-state";
    list.textContent = "No timers running. Create a countdown to begin.";
    return;
  }
  list.className = "item-list";
  list.innerHTML = timers.map(timer => {
    const remaining = getTimerRemaining(timer, now);
    const percent = timer.durationMs ? Math.max(0, Math.min(100, (1 - remaining / timer.durationMs) * 100)) : 0;
    const status = timer.completed ? "Finished" : timer.running ? "Running" : "Paused";
    const action = timer.running ? "pause" : "start";
    const actionIcon = timer.running ? "Ⅱ" : timer.completed ? "↻" : "▶";
    return `<article class="timer-item ${timer.completed ? "is-complete" : ""}">
      <div class="timer-main"><div class="timer-top"><span class="timer-name">${escapeHtml(timer.label || "Timer")} <span class="timer-label">· ${status}</span></span><strong class="timer-remaining">${formatDuration(remaining)}</strong></div><div class="timer-progress"><span style="width:${percent}%"></span></div></div>
      <div class="item-actions"><button class="small-action timer-action" data-action="${action}" data-id="${escapeHtml(timer.id)}" aria-label="${timer.running ? "Pause" : timer.completed ? "Restart" : "Start"} timer">${actionIcon}</button><button class="small-action timer-action" data-action="reset" data-id="${escapeHtml(timer.id)}" aria-label="Reset timer">↺</button><button class="small-action delete timer-action" data-action="delete" data-id="${escapeHtml(timer.id)}" aria-label="Delete timer">×</button></div>
    </article>`;
  }).join("");
}

function getStopwatchElapsed(now = Date.now()) {
  const stopwatch = state.stopwatch;
  return stopwatch.elapsedMs + (stopwatch.startedAt ? Math.max(0, now - stopwatch.startedAt) : 0);
}

function renderStopwatch(now = Date.now()) {
  const running = Boolean(state.stopwatch.startedAt);
  const elapsed = getStopwatchElapsed(now);
  $("#stopwatchDisplay").innerHTML = `${formatDuration(elapsed)}<span>.${String(Math.floor((elapsed % 1000) / 10)).padStart(2, "0")}</span>`;
  $("#stopwatchStart").textContent = running ? "Ⅱ Pause" : state.stopwatch.elapsedMs ? "▶ Resume" : "▶ Start";
  $("#stopwatchLap").disabled = !running;
  $("#stopwatchReset").disabled = !running && !state.stopwatch.elapsedMs;
  $("#stopwatchStatus").textContent = running ? "MEASURING YOUR MOMENT" : state.stopwatch.elapsedMs ? "PAUSED — PICK UP WHEN YOU’RE READY" : "READY WHEN YOU ARE";
  const laps = state.stopwatch.laps || [];
  $("#lapCount").textContent = `${laps.length} ${laps.length === 1 ? "lap" : "laps"}`;
  const lapList = $("#lapList");
  if (!laps.length) {
    lapList.className = "lap-list empty-state";
    lapList.textContent = "Your lap times will appear here.";
    return;
  }
  lapList.className = "lap-list";
  lapList.innerHTML = laps.slice().reverse().map((lap, index) => {
    const number = laps.length - index;
    const previous = laps[number - 2]?.elapsedMs || 0;
    return `<div class="lap-row"><span>Lap ${number}</span><strong>${formatDuration(lap.elapsedMs - previous, true)}</strong><span>${formatDuration(lap.elapsedMs, true)}</span></div>`;
  }).join("");
}

function renderFocus(now = Date.now()) {
  const focus = state.focus;
  if (!MODES[focus.mode]) focus.mode = "focus";
  const remaining = getFocusRemaining(now);
  const durationMs = state.focusDurations[focus.mode] * 60_000;
  const percent = durationMs ? Math.max(0, Math.min(100, ((durationMs - remaining) / durationMs) * 100)) : 0;
  $("#focusTime").textContent = formatDuration(remaining);
  $("#focusModeLabel").textContent = MODES[focus.mode].label;
  $("#focusStart").textContent = focus.running ? "Ⅱ Pause" : remaining < durationMs ? "▶ Keep going" : "▶ Start focusing";
  $("#focusSessionCount").textContent = String(getTodayStats().focusSessions);
  $("#focusPreviewTime").textContent = formatDuration(remaining);
  $("#focusPreviewMode").textContent = MODES[focus.mode].label;
  $("#focusPreviewProgress").style.width = `${percent}%`;
  $("#focusSessionsToday").textContent = String(getTodayStats().focusSessions);
  $$("[data-focus-mode]").forEach(button => button.classList.toggle("active", button.dataset.focusMode === focus.mode));
  $("#focusDurationValue").textContent = `${state.focusDurations.focus} min`;
  $("#shortBreakValue").textContent = `${state.focusDurations.shortBreak} min`;
  $("#longBreakValue").textContent = `${state.focusDurations.longBreak} min`;
  $("#focusDuration").value = state.focusDurations.focus;
  $("#shortBreakDuration").value = state.focusDurations.shortBreak;
  $("#longBreakDuration").value = state.focusDurations.longBreak;
  $("#pomodoroRing").style.setProperty("--progress", `${percent}%`);
}

function renderWorldClocks(now = new Date()) {
  const container = $("#worldClockList");
  if (!container) return;
  container.innerHTML = state.clocks.map(zone => {
    const city = TIME_ZONES.find(item => item.zone === zone);
    if (!city) return "";
    const time = new Intl.DateTimeFormat(undefined, { timeZone: zone, hour: "numeric", minute: "2-digit", second: "2-digit", hour12: state.settings.timeFormat === "12" }).format(now);
    const date = new Intl.DateTimeFormat(undefined, { timeZone: zone, weekday: "long", month: "long", day: "numeric" }).format(now);
    const zoneName = new Intl.DateTimeFormat(undefined, { timeZone: zone, timeZoneName: "short" }).formatToParts(now).find(part => part.type === "timeZoneName")?.value || zone;
    return `<article class="glass-card world-card"><div class="world-card-head"><div><h2>${escapeHtml(city.city)}</h2><span class="world-country">${escapeHtml(city.country)}</span></div><button class="small-action delete remove-zone" data-zone="${escapeHtml(zone)}" aria-label="Remove ${escapeHtml(city.city)}">×</button></div><div class="world-time">${escapeHtml(time)}</div><div class="world-date">${escapeHtml(date)}</div><div class="world-offset">${escapeHtml(zoneName)} · ${escapeHtml(zone.split("/").pop().replaceAll("_", " "))}</div></article>`;
  }).join("");
}

function renderHistory(type, targetSelector) {
  const items = state.history.filter(entry => entry.type === type).slice(0, 8);
  const container = $(targetSelector);
  if (!items.length) {
    container.innerHTML = '<div class="history-empty">Nothing here yet. Your recent activity will appear here.</div>';
    return;
  }
  container.innerHTML = items.map(entry => `<div class="history-row"><span>${escapeHtml(entry.title)}</span><span>${escapeHtml(new Date(entry.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }))}${entry.detail ? ` · ${escapeHtml(entry.detail)}` : ""}</span></div>`).join("");
}

function getTodayStats() {
  const today = localDateKey();
  const entries = state.history.filter(entry => localDateKey(new Date(entry.at)) === today);
  const focusEntries = entries.filter(entry => entry.type === "focus");
  return {
    focusMinutes: focusEntries.reduce((sum, entry) => sum + (entry.durationMs || 0), 0) / 60_000,
    focusSessions: focusEntries.length,
    timers: entries.filter(entry => entry.type === "timer").length,
    alarms: entries.filter(entry => entry.type === "alarm").length
  };
}

function renderDashboard() {
  const stats = getTodayStats();
  $("#statFocus").innerHTML = `${Math.floor(stats.focusMinutes)}<span>m</span>`;
  $("#statTimers").textContent = String(stats.timers);
  $("#statAlarms").textContent = String(stats.alarms);
  renderUpcoming();
}

function renderAll(now = Date.now()) {
  renderAlarms();
  renderTimers(now);
  renderStopwatch(now);
  renderFocus(now);
  renderWorldClocks(new Date(now));
  renderHistory("alarm", "#alarmHistory");
  renderHistory("timer", "#timerHistory");
  renderDashboard();
}

function navigate(view) {
  const index = VIEW_IDS.indexOf(view);
  if (index < 0) return;
  activeView = view;
  $$(".view").forEach(section => {
    const isActive = section.dataset.view === view;
    section.classList.toggle("active", isActive);
    section.hidden = !isActive;
  });
  $$("[data-view-link]").forEach(button => button.classList.toggle("active", button.dataset.viewLink === view));
  $("#currentSection").textContent = VIEW_NAMES[index];
  document.body.classList.remove("nav-open");
  window.scrollTo({ top: 0, behavior: state.settings.animate ? "smooth" : "auto" });
  renderAll();
}

function recordHistory(type, title, detail = "", durationMs = 0) {
  state.history.unshift({ type, title, detail, durationMs, at: Date.now() });
  state.history = state.history.slice(0, 80);
  saveState(false);
  renderAll();
}

function playChime(ringtoneId = state.settings.ringtone, preview = false) {
  if (!preview && !state.settings.sound) return;
  if (!RINGTONES[ringtoneId]) {
    showToast("Choose a valid built-in ringtone.");
    return;
  }
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error("Web Audio is not supported in this browser.");
    audioContext ||= new AudioContextClass();
    if (audioContext.state === "suspended") audioContext.resume().catch(error => console.error("Could not resume alert audio.", error));
    const ringtone = RINGTONES[ringtoneId];
    let start = audioContext.currentTime + 0.02;
    const volume = (state.settings.ringtoneVolume / 100) * 0.16;
    ringtone.notes.forEach(([frequency, duration, waveform = "sine"]) => {
      if (!frequency || volume <= 0) {
        start += duration;
        return;
      }
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = waveform;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.025, duration / 3));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(start);
      oscillator.stop(start + duration);
      start += duration + 0.025;
    });
  } catch (error) {
    console.error("Could not play the alert sound.", error);
    if (!soundErrorShown) {
      soundErrorShown = true;
      showToast("Audio is unavailable in this browser. You can still use visual alerts.");
    }
  }
}

function notify(title, body, keepToast = false) {
  playChime();
  if (state.settings.notifications && "Notification" in window && Notification.permission === "granted") {
    try {
      new Notification(title, { body, icon: "clock.png", tag: `clock-${Date.now()}` });
      return keepToast ? showToast(`${title}: ${body}`) : null;
    } catch (error) {
      console.error("Could not show a browser notification.", error);
    }
  }
  return showToast(`${title}: ${body}`);
}

function snoozeAlarm(alarm) {
  state.snoozes.push({
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    alarmId: alarm.id,
    label: alarm.label || "Alarm",
    dueAt: Date.now() + 5 * 60_000
  });
  saveState();
  showToast("Snoozed for 5 minutes.");
}

function triggerAlarm(alarm, dueAt) {
  const date = new Date(dueAt);
  const key = `${alarm.id}:${localDateKey(date)}`;
  if (alarm.lastFiredKey === key) return;
  alarm.lastFiredKey = key;
  if (!alarm.days?.length) alarm.enabled = false;
  recordHistory("alarm", alarm.label || "Alarm", formatAlarm(alarm.time));
  const toast = notify(alarm.label || "Alarm", `It’s ${formatAlarm(alarm.time)}. Take a moment for what matters.`, true);
  if (toast) {
    const snoozeButton = document.createElement("button");
    snoozeButton.className = "text-button";
    snoozeButton.style.marginLeft = "12px";
    snoozeButton.textContent = "Snooze 5 min";
    snoozeButton.addEventListener("click", () => snoozeAlarm(alarm), { once: true });
    toast.append(snoozeButton);
  }
  saveState(false);
}

function checkAlarms(now = Date.now()) {
  const from = lastAlarmCheck;
  lastAlarmCheck = now;
  const scanFrom = Math.max(from, now - 86_400_000);
  const firstDay = new Date(scanFrom);
  firstDay.setHours(0, 0, 0, 0);
  const lastDay = new Date(now);
  lastDay.setHours(0, 0, 0, 0);
  state.alarms.forEach(alarm => {
    if (!alarm.enabled) return;
    const [hours, minutes] = alarm.time.split(":").map(Number);
    for (let offset = 0; offset <= 2; offset += 1) {
      const due = new Date(firstDay);
      due.setDate(firstDay.getDate() + offset);
      due.setHours(hours, minutes, 0, 0);
      if (due.getTime() <= scanFrom || due.getTime() > now) continue;
      if (alarm.days?.length && !alarm.days.includes(due.getDay())) continue;
      triggerAlarm(alarm, due.getTime());
      break;
    }
  });
  const expiredSnoozes = state.snoozes.filter(snooze => snooze.dueAt <= now);
  if (expiredSnoozes.length) {
    state.snoozes = state.snoozes.filter(snooze => snooze.dueAt > now);
    expiredSnoozes.forEach(snooze => {
      if (firedSnoozes.has(snooze.id)) return;
      firedSnoozes.add(snooze.id);
      recordHistory("alarm", `${snooze.label} (snoozed)`, "Snooze finished");
      notify(snooze.label, "Your 5-minute snooze is up.");
    });
    saveState(false);
  }
}

function createTimer(seconds, label = "Timer") {
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 99 * 3600 + 3599) {
    showToast("Choose a timer duration between 1 second and 99 hours.");
    return;
  }
  const now = Date.now();
  const timer = {
    id: crypto.randomUUID ? crypto.randomUUID() : `${now}-${Math.random()}`,
    label: label.trim() || "Timer",
    durationMs: Math.round(seconds * 1000),
    remainingMs: Math.round(seconds * 1000),
    endsAt: now + Math.round(seconds * 1000),
    running: true,
    completed: false
  };
  state.timers.unshift(timer);
  saveState();
  renderAll();
  showToast(`${timer.label} started.`);
}

function completeTimer(timer) {
  if (timer.completed) return;
  timer.completed = true;
  timer.running = false;
  timer.remainingMs = 0;
  timer.endsAt = null;
  if (!firedTimers.has(timer.id)) {
    firedTimers.add(timer.id);
    recordHistory("timer", timer.label, formatDuration(timer.durationMs), timer.durationMs);
    notify("Timer finished", `${timer.label} is done.`);
  }
  saveState(false);
}

function updateTimers(now = Date.now()) {
  let didComplete = false;
  state.timers.forEach(timer => {
    if (timer.running && getTimerRemaining(timer, now) <= 0) {
      completeTimer(timer);
      didComplete = true;
    }
  });
  const second = Math.floor(now / 1000);
  if (didComplete || (second !== lastTimerDisplaySecond && (activeView === "timers" || activeView === "dashboard"))) {
    lastTimerDisplaySecond = second;
    renderTimers(now);
  }
}

function changeTimer(id, action) {
  const timer = state.timers.find(item => item.id === id);
  if (!timer) return;
  if (action === "delete") {
    state.timers = state.timers.filter(item => item.id !== id);
  } else if (action === "pause" && timer.running) {
    timer.remainingMs = getTimerRemaining(timer);
    timer.running = false;
    timer.endsAt = null;
  } else if (action === "start") {
    if (timer.completed || timer.remainingMs <= 0) {
      timer.remainingMs = timer.durationMs;
      timer.completed = false;
    }
    timer.endsAt = Date.now() + timer.remainingMs;
    timer.running = true;
  } else if (action === "reset") {
    timer.remainingMs = timer.durationMs;
    timer.endsAt = null;
    timer.running = false;
    timer.completed = false;
  }
  saveState();
  renderAll();
}

function toggleFocus() {
  const focus = state.focus;
  if (focus.running) {
    focus.remainingMs = getFocusRemaining();
    focus.running = false;
    focus.endsAt = null;
  } else {
    if (focus.remainingMs <= 0) focus.remainingMs = state.focusDurations[focus.mode] * 60_000;
    focus.endsAt = Date.now() + focus.remainingMs;
    focus.running = true;
  }
  saveState();
  renderFocus();
}

function completeFocus() {
  const completedMode = state.focus.mode;
  state.focus.running = false;
  state.focus.endsAt = null;
  state.focus.remainingMs = 0;
  if (completedMode === "focus") {
    const durationMs = state.focusDurations.focus * 60_000;
    recordHistory("focus", "Focus session", `${state.focusDurations.focus} min`, durationMs);
    state.focus.mode = "shortBreak";
  }
  state.focus.remainingMs = state.focusDurations[state.focus.mode] * 60_000;
  notify(`${MODES[completedMode].title} complete`, completedMode === "focus" ? "You did good work. Take a short break." : "Your break is over. Ready when you are.");
  saveState(false);
  renderAll();
}

function setFocusMode(mode) {
  if (!MODES[mode]) return;
  state.focus.mode = mode;
  state.focus.running = false;
  state.focus.endsAt = null;
  state.focus.remainingMs = state.focusDurations[mode] * 60_000;
  saveState();
  renderFocus();
}

function toggleStopwatch() {
  const stopwatch = state.stopwatch;
  if (stopwatch.startedAt) {
    stopwatch.elapsedMs = getStopwatchElapsed();
    stopwatch.startedAt = null;
  } else {
    stopwatch.startedAt = Date.now();
  }
  saveState();
  renderStopwatch();
}

function resetStopwatch() {
  state.stopwatch = { elapsedMs: 0, startedAt: null, laps: [] };
  saveState();
  renderStopwatch();
}

function addLap() {
  if (!state.stopwatch.startedAt) return;
  state.stopwatch.laps.push({ elapsedMs: getStopwatchElapsed() });
  saveState();
  renderStopwatch();
}

function updateFocus(now = Date.now()) {
  if (state.focus.running && getFocusRemaining(now) <= 0) completeFocus();
  else renderFocus(now);
}

function updateTimerInputs() {
  const hours = Number($("#timerHours").value);
  const minutes = Number($("#timerMinutes").value);
  const seconds = Number($("#timerSeconds").value);
  if (![hours, minutes, seconds].every(Number.isInteger) || hours < 0 || hours > 99 || minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) {
    showToast("Hours must be 0–99, and minutes and seconds must be 0–59.");
    return null;
  }
  const total = hours * 3600 + minutes * 60 + seconds;
  if (!total) {
    showToast("Choose a duration of at least one second.");
    return null;
  }
  return total;
}

function bindNavigation() {
  document.addEventListener("click", event => {
    const viewButton = event.target.closest("[data-view-link]");
    if (viewButton) {
      event.preventDefault();
      navigate(viewButton.dataset.viewLink);
    }
  });
  $("#mobileNavToggle").addEventListener("click", () => document.body.classList.toggle("nav-open"));
  $("#mobileScrim").addEventListener("click", () => document.body.classList.remove("nav-open"));
}

function bindCalendar() {
  document.addEventListener("click", event => {
    const monthButton = event.target.closest("[data-calendar-nav]");
    if (monthButton) {
      calendarCursor.setMonth(calendarCursor.getMonth() + Number(monthButton.dataset.calendarNav));
      renderCalendar();
      return;
    }
    const dayButton = event.target.closest("[data-calendar-date]");
    if (!dayButton) return;
    const [year, month, day] = dayButton.dataset.calendarDate.split("-").map(Number);
    calendarSelected = new Date(year, month - 1, day);
    calendarCursor = new Date(year, month - 1, 1);
    renderCalendar();
  });
  $("#calendarToday").addEventListener("click", () => {
    calendarSelected = new Date();
    calendarCursor = new Date(calendarSelected.getFullYear(), calendarSelected.getMonth(), 1);
    renderCalendar();
  });
}

function bindAlarms() {
  $("#alarmForm").addEventListener("submit", event => {
    event.preventDefault();
    const time = $("#alarmTime").value;
    if (!/^\d{2}:\d{2}$/.test(time)) {
      showToast("Choose a valid alarm time.");
      return;
    }
    const days = $$("#dayPicker input:checked").map(input => Number(input.value));
    state.alarms.push({
      id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
      time,
      label: $("#alarmLabel").value.trim() || "Alarm",
      days,
      enabled: true,
      lastFiredKey: null
    });
    event.target.reset();
    saveState();
    renderAll();
    showToast("Alarm added.");
  });
  $("#alarmList").addEventListener("click", event => {
    const toggle = event.target.closest(".alarm-toggle");
    const remove = event.target.closest(".delete-alarm");
    if (toggle) {
      const alarm = state.alarms.find(item => item.id === toggle.dataset.id);
      if (!alarm) return;
      alarm.enabled = !alarm.enabled;
      saveState();
      renderAlarms();
    }
    if (remove) {
      state.alarms = state.alarms.filter(item => item.id !== remove.dataset.id);
      saveState();
      renderAll();
      showToast("Alarm removed.");
    }
  });
}

function bindTimers() {
  $("#timerForm").addEventListener("submit", event => {
    event.preventDefault();
    const seconds = updateTimerInputs();
    if (seconds === null) return;
    createTimer(seconds, $("#timerLabel").value);
    $("#timerLabel").value = "";
  });
  $("#timerList").addEventListener("click", event => {
    const button = event.target.closest(".timer-action");
    if (button) changeTimer(button.dataset.id, button.dataset.action);
  });
  $$("[data-quick-timer]").forEach(button => button.addEventListener("click", () => {
    createTimer(Number(button.dataset.quickTimer), `${Number(button.dataset.quickTimer) / 60}-minute timer`);
  }));
}

function bindFocusAndStopwatch() {
  $("#stopwatchStart").addEventListener("click", toggleStopwatch);
  $("#stopwatchLap").addEventListener("click", addLap);
  $("#stopwatchReset").addEventListener("click", resetStopwatch);
  $("#focusStart").addEventListener("click", toggleFocus);
  $("#focusReset").addEventListener("click", () => {
    state.focus.running = false;
    state.focus.endsAt = null;
    state.focus.remainingMs = state.focusDurations[state.focus.mode] * 60_000;
    saveState();
    renderFocus();
  });
  $$("[data-focus-mode]").forEach(button => button.addEventListener("click", () => setFocusMode(button.dataset.focusMode)));
  const rangeBindings = [
    ["focusDuration", "focus", "focusDurationValue"],
    ["shortBreakDuration", "shortBreak", "shortBreakValue"],
    ["longBreakDuration", "longBreak", "longBreakValue"]
  ];
  rangeBindings.forEach(([inputId, mode, labelId]) => {
    const input = $(`#${inputId}`);
    input.addEventListener("input", () => { $(`#${labelId}`).textContent = `${input.value} min`; });
    input.addEventListener("change", () => {
      state.focusDurations[mode] = Number(input.value);
      if (state.focus.mode === mode && !state.focus.running) state.focus.remainingMs = Number(input.value) * 60_000;
      saveState();
      renderFocus();
    });
  });
}

function bindWorldClocks() {
  const select = $("#timezoneSelect");
  select.innerHTML = TIME_ZONES.map(city => `<option value="${escapeHtml(city.zone)}">${escapeHtml(city.city)}, ${escapeHtml(city.country)}</option>`).join("");
  $("#worldClockForm").addEventListener("submit", event => {
    event.preventDefault();
    const zone = select.value;
    if (!TIME_ZONES.some(city => city.zone === zone)) {
      showToast("Choose a valid time zone.");
      return;
    }
    if (state.clocks.includes(zone)) {
      showToast("That city is already on your world clock.");
      return;
    }
    state.clocks.push(zone);
    saveState();
    renderWorldClocks();
  });
  $("#worldClockList").addEventListener("click", event => {
    const button = event.target.closest(".remove-zone");
    if (!button) return;
    state.clocks = state.clocks.filter(zone => zone !== button.dataset.zone);
    saveState();
    renderWorldClocks();
  });
}

function bindSettings() {
  $("#themeSetting").addEventListener("change", event => { state.settings.theme = event.target.value; applySettings(); saveState(); });
  $("#accentSetting").addEventListener("input", event => { state.settings.accent = event.target.value; applySettings(); });
  $("#accentSetting").addEventListener("change", () => saveState());
  [["opacitySetting", "opacity"], ["blurSetting", "blur"], ["brightnessSetting", "brightness"]].forEach(([id, key]) => {
    $(`#${id}`).addEventListener("input", event => {
      state.settings[key] = Number(event.target.value);
      applySettings();
    });
    $(`#${id}`).addEventListener("change", () => saveState());
  });
  $("#timeFormatSetting").addEventListener("change", event => {
    state.settings.timeFormat = event.target.value;
    saveState();
    updateClock();
    renderAll();
  });
  $("#animationSetting").addEventListener("change", event => { state.settings.animate = event.target.checked; applySettings(); saveState(); });
  $("#compactSetting").addEventListener("change", event => { state.settings.compact = event.target.checked; applySettings(); saveState(); });
  $("#soundSetting").addEventListener("change", event => { state.settings.sound = event.target.checked; saveState(); });
  if (state.settings.notifications && (!("Notification" in window) || Notification.permission !== "granted")) {
    state.settings.notifications = false;
    saveState(false);
  }
  $("#notificationSetting").addEventListener("change", async event => {
    if (!event.target.checked) {
      state.settings.notifications = false;
      saveState();
      return;
    }
    if (!("Notification" in window)) {
      event.target.checked = false;
      showToast("Browser notifications are not supported here.");
      return;
    }
    try {
      const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      if (permission !== "granted") {
        event.target.checked = false;
        state.settings.notifications = false;
        saveState();
        showToast(permission === "denied" ? "Notifications are blocked in your browser settings." : "Notification permission was not granted.");
        return;
      }
      state.settings.notifications = true;
      saveState();
      showToast("Browser notifications enabled.");
    } catch (error) {
      console.error("Could not request notification permission.", error);
      event.target.checked = false;
      state.settings.notifications = false;
      saveState(false);
      showToast("Could not enable browser notifications.");
    }
  });
  $$("[data-background]").forEach(button => button.addEventListener("click", () => {
    state.settings.background = button.dataset.background;
    applySettings();
    saveState();
  }));
  $("#backgroundUpload").addEventListener("change", event => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Choose an image file.");
      event.target.value = "";
      return;
    }
    if (file.size > 800_000) {
      showToast("Choose an image smaller than 800 KB to fit browser storage.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result !== "string") {
        showToast("Could not read that image.");
        return;
      }
      state.customBackground = `url("${reader.result}")`;
      state.settings.background = "custom";
      applySettings();
      saveState();
      showToast("Your background image is ready.");
    });
    reader.addEventListener("error", () => showToast("Could not read that image. Try another file."));
    reader.readAsDataURL(file);
    event.target.value = "";
  });
  $("#removeBackground").addEventListener("click", () => {
    state.customBackground = null;
    state.settings.background = "default";
    applySettings();
    saveState();
    showToast("Using the included background.");
  });
  $("#ringtoneSetting").addEventListener("change", event => {
    pendingRingtone = event.target.value;
    showToast(`${RINGTONES[pendingRingtone]?.label || "Ringtone"} selected. Preview it or save your choice.`);
  });
  $("#ringtoneVolumeSetting").addEventListener("input", event => {
    $("#ringtoneVolumeValue").textContent = `${event.target.value}%`;
    state.settings.ringtoneVolume = Number(event.target.value);
  });
  $("#ringtoneVolumeSetting").addEventListener("change", () => saveState());
  $("#testSound").addEventListener("click", () => {
    if (state.settings.ringtoneVolume <= 0) {
      showToast("Raise the ringtone volume to preview a sound.");
      return;
    }
    playChime(pendingRingtone, true);
  });
  $("#saveRingtone").addEventListener("click", () => {
    state.settings.ringtone = pendingRingtone;
    saveState();
    showToast(`${RINGTONES[pendingRingtone].label} saved as your alarm ringtone.`);
  });
  $("#settingsPipButton").addEventListener("click", toggleMiniClockPiP);
  $("#clearData").addEventListener("click", () => {
    if (!window.confirm("Clear all alarms, timers, history, and preferences stored on this device? This cannot be undone.")) return;
    try {
      localStorage.removeItem(STORAGE_KEY);
      state = createDefaultState();
      pendingRingtone = state.settings.ringtone;
      applySettings();
      renderAll();
      syncRuntimeWorker();
      if (document.pictureInPictureElement === $("#miniClockPipVideo")) {
        document.exitPictureInPicture().catch(error => console.error("Could not close Picture-in-Picture after clearing data.", error));
      }
      showToast("All Clock data on this device has been cleared.");
    } catch (error) {
      console.error("Could not clear Clock data.", error);
      showToast("Could not clear local data. Check your browser settings.");
    }
  });
}

function bindHistory() {
  document.addEventListener("click", event => {
    const button = event.target.closest("[data-clear-history]");
    if (!button) return;
    const type = button.dataset.clearHistory;
    state.history = state.history.filter(entry => entry.type !== type);
    saveState();
    renderAll();
    showToast(`${type === "alarm" ? "Alarm" : "Timer"} history cleared.`);
  });
}

function toggleMiniClock() {
  state.miniClock.visible = !state.miniClock.visible;
  if (state.miniClock.visible) state.miniClock.minimized = false;
  applyMiniClockState();
  saveState();
}

function closeMiniClock() {
  state.miniClock.visible = false;
  state.miniClock.minimized = false;
  applyMiniClockState();
  saveState();
  if (document.pictureInPictureElement === $("#miniClockPipVideo")) {
    document.exitPictureInPicture().catch(error => {
      console.error("Could not close the floating clock window.", error);
      showToast("The browser could not close its Picture-in-Picture window.");
    });
  }
}

function minimizeMiniClock() {
  state.miniClock.minimized = !state.miniClock.minimized;
  applyMiniClockState();
  saveState();
}

function drawMiniClockFrame() {
  if (!miniClockCanvasContext) return;
  const context = miniClockCanvasContext;
  const width = miniClockCanvas.width;
  const height = miniClockCanvas.height;
  const now = new Date();
  const color = state.settings.accent;
  context.clearRect(0, 0, width, height);
  context.fillStyle = "#111019";
  context.fillRect(0, 0, width, height);
  const glow = context.createRadialGradient(width * .5, height * .47, 8, width * .5, height * .47, height * .75);
  glow.addColorStop(0, "rgba(151, 123, 236, .22)");
  glow.addColorStop(1, "rgba(17, 16, 25, 0)");
  context.fillStyle = glow;
  context.fillRect(0, 0, width, height);
  context.textAlign = "center";
  context.fillStyle = "#a9a4b8";
  context.font = "600 17px sans-serif";
  context.fillText(localTimezone.replaceAll("_", " ").toUpperCase(), width / 2, 54);
  context.fillStyle = "#f4f1fb";
  context.font = "500 76px sans-serif";
  context.fillText(new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: state.settings.timeFormat === "12"
  }).format(now), width / 2, 166);
  context.fillStyle = "#c2bdd0";
  context.font = "400 20px sans-serif";
  context.fillText(new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric"
  }).format(now), width / 2, 209);
  context.strokeStyle = `${color}66`;
  context.lineWidth = 2;
  context.strokeRect(35, 29, width - 70, height - 58);
}

async function toggleMiniClockPiP() {
  const video = $("#miniClockPipVideo");
  if (document.pictureInPictureElement === video) {
    try {
      await document.exitPictureInPicture();
    } catch (error) {
      console.error("Could not close Picture-in-Picture.", error);
      showToast("Could not close the floating clock window.");
    }
    return;
  }
  if (!window.isSecureContext) {
    showToast("Picture-in-Picture needs HTTPS or localhost. The in-page mini clock is still available.");
    return;
  }
  if (!document.pictureInPictureEnabled || typeof video.requestPictureInPicture !== "function" ||
    typeof HTMLCanvasElement.prototype.captureStream !== "function") {
    showToast("This browser does not support a floating Picture-in-Picture clock. Use the draggable in-page mini clock instead.");
    return;
  }
  try {
    if (!miniClockCanvas) {
      miniClockCanvas = document.createElement("canvas");
      miniClockCanvas.width = 640;
      miniClockCanvas.height = 270;
      miniClockCanvasContext = miniClockCanvas.getContext("2d");
      if (!miniClockCanvasContext) throw new Error("Canvas drawing is unavailable.");
    }
    drawMiniClockFrame();
    miniClockStream ||= miniClockCanvas.captureStream(1);
    video.srcObject = miniClockStream;
    await video.play();
    await video.requestPictureInPicture();
    state.miniClock.visible = true;
    applyMiniClockState();
    saveState();
    clearInterval(miniClockFrameTimer);
    miniClockFrameTimer = window.setInterval(drawMiniClockFrame, 1000);
    updatePipControls(true);
    showToast("Floating clock opened. You can move it using your browser’s Picture-in-Picture controls.");
  } catch (error) {
    console.error("Could not open Picture-in-Picture.", error);
    showToast("Could not open Picture-in-Picture. Keep this page open and check browser support or permissions.");
    if (video.srcObject) {
      video.pause();
      video.srcObject = null;
    }
    miniClockStream?.getTracks().forEach(track => track.stop());
    miniClockStream = null;
  }
}

function updatePipControls(active = document.pictureInPictureElement === $("#miniClockPipVideo")) {
  const label = active ? "Close floating clock" : "Open clock Picture-in-Picture";
  $("#miniClockPip").setAttribute("aria-label", label);
  $("#miniClockPip").title = label;
  $("#miniClockPip").textContent = active ? "↙" : "↗";
  $("#settingsPipButton").textContent = label;
}

function bindMiniClock() {
  const widget = $("#miniClockWidget");
  const handle = $("#miniClockDragHandle");
  let dragOffsetX = 0;
  let dragOffsetY = 0;
  handle.addEventListener("pointerdown", event => {
    if (event.target.closest("button")) return;
    const rect = widget.getBoundingClientRect();
    dragOffsetX = event.clientX - rect.left;
    dragOffsetY = event.clientY - rect.top;
    handle.setPointerCapture(event.pointerId);
    widget.classList.add("is-dragging");
  });
  handle.addEventListener("pointermove", event => {
    if (!handle.hasPointerCapture(event.pointerId)) return;
    const left = Math.max(0, Math.min(window.innerWidth - widget.offsetWidth, event.clientX - dragOffsetX));
    const top = Math.max(0, Math.min(window.innerHeight - 55, event.clientY - dragOffsetY));
    widget.style.left = `${left}px`;
    widget.style.top = `${top}px`;
    widget.style.right = "auto";
    widget.style.bottom = "auto";
    state.miniClock.left = left;
    state.miniClock.top = top;
  });
  const finishDrag = event => {
    if (!handle.hasPointerCapture(event.pointerId)) return;
    handle.releasePointerCapture(event.pointerId);
    widget.classList.remove("is-dragging");
    saveState();
  };
  handle.addEventListener("pointerup", finishDrag);
  handle.addEventListener("pointercancel", finishDrag);
  window.addEventListener("resize", () => {
    if (widget.hidden || !Number.isFinite(state.miniClock.left)) return;
    state.miniClock.left = Math.max(0, Math.min(window.innerWidth - widget.offsetWidth, state.miniClock.left));
    state.miniClock.top = Math.max(0, Math.min(window.innerHeight - 55, state.miniClock.top));
    applyMiniClockState();
  });
  $("#miniClockPipVideo").addEventListener("leavepictureinpicture", () => {
    updatePipControls(false);
    clearInterval(miniClockFrameTimer);
    miniClockFrameTimer = null;
    $("#miniClockPipVideo").pause();
    miniClockStream?.getTracks().forEach(track => track.stop());
    miniClockStream = null;
  });
  $("#miniClockPipVideo").addEventListener("enterpictureinpicture", () => updatePipControls(true));
  updatePipControls();
}

function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(error => {
      console.error("Could not exit fullscreen.", error);
      showToast("Could not exit fullscreen mode.");
    });
    return;
  }
  if (!document.documentElement.requestFullscreen) {
    showToast("Fullscreen is not supported by this browser.");
    return;
  }
  document.documentElement.requestFullscreen().catch(error => {
    console.error("Could not enter fullscreen.", error);
    showToast("Fullscreen could not be enabled. Check your browser permissions.");
  });
}

function toggleCurrentTool() {
  if (activeView === "stopwatch") toggleStopwatch();
  else if (activeView === "focus") toggleFocus();
  else if (activeView === "timers") {
    const timer = state.timers.find(item => !item.completed);
    if (timer) changeTimer(timer.id, timer.running ? "pause" : "start");
  }
}

function bindGlobalControls() {
  $("#miniClockToggle").addEventListener("click", toggleMiniClock);
  $("#miniClockPip").addEventListener("click", toggleMiniClockPiP);
  $("#minimizeMiniClock").addEventListener("click", minimizeMiniClock);
  $("#closeMiniClock").addEventListener("click", closeMiniClock);
  $("#fullscreenToggle").addEventListener("click", toggleFullscreen);
  $("#helpButton").addEventListener("click", () => elements.shortcutDialog.showModal());
  $("#closeShortcuts").addEventListener("click", () => elements.shortcutDialog.close());
  elements.shortcutDialog.addEventListener("click", event => {
    if (event.target === elements.shortcutDialog) elements.shortcutDialog.close();
  });
  document.addEventListener("keydown", event => {
    const target = event.target;
    const editing = target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName));
    if (event.key === "Escape") document.body.classList.remove("nav-open");
    if (editing || elements.shortcutDialog.open) return;
    if (event.altKey && /^[1-8]$/.test(event.key)) {
      event.preventDefault();
      navigate(VIEW_IDS[Number(event.key) - 1]);
    } else if (event.key.toLowerCase() === "f" && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      toggleFullscreen();
    } else if (event.key.toLowerCase() === "m" && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      toggleMiniClock();
    } else if (event.key === "?" || (event.shiftKey && event.key === "/")) {
      elements.shortcutDialog.showModal();
    } else if (event.code === "Space" && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      toggleCurrentTool();
    }
  });
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || !["http:", "https:"].includes(location.protocol)) return;
  navigator.serviceWorker.register("./service-worker.js").catch(error => {
    console.error("Could not register the offline app worker.", error);
    showToast("Offline caching could not be enabled. The app still works online.");
  });
}

function initialize() {
  bindNavigation();
  bindCalendar();
  bindMiniClock();
  bindAlarms();
  bindTimers();
  bindFocusAndStopwatch();
  bindWorldClocks();
  bindSettings();
  bindHistory();
  bindGlobalControls();
  applySettings();
  pendingRingtone = state.settings.ringtone;
  startRuntimeWorker();
  syncRuntimeWorker();
  if (stateLoadError) showToast("Saved data could not be read. The app started with fresh settings.");
  if ($("#alarmTime")) {
    const now = new Date();
    now.setMinutes(now.getMinutes() + 1);
    $("#alarmTime").value = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  }
  renderAll();
  updateClock();
  window.setInterval(() => {
    const now = Date.now();
    updateClock(new Date(now));
    updateTimers(now);
    if (Math.floor(now / 1000) !== lastSecondTick) {
      lastSecondTick = Math.floor(now / 1000);
      renderStopwatch(now);
      updateFocus(now);
    }
    checkAlarms(now);
  }, 250);
  document.addEventListener("visibilitychange", () => {
    const now = Date.now();
    updateTimers(now);
    updateFocus(now);
    checkAlarms(now);
  });
  registerServiceWorker();
}

initialize();
