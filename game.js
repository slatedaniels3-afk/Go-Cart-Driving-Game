
"use strict";

/* =========================================
   NEON KART RIVALS
   Three.js + PeerJS
========================================= */

let lastStateSend = 0;
const STATE_SEND_INTERVAL = 1000 / 15;
const $ = id => document.getElementById(id);

const TRACK_RADIUS = 55;
const TRACK_WIDTH = 18;
const TOTAL_LAPS = 3;
const MAX_SPEED = 34;

let scene, camera, renderer, clock;
let playerKart;
let trackGroup;

let gameRunning = false;
let raceStarted = false;
let countdown = 0;
let countdownTimer = null;

let speed = 0;
let laneOffset = 0;
let progress = 0;
let completedLaps = 0;

let selectedCharacter = "robot";
let selectedKart = "standard";
let selectedColor = "#00e5ff";
let playerName = "Racer";

let isHost = false;
let isOnline = false;
let localId = null;
let lobbyCode = "";

let peer = null;
let hostConnection = null;

const connections = new Map();
const racers = new Map();
const keys = {};

const remoteTargets = new Map();

const COLORS = {
  robot: 0xc4d1dc,
  fox: 0xffa044,
  alien: 0x72f2a0,
  knight: 0x8097d8
};

/* =========================================
   THREE.JS INITIALIZATION
========================================= */

function initThree() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x84c9ef);
  scene.fog = new THREE.Fog(0x84c9ef, 130, 350);

  camera = new THREE.PerspectiveCamera(
    65,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
  );

  renderer = new THREE.WebGLRenderer({
    antialias: true
  });

  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;

  document.body.appendChild(renderer.domElement);

  clock = new THREE.Clock();

  const ambient = new THREE.HemisphereLight(
    0xffffff,
    0x526044,
    2
  );
  scene.add(ambient);

  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(80, 120, 40);
  sun.castShadow = true;
  scene.add(sun);

  createWorld();

  window.addEventListener("resize", onResize);

  animate();
}

/* =========================================
   WORLD AND TRACK
========================================= */

function createWorld() {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 600),
    new THREE.MeshStandardMaterial({
      color: 0x42974a
    })
  );

  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.5;
  ground.receiveShadow = true;
  scene.add(ground);

  trackGroup = new THREE.Group();
  scene.add(trackGroup);

  const outerRadius = TRACK_RADIUS + TRACK_WIDTH / 2;
  const innerRadius = TRACK_RADIUS - TRACK_WIDTH / 2;

  const track = new THREE.Mesh(
    new THREE.RingGeometry(innerRadius, outerRadius, 128),
    new THREE.MeshStandardMaterial({
      color: 0x30343d,
      roughness: 0.95,
      side: THREE.DoubleSide
    })
  );

  track.rotation.x = -Math.PI / 2;
  track.position.y = 0.03;
  trackGroup.add(track);

  const innerGrass = new THREE.Mesh(
    new THREE.CircleGeometry(innerRadius - 1, 128),
    new THREE.MeshStandardMaterial({
      color: 0x398b46
    })
  );

  innerGrass.rotation.x = -Math.PI / 2;
  innerGrass.position.y = 0.04;
  trackGroup.add(innerGrass);

  const outerBorder = new THREE.Mesh(
    new THREE.RingGeometry(
      outerRadius,
      outerRadius + 1.5,
      128
    ),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide
    })
  );

  outerBorder.rotation.x = -Math.PI / 2;
  outerBorder.position.y = 0.06;
  trackGroup.add(outerBorder);

  const innerBorder = new THREE.Mesh(
    new THREE.RingGeometry(
      innerRadius - 1.5,
      innerRadius,
      128
    ),
    new THREE.MeshStandardMaterial({
      color: 0xff3e66,
      side: THREE.DoubleSide
    })
  );

  innerBorder.rotation.x = -Math.PI / 2;
  innerBorder.position.y = 0.06;
  trackGroup.add(innerBorder);

  // Dashed center lane markings.
  for (let i = 0; i < 100; i++) {
    const angle = i / 100 * Math.PI * 2;

    const x = Math.sin(angle) * TRACK_RADIUS;
    const z = Math.cos(angle) * TRACK_RADIUS;

    const marker = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.08, 2.3),
      new THREE.MeshStandardMaterial({
        color: 0xffffff
      })
    );

    marker.position.set(x, 0.13, z);

    // Align marker to the radial curve's tangent.
    marker.rotation.y = -angle;

    trackGroup.add(marker);
  }

  createStartingLine();
  createScenery();
}

