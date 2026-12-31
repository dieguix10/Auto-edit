import { router as plain, usePathname } from 'expo-router';
import { useLayoutEffect } from 'react';

import { LANDING, TAB_BAR_ID } from './hero';

// La pila de pantallas no se anima en la web. Aquí el navegador hace una foto de la pantalla que se va y mueve las dos,
// sin que la app tenga que dibujar nada mientras tanto. Donde no se pueda, se cambia de golpe, como siempre.

type Way = 'forward' | 'back' | 'fade';

export const glides = typeof document !== 'undefined' && 'startViewTransition' in document;
/** La misma medida que `isWide`. */
const desk = matchMedia('(min-width: 900px) and (min-height: 500px)');
const calm = glides ? matchMedia('(prefers-reduced-motion: reduce)') : null;

const EASE = 'cubic-bezier(.32, .72, 0, 1)';
const HERO = 'hero';
const HERO_MS = 420;
/** Lo que se espera a que se ponga la pantalla nueva: mientras tanto no se mueve nada. */
const PATIENCE = 350;

const css = `
::view-transition { background: #000 }
/* Primero se va una y luego llega la otra: fundidas a la vez se leerían dos textos encima. */
::view-transition-old(root) { animation: .12s ease-in both nav-out; mix-blend-mode: normal }
::view-transition-new(root) { animation: .28s .06s ease-out both nav-in; mix-blend-mode: normal }
html[data-way=forward]::view-transition-old(root), html[data-way=forward]::view-transition-new(root),
html[data-way=back]::view-transition-old(root), html[data-way=back]::view-transition-new(root) { animation-duration: .38s; animation-delay: 0s; animation-timing-function: ${EASE} }
html[data-way=forward]::view-transition-old(root) { animation-name: nav-leave }
html[data-way=forward]::view-transition-new(root) { animation-name: nav-enter }
html[data-way=back]::view-transition-old(root) { z-index: 1; animation-name: nav-enter; animation-direction: reverse; animation-timing-function: cubic-bezier(1, 0, .68, .28) }
html[data-way=back]::view-transition-new(root) { animation-name: nav-leave; animation-direction: reverse; animation-timing-function: cubic-bezier(1, 0, .68, .28) }
::view-transition-group(${HERO}) { animation-duration: ${HERO_MS}ms; animation-timing-function: ${EASE}; overflow: clip; z-index: 2 }
::view-transition-old(${HERO}), ::view-transition-new(${HERO}) { width: 100%; height: 100%; object-fit: cover; mix-blend-mode: normal; animation: none }
/* La que se tocó tapa a la que llega hasta que esta ha cargado. */
::view-transition-old(${HERO}) { z-index: 1; animation: .2s .22s ease-out both nav-out }
/* En una ventana de ordenador una pantalla entera deslizándose marea: se funde. */
@media (min-width: 900px) and (min-height: 500px) {
  html[data-way=forward]::view-transition-old(root), html[data-way=back]::view-transition-old(root) { z-index: auto; animation: .1s ease-in both nav-out }
  html[data-way=forward]::view-transition-new(root), html[data-way=back]::view-transition-new(root) { animation: .24s .05s ease-out both nav-in }
}
@keyframes nav-out { to { opacity: 0 } }
@keyframes nav-in { from { opacity: 0 } }
@keyframes nav-enter { from { transform: translateX(100%) } }
@keyframes nav-leave { to { transform: translateX(-26%); opacity: .35 } }
`;
if (glides) document.head.append(Object.assign(document.createElement('style'), { textContent: css }));

let arrived: (() => void) | null = null;
/** Se llama a sí misma cada vez que cambia la dirección, ya con la pantalla nueva puesta. */
export function Arrival() {
  const path = usePathname();
  useLayoutEffect(() => arrived?.(), [path]);
  return null;
}

let lifted: HTMLElement | null = null;
export const lift = (photo: unknown): void => {
  lifted = photo instanceof HTMLElement ? photo : null;
};

