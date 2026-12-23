/** Abre un archivo suelto del dispositivo. null si se cancela. Un filtro que iPhone no conozca deja todo en gris: mejor sin él. */
export function openFile(accept = ''): Promise<{ name: string; file: Blob } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';
    const finish = () => {
      input.remove();
      const file = input.files?.[0];
      resolve(file ? { name: file.name, file } : null);
    };
    input.addEventListener('change', finish, { once: true });
    input.addEventListener('cancel', finish, { once: true });
    document.body.appendChild(input);
    input.click();
  });
}