function createStartingLine() {
  // A checkered line across the track at the starting point.
  for (let i = 0; i < 16; i++) {
    const marker = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.1, 1.1),
      new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0xffffff : 0x111111
      })
    );

    marker.position.set(
      -7.5 + i,
      0.14,
      TRACK_RADIUS
    );

    trackGroup.add(marker);
  }
}

function createScenery() {
  for (let i = 0; i < 45; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 75 + Math.random() * 65;

    const x = Math.sin(angle) * radius;
    const z = Math.cos(angle) * radius;

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.7, 4),
      new THREE.MeshStandardMaterial({
        color: 0x70452b
      })
    );

    trunk.position.set(x, 2, z);
    scene.add(trunk);

    const leaves = new THREE.Mesh(
      new THREE.ConeGeometry(3, 7, 7),
      new THREE.MeshStandardMaterial({
        color: 0x1f7c3b
      })
    );

    leaves.position.set(x, 7, z);
    scene.add(leaves);
  }
}

/* =========================================
   TRACK MATHEMATICS
========================================= */

function trackPosition(p, lane = 0) {
  const angle = p * Math.PI * 2;

  const radius = TRACK_RADIUS + lane;

  return {
    x: Math.sin(angle) * radius,
    z: Math.cos(angle) * radius,

    // Direction of travel along the circular track.
    yaw: Math.PI / 2 - angle
  };
}

/* =========================================
   KART CREATION
========================================= */

function createKart(config = {}) {
  const group = new THREE.Group();

  const bodyColor = new THREE.Color(
    config.color || selectedColor
  );

  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: bodyColor,
    metalness: 0.35,
    roughness: 0.4
  });

  const darkMaterial = new THREE.MeshStandardMaterial({
    color: 0x161a25
  });

  const bodyLength = config.kart === "buggy" ? 3.2 : 2.8;
  const bodyWidth = config.kart === "sport" ? 1.8 : 2;

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth, 0.65, bodyLength),
    bodyMaterial
  );

  body.position.y = 0.75;
  body.castShadow = true;
  group.add(body);

  const nose = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth * 0.75, 0.35, 0.8),
    bodyMaterial
  );

  nose.position.set(0, 0.85, -bodyLength / 2 - 0.25);
  group.add(nose);

  const seat = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.75, 0.9),
    darkMaterial
  );

  seat.position.set(0, 1.25, 0.1);
  group.add(seat);

  // Character.
  const characterColor =
    COLORS[config.character || selectedCharacter] || 0xffffff;

  const characterMaterial = new THREE.MeshStandardMaterial({
    color: characterColor
  });

  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 0.9, 0.55),
    characterMaterial
  );

  torso.position.set(0, 1.8, 0.05);
  group.add(torso);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.48, 16, 16),
    characterMaterial
  );

  head.position.set(0, 2.55, 0.05);
  group.add(head);

  const eyeMaterial = new THREE.MeshStandardMaterial({
    color: 0x111111
  });

  for (const x of [-0.16, 0.16]) {
    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 8),
      eyeMaterial
    );

    eye.position.set(x, 2.6, -0.38);
    group.add(eye);
  }

  // Wheels.
  const wheelPositions = [
    [-1, 0.4, -0.9],
    [1, 0.4, -0.9],
    [-1, 0.4, 0.9],
    [1, 0.4, 0.9]
  ];

  const wheels = [];

  for (const [x, y, z] of wheelPositions) {
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.43, 0.43, 0.32, 16),
      darkMaterial
    );

    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, y, z);
    group.add(wheel);
    wheels.push(wheel);
  }

  // Front lights.
  const lightMaterial = new THREE.MeshStandardMaterial({
    color: 0x00e5ff,
    emissive: 0x00aaff,
    emissiveIntensity: 1.5
  });

  for (const x of [-0.65, 0.65]) {
    const light = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.2, 0.12),
      lightMaterial
    );

    light.position.set(x, 0.85, -bodyLength / 2 - 0.32);
    group.add(light);
  }

  group.userData.wheels = wheels;
  group.userData.body = body;

  return group;
}


