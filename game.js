/* ==========================================================================
   APEX SIM — Realistic 2D Physics Car Driving Simulator
   Pure Vanilla JavaScript + HTML5 Canvas + Web Audio API
   ========================================================================== */

(() => {
  "use strict";

  if (!CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      const rad = Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2);
      this.moveTo(x + rad, y);
      this.arcTo(x + w, y, x + w, y + h, rad);
      this.arcTo(x + w, y + h, x, y + h, rad);
      this.arcTo(x, y + h, x, y, rad);
      this.arcTo(x, y, x + w, y, rad);
      this.closePath();
      return this;
    };
  }

  // ------------------------------------------------------------------------
  // Configuration & Vehicle Specs
  // ------------------------------------------------------------------------
  const WORLD_W = 3200;
  const WORLD_H = 2400;
  const PIXELS_PER_KMH = 3.2; // 768 px/s ~= 240 km/h
  const GEAR_RATIOS = [0, 3.4, 2.35, 1.72, 1.32, 1.04, 0.85];
  const GEAR_MAX_KMH = [0, 52, 92, 136, 178, 218, 268];

  const VEHICLES = {
    apex: {
      id: "apex",
      name: "Apex GT-R Coupe",
      color: "#ff4d4d",
      accent: "#ffffff",
      spoiler: true,
      width: 24,
      length: 48,
      maxSpeed: 780,
      accel: 560,
      reverseAccel: 300,
      brakeForce: 850,
      steerSpeed: 3.1,
      lateralGrip: 9.4,
      driftGrip: 2.35,
      offroadPenalty: 0.52,
      nitroPower: 1.42
    },
    veloce: {
      id: "veloce",
      name: "Veloce Drift RS",
      color: "#f59e0b",
      accent: "#111827",
      spoiler: true,
      width: 24,
      length: 47,
      maxSpeed: 725,
      accel: 605,
      reverseAccel: 310,
      brakeForce: 780,
      steerSpeed: 3.55,
      lateralGrip: 6.5,
      driftGrip: 1.6,
      offroadPenalty: 0.48,
      nitroPower: 1.48
    },
    terra: {
      id: "terra",
      name: "Terra Rally 4x4",
      color: "#22c55e",
      accent: "#eab308",
      spoiler: false,
      width: 27,
      length: 51,
      maxSpeed: 685,
      accel: 515,
      reverseAccel: 325,
      brakeForce: 820,
      steerSpeed: 2.85,
      lateralGrip: 10.8,
      driftGrip: 3.35,
      offroadPenalty: 0.89,
      nitroPower: 1.34
    }
  };

  // ------------------------------------------------------------------------
  // DOM References
  // ------------------------------------------------------------------------
  const canvas = document.getElementById("simCanvas");
  const ctx = canvas.getContext("2d");
  const minimapCanvas = document.getElementById("minimapCanvas");
  const mctx = minimapCanvas.getContext("2d");

  const ui = {
    modeSubtitle: document.getElementById("modeSubtitle"),
    telePrimaryLabel: document.getElementById("telePrimaryLabel"),
    telePrimaryVal: document.getElementById("telePrimaryVal"),
    teleSecondaryLabel: document.getElementById("teleSecondaryLabel"),
    teleSecondaryVal: document.getElementById("teleSecondaryVal"),
    teleSurface: document.getElementById("teleSurface"),
    teleTireTemp: document.getElementById("teleTireTemp"),
    coordDisplay: document.getElementById("coordDisplay"),
    rpmGauge: document.getElementById("rpmGauge"),
    rpmValue: document.getElementById("rpmValue"),
    speedGauge: document.getElementById("speedGauge"),
    speedValue: document.getElementById("speedValue"),
    gearValue: document.getElementById("gearValue"),
    transModeLabel: document.getElementById("transModeLabel"),
    gForceDot: document.getElementById("gForceDot"),
    gForceVal: document.getElementById("gForceVal"),
    nitroBar: document.getElementById("nitroBar"),
    fuelBar: document.getElementById("fuelBar"),
    healthBar: document.getElementById("healthBar"),
    lampLights: document.getElementById("lampLights"),
    lampHandbrake: document.getElementById("lampHandbrake"),
    lampAbs: document.getElementById("lampAbs"),
    lampWet: document.getElementById("lampWet"),
    eventToast: document.getElementById("eventToast"),
    garageModal: document.getElementById("garageModal"),
    btnTrans: document.getElementById("btnTrans"),
    btnWeather: document.getElementById("btnWeather"),
    btnLights: document.getElementById("btnLights"),
    btnNight: document.getElementById("btnNight"),
    btnAudio: document.getElementById("btnAudio"),
    btnResetCar: document.getElementById("btnResetCar"),
    btnGarage: document.getElementById("btnGarage"),
    btnCloseModal: document.getElementById("btnCloseModal"),
    btnStartDrive: document.getElementById("btnStartDrive")
  };

  // ------------------------------------------------------------------------
  // Input State (Keyboard + Touch)
  // ------------------------------------------------------------------------
  const keys = {
    gas: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false
  };

  const keyMap = {
    KeyW: "gas",
    ArrowUp: "gas",
    KeyS: "brake",
    ArrowDown: "brake",
    KeyA: "left",
    ArrowLeft: "left",
    KeyD: "right",
    ArrowRight: "right",
    Space: "handbrake",
    ShiftLeft: "nitro",
    ShiftRight: "nitro"
  };

  // ------------------------------------------------------------------------
  // Multi-Layered Web Audio Engine
  // ------------------------------------------------------------------------
  class SimAudio {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.started = false;
      this.engineOsc1 = null;
      this.engineOsc2 = null;
      this.engineGain = null;
      this.engineFilter = null;
      this.tireGain = null;
      this.rainGain = null;
      this.curbGain = null;
    }

    init() {
      if (this.started) return;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();

      // Harmonic dual-oscillator engine
      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = "sawtooth";
      this.engineOsc1.frequency.value = 52;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = "triangle";
      this.engineOsc2.frequency.value = 26;

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = "lowpass";
      this.engineFilter.frequency.value = 240;
      this.engineFilter.Q.value = 2.2;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc1.start();
      this.engineOsc2.start();

      // Shared white noise buffer for tire screech & rain hiss
      const bufferSize = this.ctx.sampleRate * 1.5;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      // Tire screech
      const tireNoise = this.ctx.createBufferSource();
      tireNoise.buffer = noiseBuffer;
      tireNoise.loop = true;

      const tireFilter = this.ctx.createBiquadFilter();
      tireFilter.type = "bandpass";
      tireFilter.frequency.value = 1120;
      tireFilter.Q.value = 4.2;

      this.tireGain = this.ctx.createGain();
      this.tireGain.gain.value = 0;
      tireNoise.connect(tireFilter);
      tireFilter.connect(this.tireGain);
      this.tireGain.connect(this.ctx.destination);
      tireNoise.start();

      // Rain ambience
      const rainNoise = this.ctx.createBufferSource();
      rainNoise.buffer = noiseBuffer;
      rainNoise.loop = true;

      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = "highpass";
      rainFilter.frequency.value = 1600;

      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainNoise.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.ctx.destination);
      rainNoise.start();

      // Curb rumble oscillator
      const curbOsc = this.ctx.createOscillator();
      curbOsc.type = "square";
      curbOsc.frequency.value = 34;
      this.curbGain = this.ctx.createGain();
      this.curbGain.gain.value = 0;
      curbOsc.connect(this.curbGain);
      this.curbGain.connect(this.ctx.destination);
      curbOsc.start();

      this.started = true;
      ui.btnAudio.classList.add("is-on");
    }

    toggle() {
      if (!this.started) this.init();
      this.enabled = !this.enabled;
      ui.btnAudio.classList.toggle("is-on", this.enabled);
      if (!this.enabled && this.ctx) {
        const t = this.ctx.currentTime;
        this.engineGain.gain.setTargetAtTime(0, t, 0.05);
        this.tireGain.gain.setTargetAtTime(0, t, 0.05);
        this.rainGain.gain.setTargetAtTime(0, t, 0.05);
        this.curbGain.gain.setTargetAtTime(0, t, 0.05);
      }
    }

    update(rpmNorm, throttle, slipNorm, onCurb, speedKmh, rainMode, isPaused) {
      if (!this.started || !this.ctx) return;
      if (this.ctx.state === "suspended") this.ctx.resume();

      const now = this.ctx.currentTime;
      if (!this.enabled || isPaused) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.05);
        this.tireGain.gain.setTargetAtTime(0, now, 0.05);
        this.rainGain.gain.setTargetAtTime(0, now, 0.05);
        this.curbGain.gain.setTargetAtTime(0, now, 0.05);
        return;
      }

      const freq = 46 + rpmNorm * 165;
      this.engineOsc1.frequency.setTargetAtTime(freq, now, 0.035);
      this.engineOsc2.frequency.setTargetAtTime(freq * 0.5, now, 0.035);
      this.engineFilter.frequency.setTargetAtTime(210 + rpmNorm * 880, now, 0.045);
      this.engineGain.gain.setTargetAtTime(0.032 + (throttle ? 0.034 : 0.008), now, 0.05);

      const wetScreechMult = rainMode ? 0.45 : 1.0;
      const screech = Math.min(0.085, Math.max(0, (slipNorm - 0.32) * 0.14 * wetScreechMult));
      this.tireGain.gain.setTargetAtTime(screech, now, 0.04);

      this.rainGain.gain.setTargetAtTime(rainMode ? 0.022 : 0, now, 0.12);
      this.curbGain.gain.setTargetAtTime(onCurb && speedKmh > 25 ? 0.025 : 0, now, 0.03);
    }

    playShiftPop() {
      this.playTone(92, 0.07, "triangle", 0.06);
    }

    playTone(freq = 660, duration = 0.14, type = "triangle", vol = 0.08) {
      if (!this.started || !this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }
  }

  const audio = new SimAudio();

  // ------------------------------------------------------------------------
  // World & Map Definitions
  // ------------------------------------------------------------------------
  const worlds = { circuit: null, city: null, drift: null };

  function buildCircuitWorld() {
    const trackPoints = [
      { x: 900, y: 420 },
      { x: 2150, y: 420 },
      { x: 2620, y: 620 },
      { x: 2740, y: 1020 },
      { x: 2560, y: 1460 },
      { x: 2100, y: 1580 },
      { x: 1780, y: 1300 },
      { x: 1380, y: 1320 },
      { x: 1180, y: 1760 },
      { x: 700, y: 1840 },
      { x: 440, y: 1480 },
      { x: 460, y: 780 },
      { x: 640, y: 480 }
    ];

    const checkpoints = [
      { x: 1550, y: 420, radius: 130, label: "SECTOR 1" },
      { x: 2680, y: 1180, radius: 130, label: "SECTOR 2" },
      { x: 1380, y: 1320, radius: 130, label: "SECTOR 3" },
      { x: 455, y: 1120, radius: 130, label: "FINAL SECTOR" }
    ];

    const pitZone = { x: 1120, y: 270, w: 260, h: 76 };

    const obstacles = [
      { x: 1180, y: 120, w: 460, h: 95, type: "stand", label: "MAIN GRANDSTAND" },
      { x: 1500, y: 820, w: 320, h: 160, type: "building", label: "RACE CONTROL" }
    ];

    const trees = [
      { x: 210, y: 310, r: 34 }, { x: 230, y: 980, r: 38 }, { x: 200, y: 1720, r: 42 },
      { x: 1550, y: 2060, r: 36 }, { x: 2880, y: 420, r: 40 }, { x: 2940, y: 1680, r: 38 },
      { x: 1960, y: 940, r: 32 }, { x: 840, y: 980, r: 35 }, { x: 860, y: 1380, r: 30 }
    ];

    const lamps = [
      { x: 1100, y: 325 }, { x: 1550, y: 325 }, { x: 2000, y: 325 },
      { x: 2740, y: 820 }, { x: 2450, y: 1640 }, { x: 1180, y: 1880 }, { x: 350, y: 1150 }
    ];

    return {
      id: "circuit",
      title: "GRAND PRIX CIRCUIT",
      trackPoints,
      trackWidth: 185,
      checkpoints,
      startLine: { x: 1280, y: 420, angle: 0 },
      pitZone,
      obstacles,
      trees,
      lamps,
      trafficLights: [],
      spawn: { x: 1220, y: 420, angle: 0 },
      aiLoop: trackPoints
    };
  }

  function buildCityWorld() {
    const hRoads = [420, 1080, 1780];
    const vRoads = [540, 1340, 2140, 2760];
    const roadWidth = 170;

    const obstacles = [
      { x: 690, y: 560, w: 490, h: 370, type: "building", label: "CENTRAL PLAZA" },
      { x: 1490, y: 560, w: 490, h: 370, type: "building", label: "APEX TOWER" },
      { x: 2290, y: 560, w: 320, h: 370, type: "building", label: "TECH LABS" },
      { x: 690, y: 1220, w: 490, h: 410, type: "building", label: "METRO MALL" },
      { x: 2290, y: 1220, w: 320, h: 410, type: "building", label: "CITY HALL" }
    ];

    const pitZone = { x: 1580, y: 1290, w: 280, h: 110 };

    const trees = [
      { x: 1540, y: 1520, r: 30 }, { x: 1700, y: 1550, r: 34 },
      { x: 1890, y: 1510, r: 30 }, { x: 320, y: 740, r: 36 },
      { x: 320, y: 1440, r: 34 }, { x: 2980, y: 800, r: 38 }
    ];

    const lamps = [];
    const trafficLights = [];
    for (const vx of vRoads) {
      for (const hy of hRoads) {
        lamps.push({ x: vx - 105, y: hy - 105 });
        trafficLights.push({
          x: vx,
          y: hy,
          phaseOffset: ((vx + hy) % 9) * 1.1
        });
      }
    }

    const aiLoop = [
      { x: 540, y: 420 },
      { x: 2760, y: 420 },
      { x: 2760, y: 1780 },
      { x: 540, y: 1780 }
    ];

    return {
      id: "city",
      title: "CITY & HIGHWAY CRUISE",
      hRoads,
      vRoads,
      roadWidth,
      pitZone,
      obstacles,
      trees,
      lamps,
      trafficLights,
      spawn: { x: 920, y: 1080, angle: 0 },
      aiLoop
    };
  }

  function buildDriftWorld() {
    const pad = { x: 450, y: 350, w: 2300, h: 1700 };
    const pitZone = { x: 520, y: 420, w: 240, h: 90 };

    const driftZones = [
      { x: 1120, y: 880, r: 150, label: "APEX ZONE A" },
      { x: 2040, y: 880, r: 150, label: "APEX ZONE B" },
      { x: 1580, y: 1520, r: 190, label: "DONUT RING" }
    ];

    const cones = [];
    for (let i = 0; i < 8; i++) {
      cones.push({ x: 960 + i * 175, y: 1200, vx: 0, vy: 0, r: 11 });
    }
    for (let a = 0; a < 10; a++) {
      const ang = (a / 10) * Math.PI * 2;
      cones.push({
        x: 1580 + Math.cos(ang) * 235,
        y: 1520 + Math.sin(ang) * 235,
        vx: 0,
        vy: 0,
        r: 11
      });
    }

    const lamps = [
      { x: 520, y: 420 }, { x: 2680, y: 420 },
      { x: 520, y: 1980 }, { x: 2680, y: 1980 },
      { x: 1580, y: 1200 }
    ];

    return {
      id: "drift",
      title: "GYMKHANA DRIFT ARENA",
      pad,
      pitZone,
      driftZones,
      cones,
      obstacles: [],
      trees: [],
      lamps,
      trafficLights: [],
      spawn: { x: 820, y: 1200, angle: 0 },
      aiLoop: []
    };
  }

  worlds.circuit = buildCircuitWorld();
  worlds.city = buildCityWorld();
  worlds.drift = buildDriftWorld();

  // ------------------------------------------------------------------------
  // Simulation State
  // ------------------------------------------------------------------------
  const raindrops = Array.from({ length: 140 }, () => ({
    x: Math.random() * 1920,
    y: Math.random() * 1080,
    len: 14 + Math.random() * 14,
    speed: 680 + Math.random() * 260
  }));

  const state = {
    mode: "circuit",
    carType: "apex",
    nightMode: false,
    rainMode: false,
    headlights: true,
    manualTrans: false,
    paused: true,
    time: 0,

    car: {
      x: 1220,
      y: 420,
      vx: 0,
      vy: 0,
      angle: 0,
      angVel: 0,
      steerAngle: 0,
      fwdSpeed: 0,
      latSpeed: 0,
      longG: 0,
      latG: 0,
      rpm: 850,
      gear: "N",
      gearIndex: 0, // 0 = N, -1 = R, 1..6 = Forward gears
      tireTemp: 62,
      fuel: 100,
      health: 100,
      nitro: 100,
      isDrifting: false,
      isBraking: false,
      isReversing: false
    },

    cam: { x: 1220, y: 420, zoom: 1, shake: 0 },

    skidMarks: [],
    particles: [],
    aiCars: [],

    currentLapTime: 0,
    bestLapTime: Number(localStorage.getItem("apex_best_lap") || 0),
    nextCheckpoint: 0,
    lapsCompleted: 0,

    distanceMeters: 0,
    topSpeedKmh: 0,

    driftScore: 0,
    driftMultiplier: 1,
    bestDriftScore: Number(localStorage.getItem("apex_best_drift") || 0),
    activeDriftCombo: 0,

    toastTimer: 0
  };

  // ------------------------------------------------------------------------
  // Geometry & Surface Helpers
  // ------------------------------------------------------------------------
  function distToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - ax, py - ay);
    let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  function getSurfaceAt(x, y) {
    const world = worlds[state.mode];

    if (state.mode === "circuit") {
      const pts = world.trackPoints;
      let minDist = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const d = distToSegment(x, y, a.x, a.y, b.x, b.y);
        if (d < minDist) minDist = d;
      }
      const half = world.trackWidth * 0.5;
      if (minDist <= half - 10) return "ASPHALT";
      if (minDist <= half + 12) return "CURB";
      if (minDist <= half + 48) return "GRAVEL";
      return "GRASS";
    }

    if (state.mode === "city") {
      const half = world.roadWidth * 0.5;
      for (const hy of world.hRoads) {
        if (Math.abs(y - hy) <= half) return "ASPHALT";
      }
      for (const vx of world.vRoads) {
        if (Math.abs(x - vx) <= half) return "ASPHALT";
      }
      return "GRASS";
    }

    if (state.mode === "drift") {
      const p = world.pad;
      if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) {
        return "ASPHALT";
      }
      return "GRAVEL";
    }

    return "ASPHALT";
  }

  function isInsideRect(x, y, rect) {
    return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  }

  function getTrafficLightState(light) {
    // 14s cycle: 0..6s NS Green, 6..7.5s NS Amber, 7.5..12.5s EW Green, 12.5..14s EW Amber
    const cycle = (state.time + light.phaseOffset) % 14;
    if (cycle < 6.0) return { ns: "green", ew: "red" };
    if (cycle < 7.5) return { ns: "amber", ew: "red" };
    if (cycle < 12.5) return { ns: "red", ew: "green" };
    return { ns: "red", ew: "amber" };
  }

  // ------------------------------------------------------------------------
  // Mode & Vehicle Switching
  // ------------------------------------------------------------------------
  function showToast(msg, duration = 2.1) {
    ui.eventToast.textContent = msg;
    ui.eventToast.classList.add("visible");
    state.toastTimer = duration;
  }

  function spawnAICars() {
    state.aiCars = [];
    const world = worlds[state.mode];
    if (!world.aiLoop || world.aiLoop.length === 0) return;

    const count = state.mode === "circuit" ? 2 : 3;
    const colors = ["#38bdf8", "#e879f9", "#fb7185"];
    for (let i = 0; i < count; i++) {
      const wpIdx = (i * 3 + 1) % world.aiLoop.length;
      const wp = world.aiLoop[wpIdx];
      const nextWp = world.aiLoop[(wpIdx + 1) % world.aiLoop.length];
      state.aiCars.push({
        x: wp.x,
        y: wp.y,
        angle: Math.atan2(nextWp.y - wp.y, nextWp.x - wp.x),
        speed: 240 + i * 45,
        maxSpeed: state.mode === "circuit" ? 415 + i * 45 : 250 + i * 30,
        wpIndex: (wpIdx + 1) % world.aiLoop.length,
        color: colors[i % colors.length],
        width: 23,
        length: 46,
        braking: false
      });
    }
  }

  function resetCar() {
    const world = worlds[state.mode];
    const c = state.car;
    c.x = world.spawn.x;
    c.y = world.spawn.y;
    c.angle = world.spawn.angle;
    c.vx = 0;
    c.vy = 0;
    c.angVel = 0;
    c.steerAngle = 0;
    c.fwdSpeed = 0;
    c.latSpeed = 0;
    c.longG = 0;
    c.latG = 0;
    c.gearIndex = state.manualTrans ? 1 : 0;
    c.gear = state.manualTrans ? "1" : "N";
    c.tireTemp = 65;
    c.fuel = 100;
    c.health = 100;
    c.nitro = 100;

    state.cam.x = c.x;
    state.cam.y = c.y;
    state.cam.shake = 0;
    state.skidMarks = [];
    state.particles = [];
    state.nextCheckpoint = 0;
    state.currentLapTime = 0;
    state.activeDriftCombo = 0;
    state.driftMultiplier = 1;
  }

  function setMode(modeName) {
    state.mode = modeName;
    if (modeName === "drift") {
      worlds.drift = buildDriftWorld();
    }

    document.querySelectorAll(".mode-tabs .hud-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === modeName);
    });

    const world = worlds[modeName];
    ui.modeSubtitle.textContent = world.title;

    if (modeName === "circuit") {
      ui.telePrimaryLabel.textContent = "LAP TIME";
      ui.teleSecondaryLabel.textContent = "BEST LAP";
      ui.teleSecondaryVal.textContent = state.bestLapTime ? formatTime(state.bestLapTime) : "--:--.--";
    } else if (modeName === "city") {
      ui.telePrimaryLabel.textContent = "DISTANCE";
      ui.teleSecondaryLabel.textContent = "TOP SPEED";
    } else {
      ui.telePrimaryLabel.textContent = "DRIFT SCORE";
      ui.teleSecondaryLabel.textContent = "BEST DRIFT";
      ui.teleSecondaryVal.textContent = Math.floor(state.bestDriftScore).toLocaleString();
    }

    resetCar();
    spawnAICars();
    showToast(`LOADED: ${world.title}`);
  }

  function setVehicle(carId) {
    state.carType = carId;
    document.querySelectorAll(".car-option").forEach((el) => {
      el.classList.toggle("active", el.dataset.car === carId);
    });
    showToast(`VEHICLE: ${VEHICLES[carId].name.toUpperCase()}`);
  }

  function shiftGear(delta) {
    if (!state.manualTrans) {
      state.manualTrans = true;
      ui.btnTrans.textContent = "MAN";
      ui.btnTrans.classList.add("active");
      ui.transModeLabel.textContent = "MAN";
    }
    const c = state.car;
    const prev = c.gearIndex;
    c.gearIndex = Math.max(-1, Math.min(6, c.gearIndex + delta));
    if (c.gearIndex !== prev) audio.playShiftPop();
  }

  // ------------------------------------------------------------------------
  // Formatting
  // ------------------------------------------------------------------------
  function formatTime(ms) {
    const totalSec = ms / 1000;
    const mins = Math.floor(totalSec / 60);
    const secs = Math.floor(totalSec % 60);
    const hundredths = Math.floor((ms % 1000) / 10);
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(hundredths).padStart(2, "0")}`;
  }

  // ------------------------------------------------------------------------
  // Particles & Skid Marks
  // ------------------------------------------------------------------------
  function spawnParticle(x, y, vx, vy, color, size, life) {
    if (state.particles.length > 320) state.particles.shift();
    state.particles.push({ x, y, vx, vy, color, size, life, maxLife: life });
  }

  function addSkidMark(x1, y1, x2, y2, alpha) {
    if (state.skidMarks.length > 800) state.skidMarks.shift();
    state.skidMarks.push({ x1, y1, x2, y2, alpha });
  }

  // ------------------------------------------------------------------------
  // Realistic Physics Update
  // ------------------------------------------------------------------------
  function updatePhysics(dt) {
    const spec = VEHICLES[state.carType];
    const c = state.car;
    const world = worlds[state.mode];
    const surface = getSurfaceAt(c.x, c.y);

    // Steering angle ramps more gently at higher speeds for stability
    const kmhPre = Math.abs(c.fwdSpeed) / PIXELS_PER_KMH;
    const highSpeedSteerDamp = Math.max(0.55, 1 - kmhPre / 380);
    const steerInput = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const targetSteer = steerInput * 0.52 * highSpeedSteerDamp;
    c.steerAngle += (targetSteer - c.steerAngle) * Math.min(1, dt * 13);

    const cosA = Math.cos(c.angle);
    const sinA = Math.sin(c.angle);
    let fwd = c.vx * cosA + c.vy * sinA;
    let lat = -c.vx * sinA + c.vy * cosA;
    const prevFwd = fwd;
    const prevLat = lat;

    // Tire temperature & Pacejka-inspired grip curve
    const tempGripBonus =
      c.tireTemp >= 72 && c.tireTemp <= 102 ? 1.06 :
      c.tireTemp < 58 ? 0.92 :
      c.tireTemp > 112 ? 0.91 : 1.0;

    const wetGripMult = state.rainMode && (surface === "ASPHALT" || surface === "CURB") ? 0.76 : 1.0;

    const surfaceGripMult =
      (surface === "ASPHALT" ? 1.0 :
      surface === "CURB" ? 0.92 :
      surface === "GRAVEL" ? (0.68 + (spec.offroadPenalty - 0.5) * 0.4) :
      spec.offroadPenalty) * tempGripBonus * wetGripMult;

    const usingNitro = keys.nitro && c.nitro > 1 && keys.gas && c.fuel > 0;
    if (usingNitro) {
      c.nitro = Math.max(0, c.nitro - dt * 28);
    } else {
      c.nitro = Math.min(100, c.nitro + dt * 5.2);
    }

    // Torque curve based on current RPM (peaks around 4500-6800 RPM)
    const rpmFactor = Math.min(1.15, Math.max(0.62, 0.68 + ((c.rpm - 1000) / 5600) * 0.48));
    const damageFactor = 0.65 + (c.health / 100) * 0.35;
    const accelPower = spec.accel * rpmFactor * damageFactor * (usingNitro ? spec.nitroPower : 1) * surfaceGripMult;

    c.isBraking = false;
    c.isReversing = false;

    // Gearbox drive logic (Manual vs Auto)
    if (state.manualTrans) {
      if (keys.gas && c.fuel > 0) {
        if (c.gearIndex === -1) {
          fwd -= spec.reverseAccel * dt;
          c.isReversing = true;
        } else if (c.gearIndex >= 1) {
          const gearMax = (GEAR_MAX_KMH[c.gearIndex] * PIXELS_PER_KMH) * (usingNitro ? 1.15 : 1);
          const ratioBoost = Math.min(1.35, 0.72 + GEAR_RATIOS[c.gearIndex] * 0.18);
          if (fwd < gearMax) {
            fwd += accelPower * ratioBoost * dt;
          } else {
            // Rev limiter bounce
            fwd -= 40 * dt;
          }
          c.fuel = Math.max(0, c.fuel - dt * 0.58);
        }
      } else if (keys.brake) {
        if (fwd > 18) {
          // ABS prevents full lockup on slick/dry surfaces
          const absPulse = 0.92 + Math.sin(state.time * 42) * 0.08;
          fwd -= spec.brakeForce * surfaceGripMult * absPulse * dt;
          c.isBraking = true;
        } else if (c.gearIndex === -1 && c.fuel > 0) {
          fwd -= spec.reverseAccel * dt;
          c.isReversing = true;
        } else {
          fwd = Math.max(0, fwd - spec.brakeForce * 0.6 * dt);
          c.isBraking = true;
        }
      } else if (c.gearIndex >= 1 && fwd > 25) {
        // Engine braking when off throttle in gear
        fwd -= (45 + GEAR_RATIOS[c.gearIndex] * 22) * dt;
      }
    } else {
      // Automatic Gearbox
      if (keys.gas && c.fuel > 0) {
        fwd += accelPower * dt;
        c.fuel = Math.max(0, c.fuel - dt * 0.55);
      } else if (keys.brake) {
        if (fwd > 22) {
          const absPulse = 0.92 + Math.sin(state.time * 42) * 0.08;
          fwd -= spec.brakeForce * surfaceGripMult * absPulse * dt;
          c.isBraking = true;
        } else if (c.fuel > 0) {
          fwd -= spec.reverseAccel * dt;
          c.isReversing = true;
        }
      }
    }

    if (keys.handbrake) {
      fwd *= Math.exp(-2.1 * dt);
      c.isBraking = true;
    }

    // Aerodynamic + rolling + wet drag
    const dragRate = keys.gas ? 0.38 : 1.05;
    const offroadDrag = surface === "GRASS" ? (1 - spec.offroadPenalty) * 2.8 : surface === "GRAVEL" ? 0.72 : 0;
    const wetDrag = state.rainMode ? 0.14 : 0;
    fwd *= Math.exp(-(dragRate + offroadDrag + wetDrag) * dt);

    const topFwd = spec.maxSpeed * (usingNitro ? 1.18 : 1) * (surface === "GRASS" ? spec.offroadPenalty : 1) * damageFactor;
    const topRev = -spec.maxSpeed * 0.34;
    fwd = Math.max(topRev, Math.min(topFwd, fwd));

    // Weight transfer influences cornering turn-in & rear stability
    const weightTransferTurn = c.isBraking ? 1.18 : (keys.gas ? 0.92 : 1.0);
    const speedFactor = Math.min(1, Math.abs(fwd) / 145);
    const dirSign = fwd >= -5 ? 1 : -1;
    const handbrakeTurnBoost = keys.handbrake ? 1.38 : 1.0;
    const targetAngVel = steerInput * spec.steerSpeed * speedFactor * dirSign * handbrakeTurnBoost * weightTransferTurn * highSpeedSteerDamp;
    c.angVel += (targetAngVel - c.angVel) * Math.min(1, dt * 11.5);
    c.angle += c.angVel * dt;

    // Lateral grip (trail-braking loosens rear slightly; rain loosens further)
    const brakeSlipMult = c.isBraking ? 0.84 : 1.0;
    const grip = (keys.handbrake ? spec.driftGrip : spec.lateralGrip) * surfaceGripMult * brakeSlipMult;
    lat *= Math.exp(-grip * dt);

    // Compute G-forces (smoothed)
    const rawLongG = (fwd - prevFwd) / (Math.max(0.001, dt) * 260);
    const rawLatG = ((lat - prevLat) + fwd * c.angVel * dt) / (Math.max(0.001, dt) * 260);
    c.longG += (Math.max(-2.2, Math.min(2.2, rawLongG)) - c.longG) * Math.min(1, dt * 10);
    c.latG += (Math.max(-2.2, Math.min(2.2, rawLatG)) - c.latG) * Math.min(1, dt * 10);

    // Reconstruct world velocity & integrate position
    const newCos = Math.cos(c.angle);
    const newSin = Math.sin(c.angle);
    const prevX = c.x;
    const prevY = c.y;

    c.vx = fwd * newCos - lat * newSin;
    c.vy = fwd * newSin + lat * newCos;
    c.fwdSpeed = fwd;
    c.latSpeed = lat;

    c.x += c.vx * dt;
    c.y += c.vy * dt;

    // World Boundary Collision
    const margin = 35;
    if (c.x < margin) { c.x = margin; c.vx *= -0.35; state.cam.shake = 5; }
    if (c.x > WORLD_W - margin) { c.x = WORLD_W - margin; c.vx *= -0.35; state.cam.shake = 5; }
    if (c.y < margin) { c.y = margin; c.vy *= -0.35; state.cam.shake = 5; }
    if (c.y > WORLD_H - margin) { c.y = WORLD_H - margin; c.vy *= -0.35; state.cam.shake = 5; }

    // Collisions with Obstacles
    const carRadius = spec.width * 0.72;
    for (const obs of world.obstacles) {
      const closestX = Math.max(obs.x, Math.min(c.x, obs.x + obs.w));
      const closestY = Math.max(obs.y, Math.min(c.y, obs.y + obs.h));
      const dx = c.x - closestX;
      const dy = c.y - closestY;
      const dist = Math.hypot(dx, dy);
      if (dist < carRadius) {
        const nx = dist > 0.001 ? dx / dist : 0;
        const ny = dist > 0.001 ? dy / dist : -1;
        c.x = closestX + nx * carRadius;
        c.y = closestY + ny * carRadius;

        const impactSpeed = Math.hypot(c.vx, c.vy);
        c.vx = (c.vx - 1.45 * (c.vx * nx + c.vy * ny) * nx) * 0.52;
        c.vy = (c.vy - 1.45 * (c.vx * nx + c.vy * ny) * ny) * 0.52;

        if (impactSpeed > 130) {
          c.health = Math.max(10, c.health - Math.min(20, impactSpeed * 0.028));
          state.cam.shake = Math.min(14, impactSpeed * 0.022);
          audio.playTone(105, 0.15, "sawtooth", 0.12);
          for (let s = 0; s < 8; s++) {
            spawnParticle(closestX, closestY, (Math.random() - 0.5) * 200, (Math.random() - 0.5) * 200, "#fbbf24", 3, 0.35);
          }
        }
      }
    }

    // Collisions with Trees
    for (const tree of world.trees) {
      const dx = c.x - tree.x;
      const dy = c.y - tree.y;
      const minD = carRadius + tree.r * 0.55;
      const dist = Math.hypot(dx, dy);
      if (dist < minD && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        c.x = tree.x + nx * minD;
        c.y = tree.y + ny * minD;
        c.vx *= 0.45;
        c.vy *= 0.45;
        c.health = Math.max(10, c.health - 4);
        state.cam.shake = 7;
        audio.playTone(95, 0.12, "triangle", 0.09);
      }
    }

    // Drift, Tire Temp, & Particle Effects
    const speedMag = Math.hypot(c.vx, c.vy);
    const slipRatio = speedMag > 80 ? Math.abs(c.latSpeed) / speedMag : 0;
    c.isDrifting = speedMag > 110 && (slipRatio > 0.22 || (keys.handbrake && Math.abs(fwd) > 125));

    // Tire Thermal Simulation
    const targetTemp =
      c.isDrifting ? 112 :
      Math.abs(c.latG) > 0.55 ? 92 :
      state.rainMode ? 58 : 74;
    const heatRate = c.isDrifting ? 0.55 : 0.18;
    c.tireTemp += (targetTemp - c.tireTemp) * Math.min(1, dt * heatRate);

    if (c.isDrifting || (c.isBraking && speedMag > 250)) {
      const rearOffset = -spec.length * 0.36;
      const halfTrack = spec.width * 0.38;
      for (const side of [-1, 1]) {
        const rx1 = prevX + newCos * rearOffset - newSin * (halfTrack * side);
        const ry1 = prevY + newSin * rearOffset + newCos * (halfTrack * side);
        const rx2 = c.x + newCos * rearOffset - newSin * (halfTrack * side);
        const ry2 = c.y + newSin * rearOffset + newCos * (halfTrack * side);
        if ((surface === "ASPHALT" || surface === "CURB") && !state.rainMode) {
          addSkidMark(rx1, ry1, rx2, ry2, c.isDrifting ? 0.35 : 0.22);
        }
      }

      const smokeColor =
        state.rainMode ? "rgba(203, 213, 225, 0.45)" :
        surface === "ASPHALT" ? "rgba(226, 232, 240, 0.55)" :
        surface === "GRAVEL" ? "rgba(180, 155, 115, 0.65)" :
        "rgba(95, 130, 75, 0.6)";

      spawnParticle(
        c.x - newCos * 20 + (Math.random() - 0.5) * 14,
        c.y - newSin * 20 + (Math.random() - 0.5) * 14,
        -c.vx * 0.15 + (Math.random() - 0.5) * 35,
        -c.vy * 0.15 + (Math.random() - 0.5) * 35,
        smokeColor,
        6 + Math.random() * 6,
        0.48
      );
    }

    // Rain Water Spray behind wheels at speed
    if (state.rainMode && speedMag > 160 && Math.random() < 0.55) {
      spawnParticle(
        c.x - newCos * 22 + (Math.random() - 0.5) * 18,
        c.y - newSin * 22 + (Math.random() - 0.5) * 18,
        -c.vx * 0.25 + (Math.random() - 0.5) * 40,
        -c.vy * 0.25 + (Math.random() - 0.5) * 40,
        "rgba(186, 230, 253, 0.42)",
        4 + Math.random() * 4,
        0.32
      );
    }

    // Damaged engine steam
    if (c.health < 45 && Math.random() < 0.3) {
      spawnParticle(
        c.x + newCos * 18 + (Math.random() - 0.5) * 8,
        c.y + newSin * 18 + (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 24,
        -25 + (Math.random() - 0.5) * 20,
        "rgba(148, 163, 184, 0.45)",
        5 + Math.random() * 4,
        0.55
      );
    }

    // Nitro flames
    if (usingNitro) {
      spawnParticle(
        c.x - newCos * 24,
        c.y - newSin * 24,
        -newCos * 140 + (Math.random() - 0.5) * 40,
        -newSin * 140 + (Math.random() - 0.5) * 40,
        Math.random() > 0.4 ? "#38bdf8" : "#f59e0b",
        5 + Math.random() * 4,
        0.22
      );
    }

    // Curb / Offroad camera micro-rumble
    if (surface === "CURB" && speedMag > 140) {
      state.cam.shake = Math.max(state.cam.shake, 1.8);
    } else if ((surface === "GRASS" || surface === "GRAVEL") && speedMag > 180) {
      state.cam.shake = Math.max(state.cam.shake, 1.4);
    }
    state.cam.shake *= Math.exp(-9 * dt);

    // Pit Service Bay Refuel & Repair
    if (world.pitZone && isInsideRect(c.x, c.y, world.pitZone)) {
      const needed = c.fuel < 99.5 || c.health < 99.5 || c.nitro < 99.5;
      c.fuel = Math.min(100, c.fuel + dt * 35);
      c.health = Math.min(100, c.health + dt * 35);
      c.nitro = Math.min(100, c.nitro + dt * 45);
      if (needed && state.toastTimer <= 0) {
        showToast("PIT SERVICE: REFUELING & REPAIRING", 1.2);
      }
    }

    // RPM & Gear display update
    const kmh = Math.abs(c.fwdSpeed) / PIXELS_PER_KMH;
    if (state.manualTrans) {
      if (c.gearIndex === -1) {
        c.gear = "R";
        c.rpm = 1100 + Math.min(5400, kmh * 68);
      } else if (c.gearIndex === 0) {
        c.gear = "N";
        c.rpm = keys.gas ? 6500 : 850 + Math.sin(state.time * 9) * 25;
      } else {
        c.gear = String(c.gearIndex);
        const gearTop = GEAR_MAX_KMH[c.gearIndex];
        const ratio = Math.min(1, Math.max(0, kmh / gearTop));
        c.rpm = 1200 + ratio * 6600 + (usingNitro ? 350 : 0);
      }
    } else {
      if (c.fwdSpeed < -15) {
        c.gear = "R";
        c.rpm = 1200 + Math.min(4800, kmh * 65);
      } else if (kmh < 2 && !keys.gas) {
        c.gear = "N";
        c.rpm = 850 + Math.sin(state.time * 9) * 25;
      } else {
        const thresholds = [0, 42, 82, 126, 170, 212, 300];
        let g = 1;
        for (let i = 1; i <= 6; i++) {
          if (kmh >= thresholds[i - 1]) g = i;
        }
        if (String(g) !== c.gear && c.gear !== "N" && Number(c.gear) < g) {
          audio.playShiftPop();
        }
        c.gear = String(g);
        const low = thresholds[g - 1];
        const high = thresholds[g];
        const ratio = Math.min(1, Math.max(0, (kmh - low) / (high - low)));
        c.rpm = 2100 + ratio * 5500 + (usingNitro ? 450 : 0);
      }
    }

    // Telemetry & Mode updates
    state.distanceMeters += Math.hypot(c.x - prevX, c.y - prevY) * 0.1;
    if (kmh > state.topSpeedKmh) state.topSpeedKmh = kmh;

    if (state.mode === "circuit") updateCircuitMode(world, dt);
    else if (state.mode === "drift") updateDriftMode(world, dt, kmh);

    updateAICars(world, dt);
    if (state.mode === "drift" && world.cones) updateCones(dt, world.cones);

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    // Camera follow
    const lookAheadX = c.x + c.vx * 0.24;
    const lookAheadY = c.y + c.vy * 0.24;
    state.cam.x += (lookAheadX - state.cam.x) * Math.min(1, dt * 6.5);
    state.cam.y += (lookAheadY - state.cam.y) * Math.min(1, dt * 6.5);
    const targetZoom = Math.max(0.76, 1.04 - (kmh / 260) * 0.26);
    state.cam.zoom += (targetZoom - state.cam.zoom) * Math.min(1, dt * 3.5);

    // Raindrops update
    if (state.rainMode) {
      for (const drop of raindrops) {
        drop.x -= 130 * dt;
        drop.y += drop.speed * dt;
        if (drop.y > window.innerHeight + 30) {
          drop.y = -30;
          drop.x = Math.random() * (window.innerWidth + 200);
        }
      }
    }

    audio.update(
      (c.rpm - 800) / 7200,
      keys.gas,
      slipRatio + (keys.handbrake ? 0.35 : 0),
      surface === "CURB",
      kmh,
      state.rainMode,
      state.paused
    );
  }

  function updateCircuitMode(world, dt) {
    const c = state.car;
    state.currentLapTime += dt * 1000;

    const cp = world.checkpoints[state.nextCheckpoint];
    if (cp && Math.hypot(c.x - cp.x, c.y - cp.y) < cp.radius) {
      state.nextCheckpoint++;
      audio.playTone(580 + state.nextCheckpoint * 60, 0.11, "triangle", 0.07);
      showToast(`${cp.label} CLEARED`, 1.1);
    }

    if (state.nextCheckpoint >= world.checkpoints.length) {
      const dStart = Math.hypot(c.x - world.startLine.x, c.y - world.startLine.y);
      if (dStart < 110) {
        const lapMs = state.currentLapTime;
        state.lapsCompleted++;
        state.nextCheckpoint = 0;
        state.currentLapTime = 0;

        if (!state.bestLapTime || lapMs < state.bestLapTime) {
          state.bestLapTime = lapMs;
          localStorage.setItem("apex_best_lap", String(Math.round(lapMs)));
          ui.teleSecondaryVal.textContent = formatTime(lapMs);
          showToast(`NEW BEST LAP: ${formatTime(lapMs)}`, 3.0);
          audio.playTone(880, 0.24, "sine", 0.1);
        } else {
          showToast(`LAP ${state.lapsCompleted}: ${formatTime(lapMs)}`, 2.4);
          audio.playTone(720, 0.18, "sine", 0.08);
        }
      }
    }
  }

  function updateDriftMode(world, dt, kmh) {
    const c = state.car;
    if (c.isDrifting) {
      let zoneBonus = 1;
      for (const z of world.driftZones) {
        if (Math.hypot(c.x - z.x, c.y - z.y) <= z.r) {
          zoneBonus = 2;
          break;
        }
      }
      const pts = (kmh * 1.4 + Math.abs(c.latSpeed) * 0.45) * dt * state.driftMultiplier * zoneBonus;
      state.activeDriftCombo += pts;
      state.driftScore += pts;
      state.driftMultiplier = Math.min(5, 1 + Math.floor(state.activeDriftCombo / 450));

      if (state.driftScore > state.bestDriftScore) {
        state.bestDriftScore = state.driftScore;
        localStorage.setItem("apex_best_drift", String(Math.floor(state.bestDriftScore)));
      }
    } else {
      state.activeDriftCombo = Math.max(0, state.activeDriftCombo - dt * 160);
      if (state.activeDriftCombo <= 0) state.driftMultiplier = 1;
    }
  }

  function updateAICars(world, dt) {
    const loop = world.aiLoop;
    if (!loop || loop.length === 0) return;

    const player = state.car;
    for (const ai of state.aiCars) {
      const target = loop[ai.wpIndex];
      const dx = target.x - ai.x;
      const dy = target.y - ai.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 95) {
        ai.wpIndex = (ai.wpIndex + 1) % loop.length;
      }

      const desiredAngle = Math.atan2(dy, dx);
      let angleDiff = desiredAngle - ai.angle;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

      ai.angle += Math.max(-2.6 * dt, Math.min(2.6 * dt, angleDiff * 3.5 * dt));

      // Yield for player or red traffic lights in City mode
      let mustStop = false;
      if (world.trafficLights && world.trafficLights.length > 0) {
        const horiz = Math.abs(Math.cos(ai.angle)) > Math.abs(Math.sin(ai.angle));
        for (const tl of world.trafficLights) {
          const dLight = Math.hypot(tl.x - ai.x, tl.y - ai.y);
          if (dLight > 80 && dLight < 210) {
            const dot = (tl.x - ai.x) * Math.cos(ai.angle) + (tl.y - ai.y) * Math.sin(ai.angle);
            if (dot > 0) {
              const st = getTrafficLightState(tl);
              const lightCol = horiz ? st.ew : st.ns;
              if (lightCol === "red" || lightCol === "amber") {
                mustStop = true;
                break;
              }
            }
          }
        }
      }

      const distPlayer = Math.hypot(player.x - ai.x, player.y - ai.y);
      const targetSpd = mustStop ? 0 : (distPlayer < 130 ? ai.maxSpeed * 0.45 : ai.maxSpeed);
      ai.braking = targetSpd < ai.speed - 20;
      ai.speed += (targetSpd - ai.speed) * Math.min(1, dt * (mustStop ? 5.5 : 3));

      ai.x += Math.cos(ai.angle) * ai.speed * dt;
      ai.y += Math.sin(ai.angle) * ai.speed * dt;

      if (distPlayer < 36) {
        const nx = (player.x - ai.x) / (distPlayer || 1);
        const ny = (player.y - ai.y) / (distPlayer || 1);
        player.x += nx * (36 - distPlayer);
        player.y += ny * (36 - distPlayer);
        player.vx = player.vx * 0.5 + nx * 160;
        player.vy = player.vy * 0.5 + ny * 160;
        player.health = Math.max(10, player.health - 3);
        state.cam.shake = 6;
        audio.playTone(130, 0.1, "sawtooth", 0.08);
      }
    }
  }

  function updateCones(dt, cones) {
    const c = state.car;
    for (const cone of cones) {
      const dx = cone.x - c.x;
      const dy = cone.y - c.y;
      const d = Math.hypot(dx, dy);
      if (d < 26 && d > 0.01) {
        const nx = dx / d;
        const ny = dy / d;
        cone.vx = nx * Math.max(160, Math.hypot(c.vx, c.vy) * 0.9);
        cone.vy = ny * Math.max(160, Math.hypot(c.vx, c.vy) * 0.9);
        audio.playTone(220, 0.06, "triangle", 0.05);
      }
      cone.x += cone.vx * dt;
      cone.y += cone.vy * dt;
      cone.vx *= Math.exp(-4.5 * dt);
      cone.vy *= Math.exp(-4.5 * dt);
    }
  }

  // ------------------------------------------------------------------------
  // Rendering
  // ------------------------------------------------------------------------
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function render() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const world = worlds[state.mode];

    ctx.fillStyle = state.nightMode ? "#0d1611" : "#223824";
    ctx.fillRect(0, 0, vw, vh);

    const shakeX = state.cam.shake > 0.2 ? (Math.random() - 0.5) * state.cam.shake : 0;
    const shakeY = state.cam.shake > 0.2 ? (Math.random() - 0.5) * state.cam.shake : 0;

    ctx.save();
    ctx.translate(vw / 2 + shakeX, vh / 2 + shakeY);
    ctx.scale(state.cam.zoom, state.cam.zoom);
    ctx.translate(-state.cam.x, -state.cam.y);

    drawWorldGrid(vw, vh);

    if (state.mode === "circuit") drawCircuitWorld(world);
    else if (state.mode === "city") drawCityWorld(world);
    else drawDriftWorld(world);

    if (world.pitZone) drawPitZone(world.pitZone);

    // Persistent tire skid marks
    ctx.lineCap = "round";
    for (const sk of state.skidMarks) {
      ctx.strokeStyle = `rgba(12, 15, 19, ${sk.alpha})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sk.x1, sk.y1);
      ctx.lineTo(sk.x2, sk.y2);
      ctx.stroke();
    }

    if (world.cones) {
      for (const cone of world.cones) {
        ctx.fillStyle = "#f97316";
        ctx.beginPath();
        ctx.arc(cone.x, cone.y, cone.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(cone.x, cone.y, cone.r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const obs of world.obstacles) drawObstacle(obs);
    for (const tree of world.trees) drawTree(tree);

    // Traffic Lights in City mode
    if (world.trafficLights) {
      for (const tl of world.trafficLights) drawTrafficLight(tl);
    }

    // AI Cars
    for (const ai of state.aiCars) {
      drawCarEntity(ai.x, ai.y, ai.angle, 0, ai.width, ai.length, ai.color, "#ffffff", true, ai.braking, false, state.nightMode, 0, 0);
    }

    // Player Car
    const spec = VEHICLES[state.carType];
    const c = state.car;
    drawCarEntity(
      c.x,
      c.y,
      c.angle,
      c.steerAngle,
      spec.width,
      spec.length,
      spec.color,
      spec.accent,
      spec.spoiler,
      c.isBraking,
      c.isReversing,
      state.headlights,
      c.latG,
      c.longG
    );

    // Particles
    for (const p of state.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.25 - alpha * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 8;
    ctx.strokeRect(18, 18, WORLD_W - 36, WORLD_H - 36);

    if (state.nightMode) {
      drawNightLighting(world);
    }

    ctx.restore();

    // Screen-space Rain Overlay
    if (state.rainMode) {
      drawRainOverlay(vw, vh);
    }

    renderMinimap(world);
  }

  function drawWorldGrid(vw, vh) {
    const step = 160;
    const halfW = (vw / state.cam.zoom) * 0.6;
    const halfH = (vh / state.cam.zoom) * 0.6;
    const startX = Math.max(0, Math.floor((state.cam.x - halfW) / step) * step);
    const endX = Math.min(WORLD_W, Math.ceil((state.cam.x + halfW) / step) * step);
    const startY = Math.max(0, Math.floor((state.cam.y - halfH) / step) * step);
    const endY = Math.min(WORLD_H, Math.ceil((state.cam.y + halfH) / step) * step);

    // Subtle mowed grass stripes
    ctx.fillStyle = "rgba(255, 255, 255, 0.018)";
    for (let x = startX; x <= endX; x += step * 2) {
      ctx.fillRect(x, startY, step, endY - startY);
    }

    ctx.strokeStyle = "rgba(255, 255, 255, 0.03)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startX; x <= endX; x += step) {
      ctx.moveTo(x, startY);
      ctx.lineTo(x, endY);
    }
    for (let y = startY; y <= endY; y += step) {
      ctx.moveTo(startX, y);
      ctx.lineTo(endX, y);
    }
    ctx.stroke();
  }

  function drawCircuitWorld(world) {
    const pts = world.trackPoints;
    const traceLoop = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
    };

    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Gravel runoff
    traceLoop();
    ctx.strokeStyle = "#5c5346";
    ctx.lineWidth = world.trackWidth + 78;
    ctx.stroke();

    // Red/White Apex Curbs
    traceLoop();
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = world.trackWidth + 24;
    ctx.stroke();

    traceLoop();
    ctx.setLineDash([28, 28]);
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = world.trackWidth + 24;
    ctx.stroke();
    ctx.setLineDash([]);

    // Main Asphalt Surface (darker glossy sheen when wet)
    traceLoop();
    ctx.strokeStyle = state.rainMode ? "#1e242d" : "#2b303a";
    ctx.lineWidth = world.trackWidth;
    ctx.stroke();

    // Rubbered-in racing groove
    traceLoop();
    ctx.strokeStyle = "rgba(12, 14, 18, 0.28)";
    ctx.lineWidth = world.trackWidth * 0.42;
    ctx.stroke();

    // Dashed Center Racing Line
    traceLoop();
    ctx.setLineDash([26, 28]);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]);

    // Start/Finish Checkered Line & Gantry Shadow
    const sl = world.startLine;
    ctx.save();
    ctx.translate(sl.x, sl.y);
    ctx.rotate(sl.angle);
    const cols = 2;
    const rows = 10;
    const cell = world.trackWidth / rows;
    for (let r = 0; r < rows; r++) {
      for (let cl = 0; cl < cols; cl++) {
        ctx.fillStyle = (r + cl) % 2 === 0 ? "#ffffff" : "#111827";
        ctx.fillRect(cl * 14 - 14, -world.trackWidth / 2 + r * cell, 14, cell);
      }
    }
    // Overhead Start Gantry beam
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(-10, -world.trackWidth / 2 - 14, 20, world.trackWidth + 28);
    ctx.fillStyle = "#ef4444";
    for (let l = -3; l <= 3; l++) {
      ctx.beginPath();
      ctx.arc(0, l * 22, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const cp = world.checkpoints[state.nextCheckpoint];
    if (cp) {
      ctx.strokeStyle = "rgba(56, 189, 248, 0.65)";
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, cp.radius * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawCityWorld(world) {
    ctx.fillStyle = state.rainMode ? "#1e242d" : "#2b303a";
    for (const hy of world.hRoads) {
      ctx.fillRect(0, hy - world.roadWidth / 2, WORLD_W, world.roadWidth);
    }
    for (const vx of world.vRoads) {
      ctx.fillRect(vx - world.roadWidth / 2, 0, world.roadWidth, WORLD_H);
    }

    // Crosswalks at intersections
    ctx.fillStyle = "rgba(241, 245, 249, 0.45)";
    const hw = world.roadWidth / 2;
    for (const vx of world.vRoads) {
      for (const hy of world.hRoads) {
        for (let s = -hw + 14; s < hw - 10; s += 20) {
          ctx.fillRect(vx + s, hy - hw - 18, 10, 16);
          ctx.fillRect(vx + s, hy + hw + 2, 10, 16);
        }
      }
    }

    ctx.strokeStyle = "#eab308";
    ctx.lineWidth = 3;
    ctx.setLineDash([24, 24]);
    ctx.beginPath();
    for (const hy of world.hRoads) {
      ctx.moveTo(0, hy);
      ctx.lineTo(WORLD_W, hy);
    }
    for (const vx of world.vRoads) {
      ctx.moveTo(vx, 0);
      ctx.lineTo(vx, WORLD_H);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawTrafficLight(tl) {
    const st = getTrafficLightState(tl);
    const colorMap = { green: "#22c55e", amber: "#f59e0b", red: "#ef4444" };

    // NS post (top-right corner of intersection)
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(tl.x + 88, tl.y - 102, 16, 16);
    ctx.fillStyle = colorMap[st.ns];
    ctx.beginPath();
    ctx.arc(tl.x + 96, tl.y - 94, 5, 0, Math.PI * 2);
    ctx.fill();

    // EW post (bottom-left corner)
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(tl.x - 104, tl.y + 86, 16, 16);
    ctx.fillStyle = colorMap[st.ew];
    ctx.beginPath();
    ctx.arc(tl.x - 96, tl.y + 94, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawDriftWorld(world) {
    const p = world.pad;
    ctx.fillStyle = "#4b443b";
    ctx.fillRect(p.x - 45, p.y - 45, p.w + 90, p.h + 90);

    ctx.fillStyle = state.rainMode ? "#1c2129" : "#262b34";
    ctx.fillRect(p.x, p.y, p.w, p.h);

    ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
    ctx.lineWidth = 4;
    ctx.strokeRect(p.x, p.y, p.w, p.h);

    for (const z of world.driftZones) {
      ctx.strokeStyle = "rgba(245, 158, 11, 0.7)";
      ctx.lineWidth = 4;
      ctx.setLineDash([16, 12]);
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "rgba(245, 158, 11, 0.85)";
      ctx.font = "700 13px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText(`${z.label} (2X)`, z.x, z.y + 4);
    }
  }

  function drawPitZone(zone) {
    ctx.fillStyle = "rgba(34, 197, 94, 0.16)";
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
    ctx.setLineDash([]);

    ctx.fillStyle = "#86efac";
    ctx.font = "700 13px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText("PIT / REFUEL & REPAIR", zone.x + zone.w / 2, zone.y + zone.h / 2 + 5);
  }

  function drawObstacle(obs) {
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.fillRect(obs.x + 10, obs.y + 12, obs.w, obs.h);

    ctx.fillStyle = obs.type === "stand" ? "#334155" : "#1e293b";
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 3;
    ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);

    if (obs.label) {
      ctx.fillStyle = "rgba(226, 232, 240, 0.55)";
      ctx.font = "700 14px 'Space Grotesk', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(obs.label, obs.x + obs.w / 2, obs.y + obs.h / 2 + 5);
    }
  }

  function drawTree(tree) {
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath();
    ctx.arc(tree.x + 7, tree.y + 8, tree.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = state.nightMode ? "#14331d" : "#1f5429";
    ctx.beginPath();
    ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = state.nightMode ? "#1b4325" : "#2b6e37";
    ctx.beginPath();
    ctx.arc(tree.x - 5, tree.y - 5, tree.r * 0.65, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCarEntity(x, y, angle, steerAngle, width, length, color, accent, hasSpoiler, braking, reversing, lightsOn, latG, longG) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Dynamic ground shadow shifted slightly by suspension roll/pitch
    const shadowOffX = 3 - (longG || 0) * 1.4;
    const shadowOffY = 4 - (latG || 0) * 1.6;
    ctx.fillStyle = "rgba(0, 0, 0, 0.44)";
    ctx.beginPath();
    ctx.roundRect(-length / 2 + shadowOffX, -width / 2 + shadowOffY, length, width, 6);
    ctx.fill();

    // Wheels (front steer)
    const wheelPositions = [
      { wx: length * 0.3, wy: -width * 0.52, steer: steerAngle },
      { wx: length * 0.3, wy: width * 0.52, steer: steerAngle },
      { wx: -length * 0.3, wy: -width * 0.52, steer: 0 },
      { wx: -length * 0.3, wy: width * 0.52, steer: 0 }
    ];
    for (const w of wheelPositions) {
      ctx.save();
      ctx.translate(w.wx, w.wy);
      ctx.rotate(w.steer);
      ctx.fillStyle = "#090d16";
      ctx.fillRect(-5.5, -2.6, 11, 5.2);
      ctx.restore();
    }

    // Dual Exhaust tips
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(-length / 2 - 2, -width * 0.25, 3, 3);
    ctx.fillRect(-length / 2 - 2, width * 0.25 - 3, 3, 3);

    // Side mirrors
    ctx.fillStyle = color;
    ctx.fillRect(length * 0.08, -width / 2 - 3, 4, 3);
    ctx.fillRect(length * 0.08, width / 2, 4, 3);

    // Main Chassis
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(-length / 2, -width / 2, length, width, 6);
    ctx.fill();

    // Subtle hood lines
    ctx.strokeStyle = "rgba(0, 0, 0, 0.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(length * 0.14, -width * 0.32);
    ctx.lineTo(length * 0.44, -width * 0.24);
    ctx.moveTo(length * 0.14, width * 0.32);
    ctx.lineTo(length * 0.44, width * 0.24);
    ctx.stroke();

    // Center Racing Stripe
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(-length * 0.44, -2, length * 0.88, 4);
    ctx.globalAlpha = 1;

    // Cabin / Windshield / Roof
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.roundRect(-length * 0.24, -width * 0.38, length * 0.48, width * 0.76, 4);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(-length * 0.14, -width * 0.31, length * 0.24, width * 0.62, 3);
    ctx.fill();

    // Rear GT Wing Spoiler
    if (hasSpoiler) {
      ctx.fillStyle = "#111827";
      ctx.fillRect(-length / 2 + 1, -width * 0.46, 5, width * 0.92);
    }

    // Headlights
    ctx.fillStyle = lightsOn ? "#fef08a" : "#cbd5e1";
    ctx.fillRect(length / 2 - 3, -width * 0.38, 3, 5);
    ctx.fillRect(length / 2 - 3, width * 0.38 - 5, 3, 5);

    // Brake / Reverse Lights + Brake Glow
    ctx.fillStyle = braking ? "#ff2a2a" : "#7f1d1d";
    ctx.fillRect(-length / 2, -width * 0.38, 3, 5);
    ctx.fillRect(-length / 2, width * 0.38 - 5, 3, 5);

    if (braking) {
      ctx.fillStyle = "rgba(239, 68, 68, 0.32)";
      ctx.beginPath();
      ctx.arc(-length / 2 - 2, -width * 0.3, 8, 0, Math.PI * 2);
      ctx.arc(-length / 2 - 2, width * 0.3, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    if (reversing) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-length / 2, -width * 0.16, 2.5, 3);
      ctx.fillRect(-length / 2, width * 0.16 - 3, 2.5, 3);
    }

    ctx.restore();
  }

  function drawNightLighting(world) {
    ctx.fillStyle = "rgba(4, 7, 14, 0.56)";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const lamp of world.lamps) {
      const grad = ctx.createRadialGradient(lamp.x, lamp.y, 6, lamp.x, lamp.y, 175);
      grad.addColorStop(0, "rgba(253, 224, 71, 0.28)");
      grad.addColorStop(1, "rgba(253, 224, 71, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 175, 0, Math.PI * 2);
      ctx.fill();
    }

    if (state.headlights) {
      const c = state.car;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);

      const coneGrad = ctx.createRadialGradient(20, 0, 10, 220, 0, 340);
      coneGrad.addColorStop(0, "rgba(254, 249, 195, 0.58)");
      coneGrad.addColorStop(0.5, "rgba(254, 249, 195, 0.22)");
      coneGrad.addColorStop(1, "rgba(254, 249, 195, 0)");

      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(22, -10);
      ctx.lineTo(350, -115);
      ctx.lineTo(350, 115);
      ctx.lineTo(22, 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawRainOverlay(vw, vh) {
    ctx.save();
    ctx.strokeStyle = "rgba(186, 230, 253, 0.28)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (const drop of raindrops) {
      const rx = drop.x % (vw + 100);
      ctx.moveTo(rx, drop.y);
      ctx.lineTo(rx - 3, drop.y + drop.len);
    }
    ctx.stroke();
    ctx.restore();
  }

  function renderMinimap(world) {
    const mw = minimapCanvas.width;
    const mh = minimapCanvas.height;
    const sx = mw / WORLD_W;
    const sy = mh / WORLD_H;

    mctx.clearRect(0, 0, mw, mh);

    if (state.mode === "circuit") {
      mctx.strokeStyle = "#475569";
      mctx.lineWidth = 6;
      mctx.beginPath();
      world.trackPoints.forEach((p, idx) => {
        if (idx === 0) mctx.moveTo(p.x * sx, p.y * sy);
        else mctx.lineTo(p.x * sx, p.y * sy);
      });
      mctx.closePath();
      mctx.stroke();

      const cp = world.checkpoints[state.nextCheckpoint];
      if (cp) {
        mctx.fillStyle = "#38bdf8";
        mctx.beginPath();
        mctx.arc(cp.x * sx, cp.y * sy, 4, 0, Math.PI * 2);
        mctx.fill();
      }
    } else if (state.mode === "city") {
      mctx.fillStyle = "#475569";
      for (const hy of world.hRoads) mctx.fillRect(0, hy * sy - 3, mw, 6);
      for (const vx of world.vRoads) mctx.fillRect(vx * sx - 3, 0, 6, mh);
    } else if (state.mode === "drift") {
      const p = world.pad;
      mctx.fillStyle = "#334155";
      mctx.fillRect(p.x * sx, p.y * sy, p.w * sx, p.h * sy);
    }

    mctx.fillStyle = "#f472b6";
    for (const ai of state.aiCars) {
      mctx.beginPath();
      mctx.arc(ai.x * sx, ai.y * sy, 2.8, 0, Math.PI * 2);
      mctx.fill();
    }

    const c = state.car;
    mctx.save();
    mctx.translate(c.x * sx, c.y * sy);
    mctx.rotate(c.angle);
    mctx.fillStyle = "#22c55e";
    mctx.beginPath();
    mctx.moveTo(6, 0);
    mctx.lineTo(-4, -4);
    mctx.lineTo(-4, 4);
    mctx.closePath();
    mctx.fill();
    mctx.restore();
  }

  // ------------------------------------------------------------------------
  // HUD Update
  // ------------------------------------------------------------------------
  function updateHUD(dt) {
    const c = state.car;
    const kmh = Math.round(Math.abs(c.fwdSpeed) / PIXELS_PER_KMH);
    const rpmNorm = Math.min(1, Math.max(0, (c.rpm - 800) / 7200));
    const spdNorm = Math.min(1, kmh / 260);

    ui.speedValue.textContent = kmh;
    ui.rpmValue.textContent = (c.rpm / 1000).toFixed(1);
    ui.gearValue.textContent = c.gear;

    ui.speedGauge.style.setProperty("--needle-deg", `${-130 + spdNorm * 260}deg`);
    ui.rpmGauge.style.setProperty("--needle-deg", `${-130 + rpmNorm * 260}deg`);

    // G-Force Friction Circle update
    const totalG = Math.hypot(c.latG, c.longG);
    const clampedLat = Math.max(-1.6, Math.min(1.6, c.latG));
    const clampedLong = Math.max(-1.6, Math.min(1.6, c.longG));
    ui.gForceDot.style.transform = `translate(${(clampedLat * 11).toFixed(1)}px, ${(-clampedLong * 11).toFixed(1)}px)`;
    ui.gForceVal.textContent = `${totalG.toFixed(1)}G`;

    ui.nitroBar.style.width = `${c.nitro.toFixed(0)}%`;
    ui.fuelBar.style.width = `${c.fuel.toFixed(0)}%`;
    ui.healthBar.style.width = `${c.health.toFixed(0)}%`;

    ui.lampLights.classList.toggle("active-green", state.headlights);
    ui.lampHandbrake.classList.toggle("active-red", keys.handbrake || c.isDrifting);
    ui.lampAbs.classList.toggle("active-amber", c.isBraking && kmh > 45);
    ui.lampWet.classList.toggle("active-cyan", state.rainMode);

    ui.teleSurface.textContent = getSurfaceAt(c.x, c.y);
    ui.teleTireTemp.textContent = `${Math.round(c.tireTemp)}°C`;
    ui.coordDisplay.textContent = `X:${Math.round(c.x / 10)} Y:${Math.round(c.y / 10)}`;

    if (state.mode === "circuit") {
      ui.telePrimaryVal.textContent = formatTime(state.currentLapTime);
    } else if (state.mode === "city") {
      ui.telePrimaryVal.textContent = `${(state.distanceMeters / 1000).toFixed(2)} KM`;
      ui.teleSecondaryVal.textContent = `${Math.round(state.topSpeedKmh)} KM/H`;
    } else {
      ui.telePrimaryVal.textContent = `${Math.floor(state.driftScore).toLocaleString()} (${state.driftMultiplier}x)`;
      ui.teleSecondaryVal.textContent = Math.floor(state.bestDriftScore).toLocaleString();
    }

    if (state.toastTimer > 0) {
      state.toastTimer -= dt;
      if (state.toastTimer <= 0) {
        ui.eventToast.classList.remove("visible");
      }
    }
  }

  // ------------------------------------------------------------------------
  // Event Listeners
  // ------------------------------------------------------------------------
  window.addEventListener("resize", resizeCanvas);

  window.addEventListener("keydown", (e) => {
    const mapped = keyMap[e.code];
    if (mapped) {
      e.preventDefault();
      keys[mapped] = true;
      audio.init();
    }

    if (e.code === "KeyE") shiftGear(1);
    if (e.code === "KeyQ") shiftGear(-1);
    if (e.code === "KeyT") toggleTransmission();
    if (e.code === "KeyV") toggleWeather();
    if (e.code === "KeyL") toggleLights();
    if (e.code === "KeyN") toggleNight();
    if (e.code === "KeyM") audio.toggle();
    if (e.code === "KeyR") {
      resetCar();
      showToast("CAR RESET TO START");
    }
    if (e.code === "Escape") toggleGarageModal();
  });

  window.addEventListener("keyup", (e) => {
    const mapped = keyMap[e.code];
    if (mapped) keys[mapped] = false;
  });

  document.querySelectorAll(".touch-btn").forEach((btn) => {
    const ctrl = btn.dataset.control;
    const setDown = (e) => {
      e.preventDefault();
      audio.init();
      keys[ctrl] = true;
      btn.classList.add("pressed");
    };
    const setUp = (e) => {
      e.preventDefault();
      keys[ctrl] = false;
      btn.classList.remove("pressed");
    };
    btn.addEventListener("pointerdown", setDown);
    btn.addEventListener("pointerup", setUp);
    btn.addEventListener("pointerleave", setUp);
    btn.addEventListener("pointercancel", setUp);
  });

  document.querySelectorAll(".mode-tabs .hud-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      audio.init();
      setMode(btn.dataset.mode);
    });
  });

  document.querySelectorAll(".car-option").forEach((btn) => {
    btn.addEventListener("click", () => {
      audio.init();
      setVehicle(btn.dataset.car);
    });
  });

  function toggleTransmission() {
    state.manualTrans = !state.manualTrans;
    ui.btnTrans.textContent = state.manualTrans ? "MAN" : "AUTO";
    ui.btnTrans.classList.toggle("active", state.manualTrans);
    ui.transModeLabel.textContent = state.manualTrans ? "MAN" : "AUTO";
    if (state.manualTrans && state.car.gearIndex === 0) state.car.gearIndex = 1;
    showToast(state.manualTrans ? "MANUAL TRANSMISSION (E / Q)" : "AUTOMATIC TRANSMISSION");
  }

  function toggleWeather() {
    state.rainMode = !state.rainMode;
    ui.btnWeather.classList.toggle("is-on", state.rainMode);
    if (state.rainMode && !state.headlights) toggleLights();
    showToast(state.rainMode ? "RAIN & WET ASPHALT ACTIVE" : "DRY CLEAR CONDITIONS");
  }

  function toggleLights() {
    state.headlights = !state.headlights;
    ui.btnLights.classList.toggle("is-on", state.headlights);
  }

  function toggleNight() {
    state.nightMode = !state.nightMode;
    ui.btnNight.classList.toggle("is-on", state.nightMode);
    if (state.nightMode && !state.headlights) toggleLights();
    showToast(state.nightMode ? "NIGHT MODE ENABLED" : "DAYLIGHT MODE ENABLED");
  }

  function toggleGarageModal(forceClose = null) {
    const hide = forceClose !== null ? forceClose : !ui.garageModal.classList.contains("hidden");
    ui.garageModal.classList.toggle("hidden", hide);
    state.paused = !hide;
    if (hide) audio.init();
  }

  ui.btnTrans.addEventListener("click", toggleTransmission);
  ui.btnWeather.addEventListener("click", toggleWeather);
  ui.btnLights.addEventListener("click", toggleLights);
  ui.btnNight.addEventListener("click", toggleNight);
  ui.btnAudio.addEventListener("click", () => audio.toggle());
  ui.btnResetCar.addEventListener("click", () => {
    resetCar();
    showToast("CAR RESET TO START");
  });
  ui.btnGarage.addEventListener("click", () => toggleGarageModal(false));
  ui.btnCloseModal.addEventListener("click", () => toggleGarageModal(true));
  ui.btnStartDrive.addEventListener("click", () => toggleGarageModal(true));

  // ------------------------------------------------------------------------
  // Main Loop
  // ------------------------------------------------------------------------
  let lastTs = performance.now();
  function frame(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    state.time += dt;

    if (!state.paused) {
      updatePhysics(dt);
    } else {
      audio.update(0, false, 0, false, 0, false, true);
    }

    render();
    updateHUD(dt);
    requestAnimationFrame(frame);
  }

  resizeCanvas();
  ui.btnLights.classList.add("is-on");
  setMode("circuit");
  requestAnimationFrame(frame);
})();
