# nbpgames.com

Drivable 3D island for the NBP Games channel (three.js, no build step).

- Add a new episode: put a 640x360 thumbnail in `assets/thumbs/epNN.jpg` and add a line at the top of `EPISODES` in `data.js` (the first six get billboards).
- Run locally: `python3 -m http.server` and open http://localhost:8000
- Deploys automatically via GitHub Pages on push to `main`.