function placeKart(kart, p, lane = 0) {
  const position = trackPosition(p, lane);

  kart.position.set(
    position.x,
    0,
    position.z
  );

  // The front of the kart model faces local -Z.
  // This rotation aligns it with the direction of travel.
  kart.rotation.y = -Math.PI / 2 + p * Math.PI * 2;
}

/* =========================================
   RACER STATE
========================================= */

function playerConfig() {
  return {
    name: playerName,
    character: selectedCharacter,
    kart: selectedKart,
    color: selectedColor
  };
}

function createLocalPlayer() {
  if (playerKart) {
    scene.remove(playerKart);
  }

  playerKart = createKart(playerConfig());
  scene.add(playerKart);

  progress = 0;
  laneOffset = 0;
  speed = 0;
  completedLaps = 0;

  placeKart(playerKart, 0, laneOffset);
}

/* =========================================
   KEYBOARD INPUT
========================================= */

window.addEventListener("keydown", event => {
  keys[event.code] = true;

  if (
    ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]
      .includes(event.code)
  ) {
    event.preventDefault();
  }

  if (event.code === "KeyR" && gameRunning) {
    resetPlayer();
  }
});

window.addEventListener("keyup", event => {
  keys[event.code] = false;
});

function resetPlayer() {
  progress = 0;
  laneOffset = 0;
  speed = 0;
  completedLaps = 0;

  placeKart(playerKart, progress, laneOffset);
}

/* =========================================
   PLAYER MOVEMENT
========================================= */

function updateLocal(dt) {
  if (!raceStarted || !playerKart) return;

  const accelerating =
    keys.KeyW || keys.ArrowUp;

  const braking =
    keys.KeyS || keys.ArrowDown;

  const steering =
    (keys.KeyA || keys.ArrowLeft ? 1 : 0) -
    (keys.KeyD || keys.ArrowRight ? 1 : 0);

  const drifting = keys.Space;

  if (accelerating) {
    speed += 25 * dt;
  } else {
    speed -= 7 * dt;
  }

  if (braking) {
    speed -= 35 * dt;
  }

  speed = THREE.MathUtils.clamp(
    speed,
    -8,
    MAX_SPEED
  );

  if (drifting && Math.abs(speed) > 5) {
    speed *= 0.995;
  }

  laneOffset +=
    steering *
    dt *
    (Math.abs(speed) * 0.035 + 0.45);

  laneOffset = THREE.MathUtils.clamp(
    laneOffset,
    -TRACK_WIDTH / 2 + 2,
    TRACK_WIDTH / 2 - 2
  );

  // Reverse direction is supported.
  const direction = speed >= 0 ? 1 : -1;

  const radius = TRACK_RADIUS + laneOffset;

  progress +=
    (speed * direction) / (2 * Math.PI * radius) * dt;

  if (progress >= 1) {
    progress -= 1;
    completedLaps++;

    if (completedLaps >= TOTAL_LAPS) {
      finishRace();
    }
  }

  if (progress < 0) {
    progress += 1;
  }

  const p = trackPosition(progress, laneOffset);

  playerKart.position.set(p.x, 0, p.z);

  playerKart.rotation.y =
    -Math.PI / 2 +
    progress * Math.PI * 2 +
    steering * 0.10;

  // Wheel rotation.
  for (const wheel of playerKart.userData.wheels) {
    wheel.rotation.x += speed * dt;
  }

  $("lapDisplay").textContent =
    Math.min(completedLaps + 1, TOTAL_LAPS) +
    " / " + TOTAL_LAPS;

  $("speedDisplay").textContent =
    Math.round(Math.abs(speed) * 4);

  updateCamera();

  sendState({
    progress,
    lane: laneOffset,
    speed,
    lap: completedLaps
  });
}

function updateCamera() {
  const forward = new THREE.Vector3(
    Math.cos(-progress * Math.PI * 2),
    0,
    Math.sin(-progress * Math.PI * 2)
  );

  const desiredPosition = playerKart.position.clone()
    .add(forward.clone().multiplyScalar(-10))
    .add(new THREE.Vector3(0, 7, 0));

  camera.position.lerp(desiredPosition, 0.1);

  const lookTarget = playerKart.position.clone()
    .add(new THREE.Vector3(0, 2, 0));

  camera.lookAt(lookTarget);
}

