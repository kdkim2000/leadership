import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export function loadGuidance() {
  const file = fileURLToPath(new URL('./guidance.json', import.meta.url));
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
