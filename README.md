<div align="center">

  <h1>Clock — All in One</h1>

  <p><strong>A calmer place for the time, timers, and routines that matter.</strong></p>

  <p>
    <a href="https://github.com/bheesham057/Clock-timer-Using-html-css-and-Js">
      <img alt="GitHub repository" src="https://img.shields.io/badge/GitHub-Clock--All--in--One-181717?logo=github&logoColor=white">
    </a>
    <img alt="Vanilla JavaScript" src="https://img.shields.io/badge/JavaScript-Vanilla-f7df1e?logo=javascript&logoColor=111">
    <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?logo=tailwindcss&logoColor=white">
    <img alt="No runtime dependencies" src="https://img.shields.io/badge/Runtime_dependencies-None-6c63ff">
    <img alt="Local-first storage" src="https://img.shields.io/badge/Storage-Local--first-38a889">
  </p>

  <p>
    <a href="#features">Features</a> ·
    <a href="#getting-started">Get started</a> ·
    <a href="#using-the-app">Usage</a> ·
    <a href="#technology">Technology</a> ·
    <a href="#developer">Developer</a>
  </p>
</div>

> **A note on previews:** This repository includes ambient background and clock-face artwork, but does not currently include a screenshot or animated demo of the application. The banner above uses the bundled background image.

## Table of contents