/* =========================================
   REMOTE RACERS
========================================= */

function addRemote(id, config) {
  if (id === localId) return;

  const existing = racers.get(id);

  if (existing) {
    // Update an existing racer if their configuration changes.
    if (
      existing.config.character !== config.character ||
      existing.config.kart !== config.kart ||
      existing.config.color !== config.color
    ) {
      scene.remove(existing.mesh);

      const mesh = createKart(config);
      scene.add(mesh);

      existing.mesh = mesh;
      existing.config = config;
    }

    return;
  }

  const mesh = createKart(config);
  scene.add(mesh);

  racers.set(id, {
    mesh,
    config,
    progress: 0,
    lane: 0,
    lap: 0
  });

  remoteTargets.set(id, {
    progress: 0,
    lane: 0
  });

  updatePlayerList();
}

function removeRemote(id) {
  const racer = racers.get(id);

  if (racer) {
    scene.remove(racer.mesh);
    racers.delete(id);
    remoteTargets.delete(id);
  }

  updatePlayerList();
}

function updateRemotes(dt) {
  for (const [id, racer] of racers) {
    const target = remoteTargets.get(id);

    if (!target) continue;

    // Smoothly interpolate between received states.
    let difference = target.progress - racer.progress;

    if (difference > 0.5) difference -= 1;
    if (difference < -0.5) difference += 1;

    racer.progress += difference * Math.min(1, dt * 8);

    if (racer.progress < 0) racer.progress += 1;
    if (racer.progress >= 1) racer.progress -= 1;

    racer.lane +=
      (target.lane - racer.lane) * Math.min(1, dt * 8);

    const p = trackPosition(
      racer.progress,
      racer.lane
    );

    racer.mesh.position.set(p.x, 0, p.z);

    racer.mesh.rotation.y =
      -Math.PI / 2 - racer.progress * Math.PI * 2;
  }
}

/* =========================================
   MULTIPLAYER
========================================= */

function generateCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

  let code = "";

  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }

  return code;
}

function setConnectionStatus(text) {
  $("connectionStatus").textContent = text;
}

function broadcast(message) {
  for (const connection of connections.values()) {
    if (connection.open) {
      connection.send(message);
    }
  }
}


function sendState(data) {
  if (!isOnline) return;

  const now = Date.now();

  // Limit updates to 15 per second.
  if (now - lastStateSend < STATE_SEND_INTERVAL) {
    return;
  }

  lastStateSend = now;

  const packet = {
    ...data,
    config: playerConfig(),
    sentAt: now
  };

  if (isHost) {
    broadcast({
      ...packet,
      type: "peer-state",
      id: localId
    });
  } else if (hostConnection?.open) {
    hostConnection.send({
      ...packet,
      type: "state"
    });
  }
}


function setupHost() {
  isHost = true;
  isOnline = true;

  lobbyCode = generateCode();

  const peerId = "neonkart-" + lobbyCode.toLowerCase();

  peer = new Peer(peerId);

  $("menuStatus").textContent = "Connecting to multiplayer service...";

  peer.on("open", id => {
    localId = id;

    $("lobbyCode").textContent = lobbyCode;
    $("menu").classList.add("hidden");
    $("lobby").classList.remove("hidden");

    racers.clear();

    updatePlayerList();

    $("lobbyStatus").textContent =
      "Lobby ready. Share the code with your friends.";

    setConnectionStatus("Lobby online");
  });

  peer.on("connection", connection => {
    handleHostConnection(connection);
  });

  peer.on("error", error => {
    console.error(error);

    $("menuStatus").textContent =
      "Multiplayer error: " + error.type;

    setConnectionStatus("Connection error");
  });

  peer.on("disconnected", () => {
    setConnectionStatus("Reconnecting...");

    if (peer && !peer.destroyed) {
      peer.reconnect();
    }
  });
}

