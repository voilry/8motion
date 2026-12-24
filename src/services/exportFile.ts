/**
 * Export file writer/share helper (T11.6). Pure orchestration so storage
 * failures and sharing fallbacks can be tested without native modules.
 */
import type { ExportedData } from './dataPortability';

export class ExportFileError extends Error {
  readonly reason: 'storage' | 'write' | 'shape';

  constructor(reason: 'storage' | 'write' | 'shape', message: string) {
    super(message);
    this.name = 'ExportFileError';
    this.reason = reason;
  }
}

export interface ExportFileIo {
  /** Free bytes on the target volume, when known. */
  availableBytes?(): number;
  /** Write the JSON file and return its URI. */
  write(filename: string, contents: string): Promise<string>;
  /** Open the share sheet; false when sharing is unavailable. */
  share(uri: string, filename: string): Promise<boolean>;
}

export interface ExportFileOutcome {
  filename: string;
  uri: string;
  shared: boolean;
}

const LOW_STORAGE_RESERVE = 64 * 1024;

export function serializeExport(data: ExportedData): string {
  if (
    !data ||
    data.format !== '8motion-export' ||
    data.version !== 1 ||
    typeof data.tables !== 'object' ||
    data.tables === null ||
    Array.isArray(data.tables) ||
    typeof data.memory !== 'object' ||
    data.memory === null ||
    Array.isArray(data.memory)
  ) {
    throw new ExportFileError('shape', 'Export data is incomplete.');
  }
  return JSON.stringify(data, null, 2);
}

function isStorageShape(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /no space|enospc|storage|disk full|quota/i.test(message);
}

export async function writeAndShareExport(
  contents: string,
  filename: string,
  io: ExportFileIo,
): Promise<ExportFileOutcome> {
  let available: number | undefined;
  try {
    available = io.availableBytes?.();
  } catch {
    available = undefined;
  }
  if (
    available != null &&
    Number.isFinite(available) &&
    available < contents.length + LOW_STORAGE_RESERVE
  ) {
    throw new ExportFileError('storage', 'Not enough storage to write the export.');
  }

  let uri: string;
  try {
    uri = await io.write(filename, contents);
  } catch (error) {
    if (isStorageShape(error)) {
      throw new ExportFileError('storage', 'Not enough storage to write the export.');
    }
    throw new ExportFileError('write', 'Export did not write a file.');
  }

  let shared = false;
  try {
    shared = await io.share(uri, filename);
  } catch {
    // The file exists; sharing can be unavailable or dismissed.
    shared = false;
  }

  return { filename, uri, shared };
}
