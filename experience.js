const areaButtons = [...document.querySelectorAll('[data-area]')];
const coverageNote = document.querySelector('#coverage-note');
const coverageInfo = {
  yauri: 'Describe la ubicación y el ingreso a tu obra en Yauri para evaluar el traslado del equipo.',
  espinar: 'Indica el distrito, el sector y el estado del acceso. La atención se evalúa según el traslado y la coordinación del suministro.'
};
areaButtons.forEach((button) => {
  button.addEventListener('click', () => {
    areaButtons.forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    coverageNote.textContent = coverageInfo[button.dataset.area];
  });
});

const navLinks = [...document.querySelectorAll('#menu a[href^="#"]')];
const navSections = navLinks.map((link) => document.getElementById(link.hash.slice(1)));
const readingProgress = document.querySelector('.reading-progress');
const effectsButtons = [...document.querySelectorAll('#hero-effects-toggle, #effects-toggle')];
const ambientLights = document.querySelector('.ambient-lights');
const sceneCanvas = document.querySelector('#ambient-canvas');
const context = sceneCanvas?.getContext('2d');
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = window.matchMedia('(pointer: fine) and (hover: hover)');
let effectsPaused = false;
let timelineFrame = 0;
let lastPaint = 0;
let animationFrame = 0;
let pageProgress = 0;
let width = 1;
let height = 1;
let motionX = 0;
let motionY = 0;
let targetX = 0;
let targetY = 0;
let elapsed = 0;
let activeIndex = -2;

function updateScroll() {
  timelineFrame = 0;
  const max = document.documentElement.scrollHeight - innerHeight;
  pageProgress = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
  readingProgress.style.setProperty('--progress', pageProgress);
  const threshold = innerHeight * .38;
  const index = navSections.findLastIndex((section) => section.getBoundingClientRect().top <= threshold);
  if (index !== activeIndex) {
    activeIndex = index;
    navLinks.forEach((link, i) => {
      if (i === index) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
}
function trackScroll() {
  if (!timelineFrame) timelineFrame = requestAnimationFrame(updateScroll);
}

function adjustCanvas() {
  const ratio = Math.min(devicePixelRatio || 1, 1.65);
  width = sceneCanvas.clientWidth;
  height = sceneCanvas.clientHeight;
  sceneCanvas.width = Math.round(width * ratio);
  sceneCanvas.height = Math.round(height * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function line(x1, y1, x2, y2, color) {
  context.strokeStyle = color;
  context.beginPath();
  context.moveTo(x1, y1);
  context.lineTo(x2, y2);
  context.stroke();
}
function paint(time) {
  animationFrame = 0;
  if (effectsPaused || reduced.matches || document.hidden) return;
  if (time - lastPaint > 29) {
    if (lastPaint) elapsed += Math.min(time - lastPaint, 65) / 1000;
    lastPaint = time;
    motionX += (targetX - motionX) * .065;
    motionY += (targetY - motionY) * .065;
    ambientLights.style.setProperty('--light-x', ((motionX * 30) + (pageProgress * 45)) + 'px');
    ambientLights.style.setProperty('--light-y', ((motionY * 24) - (pageProgress * 32)) + 'px');
    context.clearRect(0, 0, width, height);
    const originX = width * .54 + motionX * 58;
    const originY = height * (.63 - pageProgress * .21) + motionY * 26;
    const horizon = height * (.39 - pageProgress * .10);
    const glow = context.createRadialGradient(originX, originY, 0, originX, originY, Math.max(width,height) * .52);
    glow.addColorStop(0, '#1aff5652');
    glow.addColorStop(.56, '#10ba322f');
    glow.addColorStop(1, '#0a210e00');
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
    for (let i = -11; i <= 11; i++) {
      line(originX + i * 12, horizon, originX + i * width / 8, height + 16, '#4ed07132');
    }
    for (let i = 0; i < 13; i++) {
      const depth = ((i / 13 + elapsed * .075 + pageProgress * 1.35) % 1) ** 2.55;
      const row = horizon + (height + 20 - horizon) * depth;
      line(0, row, width, row, 'rgba(80,217,108,' + (.05 + .22 * depth) + ')');
    }
    for (let i = 0; i < 27; i++) {
      const x = ((i * 71.39) % 100) / 100 * width + motionX * (10 + i % 11);
      const y = ((i * 44.31) % 100) / 100 * height + motionY * 15 - Math.sin(elapsed * .55 + i) * 8;
      const alpha = .12 + (Math.sin(elapsed * .9 + i * 1.8) + 1) * .17;
      const size = i % 6 === 0 ? 2.1 : 1.1;
      context.fillStyle = i % 4 === 0 ? 'rgba(255,90,98,' + alpha + ')' : 'rgba(110,255,128,' + alpha + ')';
      context.fillRect(x, y, size, size);
      if (i % 6 === 0) {
        line(x - 5, y + 1, x + 7, y + 1, context.fillStyle);
        line(x + 1, y - 5, x + 1, y + 7, context.fillStyle);
      }
    }
  }
  animationFrame = requestAnimationFrame(paint);
}
function syncEffects() {
  const suspended = effectsPaused || reduced.matches;
  document.documentElement.classList.toggle('effects-paused', suspended);
  effectsButtons.forEach((button) => {
    button.setAttribute('aria-pressed', String(effectsPaused));
    const subject = button.id === 'hero-effects-toggle' ? ' luces' : ' efectos';
    button.textContent = (effectsPaused ? 'Reanudar' : 'Pausar') + subject;
  });
  if (context && (suspended || document.hidden)) {
    cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    lastPaint = 0;
    context.clearRect(0, 0, width, height);
  } else if (context && !animationFrame) {
    animationFrame = requestAnimationFrame(paint);
  }
}

addEventListener('scroll', trackScroll, { passive: true });
addEventListener('resize', () => {
  trackScroll();
  if (context) adjustCanvas();
});
addEventListener('pointermove', (event) => {
  if (effectsPaused || reduced.matches || !finePointer.matches || event.pointerType === 'touch') return;
  targetX = Math.min(1, Math.max(-1, event.clientX / innerWidth * 2 - 1));
  targetY = Math.min(1, Math.max(-1, event.clientY / innerHeight * 2 - 1));
  const panel = event.target.closest('.beam-card');
  if (panel) {
    const bounds = panel.getBoundingClientRect();
    panel.style.setProperty('--beam-x', (event.clientX - bounds.left) + 'px');
    panel.style.setProperty('--beam-y', (event.clientY - bounds.top) + 'px');
  }
}, { passive: true });
document.documentElement.addEventListener('pointerleave', () => { targetX = 0; targetY = 0; });
document.addEventListener('visibilitychange', syncEffects);
reduced.addEventListener('change', syncEffects);
effectsButtons.forEach((button) => button.addEventListener('click', () => {
  effectsPaused = !effectsPaused;
  syncEffects();
}));
if (context) adjustCanvas();
updateScroll();
syncEffects();
