(() => {
  'use strict';

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (number, low, high) => Math.min(high, Math.max(low, number));
  const tabs = document.querySelector('.recorrido-puntos');
  const links = [...tabs.querySelectorAll('a')];
  const sections = links.map((link) => document.querySelector(link.hash));
  const progress = tabs.querySelector('progress');
  let current = 0;
  let scrollFrame = 0;

  // [Giro, inclinación, ancho, alto, centro X, centro Y, altura del objetivo].
  const configurations = {
    proceso: {
      views: [
        [.28, .55, 29, 15.4, 3.6, .5, 2.1],
        [.31, .52, 28, 15.3, 4.4, .8, 2.65],
        [.27, .56, 38, 17, 1, .3, 2.3],
      ],
      selector: '[data-stage-button]',
      modelPerStage: true,
      stageSelector: '.stage-caption',
      descriptions: [
        'La autobomba llega a la obra y se posiciona en el patio de maniobras.',
        'Con los estabilizadores en apoyo, la pluma se despliega y lleva el concreto hasta la losa.',
        'Un segundo mixer retrocede hasta la tolva para abastecer la autobomba.',
      ],
    },
    sede: {
      views: [
        [-.68, .77, 51, 38, 0, -1.2, .5],
        [-.46, .65, 30, 21, -2.3, -15, 1.5],
        [-.53, .75, 28, 23, -2.3, -.9, .9],
        [-.78, .79, 26, 20, -4, 16, .8],
        [-.61, .81, 25, 20, 3.5, 16.3, .3],
      ],
      selector: '[data-zone]',
      stageSelector: '.zona-caption',
      descriptions: [
        'Acceso vehicular al patio de maniobras y entrada peatonal.',
        'Contenedores apilados que forman las oficinas de la sede proyectada.',
        'Zona de maniobras y bahías de espera para mixers y autobomba.',
        'Almacén techado y zona de lavado al fondo del lote.',
        'Área reservada para una posible ampliación con planta dosificadora.',
      ],
    },
  };

  function prepareModel(raw) {
    return raw.map(([color, part, vertices, faces]) => ({
      part, vertices, faces,
      color: 'rgb(' + color.join(',') + ')',
    }));
  }

  // Proyecta los vértices reales de las escenas de Blender. El canvas no requiere WebGL.
  function render(ctx, subjects, view, width, height) {
    ctx.clearRect(0, 0, width, height);
    const { yaw, pitch, rx, ry, x, y, z, zoom } = view;
    const scale = Math.min(width / rx, height / ry) * zoom;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const centerX = width * .5, centerY = height * .47;
    const painted = [];
    const backdrop = [];

    function project(px, py, pz) {
      const a = px - x, b = py - y, h = pz - z;
      const lateral = a * cy - b * sy;
      const forward = a * sy + b * cy;
      return [centerX + lateral * scale, centerY - (h * cp - forward * sp) * scale, h * sp + forward * cp];
    }

    const gridRadius = Math.ceil(Math.max(rx, ry));
    const step = gridRadius <= 12 ? 1 : 4;
    ctx.lineWidth = .75;
    ctx.strokeStyle = '#b7ecc424';
    ctx.beginPath();
    for (let i = -gridRadius; i <= gridRadius; i += step) {
      for (const [start, end] of [[[i, -gridRadius], [i, gridRadius]], [[-gridRadius, i], [gridRadius, i]]]) {
        const a = project(...start, -.04), b = project(...end, -.04);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
      }
    }
    ctx.stroke();

    for (const subject of subjects) {
      const vertices = subject.vertices.map((vertex) => project(...vertex));
      for (const face of subject.faces) {
        const [a, b, c] = face.map((index) => vertices[index]);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = (b[2] - a[2]) * scale;
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = (c[2] - a[2]) * scale;
        const nz = ux * vy - uy * vx;
        if (nz >= -.005) continue;

        const points = face.map((index) => vertices[index]);
        const path = new Path2D();
        let depth = 0;
        points.forEach(([sx, sy, distance], index) => {
          if (index) path.lineTo(sx, sy);
          else path.moveTo(sx, sy);
          depth += distance;
        });
        path.closePath();
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const light = Math.max(0, (nx + ny - nz) / Math.max(.01, Math.hypot(nx, ny, nz) * Math.sqrt(3)));
        const layer = subject.part === '__ground' ? backdrop : painted;
        layer.push({ path, subject, depth: depth / face.length, shade: .31 - light * .29 });
      }
    }

    painted.sort((a, b) => a.depth - b.depth);
    for (const { path, subject, shade } of [...backdrop, ...painted]) {
      ctx.fillStyle = subject.color;
      ctx.fill(path);
      ctx.fillStyle = 'rgba(6,17,11,' + shade + ')';
      ctx.fill(path);
      ctx.lineWidth = .62;
      ctx.strokeStyle = '#0b140f73';
      ctx.stroke(path);

    }

  }

  function makeViewer(root) {
    const kind = root.dataset.model;
    const config = configurations[kind];
    const canvas = root.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const poster = root.querySelector('.modelo-poster');
    const controls = root.querySelector('.modelo-tools');
    const help = root.querySelector('.modelo-help');
    const orbit = root.querySelector('[data-orbit]');
    const enclosure = root.closest('section');
    const stageButtons = config.selector ? [...enclosure.querySelectorAll(config.selector)] : [];
    const caption = config.stageSelector && enclosure.querySelector(config.stageSelector);
    let models = [];
    let stage = 0;
    let manual = false;
    let gesture = null;
    let frame = 0;
    let underway = false;
    let width = 0;
    let height = 0;
    let ratio = 1;

    function camera(index) {
      const [yaw, pitch, rx, ry, x, y, z] = config.views[index];
      return { yaw, pitch, rx, ry, x, y, z, zoom: 1 };
    }

    const view = camera(0);
    const target = { ...view };

    function refresh() {
      if (frame || !models.length) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!width || !height) return;

        let pending = false;
        for (const key of Object.keys(view)) {
          const remaining = target[key] - view[key];
          if (reduced.matches || Math.abs(remaining) < .006) view[key] = target[key];
          else {
            view[key] += remaining * .23;
            pending = true;
          }
        }
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        render(ctx, models[config.modelPerStage ? stage : 0], view, width, height);
        if (pending) refresh();
      });
    }

    function resize() {
      const { width: w, height: h } = canvas.getBoundingClientRect();
      width = w;
      height = h;
      ratio = Math.min(devicePixelRatio || 1, 1.65);
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      refresh();
    }

    function glide() {
      if (manual || !models.length) return;
      const bounds = root.getBoundingClientRect();
      if (bounds.bottom < 0 || bounds.top > innerHeight) return;
      const base = config.views[stage][0];
      const drift = reduced.matches || document.documentElement.classList.contains('effects-paused')
        ? 0 : clamp((innerHeight * .5 - bounds.top - bounds.height * .5) / innerHeight, -.5, .5) * .75;
      target.yaw = base + drift;
      refresh();
    }

    function setManual(enabled, focus = false) {
      manual = enabled;
      root.toggleAttribute('data-orbiting', enabled);
      orbit.setAttribute('aria-pressed', String(enabled));
      orbit.textContent = enabled ? 'Salir del giro' : 'Girar en 3D';
      help.hidden = !enabled;
      if (focus) canvas.focus({ preventScroll: true });
      if (!enabled) glide();
    }

    function changeStage(index) {
      stage = index;
      stageButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === stage)));
      if (caption) caption.textContent = config.descriptions[index];
      if (kind === 'proceso') enclosure.querySelector('.process').dataset.activeStage = String(index);
      Object.assign(target, camera(index));
      setManual(false);
      begin();
      refresh();
    }

    function adjustZoom(direction) {
      if (!manual) setManual(true);
      target.zoom = clamp(target.zoom + direction * .13, .55, 2.15);
      refresh();
    }

    stageButtons.forEach((button, index) => button.addEventListener('click', () => changeStage(index)));
    orbit.addEventListener('click', () => setManual(!manual, !manual));
    controls.querySelectorAll('[data-zoom]').forEach((button) => {
      button.addEventListener('click', () => adjustZoom(Number(button.dataset.zoom)));
    });
    controls.querySelector('[data-reset]').addEventListener('click', () => changeStage(stage));

    canvas.addEventListener('pointerdown', (event) => {
      if (!manual || !event.isPrimary || event.button !== 0) return;
      gesture = { x: event.clientX, y: event.clientY, distance: 0 };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!gesture || !event.isPrimary) return;
      const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
      gesture.distance += Math.hypot(dx, dy);
      gesture.x = event.clientX;
      gesture.y = event.clientY;
      if (gesture.distance < 4) return;
      target.yaw += dx * .009;
      target.pitch = clamp(target.pitch + dy * .006, .10, 1.38);
      refresh();
    });
    canvas.addEventListener('lostpointercapture', () => { gesture = null; });

    canvas.addEventListener('wheel', (event) => {
      if (!manual || event.ctrlKey) return;
      event.preventDefault();
      adjustZoom(Math.sign(-event.deltaY));
    }, { passive: false });

    root.addEventListener('keydown', (event) => {
      if (manual && event.key === 'Escape') {
        event.stopPropagation();
        setManual(false);
        orbit.focus({ preventScroll: true });
      }
      if (event.target !== canvas || event.ctrlKey || event.metaKey || event.altKey) return;
      const deltas = { ArrowLeft: [-.17, 0], ArrowRight: [.17, 0], ArrowUp: [0, -.13], ArrowDown: [0, .13] };
      if (deltas[event.key]) {
        event.preventDefault();
        if (!manual) setManual(true);
        const [yaw, pitch] = deltas[event.key];
        target.yaw += yaw;
        target.pitch = clamp(target.pitch + pitch, .10, 1.38);
        refresh();
      } else if (['+', '=', '-'].includes(event.key)) {
        event.preventDefault();
        adjustZoom(event.key === '-' ? -1 : 1);
      }
    });

    async function begin() {
      if (underway || models.length) return;
      underway = true;
      try {
        const response = await fetch('assets/bera-' + kind + '.json');
        if (!response.ok) throw new Error(String(response.status));
        models = (await response.json()).map(prepareModel);
        canvas.hidden = false;
        poster.hidden = true;
        controls.hidden = false;
        resize();
        new ResizeObserver(resize).observe(canvas);
        glide();
      } catch {
        root.dataset.unavailable = 'true';
      } finally {
        underway = false;
      }
    }

    if (!('IntersectionObserver' in window)) begin();
    else {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          begin();
        }
      }, { rootMargin: '300px' });
      observer.observe(root);
    }

    return { glide };
  }

  const photoDepth = document.querySelector('[data-photo-depth]');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const photoEffects = ['--tilt-x', '--tilt-y', '--drift-x', '--drift-y',
    '--subject-x', '--subject-y', '--sheen-x', '--sheen-y'];
  function resetPhotoDepth() {
    photoEffects.forEach((property) => photoDepth.style.removeProperty(property));
  }
  let photoFrame = 0;
  photoDepth.addEventListener('pointermove', (event) => {
    if (!finePointer.matches || reduced.matches || event.pointerType === 'touch'
      || document.documentElement.classList.contains('effects-paused')) return;
    const bounds = photoDepth.getBoundingClientRect();
    const x = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
    const y = clamp((event.clientY - bounds.top) / bounds.height, 0, 1);
    cancelAnimationFrame(photoFrame);
    photoFrame = requestAnimationFrame(() => {
      const dx = x - .5, dy = y - .5;
      const values = [-dy * 8 + 'deg', dx * 8 + 'deg', dx * -12 + 'px', dy * -11 + 'px',
        dx * -7 + 'px', dy * -6 + 'px', x * 100 + '%', y * 100 + '%'];
      photoEffects.forEach((property, i) => photoDepth.style.setProperty(property, values[i]));
    });
  }, { passive: true });
  photoDepth.addEventListener('pointerleave', () => {
    cancelAnimationFrame(photoFrame);
    resetPhotoDepth();
  });
  reduced.addEventListener('change', resetPhotoDepth);
  document.querySelectorAll('#hero-effects-toggle, #effects-toggle').forEach((button) => {
    button.addEventListener('click', () => {
      cancelAnimationFrame(photoFrame);
      resetPhotoDepth();
    });
  });

  const viewers = [...document.querySelectorAll('[data-model]')].map(makeViewer).filter(Boolean);
  function update() {
    scrollFrame = 0;
    const scrollable = document.documentElement.scrollHeight - innerHeight;
    const fraction = scrollable > 0 ? clamp(scrollY / scrollable, 0, 1) : 0;
    progress.value = Math.round(fraction * 100);
    tabs.style.setProperty('--fraction', fraction);
    const focus = clamp(innerHeight * .4, 120, 290);
    const index = Math.max(0, sections.findLastIndex((section) => section.getBoundingClientRect().top <= focus));
    if (index !== current) {
      links[current].removeAttribute('aria-current');
      links[index].setAttribute('aria-current', 'location');
      current = index;
    }
    viewers.forEach((viewer) => viewer.glide());
  }

  function schedule() {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(update);
  }

  const resizedPage = new ResizeObserver(schedule);
  resizedPage.observe(document.body);
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  reduced.addEventListener('change', schedule);
  document.querySelectorAll('#hero-effects-toggle, #effects-toggle').forEach((button) => button.addEventListener('click', schedule));
  update();
})();