- [Overview](#overview)
- [Features](#features)
- [Getting started](#getting-started)
- [Using the app](#using-the-app)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Privacy, offline use, and browser support](#privacy-offline-use-and-browser-support)
- [Technology](#technology)
- [Project structure](#project-structure)
- [Developer](#developer)
- [Credits](#credits)

## Overview

Clock — All in One is a responsive, browser-based time-management dashboard. It brings a live local clock, alarms, countdowns, a stopwatch, focus sessions, world clocks, and a calendar into one glass-inspired workspace.

The app is **local-first**: your settings, alarms, timers, and activity history are saved in your browser. The application itself has no runtime library or remote-service dependency.

## Features

### 🕰️ Clocks & calendar

- Live digital clock in 12-hour or 24-hour format, with a matching analog clock.
- Local date, weekday, timezone, and time-of-day context.
- Navigable monthly calendar with selectable dates.
- World clock cards for multiple time zones; add and remove cities from the available list.
- Fullscreen clock view.

### ⏰ Alarms & reminders

- Multiple one-time and repeating alarms, with weekday selection, labels, enable/disable, and delete controls.
- Five-minute snooze and a local alarm history.
- Six built-in synthesized ringtones, with preview, saved selection, and adjustable volume.
- Optional browser notifications, subject to browser support and permission.

### ⏳ Timers, stopwatch & focus

- Multiple simultaneous countdown timers with pause, resume, reset, delete, and quick-start presets.
- Stopwatch with laps, pause/resume, and saved lap history.
- Focus, short-break, and long-break sessions with adjustable durations.
- Daily summaries of focus time, completed timers, alarms, and focus sessions.

Countdowns use saved end timestamps rather than relying on a continuously running visual tick. Remaining time is recalculated when the page wakes or is reopened.

### ✨ Personalization & convenience

- Dark glass, light, and AMOLED themes; custom accent color.
- Included or gradient backgrounds, plus a custom image upload.
- Adjustable glass opacity, background blur and dimming, clock format, animation, and compact layout.
- Draggable, minimizable in-page mini clock with saved position.
- Optional Picture-in-Picture clock, when the browser supports the API.
- Keyboard shortcuts, sound controls, and a clear-data option.

## Getting started

### Requirements

- A modern browser with JavaScript enabled.
- Python 3 (or another static HTTP server) to run locally and enable service-worker features.
- Node.js and npm **only** if you want to rebuild the Tailwind utility stylesheet.

### Run the app

1. Clone or download this repository.
2. From the project directory, start a local web server:

   ```sh
   python3 -m http.server 8000
   ```

3. Open [http://localhost:8000](http://localhost:8000).

The app can also be opened as a local HTML file, but service workers and offline caching require a secure context such as `localhost` or HTTPS.

### Rebuild Tailwind utilities

The compiled stylesheet is committed with the project, so Node.js is not needed just to run the app. If you change Tailwind utility classes, rebuild it with:

```sh
npm ci
npm run build:css
```

This writes `tailwind.generated.css`, which the app loads locally.

## Using the app

1. **Overview:** Check the live clock, today’s summary, upcoming alarms, calendar, focus session, and quick timers.
2. **Alarms:** Choose a time and optional label; select repeat days for a recurring alarm, then add it. Use the alarm card to enable, disable, or remove it.
3. **Timers:** Enter a name and duration, then add the countdown. Use its controls to pause, resume, reset, or delete it.
4. **Stopwatch:** Start timing, add laps while it runs, and pause or reset when finished.
5. **Focus:** Choose a focus or break mode, adjust durations in Settings on the Focus page, then start the session.
6. **World clock:** Add a city from the time-zone selector and remove it from its card when it is no longer needed.
7. **Personalize:** Open Settings to update themes, backgrounds, appearance, notifications, and ringtone preferences.
8. **Floating clock:** Open the mini clock from the header. Drag it by its title bar, minimize it, or close it. Use its floating-window control—or the Settings button—to request Picture-in-Picture.
9. **About:** Visit the About page for developer and project links.

Use **Clear all local data** in Settings to remove the app’s saved preferences and activity from this browser. The confirmation prompt cannot be undone.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt` + `1` … `8` | Open Overview, Alarms, Timers, Stopwatch, Focus, World clock, Settings, or About |
| `F` | Toggle fullscreen |
| `M` | Show or hide the in-page mini clock |
| `Space` | Start or pause the current Stopwatch or Focus tool; on the Timers page, toggle the first unfinished timer |
| `?` | Open the shortcut list |
| `Esc` | Close the mobile navigation drawer |

Shortcuts are ignored while focus is in an input, select, or text area.

## Privacy, offline use, and browser support

- **Local storage:** Settings, alarms, countdowns, stopwatch state, focus preferences, and activity history are stored in browser `localStorage`. Data is not sent to an application server.
- **Offline shell:** On a supported origin, the service worker caches the app shell and bundled image assets after the first successful load. Custom backgrounds are kept in local storage and are not part of the service-worker asset cache.
- **Background timers:** A dedicated Web Worker schedules best-effort deadline wake-ups while the page is open. Browser throttling, device sleep, and operating-system power management may delay callbacks; timestamp-based calculations keep displayed countdowns accurate when execution resumes.
- **Alarms:** Alarms, sounds, and notifications require this page to remain open. A regular web page cannot reliably schedule an alarm after it has been closed.
- **Picture-in-Picture:** Floating video PiP depends on browser support, HTTPS or `localhost`, and a direct user action. The browser controls the PiP window and may close it when the source page navigates or closes. The draggable in-page mini clock is the fallback.
- **Notifications & audio:** Notifications require browser permission. Audio playback may require a user interaction and is subject to browser audio policies.

## Technology

| Technology | Role |
| --- | --- |
| HTML5 | Application structure and accessible controls |
| Vanilla JavaScript | Clock, alarm, timer, focus, calendar, settings, and persistence logic |
| CSS | Responsive glass UI, themes, animations, and layout |
| Tailwind CSS 4 | Locally compiled utility classes |
| Web Worker | Best-effort deadline wake-ups while the page is open |
| Service Worker & Cache API | Offline app-shell caching on supported origins |
| Web Audio API | Synthesized, adjustable alarm ringtones |
| Notifications API | Optional browser notifications |
| Canvas capture & Picture-in-Picture APIs | Optional floating clock window |
| `localStorage` | Local preferences, alarms, timers, and history |

There are no JavaScript runtime package dependencies. The Tailwind CLI and Tailwind CSS are development dependencies used only to rebuild the compiled utility stylesheet.

## Project structure

```text
.
├── index.html              # App shell, navigation, views, and controls
├── index.js                # Vanilla JavaScript application and local state
├── index.css               # Liquid Glass styling, themes, and responsive layout
├── tailwind.input.css      # Tailwind CSS source configuration
├── tailwind.generated.css  # Compiled, locally served Tailwind utilities
├── runtime-worker.js       # In-page deadline scheduling worker
├── service-worker.js       # Offline app-shell caching
├── bg.jpg                  # Included ambient background artwork
├── clock.png               # Clock icon
├── clockcopy.png           # Included clock-face artwork
├── package.json            # Tailwind build script and development dependencies
├── package-lock.json       # Locked development dependency versions
└── README.md
```

## Developer

### Bheesham Shastri

Developer and creator of **Clock — All in One**.

- **GitHub:** [@bheesham057](https://github.com/bheesham057)
- **Projects:** [GitHub repositories](https://github.com/bheesham057?tab=repositories)
- **This project:** [Clock-timer-Using-html-css-and-Js](https://github.com/bheesham057/Clock-Timer-All-In-One)

GitHub is the verified developer profile and project link available for this repository; no other social profiles are listed here.

## Credits

Created by **Bheesham Shastri**. The project retains its bundled clock and ambient-background image assets. Tailwind utility CSS is compiled locally for use without a runtime CDN.

---

<div align="center">
  <sub>Make time for what matters. ✦</sub>
</div>