function handleHostConnection(connection) {
  connection.on("open", () => {
    connections.set(connection.peer, connection);

    connection.send({
      type: "welcome",
      id: localId,
      config: playerConfig(),
      roster: Array.from(racers.entries()).map(
        ([id, racer]) => ({
          id,
          config: racer.config
        })
      ),
      raceStarted
    });
  });

  connection.on("data", data => {
    if (!data || typeof data !== "object") return;

    if (data.type === "hello") {
      const config = data.config || {};

      addRemote(connection.peer, config);

      // Tell all other players about the new racer.
      broadcast({
        type: "new-player",
        id: connection.peer,
        config
      });

      connection.send({
        type: "welcome",
        id: localId,
        config: playerConfig(),
        roster: Array.from(racers.entries()).map(
          ([id, racer]) => ({
            id,
            config: racer.config
          })
        ),
        raceStarted
      });

      updatePlayerList();
    }

    
   if (data.type === "state") {
     const racer = racers.get(connection.peer);
   
     if (!racer) return;
   
     const target = remoteTargets.get(connection.peer);
   
     if (target) {
       target.progress = Number(data.progress) || 0;
       target.lane = Number(data.lane) || 0;
     }
   
     racer.progress = Number(data.progress) || 0;
     racer.lane = Number(data.lane) || 0;
     racer.lap = Number(data.lap) || 0;
   
     // Forward the actual player's latest position to everyone.
     broadcast({
       type: "peer-state",
       id: connection.peer,
       progress: racer.progress,
       lane: racer.lane,
       lap: racer.lap,
       sentAt: data.sentAt
     });
   }


  connection.on("close", () => {
    connections.delete(connection.peer);

    removeRemote(connection.peer);

    broadcast({
      type: "player-left",
      id: connection.peer
    });
  });

  connection.on("error", console.error);
}

function setupClient(code) {
  isHost = false;
  isOnline = true;

  lobbyCode = code.toUpperCase();

  peer = new Peer();

  $("menuStatus").textContent = "Connecting to lobby...";

  peer.on("open", id => {
    localId = id;

    const hostId =
      "neonkart-" + lobbyCode.toLowerCase();

    hostConnection = peer.connect(hostId, {
      reliable: true
    });

    hostConnection.on("open", () => {
      hostConnection.send({
        type: "hello",
        config: playerConfig()
      });

      $("menu").classList.add("hidden");
      $("lobby").classList.remove("hidden");

      $("lobbyCode").textContent = lobbyCode;

      $("lobbyStatus").textContent =
        "Connected to host. Waiting for race...";
    });

    hostConnection.on("data", handleClientMessage);

    hostConnection.on("close", () => {
      setConnectionStatus("Disconnected");
      $("lobbyStatus").textContent =
        "Connection to host lost.";
    });

    hostConnection.on("error", error => {
      console.error(error);
      $("menuStatus").textContent =
        "Could not connect to lobby.";
    });
  });

  peer.on("error", error => {
    console.error(error);

    $("menuStatus").textContent =
      "Could not join lobby: " + error.type;

    isOnline = false;
  });
}

function handleClientMessage(data) {
  if (!data || typeof data !== "object") return;

  switch (data.type) {
    case "welcome":
      if (data.id && data.config) {
        addRemote(data.id, data.config);
      }

      if (Array.isArray(data.roster)) {
        for (const player of data.roster) {
          addRemote(player.id, player.config);
        }
      }

      if (data.raceStarted) {
        $("lobbyStatus").textContent =
          "Race already in progress.";
      }

      updatePlayerList();
      setConnectionStatus("Connected");
      break;

    case "new-player":
      addRemote(data.id, data.config);
      break;

          
   case "peer-state": {
        if (data.id === localId) break;
      
        const target = remoteTargets.get(data.id);
      
        if (target) {
          target.progress = Number(data.progress) || 0;
          target.lane = Number(data.lane) || 0;
        }
      
        break;
      }

    case "player-left":
      removeRemote(data.id);
      break;

    case "start-race":
      beginRace();
      break;
  }
}

/* =========================================
   PLAYER LIST
========================================= */

function updatePlayerList() {
  const container = $("playerList");

  if (!container) return;

  container.innerHTML = "";

  const local = document.createElement("div");
  local.className = "player-entry";
  local.textContent = playerName + " (You)";

  container.appendChild(local);

  for (const racer of racers.values()) {
    const item = document.createElement("div");

    item.className = "player-entry";
    item.textContent = racer.config.name || "Racer";

    container.appendChild(item);
  }
}

/* =========================================
   RACE MANAGEMENT
========================================= */

function beginRace() {
  $("lobby").classList.add("hidden");
  $("hud").classList.remove("hidden");

  if (!playerKart) {
    createLocalPlayer();
  }

  gameRunning = true;
  raceStarted = false;

  countdown = 3;

  $("raceMessage").textContent = "";
  $("countdown").textContent = "3";

  clearInterval(countdownTimer);

  countdownTimer = setInterval(() => {
    countdown--;

    if (countdown > 0) {
      $("countdown").textContent = countdown;
    } else if (countdown === 0) {
      $("countdown").textContent = "GO!";
      raceStarted = true;
    } else {
      $("countdown").textContent = "";
      clearInterval(countdownTimer);
    }
  }, 1000);
}

function finishRace() {
  if (!raceStarted) return;

  raceStarted = false;

  $("raceMessage").textContent = "FINISH!";

  speed = 0;
}

function startRace() {
  if (!isHost) return;

  broadcast({
    type: "start-race"
  });

  beginRace();
}

/* =========================================
   CAMERA AND RENDER LOOP
========================================= */

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.05);

  if (gameRunning) {
    updateLocal(dt);
    updateRemotes(dt);
  }

  renderer.render(scene, camera);
}

