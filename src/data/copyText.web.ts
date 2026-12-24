export const canCopy = true;

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Dentro de otras apps el portapapeles puede estar vetado: queda el método antiguo.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const done = document.execCommand('copy');
    area.remove();
    return done;
  }
}

/** Navegador y capacidades, sin nada que identifique a la persona. */
export const environment = [
  navigator.userAgent,
  `leer ${typeof VideoDecoder !== 'undefined'}, codificar ${typeof VideoEncoder !== 'undefined'}, sonido ${typeof AudioDecoder !== 'undefined'}`,
].join('\n');
