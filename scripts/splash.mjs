// Presentación mientras se descarga y arranca la web. Va dentro de la página para que se vea desde el primer instante.
// La marca es un fotograma partido por un corte: aquí se corta una y otra vez, y al terminar la pantalla se abre por esa misma
// diagonal. De abrirla se encarga la app, en src/ui/splash.web.ts.
const WORD = 'M0.9 75 29.1 5H39.6L67.8 75H57.3L49.8 56.3H18.9L11.4 75ZM22.3 47.5H46.4L34.4 17.4ZM92.1 76.2Q86.3 76.2 82 73.8Q77.7 71.4 75.3 66.3Q72.9 61.2 72.9 53.1V25H82.4V50.6Q82.4 57.3 84 60.9Q85.5 64.5 88.3 65.9Q91.1 67.3 94.6 67.4Q100.7 67.4 104.1 63.1Q107.5 58.8 107.5 51V25H116.9V75H108.1L107.7 67.7Q105.2 71.8 101.2 74Q97.3 76.2 92.1 76.2ZM148.3 76.2Q140.8 76.2 136.7 72.3Q132.6 68.5 132.6 61.3V33.2H124.1V25H132.6V9.4H142.1V25H156.3V33.2H142.1V59.9Q142.1 63.6 144 65.5Q145.8 67.5 149.3 67.5Q150.3 67.5 151.5 67.1Q152.7 66.7 154.4 65.5L158 72.9Q155.4 74.6 153.1 75.4Q150.7 76.2 148.3 76.2ZM188.8 76.2Q181.3 76.2 175.6 72.8Q169.9 69.5 166.7 63.6Q163.4 57.7 163.4 50Q163.4 42.3 166.6 36.4Q169.8 30.5 175.5 27.1Q181.2 23.8 188.6 23.8Q196 23.8 201.7 27.1Q207.4 30.5 210.6 36.4Q213.8 42.3 213.8 50Q213.8 57.7 210.6 63.6Q207.4 69.5 201.8 72.8Q196.1 76.2 188.8 76.2ZM188.8 67.5Q193.3 67.5 196.8 65.2Q200.3 63 202.2 59.1Q204.2 55.2 204.2 50Q204.2 44.8 202.2 40.9Q200.3 37 196.7 34.8Q193.1 32.5 188.6 32.5Q184 32.5 180.5 34.8Q177 37 175 40.9Q173 44.8 173 50Q173 55.2 175 59.1Q177 63 180.6 65.2Q184.2 67.5 188.8 67.5ZM255.1 76.2Q245.1 76.2 237.3 71.6Q229.5 66.9 225.1 58.8Q220.7 50.6 220.7 40Q220.7 29.4 225.1 21.2Q229.5 13.1 237.2 8.4Q244.9 3.8 254.9 3.8Q261.4 3.8 267.3 6.1Q273.2 8.5 277.9 12.6Q282.5 16.8 285 22.3L276.2 26.3Q274.3 22.2 271 19.2Q267.7 16.2 263.6 14.5Q259.4 12.8 254.9 12.8Q247.9 12.8 242.4 16.3Q236.9 19.8 233.8 25.9Q230.7 32 230.7 40Q230.7 48 233.9 54.2Q237 60.4 242.6 63.8Q248.1 67.3 255.2 67.3Q259.8 67.3 263.9 65.5Q268 63.6 271.3 60.3Q274.5 57.1 276.5 52.9L285.3 56.8Q282.8 62.5 278.2 66.9Q273.6 71.3 267.7 73.8Q261.7 76.2 255.1 76.2ZM312 76.2Q306.2 76.2 301.9 73.8Q297.6 71.4 295.2 66.3Q292.8 61.2 292.8 53.1V25H302.3V50.6Q302.3 57.3 303.9 60.9Q305.4 64.5 308.2 65.9Q311 67.3 314.5 67.4Q320.6 67.4 324 63.1Q327.4 58.8 327.4 51V25H336.8V75H328L327.6 67.7Q325.1 71.8 321.2 74Q317.2 76.2 312 76.2ZM368.2 76.2Q360.7 76.2 356.6 72.3Q352.5 68.5 352.5 61.3V33.2H344V25H352.5V9.4H362V25H376.2V33.2H362V59.9Q362 63.6 363.9 65.5Q365.7 67.5 369.2 67.5Q370.2 67.5 371.4 67.1Q372.6 66.7 374.3 65.5L377.9 72.9Q375.3 74.6 373 75.4Q370.6 76.2 368.2 76.2Z';

