import { color } from './theme';

// Lo que se espera de un ordenador y un dedo no necesita. Con una pantalla táctil no cambia nada.
const css = `
@media (hover: hover) and (pointer: fine) {
  body { -webkit-user-select: none; user-select: none }
  img { -webkit-user-drag: none }
  * { scrollbar-width: thin; scrollbar-color: #3A3A40 transparent }
  [data-tap] { transition: filter .15s, background-color .15s }
  [data-tap]:hover { filter: brightness(1.2) }
  [data-tap=main]:hover { filter: brightness(.86) }
  [data-tap=round]:hover { background-color: ${color.pressed} }
  [data-tap][aria-disabled=true]:hover { filter: none; background-color: transparent }
  [data-tap]:focus-visible { outline: none }
  [data-tabbing] [data-tap]:focus-visible { outline: 2px solid ${color.beam}; outline-offset: 2px }
}`;
document.head.append(Object.assign(document.createElement('style'), { textContent: css }));

// El navegador marca el último botón tocado en cuanto se usa un atajo: solo interesa a quien va con el tabulador.
const page = document.documentElement;
window.addEventListener('keydown', (e) => e.key === 'Tab' && (page.dataset.tabbing = ''), true);
window.addEventListener('pointerdown', () => delete page.dataset.tabbing, true);

/** Lo que hay que moverlo para que sea arrastrar y no pulsar. */
const SLOP = 6;
/** A partir de aquí es mantener pulsado, que en la línea de tiempo levanta el clip. */
const HOLD = 300;

/** La fila que se desplaza de lado y contiene a lo que se ha pulsado. */
function rowOf(from: Element | null): HTMLElement | null {
  for (let el = from; el instanceof HTMLElement || el instanceof SVGElement; el = el.parentElement) {
    if (!(el instanceof HTMLElement) || el.scrollWidth <= el.clientWidth + 1) continue;
    if (/auto|scroll/.test(getComputedStyle(el).overflowX)) return el;
  }
  return null;
}

let pull: { row: HTMLElement; x: number; left: number; since: number; moving: boolean } | null = null;

window.addEventListener(
  'pointerdown',
  (e) => {
    pull = null;
    const target = e.target as Element;
    if (e.pointerType !== 'mouse' || e.button !== 0 || target.closest('[data-grip], input, textarea')) return;
    const row = rowOf(target);
    if (row) pull = { row, x: e.clientX, left: row.scrollLeft, since: e.timeStamp, moving: false };
  },
  true,
);

window.addEventListener('pointermove', (e) => {
  if (!pull) return;
  const by = e.clientX - pull.x;
  if (!pull.moving) {
    if (Math.abs(by) < SLOP) return;
    if (pull.row.dataset.hold && e.timeStamp - pull.since > HOLD) {
      pull = null;
      return;
    }
    pull.moving = true;
    // Con el encaje puesto, cada paso del arrastre saltaría a la página más cercana.
    pull.row.style.scrollSnapType = 'none';
    page.style.cursor = 'grabbing';
  }
  pull.row.scrollLeft = pull.left - by;
});

function drop() {
  if (!pull) return;
  const { row, moving } = pull;
  pull = null;
  if (!moving) return;
  page.style.cursor = '';
  // Lo que se ha arrastrado no se pulsa al soltar.
  const swallow = (e: Event) => e.stopPropagation();
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, true));
  // Se mira dónde encajaría y se llega deslizando.
  const from = row.scrollLeft;
  row.style.scrollSnapType = '';
  const to = row.scrollLeft;
  if (Math.abs(to - from) < 2) return;
  row.style.scrollSnapType = 'none';
  row.scrollLeft = from;
  row.scrollTo({ left: to, behavior: 'smooth' });
  setTimeout(() => {
    row.style.scrollSnapType = '';
  }, 500);
}
window.addEventListener('pointerup', drop);
window.addEventListener('pointercancel', drop);

// Los botones que solo son un dibujo dicen qué hacen al parar el ratón encima.
window.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return;
  const button = (e.target as Element).closest<HTMLElement>('[data-tap=round]');
  const label = button?.getAttribute('aria-label');
  if (button && label) button.title = button.dataset.keys ? `${label} (${button.dataset.keys})` : label;
});
