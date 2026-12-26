/** Entrega un archivo suelto (una imagen, un texto) al dispositivo. En esta plataforma todavía no se usa. */
export async function saveFile(_file: Blob, _name: string): Promise<'shared' | 'download' | 'cancelled'> {
  throw new Error('Guardar este archivo no está disponible aquí.');
}

export async function saveFiles(_items: { blob: Blob; name: string }[]): Promise<'shared' | 'download' | 'cancelled'> {
  throw new Error('Guardar estos archivos no está disponible aquí.');
}