export const splashStyle = `
#boot { position: fixed; inset: 0; z-index: 10; overflow: hidden; background: #000; color: #a0a0a8; font: 15px/1.5 system-ui, sans-serif; -webkit-user-select: none; user-select: none }
#boot div { position: absolute; inset: 0; will-change: transform }
#boot div::before { content: ''; position: absolute; inset: 0; background: #000 }
/* El corte pasa por el centro con la inclinación de la marca: un tercio de lo que baja. */
#boot .a::before { clip-path: polygon(0 0, calc(50% + 16.67vh) 0, calc(50% - 16.67vh) 100%, 0 100%) }
#boot .b::before { clip-path: polygon(calc(50% + 16.67vh) 0, 100% 0, 100% 100%, calc(50% - 16.67vh) 100%) }
#boot div svg { position: absolute; left: 50%; top: 50%; width: 92px; height: 92px; margin: -46px; animation: boot-in .4s ease-out both }
#boot .b svg { animation: boot-in .4s ease-out both, boot-cut 1.9s infinite }
#boot i { position: absolute; left: 50%; top: 50%; width: 1.5px; height: 130vh; margin: -65vh -.75px; background: #b4d2ff; transform: rotate(18.43deg) scaleY(0) }
#boot > svg { position: absolute; left: 50%; top: 50%; width: 118px; margin: 62px 0 0 -59px; animation: boot-in .5s .25s ease-out both }
#boot p { position: absolute; left: 32px; right: 32px; bottom: max(48px, calc(env(safe-area-inset-bottom) + 24px)); margin: 0; text-align: center; animation: boot-in .6s 5s ease-out both }
#boot.lost * { animation: none !important }
#boot.out { background: none; pointer-events: none }
#boot.out > svg, #boot.out p { animation: none; opacity: 0; transition: opacity .2s }
#boot.out i { animation: boot-line .62s cubic-bezier(.6, 0, .2, 1) both }
#boot.out .a { animation: boot-left .72s .26s cubic-bezier(.7, 0, .2, 1) both }
#boot.out .b { animation: boot-right .72s .26s cubic-bezier(.7, 0, .2, 1) both }
@keyframes boot-in { from { opacity: 0 } }
@keyframes boot-cut { 0%, 22% { transform: translate(-12.5%, 12.5%); animation-timing-function: cubic-bezier(.2, .9, .2, 1) } 52%, 78% { transform: none; animation-timing-function: cubic-bezier(.6, 0, .3, 1) } 100% { transform: translate(-12.5%, 12.5%) } }
@keyframes boot-line { 55% { opacity: 1; transform: rotate(18.43deg) scaleY(1) } 100% { opacity: 0; transform: rotate(18.43deg) scaleY(1) } }
@keyframes boot-left { to { transform: translateX(-101%) } }
@keyframes boot-right { to { transform: translateX(101%) } }
@media (prefers-reduced-motion: reduce) {
  #boot *, #boot.out * { animation: none !important }
  #boot.out { background: #000; opacity: 0; transition: opacity .3s }
}
`;

export const splash = `<div id="boot" role="status" aria-label="Cargando AutoCut">
<div class="a"><svg viewBox="0 0 64 64" aria-hidden="true"><path fill="#f4f4f5" d="M8 18H34L22 54H8Z"/></svg></div>
<div class="b"><svg viewBox="0 0 64 64" aria-hidden="true"><path fill="#b4d2ff" d="M42 10H56V46H30Z"/></svg></div>
<i></i>
<svg viewBox="0 0 379.5 80" aria-hidden="true"><path fill="#f4f4f5" d="${WORD}"/></svg>
<p>La primera vez tarda un poco más</p>
</div>
<script>
{
  const boot = document.getElementById('boot'), root = document.getElementById('root');
  // Si el código no llega, se dice y se puede reintentar.
  window.__LOST__ = () => {
    boot.classList.add('lost');
    boot.querySelector('p').textContent = 'No se ha podido cargar. Comprueba tu conexión y toca la pantalla para reintentar.';
    boot.onclick = () => location.reload();
  };
  // La app retira la presentación. Por si no lo hiciera, nunca se queda delante de una pantalla ya lista.
  new MutationObserver((_, seen) => {
    if (!root.childElementCount) return;
    seen.disconnect();
    setTimeout(() => boot.classList.contains('out') || boot.remove(), 6000);
  }).observe(root, { childList: true });
}
</script>`;
