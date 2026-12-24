import { useState } from 'react';
import { StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { useRecentProjects } from '@/data/projects';
import { openProject, ProjectCard } from '@/features/media/ProjectCard';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { color, font, MAX_WIDTH, radius, space } from '@/ui/theme';

/** Todos los proyectos, con buscador cuando ya son unos cuantos. */
export default function Projects() {
  const projects = useRecentProjects();
  const [query, setQuery] = useState('');
  const { width } = useWindowDimensions();
  const cell = (Math.min(width, MAX_WIDTH) - space.gutter * 2 - space.m) / 2;
  const wanted = query.trim().toLocaleLowerCase('es');
  const shown = projects.filter((p) => p.name.toLocaleLowerCase('es').includes(wanted));
  return (
    <Screen title="Tus proyectos">
      {projects.length > 6 ? (
        <TextInput value={query} onChangeText={setQuery} placeholder="Buscar por nombre" placeholderTextColor={color.faint} accessibilityLabel="Buscar proyectos" style={styles.search} />
      ) : null}
      <View style={styles.grid}>
        {shown.map((p) => (
          <ProjectCard key={p.id} project={p} width={cell} onPress={() => openProject(p)} />
        ))}
      </View>
      {shown.length === 0 ? <Text tone="dim">{projects.length === 0 ? 'Todavía no hay proyectos.' : 'Ningún proyecto se llama así.'}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { height: 46, borderRadius: radius.m, backgroundColor: color.surface, paddingHorizontal: space.l, color: color.text, fontFamily: font.regular, fontSize: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.m, rowGap: space.xl },
});
