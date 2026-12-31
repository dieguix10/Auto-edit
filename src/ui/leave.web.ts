const MS = 260;

/** Copia lo que se va, que React retira de golpe, y lo baja hasta que sale de la pantalla. Un diálogo, en vez de bajar, se apaga. */
export function leave(shade: unknown, panel: unknown, dialog = false): void {
  if (!(shade instanceof HTMLElement) || !(panel instanceof HTMLElement) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const host = document.createElement('div');
  host.inert = true;
  host.style.cssText = 'position:fixed;inset:0;z-index:9999;pointer-events:none;overflow:hidden';
  const [back, sheet] = [shade, panel].map((el) => {
    const box = el.getBoundingClientRect();
    const copy = el.cloneNode(true) as HTMLElement;
    // La copia no vuelve a entrar: se queda como estaba.
    for (const part of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) part.style.animation = 'none';
    copy.removeAttribute('id');
    Object.assign(copy.style, { position: 'fixed', inset: 'auto', left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, margin: '0', transform: 'none', opacity: getComputedStyle(el).opacity });
    host.append(copy);
    return { copy, top: box.top };
  });
  document.body.append(host);
  back.copy.animate({ opacity: 0 }, { duration: MS, easing: 'ease-out', fill: 'forwards' });
  sheet.copy
    .animate(dialog ? { opacity: 0, transform: 'scale(.98)' } : { transform: `translateY(${innerHeight - sheet.top}px)` }, { duration: dialog ? 140 : MS, easing: 'cubic-bezier(.4, 0, .8, .6)', fill: 'forwards' })
    .finished.catch(() => {})
    .then(() => host.remove());
}
