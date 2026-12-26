/** Con la web ya guardada en el móvil todo arranca de golpe: menos que esto sería un parpadeo. */
const SHORTEST = 1100;
/** Lo que se espera a las primeras imágenes, para no abrir la presentación sobre un hueco. */
const PICTURES = 1500;
/** Una pantalla sin imágenes no tiene nada que esperar. */
const NO_PICTURES = 400;
const OPENING = 1000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function painted() {
  const start = performance.now();
  for (let past = 0; past < PICTURES; past = performance.now() - start) {
    await wait(50);
    const pictures = [...document.images].filter((i) => {
      const { left, top } = i.getBoundingClientRect();
      return left < innerWidth && top < innerHeight;
    });
    if (pictures.length > 0 ? pictures.every((i) => i.complete) : past > NO_PICTURES) return;
  }
}

let gone = () => {};
/** Se cumple cuando ya no hay presentación delante: el momento de empezar lo que ocupa mucho al móvil. */
export const splashGone = new Promise<void>((resolve) => {
  gone = resolve;
});

/** Abre la presentación de scripts/splash.mjs por su corte y descubre la primera pantalla. */
export async function hideSplash() {
  const boot = document.getElementById('boot');
  if (!boot) return gone();
  await Promise.all([wait(SHORTEST - performance.now()), painted()]);
  // La mitad que se mueve termina su corte desde donde esté.
  const half = boot.querySelector<SVGElement>('.b svg');
  if (half && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const from = getComputedStyle(half).transform;
    half.style.animation = 'none';
    half.animate([{ transform: from }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.9,.2,1)' });
  }
  boot.classList.add('out');
  await wait(OPENING);
  boot.remove();
  gone();
}
