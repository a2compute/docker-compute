<!--
  Perspective-grid CTA banner with interactive particle typography ("Computer.").
  Particles assemble into crisp lettering when scrolled into view and gently
  scatter away from the mouse cursor on hover before snapping back.
-->
<template>
  <section ref="boxRef" class="pcta-box">
    <!-- Perspective grid backdrop -->
    <svg
      class="pcta-grid"
      viewBox="0 0 1200 420"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <g stroke="rgba(255,255,255,0.05)" stroke-width="1" fill="none">
        <line v-for="i in 13" :key="'h' + i" x1="0" :y1="i * 32" x2="1200" :y2="i * 32" />
        <line
          v-for="i in 19"
          :key="'v' + i"
          :x1="600 + (i - 10) * 62"
          y1="0"
          :x2="600 + (i - 10) * 86"
          y2="420"
        />
      </g>
    </svg>

    <div class="pcta-inner">
      <span class="pcta-eyebrow">Give your agent a</span>

      <div
        class="pcta-canvas-wrap"
        @mousemove="onCanvasMove"
        @mouseleave="onCanvasLeave"
      >
        <canvas ref="canvasRef" class="pcta-canvas" aria-label="A2Compute." />
      </div>

      <div class="pcta-actions">
        <button type="button" class="pcta-primary" @click="emit('launch')">
          Launch a computer
        </button>
        <button type="button" class="pcta-secondary" @click="emit('copy-prompt')">
          <span class="pcta-dots" aria-hidden="true">
            <i style="background: #f59e0b" />
            <i style="background: #00e5a0" />
          </span>
          <span>{{ copied ? "Copied prompt!" : "Copy prompt" }}</span>
        </button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";

defineProps({
  copied: { type: Boolean, default: false },
});

const emit = defineEmits(["launch", "copy-prompt"]);

const boxRef = ref(null);
const canvasRef = ref(null);

let rafId = null;
let observer = null;
let particles = [];
let assembled = false;
const mouse = { x: -9999, y: -9999, active: false };

function buildParticles() {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const parent = canvas.parentElement;
  const width = Math.min(860, Math.max(300, parent?.clientWidth || 720));
  const height = width < 480 ? 110 : 148;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const off = document.createElement("canvas");
  off.width = width;
  off.height = height;
  const octx = off.getContext("2d");
  const fontSize = Math.round(Math.min(116, width * 0.16));
  octx.clearRect(0, 0, width, height);
  octx.fillStyle = "#ffffff";
  octx.font = `600 ${fontSize}px "GeistSans", "GeistSans Fallback", -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif`;
  octx.textAlign = "center";
  octx.textBaseline = "middle";
  octx.fillText("A2Compute.", width / 2, height / 2 + 4);

  const img = octx.getImageData(0, 0, width, height).data;
  const gap = width < 520 ? 3 : 3;
  const list = [];

  for (let y = 0; y < height; y += gap) {
    for (let x = 0; x < width; x += gap) {
      const alpha = img[(y * width + x) * 4 + 3];
      if (alpha > 128) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 40 + Math.random() * 140;
        list.push({
          tx: x,
          ty: y,
          x: assembled ? x : x + Math.cos(angle) * dist,
          y: assembled ? y : y + Math.sin(angle) * dist,
          vx: 0,
          vy: 0,
          size: 1.45 + Math.random() * 0.65,
          shade: 215 + Math.floor(Math.random() * 40),
        });
      }
    }
  }
  particles = list;
}

function tick() {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);

  const radius = 78;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (assembled) {
      if (mouse.active) {
        const dx = p.x - mouse.x;
        const dy = p.y - mouse.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < radius * radius && d2 > 0.1) {
          const d = Math.sqrt(d2);
          const force = ((radius - d) / radius) * 5.2;
          p.vx += (dx / d) * force;
          p.vy += (dy / d) * force;
        }
      }
      p.vx += (p.tx - p.x) * 0.095;
      p.vy += (p.ty - p.y) * 0.095;
      p.vx *= 0.78;
      p.vy *= 0.78;
      p.x += p.vx;
      p.y += p.vy;
    }

    ctx.fillStyle = `rgb(${p.shade},${p.shade},${p.shade})`;
    ctx.fillRect(p.x, p.y, p.size, p.size);
  }

  rafId = requestAnimationFrame(tick);
}

function onCanvasMove(e) {
  const rect = canvasRef.value?.getBoundingClientRect();
  if (!rect) return;
  mouse.x = e.clientX - rect.left;
  mouse.y = e.clientY - rect.top;
  mouse.active = true;
}

function onCanvasLeave() {
  mouse.active = false;
}

function onResize() {
  buildParticles();
}

onMounted(() => {
  buildParticles();
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((en) => en.isIntersecting)) {
        assembled = true;
      }
    },
    { threshold: 0.2 },
  );
  if (boxRef.value) observer.observe(boxRef.value);
  window.addEventListener("resize", onResize);
  rafId = requestAnimationFrame(tick);
});

onBeforeUnmount(() => {
  if (rafId) cancelAnimationFrame(rafId);
  if (observer) observer.disconnect();
  window.removeEventListener("resize", onResize);
});
</script>

<style scoped>
.pcta-box {
  position: relative;
  border: 1px solid var(--card-border);
  border-radius: var(--radius-card);
  background: var(--bg-chrome);
  overflow: hidden;
  padding: 72px 24px 76px;
}

.pcta-grid {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  mask-image: radial-gradient(ellipse 80% 75% at 50% 50%, #000 35%, transparent 100%);
}

.pcta-inner {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 14px;
}

.pcta-eyebrow {
  font-size: 13px;
  color: var(--muted);
  letter-spacing: 0.01em;
}

.pcta-canvas-wrap {
  width: 100%;
  max-width: 860px;
  display: flex;
  justify-content: center;
  cursor: default;
}

.pcta-canvas {
  display: block;
}

.pcta-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 8px;
}

.pcta-primary {
  background: #ffffff;
  color: #0b0b0c;
  border: 1px solid #ffffff;
  border-radius: 7px;
  padding: 10px 18px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.14s;
}

.pcta-primary:hover {
  background: #e4e4e7;
}

.pcta-secondary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: var(--card-bg);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 7px;
  padding: 10px 16px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.14s, border-color 0.14s;
}

.pcta-secondary:hover {
  background: var(--surface2);
  border-color: var(--border2);
}

.pcta-dots {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.pcta-dots i {
  display: block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
</style>
