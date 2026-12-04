document.documentElement.classList.add('js-enabled');

const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
if (!motion.matches && 'IntersectionObserver' in window) {
  document.documentElement.classList.add('js-motion');
  const reveal = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('visible');
      reveal.unobserve(entry.target);
    });
  }, { threshold: 0.09 });
  document.querySelectorAll('.reveal').forEach((section) => reveal.observe(section));
}

const menuButton = document.querySelector('.menu-toggle');
const menu = document.querySelector('#menu');
function setMenu(open) {
  menu.classList.toggle('open', open);
  menuButton.setAttribute('aria-expanded', String(open));
}
menuButton.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
menu.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu.classList.contains('open')) {
    setMenu(false);
    menuButton.focus();
  }
});

const folderToggles = [...document.querySelectorAll('.folder-toggle')];
function setFolder(button, open) {
  button.setAttribute('aria-expanded', String(open));
  document.getElementById(button.getAttribute('aria-controls')).hidden = !open;
}
folderToggles.forEach((button) => {
  button.addEventListener('click', () => {
    const open = button.getAttribute('aria-expanded') === 'false';
    folderToggles.forEach((toggle) => setFolder(toggle, toggle === button && open));
  });
  const folder = button.closest('.folder');
  folder.addEventListener('pointermove', (event) => {
    if (motion.matches || event.pointerType === 'touch') return;
    const bounds = folder.getBoundingClientRect();
    folder.style.setProperty('--mx', (event.clientX - bounds.left) + 'px');
    folder.style.setProperty('--my', (event.clientY - bounds.top) + 'px');
  });
});

const form = document.querySelector('#quote-form');
const dialog = document.querySelector('#quote-dialog');
const quoteOutput = document.querySelector('#quote-output');
const quoteStatus = document.querySelector('#quote-status');
const detailFields = [
  ['servicio', 'Servicio'], ['obra', 'Tipo de obra'], ['ubicacion', 'Ubicación'],
  ['volumen', 'Volumen aproximado (m³)'], ['fecha', 'Fecha prevista'],
  ['hora', 'Hora de inicio'], ['resistencia', 'Resistencia (f’c)'], ['asentamiento', 'Asentamiento'],
  ['agregado', 'Tamaño máximo del agregado'], ['altura', 'Altura (m)'],
  ['distancia', 'Distancia (m)'], ['acceso', 'Condiciones de acceso']
];

document.querySelectorAll('[data-service]').forEach((link) => {
  link.addEventListener('click', () => {
    form.elements.servicio.value = link.dataset.service;
    updateQuoteProgress();
  });
});
document.querySelectorAll('[data-type]').forEach((link) => {
  link.addEventListener('click', () => {
    form.elements.obra.value = link.dataset.type;
    updateQuoteProgress();
  });
});
form.addEventListener('invalid', (event) => {
  const technical = event.target.closest('details');
  if (technical) technical.open = true;
}, true);
form.addEventListener('submit', (event) => {
  event.preventDefault();
  const values = new FormData(form);
  const location = form.elements.ubicacion;
  if (!String(values.get('ubicacion')).trim()) {
    location.setCustomValidity('Ingresa la ubicación de la obra.');
    location.reportValidity();
    return;
  }
  const lines = detailFields.flatMap(([key, label]) => {
    const value = String(values.get(key) ?? '').trim();
    return value ? [label + ': ' + value] : [];
  });
  quoteOutput.value = ['SOLICITUD DE COTIZACIÓN | COMPAÑÍA BERA', '', ...lines].join('\n');
  quoteStatus.textContent = '';
  dialog.showModal();
});
form.elements.ubicacion.addEventListener('input', (event) => event.target.setCustomValidity(''));
document.querySelector('#copy-quote').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(quoteOutput.value);
    quoteStatus.textContent = 'Resumen copiado.';
  } catch {
    quoteOutput.focus();
    quoteOutput.select();
    quoteStatus.textContent = 'Resumen seleccionado. Usa la opción Copiar de tu dispositivo.';
  }
});
document.querySelector('#save-quote').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([quoteOutput.value], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'solicitud-compania-bera.txt';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  quoteStatus.textContent = 'Resumen listo para guardar.';
});


const basics = ['servicio', 'obra', 'ubicacion', 'volumen'];
const quoteProgress = document.querySelector('#quote-progress');
const quoteProgressText = document.querySelector('#quote-progress-text');
function updateQuoteProgress() {
  const complete = basics.filter((key) => form.elements[key].value.trim() && form.elements[key].validity.valid).length;
  quoteProgress.value = complete;
  quoteProgressText.textContent = complete + ' de 4 datos básicos';
}
form.addEventListener('input', updateQuoteProgress);
form.addEventListener('change', updateQuoteProgress);
updateQuoteProgress();

const photoDialog = document.querySelector('#photo-dialog');
const imageTitle = photoDialog.querySelector('#photo-title');
const photoExpanded = photoDialog.querySelector('#photo-expanded');
document.querySelectorAll('[data-photo]').forEach((trigger) => {
  trigger.addEventListener('click', (event) => {
    if (typeof photoDialog.showModal !== 'function') return;
    event.preventDefault();
    photoExpanded.alt = trigger.dataset.photoTitle;
    photoExpanded.src = trigger.dataset.photo;
    imageTitle.textContent = trigger.dataset.photoTitle;
    photoDialog.showModal();
  });
});

const marketStrip = document.querySelector('.market-strip');
const marketToggle = marketStrip.querySelector('.market-toggle');
marketToggle.addEventListener('click', () => {
  const paused = marketStrip.dataset.paused !== 'true';
  marketStrip.dataset.paused = String(paused);
  marketToggle.setAttribute('aria-pressed', String(paused));
  marketToggle.textContent = paused ? 'Reanudar desplazamiento' : 'Pausar desplazamiento';
});
