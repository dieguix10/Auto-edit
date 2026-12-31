import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { useRecentProjects } from '@/data/projects';
import { openProject, ProjectCard } from '@/features/media/ProjectCard';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { color, font, radius, space } from '@/ui/theme';
import { columnsIn, useRoom, useWide } from '@/ui/wide';

const MOST = 1240;

/** Todos los proyectos, con buscador cuando ya son unos cuantos. */
export default function Projects() {
  const projects = useRecentProjects();
  const [query, setQuery] = useState('');
  const wide = useWide();
  const room = useRoom(MOST, true);
  const cell = wide ? columnsIn(room, 200, space.l).cell : (room - space.m) / 2;
  const wanted = query.trim().toLocaleLowerCase('es');
  const shown = projects.filter((p) => p.name.toLocaleLowerCase('es').includes(wanted));
  return (
    <Screen title="Tus proyectos" place="projects" most={MOST}>
      {projects.length > 6 ? (
        <TextInput value={query} onChangeText={setQuery} placeholder="Buscar por nombre" placeholderTextColor={color.faint} accessibilityLabel="Buscar proyectos" style={[styles.search, wide && { maxWidth: 360 }]} />
      ) : null}
      <View style={[styles.grid, wide && { columnGap: space.l }]}>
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
