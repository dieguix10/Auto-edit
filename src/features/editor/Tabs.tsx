import { memo } from 'react';

import { ToolRail, ToolTabs, type ToolTab } from '@/ui/ToolTabs';

export type EditorTab = 'cut' | 'clip' | 'effects' | 'layers' | 'title' | 'captions' | 'voice' | 'music' | 'sound' | 'color' | 'transitions';

const TABS: (ToolTab<EditorTab> & { studio?: boolean })[] = [
  { id: 'cut', label: 'Cortar', icon: 'split' },
  { id: 'clip', label: 'Clip', icon: 'clip', studio: true },
  { id: 'effects', label: 'Efectos', icon: 'effects', studio: true },
  { id: 'layers', label: 'Capas', icon: 'layers', studio: true },
  { id: 'title', label: 'Título', icon: 'captions', studio: true },
  { id: 'captions', label: 'Subtítulos', icon: 'subtitles', studio: true },
  { id: 'music', label: 'Música', icon: 'music', studio: true },
  { id: 'voice', label: 'Voz', icon: 'mic', studio: true },
  { id: 'sound', label: 'Sonido', icon: 'sound', studio: true },
  { id: 'color', label: 'Color', icon: 'color', studio: true },
  { id: 'transitions', label: 'Transición', icon: 'cuts' },
];

export const EditorTabs = memo(function EditorTabs({ value, onChange, studio }: { value: EditorTab; onChange: (tab: EditorTab) => void; studio: boolean }) {
  return <ToolTabs tabs={TABS.filter((t) => studio || !t.studio)} value={value} onChange={onChange} />;
});

/** En un ordenador, cortar está siempre a mano sobre la línea de tiempo y no necesita pestaña. */
export const EditorRail = memo(function EditorRail({ value, onChange, studio }: { value: EditorTab; onChange: (tab: EditorTab) => void; studio: boolean }) {
  return <ToolRail tabs={TABS.filter((t) => t.id !== 'cut' && (studio || !t.studio))} value={value} onChange={onChange} />;
});
