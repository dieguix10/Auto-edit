import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';

import type { Project } from '@/core/types';
import { useProjects } from '@/data/projects';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { Sheet } from '@/ui/Sheet';
import { color, font, radius, space } from '@/ui/theme';

/** Nombre, copia y borrado de un proyecto. Se monta al abrirlo. */
export function ProjectMenu({ project, onClose, onRemoved }: { project: Project; onClose: () => void; onRemoved?: () => void }) {
  const { update, duplicate, remove } = useProjects.getState();
  const [name, setName] = useState(project.name);
  const [confirming, setConfirming] = useState(false);
  const close = () => {
    if (name.trim() && name.trim() !== project.name) update(project.id, { name: name.trim() });
    onClose();
  };
  return (
    <>
      <Sheet visible={!confirming} onClose={close}>
        <TextInput value={name} onChangeText={setName} onSubmitEditing={close} placeholder={project.name} placeholderTextColor={color.faint} accessibilityLabel="Nombre del proyecto" maxLength={60} returnKeyType="done" style={styles.input} />
        <Button
          label="Duplicar"
          icon="duplicate"
          kind="secondary"
          onPress={() => {
            close();
            duplicate(project.id);
          }}
        />
        <Button
          label="Eliminar proyecto"
          icon="trash"
          kind="danger"
          onPress={() => {
            setConfirming(true);
          }}
        />
        <Button label="Listo" kind="plain" onPress={close} />
      </Sheet>
      <ConfirmSheet
        visible={confirming}
        title={`¿Eliminar «${project.name}»?`}
        message="Se borrarán el montaje, las copias de sus archivos y los vídeos exportados que no hayas guardado fuera de AutoCut."
        action="Eliminar proyecto"
        onConfirm={() => {
          onRemoved?.();
          void remove(project.id);
        }}
        onClose={onClose}
      />
    </>
  );
}

const styles = StyleSheet.create({
  input: { height: 52, borderRadius: radius.m, backgroundColor: color.raised, paddingHorizontal: space.l, color: color.text, fontFamily: font.medium, fontSize: 17, marginBottom: space.s },
});
