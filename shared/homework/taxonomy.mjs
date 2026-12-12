import { readFileSync } from 'node:fs';

const catalog = JSON.parse(readFileSync(new URL(
  '../../contracts/homework-analytics-v1/taxonomy.json', import.meta.url
)));
const lookup = new Map();
for (const {code, aliases} of catalog.entries) {
  for (const key of [code, ...aliases]) {
    if (lookup.has(key)) throw Error('Duplicate taxonomy mapping');
    lookup.set(key, code);
  }
}

export function canonicalCode(key, version = 1) {
  if (version !== catalog.version || !lookup.has(key)) throw Error('Unknown taxonomy version or code');
  return lookup.get(key);
}
