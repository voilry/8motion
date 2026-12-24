/**
 * Expo-backed export file IO (cache file + Android share sheet).
 */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { ExportFileIo } from './exportFile';

export function createExpoExportFileIo(): ExportFileIo {
  return {
    availableBytes: () => Paths.availableDiskSpace,
    async write(filename, contents) {
      const file = new File(Paths.cache, filename);
      if (file.exists) file.delete();
      file.create({ intermediates: true, overwrite: true });
      await file.write(contents);
      return file.uri;
    },
    async share(uri) {
      if (!(await Sharing.isAvailableAsync())) return false;
      await Sharing.shareAsync(uri, {
        mimeType: 'application/json',
        dialogTitle: 'Export data',
      });
      return true;
    },
  };
}
