// Bannerfall: The Ashen Ford — make.fun entry hand-in.
//
// Copies the static game (game/) and the screenshots (screenshots/) into the
// output directory and writes dossier.json there with the kit's
// buildDossier. In the grader the output is /output; locally,
// MAKEFUN_OUTPUT_DIR stands in for it:
//
//   MAKEFUN_OUTPUT_DIR=/tmp/bannerfall-out node main.ts

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// The caps this competition's scorer hands to buildDossier. Passing the same
// values here means a local run fails exactly where the scorer would.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
};

function copyTree(name: string): void {
  const source = join(here, name);
  if (!existsSync(source)) {
    throw new Error(`bannerfall: missing ${name}/ next to main.ts`);
  }
  const target = join(outputDir, name);
  rmSync(target, { recursive: true, force: true });
  cpSync(source, target, { recursive: true });
  console.log(`copied ${name}/ -> ${target}`);
}

mkdirSync(outputDir, { recursive: true });
copyTree('game');
copyTree('screenshots');

const dossier = buildDossier(outputDir, CAPS);
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`wrote ${join(outputDir, 'dossier.json')} (${dossier.length} bytes)`);
console.log('Bannerfall is ready to hand in. Raise the banner!');