function onResize() {
  camera.aspect =
    window.innerWidth / window.innerHeight;

  camera.updateProjectionMatrix();

  renderer.setSize(
    window.innerWidth,
    window.innerHeight
  );
}

/* =========================================
   MENU
========================================= */

function setupMenu() {
  $("characters").addEventListener("click", event => {
    const button = event.target.closest("[data-character]");
    if (!button) return;

    document.querySelectorAll("[data-character]")
      .forEach(b => b.classList.remove("selected"));

    button.classList.add("selected");

    selectedCharacter = button.dataset.character;
  });

  $("karts").addEventListener("click", event => {
    const button = event.target.closest("[data-kart]");
    if (!button) return;

    document.querySelectorAll("[data-kart]")
      .forEach(b => b.classList.remove("selected"));

    button.classList.add("selected");

    selectedKart = button.dataset.kart;
  });

  document.querySelectorAll("[data-color]")
    .forEach(button => {
      button.addEventListener("click", () => {
        document.querySelectorAll("[data-color]")
          .forEach(b => b.classList.remove("selected"));

        button.classList.add("selected");

        selectedColor = button.dataset.color;
      });
    });

  $("soloButton").addEventListener("click", () => {
    playerName =
      $("playerName").value.trim() || "Racer";

    isOnline = false;
    isHost = false;

    startSolo();
  });

  $("createButton").addEventListener("click", () => {
    playerName =
      $("playerName").value.trim() || "Racer";

    setupHost();
  });

  $("joinButton").addEventListener("click", () => {
    playerName =
      $("playerName").value.trim() || "Racer";

    const code =
      $("joinCode").value.trim().toUpperCase();

    if (!/^[A-Z0-9]{6}$/.test(code)) {
      $("menuStatus").textContent =
        "Enter a valid six-character lobby code.";

      return;
    }

    setupClient(code);
  });

  $("copyCode").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(lobbyCode);

      $("lobbyStatus").textContent = "Code copied!";
    } catch {
      $("lobbyStatus").textContent =
        "Copy unavailable. Select the code manually.";
    }
  });

  $("startRace").addEventListener("click", () => {
    startRace();
  });

  $("leaveLobby").addEventListener("click", () => {
    leaveLobby();
  });

  $("backToMenu").addEventListener("click", () => {
    leaveLobby();
    location.reload();
  });
}

function startSolo() {
  $("menu").classList.add("hidden");
  $("hud").classList.remove("hidden");

  createLocalPlayer();

  gameRunning = true;
  raceStarted = false;

  beginRace();
}

function leaveLobby() {
  gameRunning = false;
  raceStarted = false;
  isOnline = false;

  clearInterval(countdownTimer);

  if (peer) {
    peer.destroy();
    peer = null;
  }

  connections.clear();
  racers.clear();
  remoteTargets.clear();

  $("hud").classList.add("hidden");
  $("lobby").classList.add("hidden");
  $("menu").classList.remove("hidden");

  setConnectionStatus("Offline");
}

/* =========================================
   INITIAL STARTUP
========================================= */

window.addEventListener("load", () => {
  initThree();
  setupMenu();
});
