# MONOCLE · Creative Studio

An interactive WebGL portfolio for [MONOCLE Creative Studio](https://github.com/gavinpmcgee) — a boutique creative agency in Rowayton, CT.

Visitors explore the studio's work by scrolling through a torch-lit 3D cave, where each project hangs as an inscription on the cave wall. Click an inscription to walk up and examine it.

## Tech

- **React 18** + **Vite**
- **Three.js** — WebGL scene, custom GLSL shaders for fire & water particles, procedural cave textures, dynamic torch lighting

## Features

- Scroll-driven camera flight along a Catmull-Rom cave path
- Click-to-focus project panels with smooth camera transitions
- Procedurally generated cave geometry, stalactites, and bump/color textures
- Animated fire and water-drip particle systems (additive-blended shaders)
- Flickering torch point-lights and fog atmosphere
- Keyboard (`Esc`), mouse, and touch controls

## Projects featured

Monocle · The Michael James Group · Campbell Postpartum · Stamford Harbor Lighthouse · Rowayton Sixth Taxing District · Pocket Parrot · Porchfest 2026

## Getting started

```bash
npm install
npm run dev      # start the dev server
npm run build    # production build → dist/
npm run preview  # preview the production build
```

## Project structure

```
index.html
src/
  main.jsx              # React entry point
  App.jsx               # mounts the cave scene
  index.css             # global reset / full-bleed canvas
  components/
    CaveWebGL.jsx        # the entire interactive Three.js portfolio
```

---

Built with AI-native workflows. © Gavin McGee / MONOCLE Creative Studio.
