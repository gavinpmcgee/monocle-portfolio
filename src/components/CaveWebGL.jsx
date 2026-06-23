import { useState, useEffect, useRef, useCallback } from "react";
import * as THREE from "three";

// Number of placeholder image slides shown per project in the in-scene slider.
const SLIDE_COUNT = 3;

export default function CaveWebGL() {
  const mountRef = useRef(null);
  const scrollRef = useRef(0);
  const targetScrollRef = useRef(0);
  const stateRef = useRef({
    mode: "walking", // "walking" | "transitioning" | "viewing"
    viewingIndex: -1,
    camTarget: new THREE.Vector3(),
    lookTarget: new THREE.Vector3(),
    camStart: new THREE.Vector3(),
    lookStart: new THREE.Vector3(),
    transitionProgress: 0,
    returnScrollT: 0,
    hoveredPanel: -1,
    viewingSlide: 0,
    // In-scene zoom/pan while examining a panel. zoom 1 = fit; >1 zooms in.
    // pan is an in-plane offset (world units) along the panel's right/up axes.
    viewZoom: 1,
    viewPanX: 0,
    viewPanY: 0,
    baseDist: 0, // camera→panel distance that fits the panel (zoom = 1)
  });

  const [viewingProject, setViewingProject] = useState(null);
  const [showExit, setShowExit] = useState(false);
  const [cursorStyle, setCursorStyle] = useState("crosshair");
  const [atEnd, setAtEnd] = useState(false);
  const [showRotate, setShowRotate] = useState(false);
  const exitClickedRef = useRef(false);
  const endShownRef = useRef(false);

  // Prompt mobile visitors to rotate — the cave is built for landscape.
  useEffect(() => {
    const isMobileDevice =
      /Mobi|Android|iPhone|iPod|iPad/i.test(navigator.userAgent) ||
      (window.matchMedia("(pointer: coarse)").matches &&
        Math.min(window.innerWidth, window.innerHeight) <= 820);
    if (!isMobileDevice) return;
    const portrait = window.matchMedia("(orientation: portrait)");
    const update = () => setShowRotate(portrait.matches);
    update();
    portrait.addEventListener("change", update);
    return () => portrait.removeEventListener("change", update);
  }, []);

  const handleExit = useCallback(() => {
    exitClickedRef.current = true;
  }, []);

  const handleLaunch = useCallback(() => {
    const url = viewingProject?.url;
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  }, [viewingProject]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // ─── RENDERER ───
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Brighter while exploring the cave; back to a calmer level in the close-up
    // viewer so the screenshots aren't washed out. Eased between in the loop.
    const CAVE_EXPOSURE = 1.35;
    const VIEW_EXPOSURE = 0.6;
    renderer.toneMappingExposure = CAVE_EXPOSURE;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050302);
    scene.fog = new THREE.FogExp2(0x050302, 0.06);

    const camera = new THREE.PerspectiveCamera(65, container.clientWidth / container.clientHeight, 0.1, 200);

    // Raycaster
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    // ─── CAVE PATH ───
    const curvePoints = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(1, 0.3, -8),
      new THREE.Vector3(-1.5, -0.2, -18),
      new THREE.Vector3(0.5, 0.5, -28),
      new THREE.Vector3(-1, -0.1, -38),
      new THREE.Vector3(1.5, 0.3, -48),
      new THREE.Vector3(-0.5, -0.3, -58),
      new THREE.Vector3(0.8, 0.2, -68),
      new THREE.Vector3(-1, 0.4, -78),
      new THREE.Vector3(0, 0, -88),
      new THREE.Vector3(0.5, -0.2, -98),
      new THREE.Vector3(-0.8, 0.3, -108),
    ];
    const cavePath = new THREE.CatmullRomCurve3(curvePoints, false, "catmullrom", 0.5);

    // ─── CAVE TUNNEL ───
    const tubeGeo = new THREE.TubeGeometry(cavePath, 300, 4.5, 24, false);
    const caveMat = new THREE.MeshStandardMaterial({
      color: 0x1a140e,
      roughness: 0.95,
      metalness: 0.05,
      side: THREE.BackSide,
    });

    const bumpCanvas = document.createElement("canvas");
    bumpCanvas.width = 512; bumpCanvas.height = 512;
    const bCtx = bumpCanvas.getContext("2d");
    bCtx.fillStyle = "#808080";
    bCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 3000; i++) {
      const x = Math.random() * 512, y = Math.random() * 512;
      const r = 1 + Math.random() * 4;
      const v = Math.floor(100 + Math.random() * 80);
      bCtx.fillStyle = `rgb(${v},${v},${v})`;
      bCtx.beginPath(); bCtx.arc(x, y, r, 0, Math.PI * 2); bCtx.fill();
    }
    for (let i = 0; i < 200; i++) {
      const x = Math.random() * 512, y = Math.random() * 512;
      const r = 5 + Math.random() * 15;
      const v = Math.floor(80 + Math.random() * 100);
      bCtx.fillStyle = `rgb(${v},${v},${v})`;
      bCtx.beginPath(); bCtx.arc(x, y, r, 0, Math.PI * 2); bCtx.fill();
    }
    const bumpTex = new THREE.CanvasTexture(bumpCanvas);
    bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;
    bumpTex.repeat.set(8, 2);
    caveMat.bumpMap = bumpTex;
    caveMat.bumpScale = 0.3;

    const colorCanvas = document.createElement("canvas");
    colorCanvas.width = 512; colorCanvas.height = 512;
    const cCtx = colorCanvas.getContext("2d");
    cCtx.fillStyle = "#1a140e";
    cCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2000; i++) {
      const x = Math.random() * 512, y = Math.random() * 512;
      const r = 1 + Math.random() * 6;
      const cols = ["#1e1610","#251c14","#151008","#2a2018","#120e08","#302418"];
      cCtx.fillStyle = cols[Math.floor(Math.random() * cols.length)];
      cCtx.beginPath(); cCtx.arc(x, y, r, 0, Math.PI * 2); cCtx.fill();
    }
    const colorTex = new THREE.CanvasTexture(colorCanvas);
    colorTex.wrapS = colorTex.wrapT = THREE.RepeatWrapping;
    colorTex.repeat.set(8, 2);
    caveMat.map = colorTex;

    const caveMesh = new THREE.Mesh(tubeGeo, caveMat);
    scene.add(caveMesh);

    // ─── STALACTITES ───
    const stalGeo = new THREE.ConeGeometry(0.15, 1.2, 6);
    const stalMat = new THREE.MeshStandardMaterial({ color: 0x2a1f15, roughness: 0.9 });
    for (let i = 0; i < 180; i++) {
      const t = Math.random();
      const pos = cavePath.getPointAt(t);
      const angle = Math.random() * Math.PI * 2;
      const radius = 3.8 + Math.random() * 0.5;
      const isCeiling = Math.random() > 0.4;
      const offset = new THREE.Vector3(
        Math.cos(angle) * radius,
        isCeiling ? Math.abs(Math.sin(angle)) * radius : -Math.abs(Math.sin(angle)) * radius,
        0
      );
      const tangent = cavePath.getTangentAt(t);
      const up = new THREE.Vector3(0, 1, 0);
      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const realUp = new THREE.Vector3().crossVectors(right, tangent).normalize();
      const worldOffset = new THREE.Vector3()
        .addScaledVector(right, offset.x)
        .addScaledVector(realUp, offset.y);
      const stal = new THREE.Mesh(stalGeo, stalMat);
      const scale = 0.4 + Math.random() * 1.2;
      stal.scale.set(0.5 + Math.random() * 0.5, scale, 0.5 + Math.random() * 0.5);
      stal.position.copy(pos).add(worldOffset);
      if (isCeiling) stal.rotation.z = Math.PI;
      stal.rotation.x = (Math.random() - 0.5) * 0.3;
      stal.rotation.y = Math.random() * Math.PI;
      scene.add(stal);
    }

    // ─── TORCHES ───
    const torchPositions = [];
    const torchLights = [];
    const torchTs = [0.05, 0.18, 0.32, 0.48, 0.62, 0.78, 0.92];

    torchTs.forEach((t) => {
      const pos = cavePath.getPointAt(t);
      const tangent = cavePath.getTangentAt(t);
      const up = new THREE.Vector3(0, 1, 0);
      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const side = Math.random() > 0.5 ? 1 : -1;
      const wallPos = pos.clone().addScaledVector(right, side * 3.8);
      wallPos.y += 1.2;

      const handleGeo = new THREE.CylinderGeometry(0.04, 0.06, 0.6, 6);
      const handleMat = new THREE.MeshStandardMaterial({ color: 0x3a2510, roughness: 0.8 });
      const handle = new THREE.Mesh(handleGeo, handleMat);
      handle.position.copy(wallPos);
      scene.add(handle);

      const wrapGeo = new THREE.CylinderGeometry(0.1, 0.08, 0.15, 8);
      const wrapMat = new THREE.MeshStandardMaterial({ color: 0x5a3a1a, roughness: 0.7 });
      const wrap = new THREE.Mesh(wrapGeo, wrapMat);
      wrap.position.copy(wallPos).add(new THREE.Vector3(0, 0.35, 0));
      scene.add(wrap);

      const light = new THREE.PointLight(0xff8820, 3, 12, 1.5);
      light.position.copy(wallPos).add(new THREE.Vector3(0, 0.6, 0));
      scene.add(light);

      torchLights.push({ light, baseIntensity: 3 });
      torchPositions.push(wallPos.clone().add(new THREE.Vector3(0, 0.5, 0)));
    });

    // ─── FIRE PARTICLES ───
    const fireCount = 60;
    const firePerTorch = fireCount;
    const totalFire = firePerTorch * torchPositions.length;
    const fireGeo = new THREE.BufferGeometry();
    const firePosArr = new Float32Array(totalFire * 3);
    const fireSizes = new Float32Array(totalFire);
    const fireAlphas = new Float32Array(totalFire);
    const fireVelocities = [];

    for (let t = 0; t < torchPositions.length; t++) {
      const tp = torchPositions[t];
      for (let i = 0; i < firePerTorch; i++) {
        const idx = t * firePerTorch + i;
        firePosArr[idx * 3] = tp.x + (Math.random() - 0.5) * 0.15;
        firePosArr[idx * 3 + 1] = tp.y + Math.random() * 0.4;
        firePosArr[idx * 3 + 2] = tp.z + (Math.random() - 0.5) * 0.15;
        fireSizes[idx] = 0.08 + Math.random() * 0.12;
        fireAlphas[idx] = Math.random();
        fireVelocities.push({
          x: (Math.random() - 0.5) * 0.01, y: 0.01 + Math.random() * 0.02,
          z: (Math.random() - 0.5) * 0.01, life: Math.random(), torchIdx: t,
        });
      }
    }
    fireGeo.setAttribute("position", new THREE.BufferAttribute(firePosArr, 3));
    fireGeo.setAttribute("size", new THREE.BufferAttribute(fireSizes, 1));
    fireGeo.setAttribute("alpha", new THREE.BufferAttribute(fireAlphas, 1));

    const fireMatShader = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: {},
      vertexShader: `
        attribute float size; attribute float alpha; varying float vAlpha;
        void main() {
          vAlpha = alpha;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * (200.0 / -mvPos.z);
          gl_Position = projectionMatrix * mvPos;
        }`,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float falloff = 1.0 - d * d;
          vec3 col = mix(vec3(1.0, 0.85, 0.3), vec3(1.0, 0.3, 0.05), d);
          gl_FragColor = vec4(col, falloff * vAlpha * 0.7);
        }`,
    });
    scene.add(new THREE.Points(fireGeo, fireMatShader));

    // ─── WATER DRIP PARTICLES ───
    const waterCount = 200;
    const waterGeo = new THREE.BufferGeometry();
    const waterPosArr = new Float32Array(waterCount * 3);
    const waterSizes = new Float32Array(waterCount);
    const waterAlphas = new Float32Array(waterCount);
    const waterVels = [];

    for (let i = 0; i < waterCount; i++) {
      const t = Math.random();
      const pos = cavePath.getPointAt(t);
      waterPosArr[i*3] = pos.x + (Math.random()-0.5)*4;
      waterPosArr[i*3+1] = pos.y + 3 + Math.random()*1.5;
      waterPosArr[i*3+2] = pos.z + (Math.random()-0.5)*2;
      waterSizes[i] = 0.03 + Math.random()*0.05;
      waterAlphas[i] = 0.3 + Math.random()*0.5;
      waterVels.push({
        vy: -0.005 - Math.random()*0.015,
        startY: waterPosArr[i*3+1], baseX: waterPosArr[i*3],
        baseZ: waterPosArr[i*3+2], phase: Math.random()*Math.PI*2, t,
      });
    }
    waterGeo.setAttribute("position", new THREE.BufferAttribute(waterPosArr, 3));
    waterGeo.setAttribute("size", new THREE.BufferAttribute(waterSizes, 1));
    waterGeo.setAttribute("alpha", new THREE.BufferAttribute(waterAlphas, 1));

    const waterMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `
        attribute float size; attribute float alpha; varying float vAlpha;
        void main() {
          vAlpha = alpha;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * (150.0 / -mvPos.z);
          gl_Position = projectionMatrix * mvPos;
        }`,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float falloff = 1.0 - d;
          vec3 col = mix(vec3(0.5, 0.8, 0.95), vec3(0.3, 0.6, 0.85), d);
          gl_FragColor = vec4(col, falloff * vAlpha * 0.6);
        }`,
    });
    scene.add(new THREE.Points(waterGeo, waterMat));

    // ─── PORTFOLIO PANELS ───
    const portfolioItems = [
      { t: 0.1, title: "MONOCLE", subtitle: "Creative Studio",
        body: "Boutique agency for established brands,\nfamily businesses & civic organizations.\nRowayton, CT · Est. 2024",
        detail: "Web development, brand identity, social media\nmanagement, pitch decks, and integrated\nmarketing on a retainer model.\n\nBuilt with AI-native workflows from day one.\nServing HNW families, wholesale brands,\nand coastal New England communities.",
        color: "#e8d5a8", accent: "#ff9930", images: ["monocle"],
        url: "https://www.rockefellergroup.com" },
      { t: 0.22, title: "THE MICHAEL JAMES GROUP", subtitle: "Luxury Concierge",
        body: "Full brand identity, landing page &\nmessaging framework for an elite\nglobal travel firm. 40+ countries.",
        detail: "Member-based global concierge with 18+\nyears of experience. Luxury landing page,\ncomprehensive brand messaging framework,\nwireframe deck, animated scroll route.\n\nDirect, quietly wealthy, non-salesy tone\ntargeting multigenerational HNW families.",
        color: "#d4c4a0", accent: "#c8a050", images: ["michael-james"] },
      { t: 0.35, title: "CAMPBELL POSTPARTUM", subtitle: "Brand Launch",
        body: "Podcast to commercial brand.\nNaming, identity, Shopify store,\npitch deck & recovery legging launch.",
        detail: "Evolving the C-Section Experience podcast\ninto Campbell Postpartum Recovery.\n\nDebut recovery legging with integrated\nclinical abdominal binder. Shopify Liquid\npre-sale pages, pitch deck, and full\nbrand identity with Scrapbook Noir aesthetic.",
        color: "#c8dab0", accent: "#8cb860", images: ["campbell"] },
      { t: 0.48, title: "STAMFORD HARBOR LIGHTHOUSE", subtitle: "Interactive Experience",
        body: "3D Three.js lighthouse, underwater\ndive experience, donation flow &\ncampaign content for preservation.",
        detail: "Full website with Three.js 3D model,\ninteractive underwater dive, donation flow,\nmission copy, blog rewrites, corporate\nsponsorship materials, and QR codes.\n\nGiving Tuesday campaign, progress reports,\nand Lighthouse Social event planning.",
        color: "#a8c8e0", accent: "#5090c0", images: ["lighthouse"] },
      { t: 0.6, title: "ROWAYTON SIXTH TAXING DISTRICT", subtitle: "Civic Platform",
        body: "Complete website overhaul. Property\npages, history timeline, CMS\narchitecture for all facilities.",
        detail: "Content for Bayley Beach, Dog Park,\nCommunity Center, Train Station,\nPinkney Park, RAC, RFD, and parking.\n\nHistory timeline, community values copy,\nWebflow CMS setup, and form\ntroubleshooting across all properties.",
        color: "#d0b8a0", accent: "#a07850", images: ["rowayton"] },
      { t: 0.72, title: "POCKET PARROT", subtitle: "SaaS Product",
        body: "Chrome extension clipboard manager.\nSupabase, RevenueCat, Stripe,\nlicense system & animated demos.",
        detail: "Full SaaS product shipped end-to-end.\nSupabase backend, RevenueCat billing,\nStripe integration, license key system.\n\nAnimated landing page demos, Chrome\nWeb Store deployment, and complete\nuser onboarding flow.",
        color: "#a8d8b8", accent: "#40b070", images: ["pocket-parrot"] },
      { t: 0.84, title: "PORCHFEST 2026", subtitle: "Community Event",
        body: "Event branding, animated promo,\nposter system, QR artist pages\n& full event website.",
        detail: "June 6 community music festival.\nFull event site, animated promo video,\nAI-generated poster design system,\nemail campaign drafts, and QR-coded\nartist pages.\n\nPart of Rowayton's vibrant local\nmusic and community culture.",
        color: "#d8b8d0", accent: "#b060a0", images: ["porchfest"] },
      { t: 0.94, title: "CAPABILITIES", subtitle: "",
        body: "Web Development · Brand Identity\nSocial Media · Pitch Decks\nAI Consulting · Integrated Marketing",
        detail: "Webflow · Shopify · Custom JS · Three.js\nBrand Strategy · Visual Systems · Voice\nContent · Management · Meta Campaigns\nInvestor · Sales · Internal Decks\n\nIn-person AI consulting and training\nfor C-Suite executives using locally-run\nprivate AI models.",
        color: "#e8d5a8", accent: "#ff8820" },
    ];

    // Build two textures per panel: normal + focused (detailed)
    function buildPanelCanvas(item, detailed) {
      const canvas = document.createElement("canvas");
      canvas.width = 800; canvas.height = 540;
      const ctx = canvas.getContext("2d");

      // Background
      ctx.fillStyle = "rgba(12,9,6,0.92)";
      ctx.fillRect(0, 0, 800, 540);

      // Outer border
      ctx.strokeStyle = item.accent + (detailed ? "70" : "40");
      ctx.lineWidth = detailed ? 2.5 : 2;
      ctx.strokeRect(15, 15, 770, 510);

      // Inner border
      ctx.strokeStyle = item.accent + "20";
      ctx.lineWidth = 1;
      ctx.strokeRect(22, 22, 756, 496);

      // Corner marks
      ctx.strokeStyle = item.accent + "60";
      ctx.lineWidth = 1.5;
      [[28,38,28,28,38,28],[762,28,772,28,772,38],[28,502,28,512,38,512],[762,512,772,512,772,502]]
        .forEach(([x1,y1,x2,y2,x3,y3]) => {
          ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.lineTo(x3,y3); ctx.stroke();
        });

      // Title
      ctx.font = `bold ${detailed ? 32 : 28}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      ctx.fillStyle = item.color;
      ctx.textAlign = "left";
      ctx.shadowColor = item.accent;
      ctx.shadowBlur = detailed ? 25 : 15;
      ctx.fillText(item.title, 45, 75);
      ctx.shadowBlur = 0;

      // Subtitle
      if (item.subtitle) {
        ctx.font = `italic ${detailed ? 18 : 16}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
        ctx.fillStyle = item.accent;
        ctx.fillText(item.subtitle, 45, 108);
      }

      // Divider
      ctx.strokeStyle = item.accent + "50";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(45, 128); ctx.lineTo(detailed ? 500 : 350, 128); ctx.stroke();

      // Body
      const bodyText = detailed ? item.detail : item.body;
      ctx.font = `${detailed ? 17 : 16}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      ctx.fillStyle = item.color + (detailed ? "dd" : "cc");
      const lines = bodyText.split("\n");
      lines.forEach((line, li) => {
        ctx.fillText(line, 45, 162 + li * (detailed ? 30 : 28));
      });

      // "Viewing" badge
      if (detailed) {
        ctx.font = "11px Helvetica Neue, Helvetica, Arial, sans-serif";
        ctx.fillStyle = item.accent + "80";
        ctx.textAlign = "right";
        ctx.fillText("▸ PRESS ESC OR CLICK ✕ TO RETURN", 755, 500);
      }

      return canvas;
    }

    // ─── SCREENSHOT LOADING ───
    // Drop real screenshots into `public/portfolio/` named after each item's
    // `images` slug (e.g. michael-james.jpg). The image becomes the entire
    // portfolio piece: the panel is resized to the image's aspect ratio and the
    // image fills it edge to edge. Missing files fall back to the text card.
    // NB: no SVG — Safari/WebKit taints a canvas when an SVG image is drawn to
    // it, which makes the WebGL texture upload fail and leaves the panel showing
    // only its flat emissive colour. Raster formats composite cleanly.
    const IMG_EXTS = ["jpg", "jpeg", "png", "webp"];
    const PANEL_H = 2.2; // panel height in world units; width follows image aspect

    // On phones, prefer a project's mobile-optimised (portrait) artwork when it
    // has one. The panel resizes to whatever image loads, so its ratio follows.
    const isMobile =
      window.matchMedia("(max-width: 820px)").matches ||
      /Mobi|Android|iPhone|iPod|iPad/i.test(navigator.userAgent);
    const resolveImages = (item) =>
      isMobile && item.imagesMobile && item.imagesMobile.length
        ? item.imagesMobile
        : item.images || [];
    function loadImage(slug) {
      return new Promise((resolve) => {
        let i = 0;
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => {
          i += 1;
          if (i < IMG_EXTS.length) img.src = `portfolio/${slug}.${IMG_EXTS[i]}`;
          else resolve(null);
        };
        img.src = `portfolio/${slug}.${IMG_EXTS[0]}`;
      });
    }

    // A canvas holding an image at its native size — used as a full-bleed,
    // un-cropped panel texture.
    function imageCanvas(img) {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth || img.width;
      c.height = img.naturalHeight || img.height;
      c.getContext("2d").drawImage(img, 0, 0);
      return c;
    }

    const panels = [];
    const panelMeshes = []; // for raycasting

    portfolioItems.forEach((item, idx) => {
      const normalCanvas = buildPanelCanvas(item, false);

      const normalTex = new THREE.CanvasTexture(normalCanvas);
      normalTex.minFilter = THREE.LinearFilter;

      // Dynamic canvas the in-scene slider draws each slide onto.
      const slideCanvas = document.createElement("canvas");
      slideCanvas.width = 800;
      slideCanvas.height = 550;
      const slideCtx = slideCanvas.getContext("2d");
      const slideTex = new THREE.CanvasTexture(slideCanvas);
      slideTex.minFilter = THREE.LinearFilter;

      const panelMat = new THREE.MeshStandardMaterial({
        map: normalTex,
        transparent: true,
        roughness: 0.7,
        emissive: new THREE.Color(item.accent),
        emissiveIntensity: 0.08,
        side: THREE.DoubleSide,
      });

      const panelGeo = new THREE.PlaneGeometry(3.2, 2.2);
      const panelMesh = new THREE.Mesh(panelGeo, panelMat);

      // Position on cave wall
      const pos = cavePath.getPointAt(item.t);
      const tangent = cavePath.getTangentAt(item.t);
      const up = new THREE.Vector3(0, 1, 0);
      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();

      const side = idx % 2 === 0 ? 1 : -1;
      panelMesh.position.copy(pos).addScaledVector(right, side * 3.85);
      panelMesh.position.y += 0.3;

      // Face inward — lookAt already points the readable front face toward the
      // cave centre (and the viewing camera), so no extra flip is needed. The
      // old `rotateY(Math.PI)` on one side showed the mirrored back face.
      panelMesh.lookAt(pos);

      // Compute the panel's inward-facing normal for camera positioning
      const panelNormal = new THREE.Vector3().subVectors(pos, panelMesh.position).normalize();

      // Orthonormal in-plane axes for zoom-pan: up is world-up flattened into the
      // panel plane; right = up × normal (equals the viewing camera's right vector,
      // so dragging right pans the view right).
      const axisUp = new THREE.Vector3(0, 1, 0);
      axisUp.addScaledVector(panelNormal, -axisUp.dot(panelNormal)).normalize();
      const axisRight = new THREE.Vector3().crossVectors(axisUp, panelNormal).normalize();

      // Gentle glow light
      const panelLight = new THREE.PointLight(new THREE.Color(item.accent), 0.3, 5, 2);
      panelLight.position.copy(panelMesh.position);
      scene.add(panelLight);

      scene.add(panelMesh);
      panelMesh.userData = { panelIndex: idx };
      panelMeshes.push(panelMesh);
      panels.push({
        mesh: panelMesh, t: item.t, light: panelLight, side,
        normalTex, slideCanvas, slideCtx, slideTex, panelNormal, item,
        right: right.clone(), axisRight, axisUp,
        // Wall texture shown while walking (screenshot once loaded, else the
        // text card). slideImgs are the loaded screenshots for the focused
        // slider; slideCount adapts to however many a project actually has.
        wallTex: normalTex,
        slideImgs: [],
        slideCount: resolveImages(item).length || SLIDE_COUNT,
        size: { w: 3.2, h: PANEL_H }, // updated to the image's size once loaded
      });
    });

    // Load each project's screenshots and swap them onto the wall when ready.
    panels.forEach((panel, idx) => {
      const slugs = resolveImages(panel.item);
      if (!slugs.length) return;
      Promise.all(slugs.map(loadImage)).then((imgs) => {
        panel.slideImgs = imgs; // nulls stay as placeholder slides
        const hero = imgs[0];
        if (hero) {
          // Resize the panel to the image's aspect ratio so the image IS the
          // whole piece — full-bleed, no crop, no letterbox.
          const aspect = (hero.naturalWidth || hero.width) / (hero.naturalHeight || hero.height);
          panel.mesh.geometry.dispose();
          panel.mesh.geometry = new THREE.PlaneGeometry(PANEL_H * aspect, PANEL_H);
          panel.size = { w: PANEL_H * aspect, h: PANEL_H };

          const tex = new THREE.CanvasTexture(imageCanvas(hero));
          tex.minFilter = THREE.LinearFilter;
          panel.wallTex = tex;
          const st = stateRef.current;
          const beingViewed = st.viewingIndex === idx && st.mode !== "walking";
          if (!beingViewed) {
            panel.mesh.material.map = tex;
            panel.mesh.material.needsUpdate = true;
          }
        }
      });
    });

    // ─── IN-SCENE VIEWER: the image is the entire piece ───
    // Draws slide `index` full-bleed onto the panel canvas. Navigation arrows +
    // dots only appear when a project actually has more than one image; the
    // left/right thirds (and ← → keys) still navigate via the click handler.
    function drawSlide(panel, index) {
      const ctx = panel.slideCtx;
      const canvas = panel.slideCanvas;
      const item = panel.item;
      const slideCount = panel.slideCount;
      const shot = panel.slideImgs[index];

      if (shot) {
        const iw = shot.naturalWidth || shot.width;
        const ih = shot.naturalHeight || shot.height;
        if (canvas.width !== iw) canvas.width = iw;
        if (canvas.height !== ih) canvas.height = ih;
        ctx.clearRect(0, 0, iw, ih);
        ctx.drawImage(shot, 0, 0, iw, ih);

        if (slideCount > 1) {
          const cy = ih / 2;
          const r = Math.max(26, Math.round(ih * 0.045));
          const drawArrow = (cx, pointLeft) => {
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(8,5,3,0.55)";
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = item.accent + "bb";
            ctx.stroke();
            const ax = r * 0.22, ay = r * 0.4;
            ctx.beginPath();
            ctx.lineWidth = r * 0.14;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.strokeStyle = "#ffffff";
            ctx.moveTo(cx + (pointLeft ? ax : -ax), cy - ay);
            ctx.lineTo(cx + (pointLeft ? -ax : ax), cy);
            ctx.lineTo(cx + (pointLeft ? ax : -ax), cy + ay);
            ctx.stroke();
          };
          drawArrow(r * 1.5, true);
          drawArrow(iw - r * 1.5, false);

          const dotY = ih - r;
          const gap = r * 1.1;
          const startX = iw / 2 - ((slideCount - 1) * gap) / 2;
          for (let i = 0; i < slideCount; i++) {
            ctx.beginPath();
            ctx.fillStyle = i === index ? item.accent : "rgba(255,255,255,0.45)";
            ctx.arc(startX + i * gap, dotY, i === index ? r * 0.16 : r * 0.11, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        // Fallback for items without an image (e.g. CAPABILITIES): a centred
        // title / subtitle / blurb card at the panel's default 800 × 550 aspect.
        const W = 800, H = 550;
        if (canvas.width !== W) canvas.width = W;
        if (canvas.height !== H) canvas.height = H;
        const bg = ctx.createLinearGradient(0, 0, W, H);
        bg.addColorStop(0, "#1a130b");
        bg.addColorStop(1, "#0a0704");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = item.accent + "66";
        ctx.lineWidth = 2.5;
        ctx.strokeRect(16, 16, W - 32, H - 32);

        ctx.textAlign = "center";
        ctx.font = `bold 40px "Helvetica Neue", Helvetica, Arial, sans-serif`;
        ctx.fillStyle = item.color;
        ctx.shadowColor = item.accent;
        ctx.shadowBlur = 18;
        ctx.fillText(item.title, W / 2, 150);
        ctx.shadowBlur = 0;

        let y = 205;
        if (item.subtitle) {
          ctx.font = "italic 20px Helvetica Neue, Helvetica, Arial, sans-serif";
          ctx.fillStyle = item.accent;
          ctx.fillText(item.subtitle, W / 2, y);
          y += 18;
        }
        ctx.strokeStyle = item.accent + "55";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(W / 2 - 70, y); ctx.lineTo(W / 2 + 70, y); ctx.stroke();
        y += 36;

        ctx.font = "18px Helvetica Neue, Helvetica, Arial, sans-serif";
        ctx.fillStyle = item.color + "cc";
        (item.detail || item.body || "").split("\n").forEach((line) => {
          ctx.fillText(line, W / 2, y);
          y += 28;
        });
      }

      panel.slideTex.needsUpdate = true;
    }

    function goToSlide(delta) {
      const st = stateRef.current;
      if (st.viewingIndex < 0) return;
      const n = panels[st.viewingIndex].slideCount;
      st.viewingSlide = (st.viewingSlide + delta + n) % n;
      st.viewZoom = 1; st.viewPanX = 0; st.viewPanY = 0; // each slide starts fitted
      drawSlide(panels[st.viewingIndex], st.viewingSlide);
    }

    // Canvas-drawn text (text cards + slider captions) only picks up the custom
    // font once it's actually loaded, so re-render those textures when ready.
    if (document.fonts && document.fonts.load) {
      Promise.all([
        document.fonts.load('28px "Helvetica Neue", Helvetica, Arial, sans-serif'),
        document.fonts.load('bold 32px "Helvetica Neue", Helvetica, Arial, sans-serif'),
        document.fonts.load('italic 18px "Helvetica Neue", Helvetica, Arial, sans-serif'),
      ]).then(() => {
        panels.forEach((panel) => {
          panel.normalTex.image = buildPanelCanvas(panel.item, false);
          panel.normalTex.needsUpdate = true;
        });
        const st = stateRef.current;
        if (st.viewingIndex >= 0) drawSlide(panels[st.viewingIndex], st.viewingSlide);
      }).catch(() => {});
    }

    // ─── AMBIENT ───
    scene.add(new THREE.AmbientLight(0x1a140e, 0.15));

    // ─── END-OF-CAVE GLOW (draws the eye toward the contact reveal) ───
    const endPos = cavePath.getPointAt(0.999);
    const endGlow = new THREE.PointLight(0xffb050, 0, 14, 2);
    endGlow.position.copy(endPos);
    scene.add(endGlow);

    // ─── WATER POOLS ───
    for (let i = 0; i < 8; i++) {
      const t = 0.1 + (i/8)*0.8;
      const pos = cavePath.getPointAt(t);
      const poolGeo = new THREE.CircleGeometry(0.3 + Math.random()*0.5, 16);
      const poolMat = new THREE.MeshStandardMaterial({
        color: 0x1a3040, roughness: 0.1, metalness: 0.4, transparent: true, opacity: 0.5,
      });
      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.position.set(pos.x+(Math.random()-0.5)*3, pos.y-4, pos.z+(Math.random()-0.5)*2);
      pool.rotation.x = -Math.PI/2;
      scene.add(pool);
    }

    // ─── SCROLL ───
    const ZOOM_MIN = 1, ZOOM_MAX = 4;
    const onWheel = (e) => {
      e.preventDefault();
      const st = stateRef.current;
      if (st.mode === "viewing") {
        // Scroll up = zoom in. Exponential so it feels even across the range.
        const next = st.viewZoom * Math.exp(-e.deltaY * 0.0015);
        st.viewZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next));
        return;
      }
      if (st.mode !== "walking") return;
      targetScrollRef.current += e.deltaY * 0.0003;
      targetScrollRef.current = Math.max(0, Math.min(0.97, targetScrollRef.current));
    };
    container.addEventListener("wheel", onWheel, { passive: false });

    // Convert a screen-pixel delta into a world-space pan delta at the panel
    // plane for the current zoom (used by both mouse drag and touch pan).
    const worldPerPixel = () => {
      const st = stateRef.current;
      const dist = st.baseDist / st.viewZoom;
      const halfFov = THREE.MathUtils.degToRad(camera.fov) / 2;
      return (2 * dist * Math.tan(halfFov)) / renderer.domElement.clientHeight;
    };

    let touchY = 0;
    let pinchStartDist = 0, pinchStartZoom = 1;
    let panLastX = 0, panLastY = 0, touchPanning = false;
    const touchSpan = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

    const onTouchStart = (e) => {
      const st = stateRef.current;
      if (st.mode === "viewing") {
        if (e.touches.length === 2) {
          pinchStartDist = touchSpan(e.touches);
          pinchStartZoom = st.viewZoom;
          touchPanning = false;
        } else if (e.touches.length === 1) {
          panLastX = e.touches[0].clientX;
          panLastY = e.touches[0].clientY;
          touchPanning = st.viewZoom > 1.01; // only pan once zoomed in
        }
        return;
      }
      touchY = e.touches[0].clientY;
    };
    const onTouchMove = (e) => {
      const st = stateRef.current;
      if (st.mode === "viewing") {
        if (e.touches.length === 2 && pinchStartDist > 0) {
          e.preventDefault();
          const ratio = touchSpan(e.touches) / pinchStartDist;
          st.viewZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, pinchStartZoom * ratio));
        } else if (e.touches.length === 1 && touchPanning) {
          e.preventDefault();
          const t = e.touches[0];
          const perPx = worldPerPixel();
          st.viewPanX -= (t.clientX - panLastX) * perPx; // content follows finger
          st.viewPanY += (t.clientY - panLastY) * perPx;
          panLastX = t.clientX;
          panLastY = t.clientY;
        }
        return;
      }
      if (st.mode !== "walking") return;
      e.preventDefault();
      const dy = touchY - e.touches[0].clientY;
      touchY = e.touches[0].clientY;
      targetScrollRef.current += dy * 0.0008;
      targetScrollRef.current = Math.max(0, Math.min(0.97, targetScrollRef.current));
    };
    const onTouchEnd = (e) => {
      if (e.touches.length < 2) pinchStartDist = 0;
      if (e.touches.length === 0) touchPanning = false;
    };
    container.addEventListener("touchstart", onTouchStart, { passive: true });
    container.addEventListener("touchmove", onTouchMove, { passive: false });
    container.addEventListener("touchend", onTouchEnd, { passive: true });

    // ─── CLICK TO FOCUS / NAVIGATE SLIDES ───
    const onClick = (e) => {
      const st = stateRef.current;
      if (st.mode === "transitioning") return;

      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);

      // While viewing, click the panel's left/right third to change slides.
      // When zoomed in, clicks are reserved for panning, so ignore them here.
      if (st.mode === "viewing") {
        if (st.viewZoom > 1.01) return;
        const panel = panels[st.viewingIndex];
        if (panel) {
          const hit = raycaster.intersectObject(panel.mesh, false)[0];
          if (hit && hit.uv) {
            if (hit.uv.x < 0.34) goToSlide(-1);
            else if (hit.uv.x > 0.66) goToSlide(1);
          }
        }
        return;
      }

      const hits = raycaster.intersectObjects(panelMeshes, false);

      if (hits.length > 0) {
        const idx = hits[0].object.userData.panelIndex;
        const panel = panels[idx];

        // Save current camera state
        st.camStart.copy(camera.position);
        const currentLook = cavePath.getPointAt(Math.min(scrollRef.current + 0.03, 0.999));
        st.lookStart.copy(currentLook);

        // Position the camera far enough in front that the whole panel fits the
        // current viewport — fits BOTH height and width, so portrait panels on a
        // narrow (mobile) screen aren't clipped at the sides.
        const halfFov = THREE.MathUtils.degToRad(camera.fov) / 2;
        const margin = 1.14;
        const distH = (panel.size.h * margin) / (2 * Math.tan(halfFov));
        const distW = (panel.size.w * margin) / (2 * Math.tan(halfFov) * camera.aspect);
        const dist = Math.max(1.8, distH, distW);
        st.camTarget.copy(panel.mesh.position).addScaledVector(panel.panelNormal, dist);
        st.camTarget.y = panel.mesh.position.y;
        st.lookTarget.copy(panel.mesh.position);

        // Start fitted; the wheel/pinch can zoom in from here.
        st.baseDist = dist;
        st.viewZoom = 1; st.viewPanX = 0; st.viewPanY = 0;

        st.mode = "transitioning";
        st.viewingIndex = idx;
        st.transitionProgress = 0;
        st.returnScrollT = scrollRef.current;

        // Swap to the slider texture and render the first slide. Show it as a
        // self-lit screen: emissive map = slide, white emissive, black diffuse,
        // so torch/accent lights can't tint or wash out the text.
        st.viewingSlide = 0;
        drawSlide(panel, 0);
        const m = panel.mesh.material;
        m.map = panel.slideTex;
        m.emissiveMap = panel.slideTex;
        m.emissive.set(0xffffff);
        m.color.set(0x000000);
        m.emissiveIntensity = 1.0;
        // Draw the focused panel over the cave geometry so stalactites/rocks
        // can't cut a dark seam across the slide.
        m.depthTest = false;
        panel.mesh.renderOrder = 10;
        m.needsUpdate = true;

        setViewingProject(panel.item);
        setShowExit(false); // Show after transition
      }
    };
    renderer.domElement.addEventListener("click", onClick);

    // ─── HOVER DETECTION + DRAG-TO-PAN ───
    let dragging = false, dragLastX = 0, dragLastY = 0;
    const onMouseDown = (e) => {
      const st = stateRef.current;
      if (st.mode === "viewing" && st.viewZoom > 1.01) {
        dragging = true;
        dragLastX = e.clientX;
        dragLastY = e.clientY;
        setCursorStyle("grabbing");
      }
    };
    const onMouseUp = () => {
      if (dragging) {
        dragging = false;
        setCursorStyle("grab");
      }
    };

    const onMouseMove = (e) => {
      const st = stateRef.current;
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      // While viewing: drag pans (when zoomed); otherwise show a pointer over the
      // panel's left/right slide-arrow zones.
      if (st.mode === "viewing") {
        if (dragging) {
          const perPx = worldPerPixel();
          st.viewPanX -= (e.clientX - dragLastX) * perPx; // content follows cursor
          st.viewPanY += (e.clientY - dragLastY) * perPx;
          dragLastX = e.clientX;
          dragLastY = e.clientY;
          return;
        }
        if (st.viewZoom > 1.01) { setCursorStyle("grab"); return; }
        raycaster.setFromCamera(mouse, camera);
        const panel = panels[st.viewingIndex];
        const hit = panel ? raycaster.intersectObject(panel.mesh, false)[0] : null;
        const u = hit && hit.uv ? hit.uv.x : null;
        setCursorStyle(u !== null && (u < 0.34 || u > 0.66) ? "pointer" : "default");
        return;
      }
      if (st.mode !== "walking") return;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(panelMeshes, false);
      if (hits.length > 0) {
        setCursorStyle("pointer");
        st.hoveredPanel = hits[0].object.userData.panelIndex;
      } else {
        setCursorStyle("crosshair");
        st.hoveredPanel = -1;
      }
    };
    renderer.domElement.addEventListener("mousemove", onMouseMove);
    renderer.domElement.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);

    // Double-click / double-tap resets the zoom back to a fitted view.
    const onDblClick = () => {
      const st = stateRef.current;
      if (st.mode === "viewing") { st.viewZoom = 1; st.viewPanX = 0; st.viewPanY = 0; }
    };
    renderer.domElement.addEventListener("dblclick", onDblClick);

    // ─── KEYBOARD (return + slide navigation) ───
    const onKeyDown = (e) => {
      if (stateRef.current.mode !== "viewing") return;
      if (e.key === "Escape") exitClickedRef.current = true;
      else if (e.key === "ArrowRight") goToSlide(1);
      else if (e.key === "ArrowLeft") goToSlide(-1);
    };
    window.addEventListener("keydown", onKeyDown);

    // ─── EASING ───
    const easeInOutCubic = (x) => x < 0.5 ? 4*x*x*x : 1 - Math.pow(-2*x+2,3)/2;

    // ─── ANIMATION ───
    const clock = new THREE.Clock();
    const tmpPos = new THREE.Vector3();
    const tmpLook = new THREE.Vector3();

    const animate = () => {
      const dt = clock.getDelta();
      const time = clock.getElapsedTime();
      const st = stateRef.current;

      // Handle exit request
      if (exitClickedRef.current && st.mode === "viewing") {
        exitClickedRef.current = false;
        st.mode = "transitioning";
        st.transitionProgress = 0;
        st.viewZoom = 1; st.viewPanX = 0; st.viewPanY = 0;

        // Swap targets: go back to path
        const returnPos = cavePath.getPointAt(Math.max(0.005, Math.min(0.995, st.returnScrollT)));
        const returnLook = cavePath.getPointAt(Math.min(st.returnScrollT + 0.03, 0.999));

        st.camStart.copy(camera.position);
        st.lookStart.copy(st.lookTarget);
        st.camTarget.copy(returnPos);
        st.lookTarget.copy(returnLook);

        // Restore the normal wall-inscription look and hide slider arrows
        const panel = panels[st.viewingIndex];
        const m = panel.mesh.material;
        m.map = panel.wallTex;
        m.emissiveMap = null;
        m.emissive.set(panel.item.accent);
        m.color.set(0xffffff);
        m.emissiveIntensity = 0.08;
        m.depthTest = true;
        panel.mesh.renderOrder = 0;
        m.needsUpdate = true;

        st.viewingIndex = -1;
        setShowExit(false);
        setViewingProject(null);
      }

      // ─── CAMERA LOGIC ───
      if (st.mode === "walking") {
        scrollRef.current += (targetScrollRef.current - scrollRef.current) * 0.04;
        const t = Math.max(0.005, Math.min(0.995, scrollRef.current));
        const camPos = cavePath.getPointAt(t);
        const lookT = Math.min(t + 0.03, 0.999);
        const lookPos = cavePath.getPointAt(lookT);
        camera.position.copy(camPos);
        camera.lookAt(lookPos);
      }
      else if (st.mode === "transitioning") {
        st.transitionProgress += dt * 0.7; // ~1.4s transition
        const p = Math.min(st.transitionProgress, 1);
        const ep = easeInOutCubic(p);

        tmpPos.lerpVectors(st.camStart, st.camTarget, ep);
        camera.position.copy(tmpPos);

        tmpLook.lerpVectors(st.lookStart, st.lookTarget, ep);
        camera.lookAt(tmpLook);

        if (p >= 1) {
          if (st.viewingIndex >= 0) {
            // Arrived at panel — slider is now active
            st.mode = "viewing";
            setShowExit(true);
          } else {
            // Returned to walking
            st.mode = "walking";
          }
        }
      }
      else if (st.mode === "viewing") {
        const panel = panels[st.viewingIndex];
        const dist = st.baseDist / st.viewZoom;

        // Clamp the pan so the view never slides past the image edges.
        const halfFov = THREE.MathUtils.degToRad(camera.fov) / 2;
        const visH = 2 * dist * Math.tan(halfFov);
        const visW = visH * camera.aspect;
        const maxPanX = Math.max(0, (panel.size.w - visW) / 2);
        const maxPanY = Math.max(0, (panel.size.h - visH) / 2);
        st.viewPanX = Math.max(-maxPanX, Math.min(maxPanX, st.viewPanX));
        st.viewPanY = Math.max(-maxPanY, Math.min(maxPanY, st.viewPanY));

        // Look at the panned point on the panel; sit `dist` in front of it.
        const focus = tmpLook.copy(panel.mesh.position)
          .addScaledVector(panel.axisRight, st.viewPanX)
          .addScaledVector(panel.axisUp, st.viewPanY);

        // Hold steady once the visitor is inspecting (zoomed); otherwise sway idly.
        const sway = st.viewZoom > 1.01 ? 0 : 1;
        camera.position.copy(focus).addScaledVector(panel.panelNormal, dist);
        camera.position.x += Math.sin(time * 0.3) * 0.03 * sway;
        camera.position.y += Math.cos(time * 0.4) * 0.02 * sway;
        camera.lookAt(focus);
      }

      // ─── END-OF-CAVE CONTACT REVEAL ───
      // Fade in the contact inscription as the visitor reaches the tunnel's end.
      const nearEnd = st.mode === "walking" && scrollRef.current > 0.9;
      if (nearEnd !== endShownRef.current) {
        endShownRef.current = nearEnd;
        setAtEnd(nearEnd);
      }
      // Warm glow ramps up over the final stretch of the path.
      const endT = Math.max(0, (scrollRef.current - 0.82) / 0.15);
      endGlow.intensity = Math.min(1, endT) * 3.5 * (0.85 + Math.sin(time * 5) * 0.15);

      // ─── TORCH FLICKER ───
      torchLights.forEach((tl, i) => {
        tl.light.intensity = tl.baseIntensity + Math.sin(time*8+i*2.3)*0.8 + Math.sin(time*13+i)*0.4;
      });

      // ─── FIRE PARTICLES ───
      const fPos = fireGeo.attributes.position.array;
      const fAlpha = fireGeo.attributes.alpha.array;
      for (let i = 0; i < totalFire; i++) {
        const v = fireVelocities[i];
        v.life -= dt * (0.8 + Math.random()*0.5);
        if (v.life <= 0) {
          const tp = torchPositions[v.torchIdx];
          fPos[i*3] = tp.x + (Math.random()-0.5)*0.12;
          fPos[i*3+1] = tp.y;
          fPos[i*3+2] = tp.z + (Math.random()-0.5)*0.12;
          v.x = (Math.random()-0.5)*0.008;
          v.y = 0.008 + Math.random()*0.015;
          v.z = (Math.random()-0.5)*0.008;
          v.life = 0.6 + Math.random()*0.6;
          fAlpha[i] = 0.8 + Math.random()*0.2;
        } else {
          fPos[i*3] += v.x + Math.sin(time*10+i)*0.002;
          fPos[i*3+1] += v.y;
          fPos[i*3+2] += v.z + Math.cos(time*10+i)*0.002;
          fAlpha[i] = v.life * 0.9;
        }
      }
      fireGeo.attributes.position.needsUpdate = true;
      fireGeo.attributes.alpha.needsUpdate = true;

      // ─── WATER DROPS ───
      const wPos = waterGeo.attributes.position.array;
      const wAlpha = waterGeo.attributes.alpha.array;
      for (let i = 0; i < waterCount; i++) {
        const v = waterVels[i];
        v.vy -= 0.0003;
        wPos[i*3+1] += v.vy;
        wPos[i*3] = v.baseX + Math.sin(time*0.5+v.phase)*0.02;
        const fallen = v.startY - wPos[i*3+1];
        if (fallen > 7 || wPos[i*3+1] < cavePath.getPointAt(v.t).y - 4.5) {
          const newT = Math.random();
          const newPos = cavePath.getPointAt(newT);
          wPos[i*3] = newPos.x + (Math.random()-0.5)*4;
          wPos[i*3+1] = newPos.y + 3 + Math.random()*1.5;
          wPos[i*3+2] = newPos.z + (Math.random()-0.5)*2;
          v.vy = -0.005 - Math.random()*0.01;
          v.startY = wPos[i*3+1]; v.baseX = wPos[i*3]; v.t = newT;
          v.phase = Math.random()*Math.PI*2;
          wAlpha[i] = 0.3 + Math.random()*0.5;
        }
      }
      waterGeo.attributes.position.needsUpdate = true;
      waterGeo.attributes.alpha.needsUpdate = true;

      // ─── PANEL GLOW ───
      const camT = scrollRef.current;
      panels.forEach((p, i) => {
        const isViewing = st.mode === "viewing" && st.viewingIndex === i;
        const isHovered = st.mode === "walking" && st.hoveredPanel === i;
        if (isViewing) {
          // Steady, full-bright slide screen — no pulsing tint over the text.
          p.mesh.material.emissiveIntensity = 1.0;
          p.light.intensity = 0.4;
        } else if (isHovered) {
          p.mesh.material.emissiveIntensity = 0.2;
          p.light.intensity = 0.8;
        } else {
          const dist = Math.abs(p.t - camT);
          const glow = Math.max(0, 1 - dist*8);
          p.mesh.material.emissiveIntensity = 0.05 + glow*0.15;
          p.light.intensity = 0.1 + glow*0.5;
        }
      });

      // Ease exposure: dim toward the panel (during the approach and while
      // viewing), brighten back out in the cave.
      const focusing = st.mode === "viewing" || (st.mode === "transitioning" && st.viewingIndex >= 0);
      const targetExposure = focusing ? VIEW_EXPOSURE : CAVE_EXPOSURE;
      renderer.toneMappingExposure += (targetExposure - renderer.toneMappingExposure) * 0.08;

      renderer.render(scene, camera);
      requestAnimationFrame(animate);
    };
    animate();

    // ─── RESIZE ───
    const onResize = () => {
      const w = container.clientWidth, h = container.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
      container.removeEventListener("wheel", onWheel);
      container.removeEventListener("touchstart", onTouchStart);
      container.removeEventListener("touchmove", onTouchMove);
      container.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("mouseup", onMouseUp);
      renderer.domElement.removeEventListener("click", onClick);
      renderer.domElement.removeEventListener("mousemove", onMouseMove);
      renderer.domElement.removeEventListener("mousedown", onMouseDown);
      renderer.domElement.removeEventListener("dblclick", onDblClick);
      renderer.dispose();
      if (container.contains(renderer.domElement)) container.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div style={{ width: "100svw", height: "100svh", position: "relative", background: "#050302" }}>
      <div ref={mountRef} style={{ width: "100%", height: "100%", cursor: cursorStyle }} />

      {/* Exit button */}
      {showExit && (
        <button
          onClick={handleExit}
          style={{
            position: "absolute",
            top: 28,
            right: 28,
            zIndex: 20,
            background: "rgba(15,12,8,0.85)",
            border: `1px solid ${viewingProject?.accent || '#b48c50'}60`,
            color: viewingProject?.color || "#e8d5a8",
            fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
            fontSize: 13,
            padding: "12px 24px",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 10,
            transition: "all 0.3s ease",
            backdropFilter: "blur(8px)",
          }}
          onMouseEnter={(e) => {
            e.target.style.borderColor = (viewingProject?.accent || '#b48c50') + 'bb';
            e.target.style.boxShadow = `0 0 20px ${viewingProject?.accent || '#b48c50'}30`;
          }}
          onMouseLeave={(e) => {
            e.target.style.borderColor = (viewingProject?.accent || '#b48c50') + '60';
            e.target.style.boxShadow = 'none';
          }}
        >
          <span style={{ fontSize: 16 }}>✕</span>
          <span>RETURN</span>
        </button>
      )}

      {/* Launch project button — bottom-left, mirrors the RETURN button */}
      {showExit && viewingProject?.url && (
        <button
          onClick={handleLaunch}
          style={{
            position: "absolute",
            bottom: 28,
            left: 28,
            zIndex: 20,
            background: "rgba(15,12,8,0.85)",
            border: `1px solid ${viewingProject?.accent || '#b48c50'}60`,
            color: viewingProject?.color || "#e8d5a8",
            fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
            fontSize: 13,
            padding: "12px 24px",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 10,
            transition: "all 0.3s ease",
            backdropFilter: "blur(8px)",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = (viewingProject?.accent || '#b48c50') + 'bb';
            e.currentTarget.style.boxShadow = `0 0 20px ${viewingProject?.accent || '#b48c50'}30`;
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = (viewingProject?.accent || '#b48c50') + '60';
            e.currentTarget.style.boxShadow = 'none';
          }}
        >
          <span>LAUNCH PROJECT</span>
          <span style={{ fontSize: 16 }}>↗</span>
        </button>
      )}

      {/* Zoom hint while examining a panel */}
      {showExit && (
        <div
          style={{
            position: "absolute",
            bottom: 30,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 18,
            pointerEvents: "none",
            fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
            fontSize: 11,
            letterSpacing: "0.04em",
            color: `${viewingProject?.color || "#e8d5a8"}88`,
            textTransform: "uppercase",
            textShadow: "0 1px 6px rgba(0,0,0,0.8)",
            whiteSpace: "nowrap",
          }}
        >
          Scroll / pinch to zoom · drag to pan · double-tap to reset
        </div>
      )}

      {/* End-of-cave contact reveal */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 15,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          // Always let wheel/touch pass through to the canvas so the visitor can
          // scroll back out of the contact screen; only the email link is clickable.
          pointerEvents: "none",
          opacity: atEnd ? 1 : 0,
          transform: atEnd ? "translateY(0)" : "translateY(24px)",
          transition: "opacity 1.4s ease, transform 1.4s ease",
          background:
            "radial-gradient(ellipse at center, rgba(20,12,4,0.55) 0%, rgba(5,3,2,0.85) 70%)",
        }}
      >
        <div
          style={{
            fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
            fontSize: 11,
            color: "rgba(255,152,48,0.65)",
            marginBottom: 22,
            textTransform: "uppercase",
          }}
        >
          ◈ Let's build something ◈
        </div>
        <div
          style={{
            fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
            fontSize: 40,
            color: "#e8d5a8",
            textShadow: "0 0 40px rgba(255,152,48,0.35)",
          }}
        >
          Gavin P. McGee
        </div>
        <div
          style={{
            width: 120,
            height: 1,
            margin: "24px 0",
            background:
              "linear-gradient(90deg, transparent, rgba(255,152,48,0.6), transparent)",
          }}
        />
        <a
          href="mailto:gavinpmcgee@gmail.com"
          style={{
            fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
            fontSize: 20,
            color: "#f0dcb0",
            textDecoration: "none",
            pointerEvents: atEnd ? "auto" : "none",
            borderBottom: "1px solid rgba(255,152,48,0.4)",
            paddingBottom: 3,
            transition: "color 0.3s ease, border-color 0.3s ease, text-shadow 0.3s ease",
          }}
          onMouseEnter={(e) => {
            e.target.style.color = "#ffdfa0";
            e.target.style.borderColor = "rgba(255,152,48,0.9)";
            e.target.style.textShadow = "0 0 24px rgba(255,152,48,0.5)";
          }}
          onMouseLeave={(e) => {
            e.target.style.color = "#f0dcb0";
            e.target.style.borderColor = "rgba(255,152,48,0.4)";
            e.target.style.textShadow = "none";
          }}
        >
          gavinpmcgee@gmail.com
        </a>
        <div
          style={{
            fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
            fontStyle: "italic",
            fontSize: 15,
            color: "rgba(180,140,80,0.75)",
            marginTop: 18,
          }}
        >
          Rowayton, CT
        </div>
        <div
          style={{
            fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
            fontSize: 10,
            color: "rgba(180,140,80,0.35)",
            marginTop: 40,
            textTransform: "uppercase",
          }}
        >
          ▴ Scroll back to explore the cave
        </div>
      </div>

      {/* Title overlay + scroll hint */}
      <div style={{
        position: "absolute", top: 24, left: 28,
        pointerEvents: "none", zIndex: 10,
        opacity: showExit ? 0.3 : 1,
        transition: "opacity 0.5s ease",
      }}>
        <div style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif', fontSize: 18, color: "rgba(232,213,168,0.6)" }}>
          Gavin McGee
        </div>

        {/* Scroll hint (only in walking mode), tucked under the name */}
        {!showExit && !atEnd && (
          <div style={{
            display: "flex", flexDirection: "column", alignItems: "flex-start",
            gap: 8, marginTop: 12,
          }}>
            <span style={{
              fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif', fontSize: 11,
              color: "rgba(232,213,168,0.35)", textTransform: "uppercase",
            }}>
              Scroll to explore · Click inscriptions to examine
            </span>
            <svg width="20" height="30" viewBox="0 0 20 30" fill="none" style={{ opacity: 0.3 }}>
              <rect x="1" y="1" width="18" height="28" rx="9" stroke="#e8d5a8" strokeWidth="1" />
              <circle cx="10" cy="10" r="2" fill="#e8d5a8">
                <animate attributeName="cy" values="8;18;8" dur="2s" repeatCount="indefinite" />
              </circle>
            </svg>
          </div>
        )}
      </div>

      {/* Rotate-device prompt (mobile, portrait) */}
      {showRotate && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 100,
            background: "rgba(5,3,2,0.96)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            padding: 32,
            gap: 26,
          }}
        >
          <svg width="76" height="76" viewBox="0 0 76 76" fill="none" style={{ opacity: 0.85 }}>
            <rect x="20" y="8" width="36" height="60" rx="6" stroke="#e8d5a8" strokeWidth="2" />
            <line x1="34" y1="60" x2="42" y2="60" stroke="#e8d5a8" strokeWidth="2" strokeLinecap="round" />
            <path d="M8 38 a30 30 0 0 1 10 -22" stroke="#ff9930" strokeWidth="2" fill="none" strokeLinecap="round" />
            <path d="M18 16 l-1 -7 l7 1" stroke="#ff9930" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M68 38 a30 30 0 0 1 -10 22" stroke="#ff9930" strokeWidth="2" fill="none" strokeLinecap="round" />
            <path d="M58 60 l1 7 l-7 -1" stroke="#ff9930" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div
            style={{
              fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
              fontSize: 22,
              color: "#e8d5a8",
            }}
          >
            Please rotate your device
          </div>
          <div
            style={{
              fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
              fontSize: 14,
              lineHeight: 1.5,
              color: "rgba(232,213,168,0.55)",
              maxWidth: 280,
            }}
          >
            This experience is optimized for landscape. Turn your screen sideways to explore the cave.
          </div>
        </div>
      )}
    </div>
  );
}
