import { create } from 'zustand';

/** Si algún archivo no se ha podido copiar al almacén: seguirá funcionando hasta que se cierre la app. */
export const useCopies = create<{ failed: boolean }>(() => ({ failed: false }));
