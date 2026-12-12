import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const $ = id => document.getElementById(id);
const menu=$("menu"), statusEl=$("status"), roomInfo=$("roomInfo"), playersEl=$("players");
let scene,camera,renderer,clock,playerKart,trackGroup,animationId;
let peer=null, connections=new Map(), isHost=false, roomCode="", localId="", racers=new Map();
let gameState="menu", raceStart=0, lastBroadcast=0, lapCount=0, lastProgress=0, driftCharge=0, boostUntil=0;
const TOTAL_LAPS=3, keys={};
const trackRadius=48, trackWidth=13;
const characterNames={pilot:"Nova",robot:"Byte",fox:"Flick",astronaut:"Orbit"};
const kartNames={comet:"Comet",buggy:"Dune Buggy",roadster:"Roadster",tank:"Mini Tank"};
const palette={};

function setStatus(msg,error=false){statusEl.textContent=msg;statusEl.classList.toggle("error",error)}
function codeGen(){return Math.random().toString(36).slice(2,8).toUpperCase()}
function playerConfig(){return {character:$("character").value,kart:$("kart").value,color:$("paint").value,name:characterNames[$("character").value]}}
function showRoom(){roomInfo.classList.remove("hidden");$("roomCode").textContent=roomCode}
function refreshPlayers(){
  const list=[{id:localId,config:playerConfig()},...Array.from(racers.entries()).map(([id,r])=>({id,config:r.config}))];
  playersEl.innerHTML=list.map((p,i)=>`<span class="player-chip">${i===0&&isHost?"HOST · ":""}${escapeHtml(p.config.name)} — ${escapeHtml(kartNames[p.config.kart]||p.config.kart)}</span>`).join("");
  $("startBtn").classList.toggle("hidden",!isHost||list.length<2);
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}