const inSight = (el: HTMLElement | null | undefined): el is HTMLElement => {
  const box = el?.getClientRects()[0];
  return !!box && box.bottom > 0 && box.top < innerHeight;
};
// Las pantallas de debajo siguen puestas, aunque ocultas: solo cuenta la que se ve.
const visible = (id: string) => [...document.querySelectorAll<HTMLElement>(`#${id}`)].find(inSight);
const landing = () => visible(LANDING);

/** De qué foto salió cada pantalla, para devolverla a su sitio al volver. */
const origins = new Map<string, HTMLElement>();
const here = () => location.pathname + location.search;

let current: ViewTransition | null = null;
/** Ya se ha tocado, pero la pantalla todavía no ha cambiado: un segundo toque la abriría dos veces. */
let leaving = false;

function move(way: Way, go: () => void) {
  const from = lifted;
  lifted = null;
  if (!glides || calm?.matches || document.hidden) return go();
  if (leaving) return;
  leaving = true;

  const page = document.documentElement;
  const origin = way === 'back' ? origins.get(here()) : null;
  const start = way === 'back' ? (origin?.isConnected ? landing() : null) : from;
  const travels = inSight(start);
  let end: HTMLElement | undefined;
  let round: [string, string] | null = null;
  if (travels) start.style.viewTransitionName = HERO;
  // Entre pestañas la barra no se mueve; en lo demás, se va con su pantalla. La lateral de un ordenador se queda siempre.
  const stays = way === 'fade' || desk.matches;
  const bars = [stays ? visible(TAB_BAR_ID) : null];
  if (bars[0]) bars[0].style.viewTransitionName = 'tabs';
  page.dataset.way = travels ? 'zoom' : way;

  const change = document.startViewTransition(async () => {
    leaving = false;
    const settled = new Promise<void>((done) => {
      const late = setTimeout(done, PATIENCE);
      arrived = () => {
        clearTimeout(late);
        setTimeout(done);
      };
    });
    go();
    await settled;
    arrived = null;
    if (bars[0]) {
      // Cada pantalla trae la suya: el nombre pasa a la que se ve ahora.
      bars[0].style.viewTransitionName = '';
      bars[1] = visible(TAB_BAR_ID);
      if (bars[1]) bars[1].style.viewTransitionName = 'tabs';
    }
    if (!travels) return;
    start.style.viewTransitionName = '';
    const target = way === 'back' ? origin : landing();
    if (!inSight(target)) return;
    end = target;
    end.style.viewTransitionName = HERO;
    round = [getComputedStyle(start).borderRadius, getComputedStyle(end).borderRadius];
  });
  current = change;
  change.ready.then(
    () => round && page.animate({ borderRadius: round }, { duration: HERO_MS, easing: EASE, fill: 'both', pseudoElement: `::view-transition-group(${HERO})` }),
    // Se ha tocado otra cosa antes de empezar o la app ha pasado a segundo plano: la pantalla cambia igual, sin moverse.
    () => {},
  );
  void change.finished
    .catch(() => {})
    .then(() => {
      leaving = false;
      if (travels) start.style.viewTransitionName = '';
      if (end) end.style.viewTransitionName = '';
      for (const bar of bars) if (bar) bar.style.viewTransitionName = '';
      if (way !== 'back' && from) origins.set(here(), from);
      if (current !== change) return;
      current = null;
      delete page.dataset.way;
    });
}

/** El de siempre, con la pantalla nueva entrando por su lado. Lo hereda, y no lo copia, porque expo-router lo completa al arrancar. */
export const router: typeof plain = Object.assign(Object.create(plain) as typeof plain, {
  push: (...to) => move('forward', () => plain.push(...to)),
  replace: (...to) => move('fade', () => plain.replace(...to)),
  navigate: (...to) => move('fade', () => plain.navigate(...to)),
  back: () => move('back', () => plain.back()),
  dismissTo: (...to) => move('back', () => plain.dismissTo(...to)),
} satisfies Partial<typeof plain>);

/** Cuando la pantalla ya ha llegado. Lo que ocupa el móvil por completo espera a esto para no frenar el movimiento. */
export const landed = async (): Promise<void> => {
  await current?.finished.catch(() => {});
};

/** Para lo que cambia de pantalla sin pasar por `router`, como las pestañas. */
export const crossfade = (go: () => void) => move('fade', go);
