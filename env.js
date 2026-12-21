import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

/** Load KEY=value pairs from the project's .env (next to this file) without overriding real env vars. */
export function loadEnv() {
  const file = fileURLToPath(new URL('./.env', import.meta.url));
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z_0-9]*)\s*=(.*)$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, '');
  }
}
