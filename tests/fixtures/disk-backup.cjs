const fs = require('node:fs/promises');
const { mkdtempSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { loadWithAdapters } = require('./load-with-adapters.cjs');
const format = require('../../src/backup/format.js');

// SQLite 与文件落盘使用真实临时目录，偏好和配置仅保存在本次用例内。
function diskBackup(t, store) {
  const dir = mkdtempSync(join(tmpdir(), 'timeflow-files-'));
  t.after(async () => {
    const files = join(dir, 'backups');
    for (const file of await fs.readdir(files).catch(() => [])) await fs.unlink(join(files, file));
    await fs.rmdir(files).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await fs.rmdir(dir);
  });
  const disk = {
    documentDirectory: dir + '/', EncodingType: { UTF8: 'utf8' },
    async getInfoAsync(path) {
      try { return { exists: true, size: (await fs.stat(path)).size }; }
      catch (error) { if (error.code === 'ENOENT') return { exists: false }; throw error; }
    },
    makeDirectoryAsync: path => fs.mkdir(path, { recursive: true }),
    readDirectoryAsync: path => fs.readdir(path),
    readAsStringAsync: path => fs.readFile(path, 'utf8'),
    writeAsStringAsync: (path, content) => fs.writeFile(path, content, 'utf8'),
    moveAsync: ({ from, to }) => fs.rename(from, to),
    deleteAsync: path => fs.unlink(path),
  };
  const files = loadWithAdapters('src/backup/files.js', { 'expo-file-system': disk, './format': format });
  let state = {};
  const prefs = new Map();
  const common = {
    '../storage/store': store, './format': format, './files': files,
    './hash': require('../../src/backup/hash.js'), './plan': require('../../src/backup/plan.js'),
    '@react-native-async-storage/async-storage': {
      multiGet: async keys => keys.map(key => [key, prefs.get(key) ?? null]),
      setItem: async (key, value) => prefs.set(key, value),
      removeItem: async key => prefs.delete(key),
    },
  };
  const backup = loadWithAdapters('src/backup/backup.js', {
    ...common, 'expo-constants': {}, './cloud': {},
    './state': {
      getBackupState: async () => state,
      updateBackupState: async fn => { state = fn(state); },
    },
  });
  const restore = loadWithAdapters('src/backup/restore.js', { ...common, './backup': backup });
  return { ...backup, ...restore, ...files, prefs, dir, disk };
}
module.exports = { diskBackup };