function init3D(){
  scene=new THREE.Scene();scene.background=new THREE.Color(0x8ac8ed);scene.fog=new THREE.Fog(0x8ac8ed,100,230);
  camera=new THREE.PerspectiveCamera(62,innerWidth/innerHeight,.1,500);
  renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;$("game").appendChild(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xffffff,0x657b91,2));
  const sun=new THREE.DirectionalLight(0xffffff,2.5);sun.position.set(-35,70,25);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);scene.add(sun);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(500,500),new THREE.MeshStandardMaterial({color:0x39865b,roughness:1}));ground.rotation.x=-Math.PI/2;ground.position.y=-.2;ground.receiveShadow=true;scene.add(ground);
  buildTrack();buildScenery();clock=new THREE.Clock();
  window.addEventListener("resize",()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)});
  animate();
}
function buildTrack(){
  trackGroup=new THREE.Group();scene.add(trackGroup);
  const roadMat=new THREE.MeshStandardMaterial({color:0x343b4a,roughness:.9});
  const ring=new THREE.Mesh(new THREE.RingGeometry(trackRadius-trackWidth/2,trackRadius+trackWidth/2,160),roadMat);ring.rotation.x=-Math.PI/2;ring.position.y=.02;ring.receiveShadow=true;trackGroup.add(ring);
  const edgeMat=new THREE.MeshStandardMaterial({color:0xf5f1df});
  for(const r of [trackRadius-trackWidth/2,trackRadius+trackWidth/2]){
    const edge=new THREE.Mesh(new THREE.TorusGeometry(r,.32,8,160),edgeMat);edge.rotation.x=Math.PI/2;edge.position.y=.18;trackGroup.add(edge);
  }
  const dashMat=new THREE.MeshStandardMaterial({color:0xffffff,emissive:0x333333});
  for(let i=0;i<48;i++){const a=i/48*Math.PI*2;const dash=new THREE.Mesh(new THREE.BoxGeometry(.35,.04,2.2),dashMat);dash.position.set(Math.cos(a)*trackRadius,.08,Math.sin(a)*trackRadius);dash.rotation.y=-a;trackGroup.add(dash)}
  // start/finish stripe
  for(let i=0;i<12;i++){const m=new THREE.Mesh(new THREE.BoxGeometry(1,.12,1.1),new THREE.MeshStandardMaterial({color:i%2?0x111827:0xffffff}));m.position.set(-5.5+i, .12, trackRadius);trackGroup.add(m)}
}
function buildScenery(){
  const trunkMat=new THREE.MeshStandardMaterial({color:0x76503b}),leafMat=new THREE.MeshStandardMaterial({color:0x1f704b});
  for(let i=0;i<42;i++){const a=i/42*Math.PI*2,r=trackRadius+18+(i%3)*5,x=Math.cos(a)*r,z=Math.sin(a)*r;const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.35,.5,3,7),trunkMat);trunk.position.set(x,1.3,z);trunk.castShadow=true;scene.add(trunk);const crown=new THREE.Mesh(new THREE.SphereGeometry(2.1,8,7),leafMat);crown.position.set(x,3.5,z);crown.castShadow=true;scene.add(crown)}
  const postMat=new THREE.MeshStandardMaterial({color:0xffd166,emissive:0x553300});
  for(let i=0;i<16;i++){const a=i/16*Math.PI*2,r=trackRadius+trackWidth/2+2;const post=new THREE.Mesh(new THREE.CylinderGeometry(.25,.25,2.5,8),postMat);post.position.set(Math.cos(a)*r,1.2,Math.sin(a)*r);scene.add(post)}
}
function makeKart(config){
  const group=new THREE.Group(),bodyColor=new THREE.Color(config.color||0xff4d6d);
  const bodyMat=new THREE.MeshStandardMaterial({color:bodyColor,metalness:.25,roughness:.35});
  const dark=new THREE.MeshStandardMaterial({color:0x202838,roughness:.7});
  const glass=new THREE.MeshStandardMaterial({color:0x9cecff,metalness:.3,roughness:.15});
  const body=new THREE.Mesh(new THREE.BoxGeometry(2.2,.65,3.1),bodyMat);body.position.y=.85;body.castShadow=true;group.add(body);
  const nose=new THREE.Mesh(new THREE.BoxGeometry(1.8,.28,.8),bodyMat);nose.position.set(0,.78,-1.75);group.add(nose);
  const seat=new THREE.Mesh(new THREE.BoxGeometry(1.05,.65,1.05),dark);seat.position.set(0,1.35,.35);group.add(seat);
  const windshield=new THREE.Mesh(new THREE.BoxGeometry(1.15,.5,.12),glass);windshield.position.set(0,1.55,-.25);windshield.rotation.x=-.2;group.add(windshield);
  for(const x of [-1.15,1.15])for(const z of [-.95,1.05]){const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.48,.48,.38,16),dark);wheel.rotation.z=Math.PI/2;wheel.position.set(x,.5,z);wheel.castShadow=true;group.add(wheel)}
  // Character head and themed detail
  const headMat=new THREE.MeshStandardMaterial({color:config.character==="robot"?0xb8d7e8:config.character==="fox"?0xf39a53:config.character==="astronaut"?0xe6eaf2:0xffc69d});
  const head=new THREE.Mesh(new THREE.SphereGeometry(.48,16,12),headMat);head.position.set(0,1.85,.25);head.castShadow=true;group.add(head);
  const visor=new THREE.Mesh(new THREE.BoxGeometry(.58,.18,.08),new THREE.MeshStandardMaterial({color:config.character==="robot"?0x35d7ff:0x26354c,emissive:config.character==="robot"?0x124455:0x000000}));visor.position.set(0,1.9,-.18);group.add(visor);
  if(config.character==="fox"){for(const x of [-.3,.3]){const ear=new THREE.Mesh(new THREE.ConeGeometry(.18,.55,6),headMat);ear.position.set(x,2.28,.25);ear.rotation.z=x*.7;group.add(ear)}}
  if(config.kart==="tank"){const turret=new THREE.Mesh(new THREE.CylinderGeometry(.42,.52,.4,10),dark);turret.position.set(0,1.35,1);group.add(turret)}
  if(config.kart==="roadster"){const spoiler=new THREE.Mesh(new THREE.BoxGeometry(2,.12,.25),dark);spoiler.position.set(0,1.35,1.4);group.add(spoiler)}
  group.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});return group;
}
function trackPosition(progress,lane=0){const a=progress/trackRadius;const r=trackRadius+lane;return {x:Math.sin(a)*r,z:Math.cos(a)*r,yaw:a}}
function placeKart(kart,progress,lane=0){const p=trackPosition(progress,lane);kart.position.set(p.x,0,p.z);kart.rotation.y=p.yaw}
function createLocalKart(){if(playerKart)scene.remove(playerKart);playerKart=makeKart(playerConfig());scene.add(playerKart);placeKart(playerKart,0,-2.2);}

