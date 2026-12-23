import { useState } from 'react';

import { bytes, plural } from '@/core/format';
import type { Project } from '@/core/types';
import { projectBytes, useProjects, useRecentProjects } from '@/data/projects';
import { IconButton } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { Screen } from '@/ui/Screen';
import { Group, Row } from '@/ui/Section';
import { Text } from '@/ui/Text';

export default function Storage() {
  const projects = useRecentProjects();
  const remove = useProjects((s) => s.remove);
  const [target, setTarget] = useState<Project | null>(null);
  const used = projects.reduce((sum, p) => sum + projectBytes(p), 0);
  return (
    <Screen title="Almacenamiento">
      <Text variant="display">{bytes(used)}</Text>
      <Text tone="dim">
        AutoCut guarda una copia de los archivos de cada proyecto para que sigas teniéndolos aunque los borres de Fotos. Eliminar un proyecto libera ese
        espacio y no toca tus originales.
      </Text>
      {projects.length > 0 ? (
        <Group>
          {projects.map((p, i) => (
            <Row
              key={p.id}
              title={p.name}
              detail={`${plural(p.media.length, 'archivo', 'archivos')} · ${plural(p.exports.length, 'exportación', 'exportaciones')} · ${bytes(projectBytes(p))}`}
              right={<IconButton icon="trash" size={18} label={`Eliminar ${p.name}`} onPress={() => setTarget(p)} />}
              last={i === projects.length - 1}
            />
          ))}
        </Group>
      ) : (
        <Text tone="faint">Todavía no hay proyectos.</Text>
      )}
      <ConfirmSheet
        visible={target != null}
        title={`¿Eliminar «${target?.name}»?`}
        message="Se borrarán el montaje, las copias de sus archivos y los vídeos exportados que no hayas guardado fuera de AutoCut."
        action="Eliminar proyecto"
        onConfirm={() => target && void remove(target.id)}
        onClose={() => setTarget(null)}
      />
    </Screen>
  );
}
