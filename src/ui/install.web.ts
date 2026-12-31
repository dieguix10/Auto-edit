import { create } from 'zustand';

/** Chrome y Edge avisan cuando la página se puede instalar como programa, y dejan abrir su aviso más tarde. */
interface Offer extends Event {
  prompt: () => Promise<unknown>;
}

const useOffer = create<{ offer: Offer | null }>(() => ({ offer: null }));

if (matchMedia('(pointer: fine)').matches) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    useOffer.setState({ offer: e as Offer });
  });
  window.addEventListener('appinstalled', () => useOffer.setState({ offer: null }));
}

/** Abre el aviso de instalación del navegador. `null` si ya está instalada o este navegador no sabe. */
export function useInstall(): (() => void) | null {
  const offer = useOffer((s) => s.offer);
  if (!offer) return null;
  return () => {
    // Cada aviso sirve una vez; si se cancela, el navegador ya mandará otro.
    useOffer.setState({ offer: null });
    void offer.prompt();
  };
}
