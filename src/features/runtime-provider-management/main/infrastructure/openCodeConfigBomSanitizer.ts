import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { createLogger } from '@shared/utils/logger';

const logger = createLogger('RuntimeProviderManagement:opencode-config-bom-sanitizer');

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);

function listCandidateFiles(home: string): string[] {
  const configDir = path.join(home, '.config', 'opencode');
  const dataDir = path.join(home, '.local', 'share', 'opencode');
  const files: string[] = [];
  for (const dir of [configDir, dataDir]) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (!/\.(json|jsonc)$/i.test(entry.name)) continue;
      files.push(path.join(dir, entry.name));
    }
  }
  return files;
}

/**
 * OpenCode's runtime parses its JSON config and auth stores with a strict
 * parser that rejects a leading UTF-8 BOM (reported as "JSON Parse error:
 * Unrecognized token" followed by an invisible character) and fails the whole
 * provider directory as runtime-unhealthy. External editors on Windows
 * commonly save these files with a BOM, so strip it before invoking the
 * runtime. The original bytes are preserved once in a `.bak-bom` sibling so a
 * manual edit is never lost.
 */
export function sanitizeOpenCodeConfigBoms(home: string = os.homedir()): string[] {
  const sanitized: string[] = [];
  for (const file of listCandidateFiles(home)) {
    try {
      const handle = fs.openSync(file, 'r');
      let head: Buffer;
      try {
        head = Buffer.alloc(3);
        const read = fs.readSync(handle, head, 0, 3, 0);
        head = head.subarray(0, read);
      } finally {
        fs.closeSync(handle);
      }
      if (head.length < 3 || !head.equals(UTF8_BOM)) continue;

      const content = fs.readFileSync(file);
      const backup = `${file}.bak-bom`;
      if (!fs.existsSync(backup)) {
        fs.copyFileSync(file, backup);
      }
      fs.writeFileSync(file, content.subarray(3));
      sanitized.push(file);
      logger.warn(`Stripped a UTF-8 BOM from ${file}; original kept at ${backup}`);
    } catch (error) {
      logger.warn(`Could not inspect ${file} for a BOM: ${String(error)}`);
    }
  }
  return sanitized;
}
