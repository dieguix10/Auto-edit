import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';

import { makeSettings, STYLE_ORDER, STYLES } from '@/core/styles';
import { FEATURED, TEMPLATES } from '@/core/templates';

const file = (name: string) => new URL(`../public/cover-${name}.jpg`, import.meta.url);
const styles = STYLE_ORDER.map((id) => ({ id: `style-${id}`, name: STYLES[id].name, art: id, settings: makeSettings({ style: id }) }));

test('cada plantilla y cada estilo tienen su portada hecha', () => {
  const names = [...TEMPLATES, ...styles].map((t) => t.id).concat(FEATURED.map((t) => `${t.id}-plain`));
  expect(names.filter((name) => !existsSync(file(name)))).toEqual([]);
});

/** Si cambia algo de lo que se ve en una portada, hay que volver a pintarlas: `node tools/bake_covers.mjs`. */
test('las portadas son las de estos ajustes', () => {
  const print = ({ name, art, settings: { color, effects, title } }: (typeof TEMPLATES)[number] | (typeof styles)[number]) =>
    createHash('sha256').update(JSON.stringify([name, art, color, effects, title])).digest('hex').slice(0, 12);
  expect(Object.fromEntries([...TEMPLATES, ...styles].map((t) => [t.id, print(t)]))).toMatchSnapshot();
});
