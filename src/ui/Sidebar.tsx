import { StyleSheet, View } from 'react-native';

import { TAB_BAR_ID } from './hero';
import { Icon, type IconName } from './Icon';
import { InstallButton } from './InstallButton';
import { Mark } from './Mark';
import { router } from './nav';
import { Tap } from './Tap';
import { Text } from './Text';
import { color, radius, space } from './theme';
import { SIDEBAR } from './wide';

const PLACES = [
  { id: 'index', href: '/', label: 'Inicio', icon: 'home', tab: true },
  { id: 'templates', href: '/templates', label: 'Plantillas', icon: 'templates', tab: true },
  { id: 'projects', href: '/projects', label: 'Proyectos', icon: 'film', tab: false },
  { id: 'photos', href: '/photos', label: 'Fotos', icon: 'photos', tab: false },
  { id: 'settings', href: '/settings', label: 'Ajustes', icon: 'settings', tab: true },
] as const satisfies { id: string; href: string; label: string; icon: IconName; tab: boolean }[];
export type Place = (typeof PLACES)[number]['id'];

/** Navegación de la versión de ordenador. Junta las pestañas del móvil y las dos bibliotecas. */
export function Sidebar({ at }: { at: Place | undefined }) {
  const here = PLACES.find((p) => p.id === at);
  const go = (to: (typeof PLACES)[number]) => {
    if (to.id === at) return;
    // Las bibliotecas van encima de las pestañas: entre ellas se cambian y para salir se quitan.
    if (here?.tab === false) return to.tab ? router.dismissTo(to.href) : router.replace(to.href);
    return to.tab ? router.navigate(to.href) : router.push(to.href);
  };
  return (
    <View nativeID={TAB_BAR_ID} style={styles.root} role="navigation">
      <View style={styles.brand} accessibilityLabel="AutoCut AI">
        <Mark size={22} />
        <Text variant="heading">AutoCut</Text>
      </View>
      <View style={{ gap: 2 }}>
        {PLACES.map((p) => {
          const active = p.id === at;
          return (
            <Tap key={p.id} accessibilityRole="link" aria-current={active ? 'page' : undefined} onPress={() => go(p)} style={[styles.item, active && styles.active]}>
              <Icon name={p.icon} size={19} tint={active ? color.text : color.dim} />
              <Text variant="label" tone={active ? 'text' : 'dim'}>
                {p.label}
              </Text>
            </Tap>
          );
        })}
      </View>
      <View style={{ flex: 1 }} />
      <InstallButton />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: SIDEBAR, paddingHorizontal: space.m, paddingTop: 22, paddingBottom: space.l, backgroundColor: '#0A0A0B', borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: color.line },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: space.m, paddingBottom: 26 },
  item: { height: 40, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.m, borderRadius: radius.m - 4 },
  active: { backgroundColor: color.raised },
});
