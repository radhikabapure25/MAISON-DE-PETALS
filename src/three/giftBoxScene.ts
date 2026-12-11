import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { ThreeDModelType } from '../domain/types';

export type BoxFinishId = 'lavender' | 'baby-blue' | 'ivory' | 'blush-rose';
export type RibbonFinishId = 'deep-lavender' | 'baby-blue' | 'champagne' | 'blush';
export type BoxShapeId = 'rectangle' | 'square' | 'round' | 'hexagon' | 'heart';
export type BoxArtId = 'botanical' | 'mandala' | 'constellation' | 'floral-arch' | 'minimal-crest';
export type CameraPresetId = 'overview' | 'inside' | 'detail';

export interface GiftBoxSceneItem {
  instanceId: string;
  modelType: ThreeDModelType;
  label: string;
}

export interface GiftBoxSceneOptions {
  boxShape: BoxShapeId;
  boxFinish: BoxFinishId;
  ribbonFinish: RibbonFinishId;
  boxArt: BoxArtId;
  boxTitle: string;
  boxSubtitle: string;
  lidOpen: boolean;
  items: GiftBoxSceneItem[];
}

const BOX_COLORS: Record<BoxFinishId, number> = {
  ivory: 0xf6eee4,
  'blush-rose': 0xf3d7df,
  'baby-blue': 0xc2dfee,
  lavender: 0xd9cde8,
};

const RIBBON_COLORS: Record<RibbonFinishId, number> = {
  'deep-lavender': 0x8b6d62,
  blush: 0xc98c99,
  'baby-blue': 0x6f9db8,
  champagne: 0xc9ae84,
};

const CAMERA_PRESETS: Record<CameraPresetId, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [5.4, 4.3, 6.2], target: [0, 0.75, 0] },
  inside: { pos: [0.3, 6.4, 3.3], target: [0, 0.55, 0] },
  detail: { pos: [-3.4, 2.5, 4.1], target: [0, 0.75, 0.1] },
};

// Pre-allocated scratch math helpers (zero GC inside render loop)
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function disposeObjectTree(obj: THREE.Object3D, preserveMaterials: Set<THREE.Material>) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (!preserveMaterials.has(m)) {
          m.dispose();
        }
      });
    }
  });
}

function createLinenTextures(maxAnisotropy: number): { bump: THREE.CanvasTexture; albedo: THREE.CanvasTexture } {
  const size = 256;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 3) {
    bCtx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.11)';
    bCtx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 3) {
    bCtx.fillStyle = x % 6 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.09)';
    bCtx.fillRect(x, 0, 1, size);
  }

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(4, 4);
  bump.anisotropy = maxAnisotropy;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  aCtx.fillStyle = '#ffffff';
  aCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 600; i++) {
    const x = (i * 73) % size;
    const y = (i * 41) % size;
    aCtx.fillStyle = i % 2 === 0 ? 'rgba(120,100,150,0.04)' : 'rgba(255,255,255,0.06)';
    aCtx.fillRect(x, y, 2, 2);
  }
  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(3, 3);
  albedo.anisotropy = maxAnisotropy;

  return { bump, albedo };
}

function createSpeckledCeramicTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d3c2e6';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = (i * 97 + 13) % 256;
    const y = (i * 53 + 29) % 256;
    const r = (i % 3) * 0.65 + 0.6;
    ctx.fillStyle = i % 5 === 0 ? 'rgba(72,49,92,0.5)' : 'rgba(98,74,115,0.28)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 22, 128, 128, 122);
  grad.addColorStop(0, 'rgba(38, 28, 58, 0.42)');
  grad.addColorStop(0.55, 'rgba(38, 28, 58, 0.16)');
  grad.addColorStop(1, 'rgba(38, 28, 58, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural Lid & Emblem Art Texture with live editable Title, Subtitle & Art Motif
 */
function createCustomArtEmblemTexture(
  title: string,
  subtitle: string,
  art: BoxArtId,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 768, 384);

  const gold = '#b88f4a';
  const plumInk = '#6e5248';

  ctx.strokeStyle = gold;
  ctx.fillStyle = gold;
  ctx.lineWidth = 3;

  // Draw chosen art motif
  if (art === 'botanical') {
    ctx.strokeRect(26, 26, 716, 332);
    ctx.lineWidth = 2.5;
    // Left & right hand-drawn lavender sprigs
    for (const side of [-1, 1]) {
      const cx = 384 + side * 265;
      ctx.beginPath();
      ctx.moveTo(cx, 290);
      ctx.quadraticCurveTo(cx - side * 14, 190, cx + side * 8, 95);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const y = 112 + i * 24;
        ctx.fillStyle = i % 2 === 0 ? plumInk : gold;
        ctx.beginPath();
        ctx.ellipse(cx - 10, y, 10, 5, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(cx + 10, y + 6, 10, 5, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (art === 'mandala') {
    ctx.save();
    ctx.translate(384, 192);
    ctx.strokeStyle = 'rgba(184, 143, 74, 0.42)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      ctx.rotate((Math.PI * 2) / 16);
      ctx.beginPath();
      ctx.ellipse(0, -118, 22, 46, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 152, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = gold;
    ctx.lineWidth = 3;
    ctx.strokeRect(32, 32, 704, 320);
  } else if (art === 'constellation') {
    ctx.strokeStyle = 'rgba(184, 143, 74, 0.55)';
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.ellipse(384, 192, 320, 144, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const stars = [
      [110, 96], [160, 275], [648, 102], [612, 286], [384, 56], [384, 330], [240, 72], [535, 76],
    ];
    stars.forEach(([sx, sy], idx) => {
      ctx.fillStyle = idx % 2 === 0 ? gold : plumInk;
      ctx.beginPath();
      ctx.arc(sx, sy, idx % 2 === 0 ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (art === 'floral-arch') {
    ctx.strokeStyle = gold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(88, 330);
    ctx.lineTo(88, 165);
    ctx.quadraticCurveTo(88, 42, 384, 42);
    ctx.quadraticCurveTo(680, 42, 680, 165);
    ctx.lineTo(680, 330);
    ctx.closePath();
    ctx.stroke();
    // Little blossom dots along top arch
    const blossoms = [
      [180, 68], [260, 48], [384, 42], [508, 48], [588, 68],
    ];
    blossoms.forEach(([bx, by], idx) => {
      ctx.fillStyle = idx % 2 === 0 ? '#c98ea0' : plumInk;
      ctx.beginPath();
      ctx.arc(bx, by, 7, 0, Math.PI * 2);
      ctx.fill();
    });
  } else {
    // minimal-crest
    ctx.strokeRect(28, 28, 712, 328);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(42, 42, 684, 300);
  }

  // Render live editable Title & Subtitle
  const safeTitle = (title.trim() || 'MAISON DE PETALS').slice(0, 28);
  const safeSub = (subtitle.trim() || 'THE ART OF HANDMADE').slice(0, 40);

  ctx.fillStyle = '#4a3731';
  const titleFontSize = safeTitle.length > 18 ? 42 : 52;
  ctx.font = `600 ${titleFontSize}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(safeTitle, 384, 168);

  // Subtle hand-drawn gold divider line
  ctx.strokeStyle = gold;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(250, 212);
  ctx.quadraticCurveTo(384, 222, 518, 212);
  ctx.stroke();

  ctx.fillStyle = '#8b6d62';
  ctx.font = '600 21px sans-serif';
  ctx.fillText(safeSub.toUpperCase(), 384, 250);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createHeartShape(scale = 1): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -1.25 * scale);
  s.bezierCurveTo(1.65 * scale, -0.35 * scale, 1.85 * scale, 1.15 * scale, 0.85 * scale, 1.38 * scale);
  s.bezierCurveTo(0.32 * scale, 1.5 * scale, 0.08 * scale, 1.05 * scale, 0, 0.78 * scale);
  s.bezierCurveTo(-0.08 * scale, 1.05 * scale, -0.32 * scale, 1.5 * scale, -0.85 * scale, 1.38 * scale);
  s.bezierCurveTo(-1.85 * scale, 1.15 * scale, -1.65 * scale, -0.35 * scale, 0, -1.25 * scale);
  return s;
}

/**
 * Composite 3-12 Part Procedural Gift Item Models
 */
function buildSatinBouquetModel(): THREE.Group {
  const g = new THREE.Group();
  const wrapMat = new THREE.MeshStandardMaterial({ color: 0xf7f1e8, roughness: 0.78, metalness: 0.02 });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5c7c57, roughness: 0.72, metalness: 0.0 });
  const ribbonMat = new THREE.MeshStandardMaterial({ color: 0x5e43a6, roughness: 0.3, metalness: 0.14 });

  const conePts = [
    new THREE.Vector2(0.08, 0.0),
    new THREE.Vector2(0.16, 0.24),
    new THREE.Vector2(0.46, 0.82),
    new THREE.Vector2(0.56, 0.96),
  ];
  const cone = new THREE.Mesh(new THREE.LatheGeometry(conePts, 24), wrapMat);
  cone.castShadow = true;
  cone.receiveShadow = true;
  g.add(cone);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.038, 12, 24), ribbonMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.28;
  g.add(collar);

  const roseColors = [0x9e7fd4, 0xd495a8, 0xf6efe6, 0xb295e0, 0xc98fa3];
  const roseOffsets: Array<[number, number, number]> = [
    [0, 0.92, 0],
    [-0.22, 0.85, 0.14],
    [0.22, 0.86, 0.12],
    [-0.14, 0.87, -0.2],
    [0.18, 0.84, -0.18],
  ];
  roseOffsets.forEach(([x, y, z], idx) => {
    const roseMat = new THREE.MeshStandardMaterial({
      color: roseColors[idx],
      roughness: 0.34,
      metalness: 0.12,
    });
    const bud = new THREE.Group();
    bud.position.set(x, y, z);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), roseMat);
    bud.add(core);
    const petalRing = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.048, 10, 18), roseMat);
    petalRing.rotation.x = Math.PI / 2;
    petalRing.position.y = 0.03;
    bud.add(petalRing);
    g.add(bud);
  });

  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + 0.4;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), stemMat);
    leaf.scale.set(0.45, 1.4, 0.2);
    leaf.position.set(Math.cos(angle) * 0.36, 0.88, Math.sin(angle) * 0.36);
    leaf.rotation.z = Math.cos(angle) * 0.45;
    leaf.rotation.x = Math.sin(angle) * 0.45;
    g.add(leaf);
  }

  return g;
}

function buildCeramicMugModel(speckledTex: THREE.CanvasTexture): THREE.Group {
  const g = new THREE.Group();
  const mugMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: speckledTex,
    roughness: 0.62,
    metalness: 0.04,
  });
  const glazeRimMat = new THREE.MeshStandardMaterial({ color: 0xe9dff5, roughness: 0.24, metalness: 0.08 });
  const woodCoasterMat = new THREE.MeshStandardMaterial({ color: 0xb99874, roughness: 0.82, metalness: 0.0 });

  const coaster = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.04, 28), woodCoasterMat);
  coaster.position.y = 0.02;
  coaster.receiveShadow = true;
  g.add(coaster);

  const mugPts = [
    new THREE.Vector2(0.0, 0.04),
    new THREE.Vector2(0.32, 0.04),
    new THREE.Vector2(0.37, 0.25),
    new THREE.Vector2(0.36, 0.72),
    new THREE.Vector2(0.33, 0.74),
    new THREE.Vector2(0.30, 0.72),
    new THREE.Vector2(0.28, 0.14),
    new THREE.Vector2(0.0, 0.14),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(mugPts, 28), mugMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.024, 10, 28), glazeRimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.73;
  g.add(rim);

  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.34, 0.6, 0),
    new THREE.Vector3(0.55, 0.56, 0),
    new THREE.Vector3(0.56, 0.28, 0),
    new THREE.Vector3(0.34, 0.22, 0),
  ]);
  const handle = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 18, 0.045, 10, false), mugMat);
  handle.castShadow = true;
  g.add(handle);

  return g;
}

function buildSoyCandleModel(): THREE.Group {
  const g = new THREE.Group();
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xf1f0f6,
    roughness: 0.28,
    metalness: 0.06,
    transparent: true,
    opacity: 0.82,
  });
  const waxMat = new THREE.MeshStandardMaterial({ color: 0xf7f2e6, roughness: 0.72, metalness: 0.0 });
  const labelMat = new THREE.MeshStandardMaterial({ color: 0xd9c6aa, roughness: 0.88, metalness: 0.0 });
  const wickMat = new THREE.MeshStandardMaterial({ color: 0x4d3524, roughness: 0.9, metalness: 0.0 });
  const lavenderBudMat = new THREE.MeshStandardMaterial({ color: 0x6f53b5, roughness: 0.78, metalness: 0.0 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 0.24, metalness: 0.88 });

  const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.30, 0.64, 24), glassMat);
  jar.position.y = 0.32;
  jar.castShadow = true;
  g.add(jar);

  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.27, 0.52, 24), waxMat);
  wax.position.y = 0.29;
  g.add(wax);

  const label = new THREE.Mesh(
    new THREE.CylinderGeometry(0.324, 0.312, 0.3, 24, 1, true, -0.9, 1.8),
    labelMat
  );
  label.position.y = 0.32;
  g.add(label);

  const wick = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.02), wickMat);
  wick.position.y = 0.58;
  g.add(wick);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), lavenderBudMat);
    bud.scale.set(1.3, 0.65, 0.8);
    bud.position.set(Math.cos(a) * 0.17, 0.56, Math.sin(a) * 0.17);
    g.add(bud);
  }

  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 24), brassMat);
  ring.position.y = 0.015;
  g.add(ring);

  return g;
}

function buildCrochetDaisyModel(): THREE.Group {
  const g = new THREE.Group();
  const yarnWhite = new THREE.MeshStandardMaterial({ color: 0xf8f5ee, roughness: 0.92, metalness: 0.0 });
  const yarnYellow = new THREE.MeshStandardMaterial({ color: 0xf3d778, roughness: 0.9, metalness: 0.0 });
  const yarnBlue = new THREE.MeshStandardMaterial({ color: 0x8db6de, roughness: 0.9, metalness: 0.0 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc5a25d, roughness: 0.26, metalness: 0.9 });
  const woodTagMat = new THREE.MeshStandardMaterial({ color: 0xd4b28a, roughness: 0.78, metalness: 0.0 });

  const center = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), yarnYellow);
  center.scale.set(1, 0.55, 1);
  center.position.set(0, 0.09, 0.08);
  g.add(center);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), yarnWhite);
    petal.scale.set(1.35, 0.45, 0.75);
    petal.position.set(Math.cos(a) * 0.19, 0.075, 0.08 + Math.sin(a) * 0.19);
    petal.rotation.y = -a;
    g.add(petal);
  }

  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), yarnBlue);
  leaf.scale.set(1.4, 0.35, 0.7);
  leaf.position.set(0.24, 0.06, 0.25);
  leaf.rotation.y = -0.6;
  g.add(leaf);

  const cordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.08, -0.14),
    new THREE.Vector3(0, 0.11, -0.28),
    new THREE.Vector3(0, 0.09, -0.4),
  ]);
  const cord = new THREE.Mesh(new THREE.TubeGeometry(cordCurve, 12, 0.025, 8, false), yarnWhite);
  g.add(cord);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 10, 20), brassMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, 0.08, -0.46);
  g.add(ring);

  const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 20), woodTagMat);
  tag.position.set(-0.16, 0.05, -0.36);
  g.add(tag);

  return g;
}

function buildPhotoFrameModel(): THREE.Group {
  const g = new THREE.Group();
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a767, roughness: 0.22, metalness: 0.92 });
  const matBoardMat = new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 0.85, metalness: 0.0 });
  const photoMat = new THREE.MeshStandardMaterial({ color: 0xb7c6de, roughness: 0.35, metalness: 0.05 });

  const frameHolder = new THREE.Group();
  frameHolder.position.set(0, 0.44, 0);
  frameHolder.rotation.x = -0.24;
  g.add(frameHolder);

  const top = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.05), brassMat);
  top.position.y = 0.42;
  const bot = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.05), brassMat);
  bot.position.y = -0.42;
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.88, 0.05), brassMat);
  left.position.x = -0.355;
  const right = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.88, 0.05), brassMat);
  right.position.x = 0.355;
  frameHolder.add(top, bot, left, right);

  const matBoard = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.78, 0.02), matBoardMat);
  frameHolder.add(matBoard);
  const print = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.58), photoMat);
  print.position.z = 0.015;
  frameHolder.add(print);

  const strut = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 0.02), brassMat);
  strut.position.set(0, 0.28, -0.18);
  strut.rotation.x = 0.32;
  g.add(strut);

  return g;
}

function buildWaxSachetModel(): THREE.Group {
  const g = new THREE.Group();
  const waxMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.68, metalness: 0.02 });
  const botanicalMat = new THREE.MeshStandardMaterial({ color: 0x6f53b5, roughness: 0.8, metalness: 0.0 });
  const ribbonMat = new THREE.MeshStandardMaterial({ color: 0x8db6de, roughness: 0.4, metalness: 0.1 });

  const shape = new THREE.Shape();
  shape.moveTo(-0.22, -0.32);
  shape.lineTo(0.22, -0.32);
  shape.lineTo(0.22, 0.24);
  shape.quadraticCurveTo(0, 0.38, -0.22, 0.24);
  shape.closePath();

  const tablet = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 3 }),
    waxMat
  );
  tablet.rotation.x = -Math.PI / 2;
  tablet.position.y = 0.03;
  tablet.castShadow = true;
  g.add(tablet);

  for (let i = 0; i < 4; i++) {
    const sprig = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), botanicalMat);
    sprig.position.set(-0.08 + i * 0.055, 0.115, -0.05 + (i % 2) * 0.12);
    g.add(sprig);
  }

  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.015, 8, 18), ribbonMat);
  loop.rotation.x = Math.PI / 2;
  loop.position.set(0, 0.08, -0.34);
  g.add(loop);

  return g;
}

export class GiftBoxStudioController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;
  private maxAniso: number;

  private boxMaterial: THREE.MeshStandardMaterial;
  private ribbonMaterial: THREE.MeshStandardMaterial;
  private emblemMaterial: THREE.MeshStandardMaterial;
  private emblemTexture: THREE.CanvasTexture;
  private speckledCeramicTex: THREE.CanvasTexture;

  private boxRoot: THREE.Group;
  private shellGroup: THREE.Group;
  private lidPivot: THREE.Group;
  private itemsGroup: THREE.Group;

  private currentShape: BoxShapeId;
  private currentArtKey = '';

  private lidTargetAngle = -Math.PI * 0.62;
  private lidCurrentAngle = -Math.PI * 0.62;
  private cameraTransitionActive = false;

  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private updatingControls = false;
  private disposed = false;
  private lastTime = performance.now();

  constructor(container: HTMLElement, initialOptions: GiftBoxSceneOptions) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.currentShape = initialOptions.boxShape;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    this.renderer.setSize(width, height);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const bgHex = 0xfaf5f0;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.Fog(bgHex, 14, 34);

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    this.camera.position.set(...CAMERA_PRESETS.overview.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...CAMERA_PRESETS.overview.target);
    this.controls.enablePan = false;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 11.5;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.autoRotate = false;

    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
    });
    this.controls.addEventListener('change', () => {
      if (!this.updatingControls) {
        this.requestRender();
      }
    });

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xdcebff, 0xd9cbb8, 0.85);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e4, 1.55);
    keyLight.position.set(6, 9.5, 6.5);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd9e8ff, 0.65);
    rimLight.position.set(-6, 4.5, -5.5);
    this.scene.add(rimLight);

    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const { bump: linenBump, albedo: linenAlbedo } = createLinenTextures(this.maxAniso);
    this.speckledCeramicTex = createSpeckledCeramicTexture(this.maxAniso);

    const table = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 9.0, 0.4, 48),
      new THREE.MeshStandardMaterial({ color: 0xf7f4f0, roughness: 0.84, metalness: 0.02 })
    );
    table.position.y = -0.2;
    table.receiveShadow = true;
    this.scene.add(table);

    const shadowPlane = new THREE.Mesh(
      new THREE.CircleGeometry(3.45, 36),
      new THREE.MeshBasicMaterial({
        map: createContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.68,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.015;
    this.scene.add(shadowPlane);

    this.boxMaterial = new THREE.MeshStandardMaterial({
      color: BOX_COLORS[initialOptions.boxFinish],
      map: linenAlbedo,
      bumpMap: linenBump,
      bumpScale: 0.018,
      roughness: 0.78,
      metalness: 0.04,
    });
    this.ribbonMaterial = new THREE.MeshStandardMaterial({
      color: RIBBON_COLORS[initialOptions.ribbonFinish],
      roughness: 0.28,
      metalness: 0.16,
    });

    this.emblemTexture = createCustomArtEmblemTexture(
      initialOptions.boxTitle,
      initialOptions.boxSubtitle,
      initialOptions.boxArt,
      this.maxAniso
    );
    this.currentArtKey = `${initialOptions.boxTitle}|${initialOptions.boxSubtitle}|${initialOptions.boxArt}`;
    this.emblemMaterial = new THREE.MeshStandardMaterial({
      map: this.emblemTexture,
      transparent: true,
      roughness: 0.28,
      metalness: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.boxRoot = new THREE.Group();
    this.boxRoot.position.y = 0.02;
    this.scene.add(this.boxRoot);

    this.shellGroup = new THREE.Group();
    this.boxRoot.add(this.shellGroup);

    this.lidPivot = new THREE.Group();
    this.boxRoot.add(this.lidPivot);

    this.itemsGroup = new THREE.Group();
    this.itemsGroup.position.set(0, 0.27, 0);
    this.boxRoot.add(this.itemsGroup);

    this.rebuildBoxGeometry(initialOptions.boxShape);
    this.updateOptions(initialOptions);
    this.lidCurrentAngle = this.lidTargetAngle;
    this.lidPivot.rotation.x = this.lidCurrentAngle;

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    window.addEventListener('resize', this.handleResize);
    this.requestRender();
  }

  private buildRibbonBow(yPos: number, zPos: number): THREE.Group {
    const bowGroup = new THREE.Group();
    bowGroup.position.set(0, yPos, zPos);
    const bowLoopL = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.044, 10, 22), this.ribbonMaterial);
    bowLoopL.position.set(-0.18, 0.07, 0);
    bowLoopL.rotation.set(0.14, 0.28, -0.14);
    const bowLoopR = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.044, 10, 22), this.ribbonMaterial);
    bowLoopR.position.set(0.18, 0.07, 0);
    bowLoopR.rotation.set(0.14, -0.28, 0.14);
    const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), this.ribbonMaterial);
    bowKnot.position.set(0, 0.03, 0);
    bowGroup.add(bowLoopL, bowLoopR, bowKnot);
    return bowGroup;
  }

  private rebuildBoxGeometry(shape: BoxShapeId) {
    const preserve = new Set<THREE.Material>([
      this.boxMaterial,
      this.ribbonMaterial,
      this.emblemMaterial,
    ]);

    disposeObjectTree(this.shellGroup, preserve);
    this.shellGroup.clear();
    disposeObjectTree(this.lidPivot, preserve);
    this.lidPivot.clear();

    const innerCreamMat = new THREE.MeshStandardMaterial({ color: 0xfdf9f4, roughness: 0.88, metalness: 0.0 });
    const shredMat = new THREE.MeshStandardMaterial({ color: 0xf7e9ec, roughness: 0.94, metalness: 0.0 });
    const brassClaspMat = new THREE.MeshStandardMaterial({ color: 0xc9a767, roughness: 0.22, metalness: 0.9 });

    if (shape === 'rectangle' || shape === 'square') {
      const W = shape === 'square' ? 2.95 : 3.5;
      const D = shape === 'square' ? 2.95 : 2.6;
      const H = shape === 'square' ? 1.12 : 1.05;
      const wall = 0.11;

      const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.1, D), this.boxMaterial);
      floor.position.y = 0.05;
      floor.castShadow = true;
      floor.receiveShadow = true;
      this.shellGroup.add(floor);

      const frontWall = new THREE.Mesh(new THREE.BoxGeometry(W, H, wall), this.boxMaterial);
      frontWall.position.set(0, H / 2, D / 2 - wall / 2);
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(W, H, wall), this.boxMaterial);
      backWall.position.set(0, H / 2, -D / 2 + wall / 2);
      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wall, H, D - wall * 2), this.boxMaterial);
      leftWall.position.set(-W / 2 + wall / 2, H / 2, 0);
      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wall, H, D - wall * 2), this.boxMaterial);
      rightWall.position.set(W / 2 - wall / 2, H / 2, 0);
      [frontWall, backWall, leftWall, rightWall].forEach((m) => {
        m.castShadow = true;
        m.receiveShadow = true;
        this.shellGroup.add(m);
      });

      const innerPad = new THREE.Mesh(new THREE.BoxGeometry(W - wall * 2.2, 0.18, D - wall * 2.2), shredMat);
      innerPad.position.y = 0.18;
      innerPad.receiveShadow = true;
      this.shellGroup.add(innerPad);

      const frontEmblem = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.78), this.emblemMaterial);
      frontEmblem.position.set(0, H * 0.48, D / 2 + 0.008);
      this.shellGroup.add(frontEmblem);

      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.04), brassClaspMat);
      clasp.position.set(0, H - 0.08, D / 2 + 0.015);
      this.shellGroup.add(clasp);

      this.lidPivot.position.set(0, H + 0.01, -D / 2);
      const lidPanel = new THREE.Mesh(new THREE.BoxGeometry(W + 0.08, 0.1, D + 0.08), this.boxMaterial);
      lidPanel.position.set(0, 0.05, D / 2);
      lidPanel.castShadow = true;
      lidPanel.receiveShadow = true;
      this.lidPivot.add(lidPanel);

      const lidInside = new THREE.Mesh(new THREE.BoxGeometry(W - 0.18, 0.02, D - 0.18), innerCreamMat);
      lidInside.position.set(0, -0.005, D / 2);
      this.lidPivot.add(lidInside);

      // Live editable Art + Title + Subtitle on BOTH inside lid & exterior lid top
      const insideEmblem = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.55, (W - 0.55) * 0.5), this.emblemMaterial);
      insideEmblem.rotation.x = Math.PI / 2;
      insideEmblem.position.set(0, -0.02, D / 2);
      this.lidPivot.add(insideEmblem);

      const topArt = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.55, (W - 0.55) * 0.5), this.emblemMaterial);
      topArt.rotation.x = -Math.PI / 2;
      topArt.position.set(0, 0.115, D / 2);
      this.lidPivot.add(topArt);

      const ribbonX = new THREE.Mesh(new THREE.BoxGeometry(W + 0.11, 0.085, 0.2), this.ribbonMaterial);
      ribbonX.position.set(0, 0.068, D / 2);
      const ribbonZ = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.085, D + 0.11), this.ribbonMaterial);
      ribbonZ.position.set(0, 0.068, D / 2);
      this.lidPivot.add(ribbonX, ribbonZ);
      this.lidPivot.add(this.buildRibbonBow(0.18, D / 2));
    } else if (shape === 'round' || shape === 'hexagon') {
      const segs = shape === 'hexagon' ? 6 : 40;
      const R = 1.72;
      const H = 1.08;

      const base = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.12, segs), this.boxMaterial);
      base.position.y = 0.06;
      base.castShadow = true;
      base.receiveShadow = true;
      this.shellGroup.add(base);

      // Hollow cylindrical/hexagonal wall via outer + inner rim
      const outerWall = new THREE.Mesh(
        new THREE.CylinderGeometry(R, R, H, segs, 1, true),
        this.boxMaterial
      );
      outerWall.position.y = H / 2;
      outerWall.castShadow = true;
      this.shellGroup.add(outerWall);

      const innerWall = new THREE.Mesh(
        new THREE.CylinderGeometry(R - 0.1, R - 0.1, H - 0.04, segs, 1, true),
        new THREE.MeshStandardMaterial({ color: 0xfbf8f3, roughness: 0.88, side: THREE.BackSide })
      );
      innerWall.position.y = H / 2;
      this.shellGroup.add(innerWall);

      const topLip = new THREE.Mesh(
        new THREE.TorusGeometry(R - 0.05, 0.055, 8, segs),
        this.boxMaterial
      );
      topLip.rotation.x = Math.PI / 2;
      topLip.position.y = H;
      this.shellGroup.add(topLip);

      const innerPad = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.12, R - 0.12, 0.18, segs), shredMat);
      innerPad.position.y = 0.18;
      innerPad.receiveShadow = true;
      this.shellGroup.add(innerPad);

      // Satin waist ribbon around cylinder/hexagon
      const waistBand = new THREE.Mesh(
        new THREE.CylinderGeometry(R + 0.015, R + 0.015, 0.18, segs, 1, true),
        this.ribbonMaterial
      );
      waistBand.position.y = H * 0.5;
      this.shellGroup.add(waistBand);

      const brassPin = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 20), brassClaspMat);
      brassPin.rotation.x = Math.PI / 2;
      brassPin.position.set(0, H * 0.5, R + 0.02);
      this.shellGroup.add(brassPin);

      // Hinged matching round / hexagon lid
      this.lidPivot.position.set(0, H + 0.02, -R);
      const lidDisc = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.06, R + 0.06, 0.12, segs), this.boxMaterial);
      lidDisc.position.set(0, 0.06, R);
      lidDisc.castShadow = true;
      this.lidPivot.add(lidDisc);

      const lidUnder = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.1, R - 0.1, 0.02, segs), innerCreamMat);
      lidUnder.position.set(0, -0.005, R);
      this.lidPivot.add(lidUnder);

      const insideArt = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 1.18), this.emblemMaterial);
      insideArt.rotation.x = Math.PI / 2;
      insideArt.position.set(0, -0.02, R);
      this.lidPivot.add(insideArt);

      const topArt = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 1.18), this.emblemMaterial);
      topArt.rotation.x = -Math.PI / 2;
      topArt.position.set(0, 0.128, R);
      this.lidPivot.add(topArt);

      this.lidPivot.add(this.buildRibbonBow(0.22, R - 0.85));
    } else {
      // Sculpted Heart Keepsake Box via ExtrudeGeometry
      const H = 1.02;
      const outerHeart = createHeartShape(1.22);
      const innerHole = createHeartShape(1.08);
      const wallShape = createHeartShape(1.22);
      wallShape.holes.push(innerHole);

      const baseMesh = new THREE.Mesh(
        new THREE.ExtrudeGeometry(outerHeart, {
          depth: 0.14,
          bevelEnabled: true,
          bevelThickness: 0.025,
          bevelSize: 0.025,
          bevelSegments: 3,
        }),
        this.boxMaterial
      );
      baseMesh.rotation.x = -Math.PI / 2;
      baseMesh.position.set(0, 0.02, 0.12);
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;
      this.shellGroup.add(baseMesh);

      const wallMesh = new THREE.Mesh(
        new THREE.ExtrudeGeometry(wallShape, {
          depth: H,
          bevelEnabled: true,
          bevelThickness: 0.02,
          bevelSize: 0.02,
          bevelSegments: 2,
        }),
        this.boxMaterial
      );
      wallMesh.rotation.x = -Math.PI / 2;
      wallMesh.position.set(0, 0.04, 0.12);
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      this.shellGroup.add(wallMesh);

      const cushion = new THREE.Mesh(
        new THREE.ExtrudeGeometry(createHeartShape(1.04), { depth: 0.14, bevelEnabled: false }),
        shredMat
      );
      cushion.rotation.x = -Math.PI / 2;
      cushion.position.set(0, 0.14, 0.12);
      cushion.receiveShadow = true;
      this.shellGroup.add(cushion);

      // Hinged matching heart lid
      this.lidPivot.position.set(0, H + 0.06, -1.55);
      const lidHeart = new THREE.Mesh(
        new THREE.ExtrudeGeometry(createHeartShape(1.26), {
          depth: 0.1,
          bevelEnabled: true,
          bevelThickness: 0.025,
          bevelSize: 0.025,
          bevelSegments: 3,
        }),
        this.boxMaterial
      );
      lidHeart.rotation.x = -Math.PI / 2;
      lidHeart.position.set(0, 0.02, 1.67);
      lidHeart.castShadow = true;
      this.lidPivot.add(lidHeart);

      const insideArt = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 1.08), this.emblemMaterial);
      insideArt.rotation.x = Math.PI / 2;
      insideArt.position.set(0, -0.015, 1.58);
      this.lidPivot.add(insideArt);

      const topArt = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 1.08), this.emblemMaterial);
      topArt.rotation.x = -Math.PI / 2;
      topArt.position.set(0, 0.15, 1.58);
      this.lidPivot.add(topArt);

      this.lidPivot.add(this.buildRibbonBow(0.24, 0.92));
    }

    this.currentShape = shape;
  }

  public updateOptions(opts: GiftBoxSceneOptions) {
    if (opts.boxShape !== this.currentShape) {
      this.rebuildBoxGeometry(opts.boxShape);
      this.lidPivot.rotation.x = this.lidCurrentAngle;
    }

    const nextArtKey = `${opts.boxTitle}|${opts.boxSubtitle}|${opts.boxArt}`;
    if (nextArtKey !== this.currentArtKey) {
      const nextTex = createCustomArtEmblemTexture(
        opts.boxTitle,
        opts.boxSubtitle,
        opts.boxArt,
        this.maxAniso
      );
      const oldTex = this.emblemTexture;
      this.emblemTexture = nextTex;
      this.emblemMaterial.map = nextTex;
      this.emblemMaterial.needsUpdate = true;
      oldTex.dispose();
      this.currentArtKey = nextArtKey;
    }

    this.boxMaterial.color.setHex(BOX_COLORS[opts.boxFinish]);
    this.ribbonMaterial.color.setHex(RIBBON_COLORS[opts.ribbonFinish]);
    this.lidTargetAngle = opts.lidOpen ? -Math.PI * 0.62 : 0;
    this.syncItems(opts.items, opts.boxShape);
    this.requestRender();
  }

  private syncItems(items: GiftBoxSceneItem[], shape: BoxShapeId) {
    while (this.itemsGroup.children.length > 0) {
      const child = this.itemsGroup.children[0];
      this.itemsGroup.remove(child);
    }

    const compact = shape === 'round' || shape === 'hexagon' || shape === 'heart' || shape === 'square';
    const slots: Array<[number, number, number]> = compact
      ? [
          [-0.68, 0, -0.18],
          [0.06, 0, -0.24],
          [0.68, 0, 0.22],
          [-0.55, 0, 0.52],
          [0.14, 0, 0.56],
          [0.64, 0, -0.34],
        ]
      : [
          [-0.95, 0, -0.14],
          [0.06, 0, -0.22],
          [0.98, 0, 0.34],
          [-0.78, 0, 0.64],
          [0.14, 0, 0.68],
          [1.02, 0, -0.32],
        ];

    const scaleMult = compact ? 0.86 : 1.0;

    items.slice(0, 6).forEach((item, index) => {
      let model: THREE.Group;
      switch (item.modelType) {
        case 'satin_bouquet':
          model = buildSatinBouquetModel();
          model.scale.setScalar(0.95 * scaleMult);
          break;
        case 'ceramic_mug':
          model = buildCeramicMugModel(this.speckledCeramicTex);
          model.scale.setScalar(0.95 * scaleMult);
          break;
        case 'soy_candle':
          model = buildSoyCandleModel();
          model.scale.setScalar(0.95 * scaleMult);
          break;
        case 'crochet_daisy':
          model = buildCrochetDaisyModel();
          model.scale.setScalar(1.18 * scaleMult);
          model.rotation.x = 0.22;
          break;
        case 'photo_frame':
          model = buildPhotoFrameModel();
          model.scale.setScalar(0.9 * scaleMult);
          break;
        default:
          model = buildWaxSachetModel();
          model.scale.setScalar(1.0 * scaleMult);
          break;
      }

      const [sx, sy, sz] = slots[index % slots.length];
      model.position.set(sx, sy, sz);
      model.rotation.y = ((index % 3) - 1) * 0.18;
      this.itemsGroup.add(model);
    });
  }

  public setCameraPreset(preset: CameraPresetId) {
    const p = CAMERA_PRESETS[preset];
    _targetCamPos.set(...p.pos);
    _targetLookAt.set(...p.target);
    if (this.isSoftwareGl) {
      this.camera.position.copy(_targetCamPos);
      this.controls.target.copy(_targetLookAt);
      this.controls.update();
      this.cameraTransitionActive = false;
    } else {
      this.cameraTransitionActive = true;
    }
    this.requestRender();
  }

  private handleContextLost = (event: Event) => {
    event.preventDefault();
  };

  private handleResize = () => {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 320);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.requestRender();
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 60);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.frameId = window.setTimeout(cb, 60);
      return;
    }
    gl.flush();
    let polls = 0;
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      polls += 1;
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED && polls < 18) {
        this.frameId = window.setTimeout(poll, 10);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 32);
      }
    };
    this.frameId = window.setTimeout(poll, 10);
  }

  public requestRender() {
    if (this.disposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed) return;
      this.renderDirty = false;
      const now = performance.now();
      const dt = Math.min((now - this.lastTime) / 1000, 0.1);
      this.lastTime = now;

      let needsMoreFrames = false;

      const lidDiff = Math.abs(this.lidTargetAngle - this.lidCurrentAngle);
      if (lidDiff > 0.004) {
        if (this.isSoftwareGl) {
          this.lidCurrentAngle = this.lidTargetAngle;
        } else {
          this.lidCurrentAngle = THREE.MathUtils.damp(this.lidCurrentAngle, this.lidTargetAngle, 7, dt);
          needsMoreFrames = true;
        }
        this.lidPivot.rotation.x = this.lidCurrentAngle;
      }

      if (this.cameraTransitionActive) {
        const alpha = 1 - Math.exp(-6 * dt);
        this.camera.position.lerp(_targetCamPos, alpha);
        this.controls.target.lerp(_targetLookAt, alpha);
        if (
          this.camera.position.distanceTo(_targetCamPos) < 0.03 &&
          this.controls.target.distanceTo(_targetLookAt) < 0.03
        ) {
          this.camera.position.copy(_targetCamPos);
          this.controls.target.copy(_targetLookAt);
          this.cameraTransitionActive = false;
        } else {
          needsMoreFrames = true;
        }
      }

      this.updatingControls = true;
      this.controls.update();
      this.updatingControls = false;
      this.renderer.render(this.scene, this.camera);

      const done = () => {
        this.renderBusy = false;
        if (this.renderDirty || needsMoreFrames) {
          this.requestRender();
        }
      };

      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.emblemTexture.dispose();
    this.speckledCeramicTex.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
