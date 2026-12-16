import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';

// Node can run .ts locally, but packages in node_modules need JavaScript.
await mkdir('dist', { recursive: true });
for (const file of await readdir('src')) {
  if (!file.endsWith('.ts')) continue;
  const code = await readFile(`src/${file}`, 'utf8');
  await writeFile(`dist/${file.slice(0, -3)}.js`, stripTypeScriptTypes(code));
}
