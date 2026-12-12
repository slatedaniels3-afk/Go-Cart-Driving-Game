# Neon Kart Rivals

A small browser-based 3D kart racer with character/kart customization and code-based online lobbies. It is designed to run as a static site on GitHub Pages.

## Run locally

Because this uses JavaScript modules, serve the folder through a local web server rather than opening `index.html` directly.

For example, with Python installed:

```bash
python -m http.server 8000
```

Then open <http://localhost:8000>.

## Publish with GitHub Pages

1. Create a new GitHub repository.
2. Upload **all three files** (`index.html`, `style.css`, `game.js`) and this README to the repository root.
3. Open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Choose branch `main` and folder `/ (root)`, then Save.
6. Wait for the Pages URL to appear. Open that URL over HTTPS.

## Play online with a friend

1. Both players open the same published GitHub Pages URL.
2. One player chooses a racer, kart, and color, then clicks **Create Lobby**.
3. Share the six-character lobby code.
4. The other player enters the code and clicks **Join**.
5. The host clicks **Start Race** once at least one other player has joined.

The game uses PeerJS/WebRTC for peer-to-peer data connections. PeerJS's hosted signaling service is used to help browsers find one another; actual game data is sent peer-to-peer when possible. Both players need a reasonably modern browser and an internet connection. Some school, work, or restrictive networks block WebRTC.

## Current prototype scope

- 3D oval track, scenery, follow camera, kart models, and racer variations.
- Four character choices, four kart styles, and five paint colors.
- Six-character lobby codes and host-started races.
- Keyboard controls: W/↑ accelerate, S/↓ brake/reverse, A/D or ←/→ steer, Space drift, R reset.
- Three-lap local race progress.

This is a playable prototype, not a production-grade competitive multiplayer game. The host currently relays player positions and starts the race; it does not yet include server-authoritative anti-cheat, matchmaking, reconnection, items, collision physics, or persistent accounts. The public PeerJS signaling service is convenient for prototypes but is not an uptime guarantee. For a larger public game, use a dedicated signaling/backend service and authoritative game server.

## Notes

- This project uses Three.js and PeerJS from public CDNs, so the browser needs internet access.
- The game is an original kart-racing prototype and does not use Nintendo's Mario characters, art, names, or tracks.
