import { useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { captionLines, cutWords, DEFAULT_CAPTIONS, lineLetters, pendingSpeech, rewrite, toSrt, type CaptionLine } from '@/core/captions';
import { clock, plural } from '@/core/format';
import { aspectOf } from '@/core/output';
import { LANG_NAMES } from '@/core/speech';
import type { Project, SpeechLang } from '@/core/types';
import { saveFile } from '@/data/saveFile';
import { engine } from '@/engine/engine';
import { errorMessage } from '@/engine/types';
import { CaptionStyle } from '@/features/studio/CaptionStyle';
import { downloadNote, useVoiceReady } from '@/features/studio/CaptionOption';
import { Button } from '@/ui/Button';
import { Chips } from '@/ui/Chips';
import { Field } from '@/ui/Field';
import { Notice } from '@/ui/Notice';
import { Progress } from '@/ui/Progress';
import { Segmented } from '@/ui/Segmented';
import { Sheet } from '@/ui/Sheet';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { Toggle } from '@/ui/Toggle';
import { color, font, radius, space } from '@/ui/theme';

import type { useTimelineHistory } from './useTimelineHistory';
import type { Transcription } from './useTranscription';

type Lang = SpeechLang | 'auto';
const LANGS: { value: Lang; label: string }[] = [{ value: 'auto', label: 'Detectar idioma' }, ...(['es', 'en', 'fr', 'de'] as const).map((value) => ({ value, label: LANG_NAMES[value] }))];

export function CaptionsPanel({
  project,
  time,
  task,
  history,
  onSeek,
}: {
  project: Project;
  time: number;
  task: Transcription;
  history: ReturnType<typeof useTimelineHistory>;
  onSeek: (time: number) => void;
}) {
  const { settings, media, timeline } = project;
  const { captions } = settings;
  const [lang, setLang] = useState<Lang>('auto');
  const [view, setView] = useState<'text' | 'look'>('text');
  const [editing, setEditing] = useState<CaptionLine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ready = useVoiceReady();

  // La lista enseña frases aunque en pantalla las palabras salgan de una en una.
  const lines = useMemo(() => captionLines(timeline ?? [], media, lineLetters(aspectOf(settings.format), 1, 'plain')), [timeline, media, settings.format]);
  const used = new Set((timeline ?? []).map((c) => c.mediaId));
  const pending = pendingSpeech(media.filter((m) => used.has(m.id)));
  const listen = (again: boolean) => task.start({ again, lang: lang === 'auto' ? undefined : lang });

  if (!engine.speech) return <Notice title="No disponible aquí">Los subtítulos automáticos necesitan un modelo de voz que esta versión no puede ejecutar.</Notice>;

  if (task.progress) {
    const { step, value } = task.progress;
    return (
      <View style={{ gap: space.m }}>
        <View style={styles.head}>
          <Text variant="heading">{step === 'download' ? 'Preparando el modelo de voz' : 'Escuchando'}</Text>
          <Text variant="time" tone="dim">
            {Math.round(value * 100)} %
          </Text>
        </View>
        <Progress value={value} label={step === 'download' ? 'Descarga del modelo' : 'Transcripción'} />
        <Text variant="small" tone="faint">
          {step === 'download' ? 'Solo se descarga una vez. No salgas de la app mientras tanto.' : 'Puedes seguir editando en otras pestañas.'}
        </Text>
        <Button label="Cancelar" kind="secondary" onPress={task.cancel} />
      </View>
    );
  }

  const problem = task.error ?? error;
  if (lines.length === 0) {
    return (
      <View style={{ gap: space.l }}>
        <View style={{ gap: space.xs }}>
          <Text variant="heading">Subtítulos de lo que se dice</Text>
          <Text variant="small" tone="dim">
            Escucha el montaje aquí mismo y escribe cada palabra en su momento. {ready === false ? downloadNote() : 'El sonido no sale de tu dispositivo.'}
          </Text>
        </View>
        {problem ? <Notice kind="error">{problem}</Notice> : null}
        {task.silent || (used.size > 0 && pending.length === 0) ? <Notice>No se oye hablar en los planos de este montaje.</Notice> : null}
        <Chips label="Idioma" value={lang} onChange={setLang} options={LANGS} />
        <Button label={pending.length === 0 ? 'Volver a escuchar' : 'Crear subtítulos'} icon="subtitles" disabled={used.size === 0} onPress={() => listen(pending.length === 0)} />
      </View>
    );
  }

  const saveText = async () => {
    setError(null);
    try {
      await saveFile(new Blob([toSrt(lines)], { type: 'text/plain' }), `${project.name}.srt`);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <View style={{ gap: space.l }}>
      <Toggle label="Mostrar los subtítulos" value={captions != null} onChange={(on) => history.applySettings({ captions: on ? DEFAULT_CAPTIONS : null })} />
      {problem ? <Notice kind="error">{problem}</Notice> : null}
      <Segmented
        label="Qué cambiar"
        value={view}
        onChange={setView}
        options={[
          { value: 'text', label: 'Texto' },
          { value: 'look', label: 'Aspecto' },
        ]}
      />
      {view === 'look' ? (
        captions ? (
          <CaptionStyle value={captions} set={(v) => history.applySettings({ captions: v })} drag={(v) => history.previewSettings({ captions: v })} begin={history.checkpoint} />
        ) : (
          <Text variant="small" tone="faint">
            Actívalos para elegir cómo se ven.
          </Text>
        )
      ) : (
        <>
          {pending.length > 0 ? <Button label={`Escuchar ${plural(pending.length, 'archivo nuevo', 'archivos nuevos')}`} icon="subtitles" kind="secondary" onPress={() => listen(false)} /> : null}
          <View style={styles.list}>
            {lines.map((line, i) => {
              const active = time >= line.from && time < (lines[i + 1]?.from ?? line.to);
              return (
                <Tap
                  key={`${line.mediaId}-${line.first}-${i}`}
                  accessibilityLabel={`Corregir: ${textOf(line)}`}
                  onPress={() => {
                    onSeek(line.from + 0.02);
                    setEditing(line);
                  }}
                  style={[styles.line, active && styles.active]}
                >
                  <Text variant="time" tone={active ? 'beam' : 'faint'} style={styles.at}>
                    {clock(line.from)}
                  </Text>
                  <Text style={{ flex: 1 }}>{textOf(line)}</Text>
                </Tap>
              );
            })}
          </View>
          <Text variant="small" tone="faint">
            Toca una frase para corregirla o quitarla del vídeo. Puede equivocarse con nombres propios, ruido o música alta.
          </Text>
          <Button label="Guardar el texto (.srt)" icon="download" kind="secondary" onPress={saveText} />
          <Field label="Volver a escuchar todo" note="Se pierden las correcciones que hayas hecho.">
            <Chips label="Idioma" value={lang} onChange={setLang} options={LANGS} />
          </Field>
          <Button label="Volver a escuchar" icon="refresh" kind="secondary" onPress={() => listen(true)} />
        </>
      )}
      <LineSheet
        key={editing ? `${editing.mediaId}-${editing.first}` : 'none'}
        line={editing}
        onClose={() => setEditing(null)}
        onSave={(line, text) => {
          const speech = media.find((m) => m.id === line.mediaId)?.speech;
          if (speech) history.applySpeech(line.mediaId, rewrite(speech, line.first, line.last, text));
        }}
        onCut={(line) => {
          const speech = media.find((m) => m.id === line.mediaId)?.speech;
          if (speech) history.apply((clips) => cutWords(clips, line.mediaId, speech, line.first, line.last));
        }}
      />
    </View>
  );
}

const textOf = (line: CaptionLine) => line.words.map((w) => w.text).join(' ');

function LineSheet({ line, onClose, onSave, onCut }: { line: CaptionLine | null; onClose: () => void; onSave: (line: CaptionLine, text: string) => void; onCut: (line: CaptionLine) => void }) {
  const [text, setText] = useState(line ? textOf(line) : '');
  const act = (action: (line: CaptionLine) => void) => () => {
    if (line) action(line);
    onClose();
  };
  return (
    <Sheet visible={line != null} onClose={onClose}>
      <Text variant="title">Corregir la frase</Text>
      <TextInput value={text} onChangeText={setText} multiline accessibilityLabel="Texto de la frase" placeholder="Sin texto" placeholderTextColor={color.faint} style={styles.input} />
      <Button label="Guardar" onPress={act((l) => text.trim() !== textOf(l) && onSave(l, text.trim()))} />
      <Button label="Quitar esta frase del vídeo" icon="split" kind="danger" onPress={act(onCut)} />
      <Button label="Cancelar" kind="plain" onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  list: { marginHorizontal: -space.m, gap: 2 },
  line: { flexDirection: 'row', gap: space.m, paddingHorizontal: space.m, paddingVertical: 10, borderRadius: radius.m },
  active: { backgroundColor: color.raised },
  at: { width: 38, lineHeight: 22 },
  input: { minHeight: 76, borderRadius: radius.m, backgroundColor: color.raised, paddingHorizontal: space.l, paddingVertical: 14, color: color.text, fontFamily: font.regular, fontSize: 16, marginVertical: space.s, textAlignVertical: 'top' },
});
