import type { EditSettings } from '@/core/types';

/** Lo que recibe cualquier panel de ajustes, esté en el montaje automático o en el editor. */
export interface PanelProps {
  settings: EditSettings;
  /** Cambio puntual. */
  set: (patch: Partial<EditSettings>) => void;
  /** Cambio continuo, mientras se arrastra un control. */
  drag: (patch: Partial<EditSettings>) => void;
  /** Se llama una vez al empezar a arrastrar. */
  begin?: () => void;
}
