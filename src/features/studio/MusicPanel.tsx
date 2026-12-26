import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { clock } from '@/core/format';
import { chooseTrack, placeDrop, TRACKS } from '@/core/music';
import { STYLES } from '@/core/styles';
import type { MusicChoice } from '@/core/types';
import { audition, stopAudition } from '@/data/audition';
import { deleteFile, importFile, resolveUri } from '@/data/mediaStore';
import { openFile } from '@/data/openFile';
import { engine } from '@/engine/engine';
import { errorMessage } from '@/engine/types';
import { Button, IconButton } from '@/ui/Button';
import { tick } from '@/ui/haptics';
import { Loader } from '@/ui/Loader';
import { Notice } from '@/ui/Notice';
import { Segmented } from '@/ui/Segmented';
import { Slider } from '@/ui/Slider';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { Toggle } from '@/ui/Toggle';
import { color, radius, space } from '@/ui/theme';

import type { PanelProps } from './types';

const OWN = 'own';

/** `rules` añade lo que solo tiene efecto al volver a montar: cortar a ritmo. */
export function MusicPanel({ settings, set, drag, begin, rules, onListen }: PanelProps & { rules?: boolean; onListen?: () => void }) {
  const { music } = settings;
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => stopAudition, []);

  const choose = (next: MusicChoice | null) => {
    tick();
    set({ music: next });
  };
  const listen = (id: string, choice: MusicChoice) => {
    if (playing === id) return stopAudition();
    onListen?.();
    void audition(id, { track: choice.track ?? undefined, ref: choice.ref ?? undefined, start: choice.start }, setPlaying);
  };
  const importSong = async () => {
    setError(null);
    const picked = await openFile('audio/*,.mp3,.m4a,.wav,.aac');
    if (!picked) return;
    setLoading(true);
    let ref: string | null = null;
    try {
      ref = (await importFile({ uri: '', name: picked.name, file: picked.file })).ref;
      const uri = await resolveUri(ref);
      if (!uri) throw new Error('No se ha podido copiar la canción.');
      const info = await engine.readMusic(uri);
      const song = { track: null, ref, name: picked.name.replace(/\.[^.]+$/, ''), duration: info.duration, bpm: info.bpm, offset: info.offset, start: 0, volume: music?.volume ?? 0.8, drop: info.drop };
      set({ music: placeDrop(song, settings.targetDuration) });
    } catch (e) {
      if (ref) void deleteFile(ref);
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const cutsToBeat = STYLES[settings.style].shotLength != null && settings.targetDuration != null;
  const bar = music?.bpm ? 240 / music.bpm : 1;
  return (
    <View style={{ gap: space.l }}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Música">
        <SongRow name="Sin música" mood="Solo el sonido de tus vídeos" active={!music} onPress={() => choose(null)} />
        {TRACKS.map((t) => {
          const choice = chooseTrack(t.id, settings.targetDuration, music?.volume);
          return (
            <SongRow
              key={t.id}
              name={t.name}
              mood={t.mood}
              aside={`${t.bpm} ppm`}
              active={music?.track === t.id}
              playing={playing === t.id}
              onPress={() => choose(choice)}
              onListen={() => listen(t.id, choice)}
            />
          );
        })}
        {music?.ref ? (
          <SongRow
            name={music.name}
            mood={music.bpm ? 'Tu canción' : 'Tu canción, sin un pulso claro'}
            aside={music.bpm ? `${Math.round(music.bpm)} ppm` : undefined}
            active
            playing={playing === OWN}
            onPress={() => {}}
            onListen={() => listen(OWN, music)}
          />
        ) : null}
      </View>
      {loading ? (
        <View style={styles.loading}>
          <Loader label="Buscando el ritmo" />
          <Text variant="small" tone="dim">
            Buscando el ritmo de la canción
          </Text>
        </View>
      ) : (
        <Button label="Usar una canción tuya" icon="file" kind="secondary" onPress={importSong} />
      )}
      {error ? <Notice kind="error">{error}</Notice> : null}

      {music ? (
        <>
          {rules && cutsToBeat && music.bpm ? (
            <View style={{ gap: space.s }}>
              <Text variant="small" tone="dim">
                Dónde caen los cortes
              </Text>
              <Segmented
                label="Dónde caen los cortes"
                value={settings.beat}
                onChange={(beat) => set({ beat })}
                options={[
                  { value: 'beat', label: 'En cada golpe' },
                  { value: 'bar', label: 'Al compás' },
                  { value: 'off', label: 'Libres' },
                ]}
              />
            </View>
          ) : null}
          <Slider label="Volumen de la música" value={music.volume} min={0} max={1} origin={0.8} onBegin={begin} onChange={(volume) => drag({ music: { ...music, volume } })} />
          <Slider
            label="La canción empieza en"
            value={music.start}
            min={0}
            max={Math.max(bar, Math.floor((music.duration - 4) / bar) * bar)}
            step={music.bpm ? bar : 0.5}
            format={clock}
            onBegin={begin}
            onChange={(start) => drag({ music: { ...music, start } })}
          />
        </>
      ) : null}
      <Slider label="Sonido de tus vídeos" value={settings.sourceVolume} min={0} max={1.5} origin={1} onBegin={begin} onChange={(sourceVolume) => drag({ sourceVolume })} />
      {music ? <Toggle label="Bajar la música cuando alguien habla" value={settings.duck} onChange={(duck) => set({ duck })} /> : null}
      <Text variant="small" tone="faint">
        Las doce pistas incluidas están generadas para AutoCut, sin fragmentos de otras canciones. Si importas una, asegúrate de poder publicarla.
      </Text>
    </View>
  );
}

function SongRow({
  name,
  mood,
  aside,
  active,
  playing,
  onPress,
  onListen,
}: {
  name: string;
  mood: string;
  aside?: string;
  active: boolean;
  playing?: boolean;
  onPress: () => void;
  onListen?: () => void;
}) {
  return (
    <View style={[styles.song, active && styles.active]}>
      <Tap onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={`${name}. ${mood}`} style={styles.pick}>
        <View style={{ flex: 1 }}>
          <Text variant="label" tone={active ? 'beam' : 'text'} numberOfLines={1}>
            {name}
          </Text>
          <Text variant="small" tone="faint" numberOfLines={1}>
            {mood}
          </Text>
        </View>
        {aside ? (
          <Text variant="time" tone="faint">
            {aside}
          </Text>
        ) : null}
      </Tap>
      {onListen ? <IconButton icon={playing ? 'pause' : 'play'} filled size={15} label={playing ? `Parar ${name}` : `Escuchar ${name}`} onPress={onListen} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  song: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.s, paddingLeft: space.m, marginHorizontal: -space.s },
  active: { backgroundColor: color.raised },
  pick: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.m, height: 52 },
  loading: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.m },
});
