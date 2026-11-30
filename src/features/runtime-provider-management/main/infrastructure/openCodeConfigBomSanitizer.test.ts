import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { sanitizeOpenCodeConfigBoms } from './openCodeConfigBomSanitizer';

const BOM = Buffer.from([0xef, 0xbb, 0xbf]);

describe('sanitizeOpenCodeConfigBoms', () => {
  const createdHomes: string[] = [];

  function makeHome(): string {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'opencode-bom-'));
    createdHomes.push(home);
    return home;
  }

  afterEach(() => {
    vi.restoreAllMocks();
    for (const home of createdHomes.splice(0)) {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  it('strips a BOM from the opencode config and keeps a one-time backup', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const home = makeHome();
    const configDir = path.join(home, '.config', 'opencode');
    fs.mkdirSync(configDir, { recursive: true });
    const config = path.join(configDir, 'opencode.jsonc');
    fs.writeFileSync(config, Buffer.concat([BOM, Buffer.from('{"model":"x"}\n', 'utf8')]));

    const sanitized = sanitizeOpenCodeConfigBoms(home);

    expect(sanitized).toEqual([config]);
    expect(fs.readFileSync(config)).toEqual(Buffer.from('{"model":"x"}\n', 'utf8'));
    expect(fs.readFileSync(`${config}.bak-bom`)).toEqual(
      Buffer.concat([BOM, Buffer.from('{"model":"x"}\n', 'utf8')])
    );

    expect(sanitizeOpenCodeConfigBoms(home)).toEqual([]);
    const firstBackup = fs.readFileSync(`${config}.bak-bom`);
    expect(firstBackup).toEqual(Buffer.concat([BOM, Buffer.from('{"model":"x"}\n', 'utf8')]));
  });

  it('leaves clean files untouched and covers the auth store', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const home = makeHome();
    const configDir = path.join(home, '.config', 'opencode');
    const dataDir = path.join(home, '.local', 'share', 'opencode');
    fs.mkdirSync(configDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });
    const clean = path.join(configDir, 'opencode.json');
    fs.writeFileSync(clean, '{"clean":true}\n');
    const auth = path.join(dataDir, 'auth.json');
    fs.writeFileSync(auth, Buffer.concat([BOM, Buffer.from('{"opencode":{}}', 'utf8')]));

    const sanitized = sanitizeOpenCodeConfigBoms(home);

    expect(sanitized).toEqual([auth]);
    expect(fs.readFileSync(clean, 'utf8')).toBe('{"clean":true}\n');
  });

  it('tolerates missing directories and non-JSON files', () => {
    const home = makeHome();
    const dataDir = path.join(home, '.local', 'share', 'opencode');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'notes.txt'), Buffer.concat([BOM, Buffer.from('x')]));

    expect(sanitizeOpenCodeConfigBoms(home)).toEqual([]);
    expect(() => sanitizeOpenCodeConfigBoms(path.join(home, 'nope'))).not.toThrow();
  });
});