function animate(){
  animationId=requestAnimationFrame(animate);const dt=Math.min(clock?.getDelta()||.016,.04);
  if(gameState==="racing"&&playerKart)updateLocal(dt);
  if(gameState==="racing")updateRemote();
  if(playerKart&&gameState==="racing"){
    const target=new THREE.Vector3(playerKart.position.x+Math.sin(playerKart.rotation.y)*10,7,playerKart.position.z+Math.cos(playerKart.rotation.y)*10);
    const look=new THREE.Vector3(playerKart.position.x,1.1,playerKart.position.z);
    camera.position.lerp(target,.12);camera.lookAt(look);
  }else if(gameState==="menu"){camera.position.lerp(new THREE.Vector3(0,48,80),.03);camera.lookAt(0,0,0)}
  renderer.render(scene,camera);
}
let speed=0,angleProgress=0,laneOffset=-2.2,steerVisual=0;
function updateLocal(dt){
  const accel=keys.ArrowUp||keys.KeyW,brake=keys.ArrowDown||keys.KeyS,left=keys.ArrowLeft||keys.KeyA,right=keys.ArrowRight||keys.KeyD,drift=keys.Space;
  if(accel)speed+=24*dt;else speed-=9*dt;if(brake)speed-=32*dt;
  speed=THREE.MathUtils.clamp(speed,-8,34);
  const steer=(left?1:0)-(right?1:0);
  if(drift&&Math.abs(steer)>0&&speed>8){driftCharge=Math.min(1,driftCharge+dt*.65)}else if(driftCharge>.2){boostUntil=performance.now()+1100;driftCharge=0}
  const boost=performance.now()<boostUntil?12:0;
  const direction=speed>=0?1:-1;
  angleProgress+=speed*dt*.58*direction;
  laneOffset+=steer*dt*(Math.abs(speed)*.09+1.1);
  laneOffset=THREE.MathUtils.clamp(laneOffset,-trackWidth*.37,trackWidth*.37);
  const p=trackPosition(angleProgress,laneOffset);playerKart.position.set(p.x,0,p.z);playerKart.rotation.y=p.yaw+steer*.16;
  speed=Math.min(speed+boost*dt,42);
  const progress=angleProgress/(Math.PI*2*trackRadius);
  const completed=Math.floor(progress);
  if(completed>lapCount){lapCount=completed;$("lap").textContent=`${Math.min(lapCount+1,TOTAL_LAPS)} / ${TOTAL_LAPS}`;if(lapCount>=TOTAL_LAPS)finishRace(true)}
  $("speed").textContent=Math.round(Math.abs(speed)*4);
  if(performance.now()-lastBroadcast>60){sendState({type:"state",progress:angleProgress,lane:laneOffset,speed,lap:lapCount,config:playerConfig()});lastBroadcast=performance.now()}
}
function updateRemote(){
  for(const r of racers.values()){if(!r.mesh)continue;r.displayProgress=THREE.MathUtils.lerp(r.displayProgress??r.progress,r.progress,.18);placeKart(r.mesh,r.displayProgress,r.lane||2.2)}
}
function sendState(data){if(isHost){for(const c of connections.values())if(c.open)c.send({type:"peer-state",id:localId,...data})}else if(hostConn?.open)hostConn.send(data)}
let hostConn=null;
function addRemote(id,config){
  if(racers.has(id))return;const mesh=makeKart(config);scene.add(mesh);racers.set(id,{config,mesh,progress:0,displayProgress:0,lane:2.2,lap:0});
}
function removeRemote(id){const r=racers.get(id);if(r){scene.remove(r.mesh);racers.delete(id)}refreshPlayers()}
function handleData(id,data){
  if(data.type==="hello"&&isHost){const existing=racers.get(id);if(existing){scene.remove(existing.mesh);racers.delete(id)}addRemote(id,data.config);connections.get(id)?.send({type:"welcome",host:localId,players:Array.from(racers.entries()).map(([pid,r])=>({id:pid,config:r.config,progress:r.progress,lane:r.lane,lap:r.lap}))});broadcastRoster();return}
  if(data.type==="state"&&isHost){const r=racers.get(id);if(r){r.progress=data.progress;r.lane=data.lane;r.lap=data.lap;r.speed=data.speed}broadcast({type:"peer-state",id,...data});return}
  if(data.type==="welcome"&&!isHost){addRemote(data.host,{character:"pilot",kart:"comet",color:"#35d7ff",name:"Host"});for(const p of data.players||[])addRemote(p.id,p.config);setStatus("Connected! Waiting for the host to start.");refreshPlayers();return}
  if(data.type==="peer-state"){if(data.id===localId)return;if(!racers.has(data.id))addRemote(data.id,data.config||{character:"pilot",kart:"comet",color:"#35d7ff",name:"Racer"});const r=racers.get(data.id);r.progress=data.progress||0;r.lane=data.lane??2.2;r.lap=data.lap||0;return}
  if(data.type==="roster"){for(const p of data.players||[])if(p.id!==localId&&!racers.has(p.id))addRemote(p.id,p.config);refreshPlayers();return}
  if(data.type==="start"){beginRace();return}
  if(data.type==="leave"){removeRemote(id);return}
}
function broadcast(data){for(const c of connections.values())if(c.open)c.send(data)}
function broadcastRoster(){broadcast({type:"roster",players:Array.from(racers.entries()).map(([id,r])=>({id,config:r.config}))});refreshPlayers()}
function attachConnection(conn){
  connections.set(conn.peer,conn);
  conn.on("data",d=>handleData(conn.peer,d));
  conn.on("close",()=>{connections.delete(conn.peer);removeRemote(conn.peer);broadcastRoster()});
  conn.on("error",e=>console.warn("Peer connection",e));
  if(isHost){conn.on("open",()=>{addRemote(conn.peer,{character:"pilot",kart:"comet",color:"#35d7ff",name:"Racer"});conn.send({type:"hello-request"});refreshPlayers()})}
}
function createPeer(id){
  return new Promise((resolve,reject)=>{
    if(!window.Peer){reject(new Error("PeerJS did not load. Check your internet connection."));return}
    peer=new Peer(id,{debug:1});
    peer.on("open",id=>{localId=id;resolve(id)});
    peer.on("connection",attachConnection);
    peer.on("error",err=>{console.error(err);if(err.type==="unavailable-id")reject(new Error("That lobby code is already in use. Create another."));else if(err.type==="peer-unavailable")reject(new Error("Lobby not found. Check the code and try again."));else reject(new Error(err.message||"Connection error."))});
  });
}
async function createLobby(){
  if(peer)peer.destroy();isHost=true;roomCode=codeGen();setStatus("Creating your lobby…");$("createBtn").disabled=true;
  try{await createPeer("kart-"+roomCode.toLowerCase());createLocalKart();showRoom();$("waitingText").textContent="Share this code. Your friend can join from another device.";setStatus("Lobby ready. Waiting for racers…");refreshPlayers()}
  catch(e){setStatus(e.message,true);isHost=false}finally{$("createBtn").disabled=false}
}
async function joinLobby(){
  const code=$("roomInput").value.trim().toUpperCase();if(!/^[A-Z0-9]{6}$/.test(code)){setStatus("Enter a 6-character lobby code.",true);return}
  if(peer)peer.destroy();isHost=false;roomCode=code;setStatus("Connecting to lobby…");$("joinBtn").disabled=true;
  try{
    await createPeer();hostConn=peer.connect("kart-"+code.toLowerCase(),{reliable:true});
    hostConn.on("open",()=>{hostConn.send({type:"hello",config:playerConfig()});createLocalKart();showRoom();setStatus("Connected to lobby. Waiting for host to start.");refreshPlayers()});
    hostConn.on("data",d=>handleData("host",d));
    hostConn.on("close",()=>{setStatus("The host disconnected.",true)});
    setTimeout(()=>{if(!hostConn.open)setStatus("Still connecting… If this takes too long, check the code and try again.",true)},8000);
  }catch(e){setStatus(e.message,true)}finally{$("joinBtn").disabled=false}
}
function beginRace(){
  menu.classList.add("hidden");$("hud").classList.remove("hidden");$("finish").classList.add("hidden");
  gameState="racing";speed=0;angleProgress=0;laneOffset=isHost?-2.2:2.2;lapCount=0;driftCharge=0;boostUntil=0;raceStart=performance.now();$("lap").textContent="1 / 3";$("raceMessage").textContent="GO!";placeKart(playerKart,0,laneOffset);
  racers.forEach((r,i)=>{r.progress=0;r.lane=i%2?2.2:-2.2});
  if(isHost)broadcast({type:"start"});setTimeout(()=>{$("raceMessage").textContent="RACE ON"},1500);
}
function finishRace(won){if(gameState!=="racing")return;gameState="finished";$("finish").classList.remove("hidden");$("finishTitle").textContent=won?"FINISH LINE!":"RACE COMPLETE";$("finishDetail").textContent=`You completed ${TOTAL_LAPS} laps in ${((performance.now()-raceStart)/1000).toFixed(1)} seconds.`}
function backToLobby(){gameState="menu";$("finish").classList.add("hidden");$("hud").classList.add("hidden");menu.classList.remove("hidden");speed=0;angleProgress=0;lapCount=0;placeKart(playerKart,0,isHost?-2.2:2.2);setStatus(isHost?"Lobby is open. Invite another racer.":"Back in the lobby.");}
function leaveRace(){if(hostConn?.open)hostConn.send({type:"leave"});if(isHost)broadcast({type:"leave"});backToLobby()}
window.addEventListener("keydown",e=>{keys[e.code]=true;if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space"].includes(e.code))e.preventDefault();if(e.code==="KeyR"&&playerKart){angleProgress=0;laneOffset=isHost?-2.2:2.2;speed=0;placeKart(playerKart,0,laneOffset)}});
window.addEventListener("keyup",e=>keys[e.code]=false);
$("createBtn").addEventListener("click",createLobby);$("joinBtn").addEventListener("click",joinLobby);
$("copyBtn").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(roomCode);$("copyBtn").textContent="COPIED";setTimeout(()=>$("copyBtn").textContent="COPY",1200)}catch{setStatus("Copy unavailable — select the code and copy it.")}});
$("startBtn").addEventListener("click",()=>{if(isHost){beginRace()}});
$("leaveBtn").addEventListener("click",leaveRace);$("backBtn").addEventListener("click",backToLobby);
["character","kart","paint"].forEach(id=>$(id).addEventListener("change",()=>{if(gameState==="menu"&&playerKart)createLocalKart();refreshPlayers()}));
$("roomInput").addEventListener("input",e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,""));
init3D();createLocalKart();refreshPlayers();
