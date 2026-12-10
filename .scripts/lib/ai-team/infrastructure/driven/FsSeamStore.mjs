import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export class FsSeamStore {
  #root;

  constructor(root) {
    this.#root = root;
  }

  findSeam(change) {
    const path = join(this.#root, '.specs', 'seams', `${change}.md`);
    if (!existsSync(path)) {
      return undefined;
    }
    return readFileSync(path, 'utf8');
  }

  saveSeam(change, document) {
    const dir = join(this.#root, '.specs', 'seams');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${change}.md`), document);
  }
}
