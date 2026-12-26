export { router } from 'expo-router';

/** Si el cambio de pantalla ya viene animado. En el iPhone lo hace el propio sistema. */
export const glides = true;

/** Marca la foto que viaja hasta la pantalla siguiente. Solo la web lo necesita. */
export const lift = (_photo: unknown): void => {};

/** Avisa de que la pantalla nueva ya está puesta. */
export const Arrival = () => null;

/** Cuando la pantalla ya ha llegado. */
export const landed = (): Promise<void> => Promise.resolve();

/** Para lo que cambia de pantalla sin pasar por `router`, como las pestañas. */
export const crossfade = (go: () => void): void => go();
