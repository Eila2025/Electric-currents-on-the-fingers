// script.js
// Webcam + MediaPipe Hands → electric arcs between adjacent fingertips

const video = document.getElementById('video');
const canvas = document.getElementById('overlay');
const ctx = canvas.getContext('2d');

/* ── Canvas sizing ── */
function resizeCanvas() {
  canvas.width = video.videoWidth || 640;
  canvas.height = video.videoHeight || 480;
}
video.addEventListener('loadedmetadata', resizeCanvas);
window.addEventListener('resize', resizeCanvas);

/* ── Camera ── */
async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480 },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();
    resizeCanvas();
  } catch (err) {
    console.error('Webcam error:', err);
  }
}

/* ── MediaPipe Hands ── */
const hands = new Hands({
  locateFile: (f) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4/${f}`,
});
hands.setOptions({
  maxNumHands: 2,
  modelComplexity: 1,
  minDetectionConfidence: 0.6,
  minTrackingConfidence: 0.5,
});
hands.onResults(onResults);

/* ── Adjacent finger pairs (cleaner arcs) ── */
// Fingertip landmark indices: thumb=4, index=8, middle=12, ring=16, pinky=20
const FINGER_PAIRS = [
  [4, 8],   // thumb → index
  [8, 12],  // index → middle
  [12, 16], // middle → ring
  [16, 20], // ring → pinky
];

/* ── Seed for synchronized randomness ── */
let frameCount = 0;
function seededRandom(seed) {
  const x = Math.sin(seed * 9301 + 49297) * 49297;
  return x - Math.floor(x);
}

/* ── Results handler ── */
function onResults(results) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) return;

  frameCount++;

  const allHands = [];

  for (const landmarks of results.multiHandLandmarks) {
    const tips = {};
    for (const idx of [4, 8, 12, 16, 20]) {
      tips[idx] = {
        x: landmarks[idx].x * canvas.width,
        y: landmarks[idx].y * canvas.height,
      };
    }
    allHands.push(tips);
  }

  // ── Background ambient glow behind each hand ──
  for (const tips of allHands) {
    drawHandGlow(tips);
  }

  // ── Electric arcs between adjacent fingers on each hand ──
  for (const tips of allHands) {
    for (let p = 0; p < FINGER_PAIRS.length; p++) {
      const [a, b] = FINGER_PAIRS[p];
      drawLightningBolt(tips[a], tips[b], p);
    }
  }

  // ── If two hands, arcs between corresponding fingertips ──
  if (allHands.length === 2) {
    const indices = [4, 8, 12, 16, 20];
    for (let i = 0; i < indices.length; i++) {
      drawLightningBolt(allHands[0][indices[i]], allHands[1][indices[i]], i + 10);
    }
  }

  // ── Fingertip dots ──
  for (const tips of allHands) {
    for (const idx of [4, 8, 12, 16, 20]) {
      drawFingerDot(tips[idx]);
    }
  }
}

/* ═══════════════════════════════════════════════
   AMBIENT HAND GLOW (background light)
   ═══════════════════════════════════════════════ */
function drawHandGlow(tips) {
  const indices = [4, 8, 12, 16, 20];
  // Find center of hand
  let cx = 0, cy = 0;
  for (const idx of indices) {
    cx += tips[idx].x;
    cy += tips[idx].y;
  }
  cx /= indices.length;
  cy /= indices.length;

  // Find radius (max distance from center to any tip)
  let maxR = 0;
  for (const idx of indices) {
    const dx = tips[idx].x - cx;
    const dy = tips[idx].y - cy;
    maxR = Math.max(maxR, Math.sqrt(dx * dx + dy * dy));
  }

  ctx.save();
  const radius = maxR + 60;
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  grad.addColorStop(0, 'rgba(100, 160, 255, 0.12)');
  grad.addColorStop(0.4, 'rgba(80, 140, 255, 0.06)');
  grad.addColorStop(1, 'rgba(60, 120, 255, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/* ═══════════════════════════════════════════════
   LIGHTNING BOLT - Synchronized & Clean
   ═══════════════════════════════════════════════ */

/**
 * Generate a lightning path using midpoint displacement.
 * Uses seeded random for frame-consistent but animated look.
 */
function generateBoltPath(p1, p2, displacement, iterations, seed) {
  let pts = [{ x: p1.x, y: p1.y }, { x: p2.x, y: p2.y }];

  for (let iter = 0; iter < iterations; iter++) {
    const next = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1) { next.push(a); continue; }

      // Perpendicular
      const nx = -dy / len;
      const ny = dx / len;

      // Seeded offset - changes every ~3 frames for stability
      const frameSeed = Math.floor(frameCount / 3);
      const r = seededRandom(seed * 1000 + iter * 100 + i * 7 + frameSeed);
      const offset = (r - 0.5) * 2 * len * displacement;

      next.push(a, { x: mx + nx * offset, y: my + ny * offset });
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  return pts;
}

/**
 * Stroke a bolt path with minimal, clean glow (no video whitening).
 */
function strokeBolt(path, hue, alpha, coreWidth) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Colored glow layer — thin and contained
  ctx.strokeStyle = `hsla(${hue}, 100%, 60%, ${alpha * 0.5})`;
  ctx.lineWidth = coreWidth + 4;
  ctx.shadowColor = `hsla(${hue}, 100%, 55%, ${alpha * 0.4})`;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(path[0].x, path[0].y);
  for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
  ctx.stroke();

  // Bright core — white
  ctx.shadowBlur = 3;
  ctx.shadowColor = `hsla(${hue}, 80%, 85%, ${alpha})`;
  ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.95})`;
  ctx.lineWidth = coreWidth;
  ctx.beginPath();
  ctx.moveTo(path[0].x, path[0].y);
  for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
  ctx.stroke();

  ctx.restore();
}

/**
 * Main draw function for an electric arc between two points.
 */
function drawLightningBolt(p1, p2, pairIndex) {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < 10) return;

  const hue = 200 + (pairIndex * 12) % 40; // 200-240 cyan-blue range

  // Main bolt
  const mainPath = generateBoltPath(p1, p2, 0.15, 5, pairIndex);
  strokeBolt(mainPath, hue, 0.9, 1.5);

  // One thinner secondary bolt
  const secPath = generateBoltPath(p1, p2, 0.12, 4, pairIndex + 50);
  strokeBolt(secPath, hue + 10, 0.4, 0.8);

  // 1-2 small branches from main bolt
  const numBranch = 1 + Math.floor(seededRandom(pairIndex + frameCount * 0.1) * 2);
  for (let b = 0; b < numBranch; b++) {
    const t = 0.25 + seededRandom(pairIndex * 7 + b * 13 + Math.floor(frameCount / 3)) * 0.5;
    const idx = Math.floor(t * (mainPath.length - 1));
    const origin = mainPath[idx];

    const branchLen = dist * (0.08 + seededRandom(b + pairIndex) * 0.12);
    const angle = Math.atan2(dy, dx) + (seededRandom(b * 3 + pairIndex + Math.floor(frameCount / 4)) - 0.5) * Math.PI * 0.6;
    const endPt = {
      x: origin.x + Math.cos(angle) * branchLen,
      y: origin.y + Math.sin(angle) * branchLen,
    };

    const branchPath = generateBoltPath(origin, endPt, 0.2, 3, pairIndex * 100 + b);
    strokeBolt(branchPath, hue + 15, 0.3, 0.6);
  }
}

/**
 * Small glowing dot on fingertip.
 */
function drawFingerDot(p) {
  ctx.save();

  // Soft glow
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 14);
  g.addColorStop(0, 'rgba(180, 215, 255, 0.6)');
  g.addColorStop(0.5, 'rgba(120, 180, 255, 0.2)');
  g.addColorStop(1, 'rgba(80, 140, 255, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 14, 0, Math.PI * 2);
  ctx.fill();

  // White center
  const c = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 3);
  c.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  c.addColorStop(1, 'rgba(220, 240, 255, 0)');
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/* ── Start ── */
function startProcessing() {
  const camera = new Camera(video, {
    onFrame: async () => { await hands.send({ image: video }); },
    width: 640,
    height: 480,
  });
  camera.start();
}

(async () => {
  await startCamera();
  startProcessing();
})();
