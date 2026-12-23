/** Negro puro para que la imagen mande. El único color es el azul frío de un faro de xenón. */
export const color = {
  bg: '#000000',
  surface: '#111113',
  raised: '#1B1B1E',
  pressed: '#26262A',
  line: 'rgba(255,255,255,0.09)',
  text: '#F4F4F5',
  dim: '#A0A0A8',
  /** 4,6:1 sobre `surface`: el gris más oscuro que se permite para texto. */
  faint: '#808088',
  beam: '#B4D2FF',
  beamSoft: 'rgba(180,210,255,0.16)',
  danger: '#FF6961',
  onLight: '#0A0A0B',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, gutter: 20, xl: 28, xxl: 44 } as const;
export const radius = { s: 8, m: 14, l: 20, full: 999 } as const;

export const font = {
  regular: 'Geist-Regular',
  medium: 'Geist-Medium',
  semibold: 'Geist-SemiBold',
} as const;

/** Ancho máximo del contenido cuando la app se abre en una ventana de ordenador. */
export const MAX_WIDTH = 460;
