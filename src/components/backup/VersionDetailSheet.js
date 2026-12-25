// 备份详情弹层：打开时才读该文件（取专注/行程条数），恢复 / 保存到文件 / 删除（两步确认）。
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useI18n } from '../../i18n/LanguageContext';
import { useTheme } from '../../theme/ThemeContext';
import { readPackage } from '../../backup/files';
import { deleteVersion } from '../../backup/restore';
import { Btn, Dialog } from '../Controls';
import { CountTiles, SheetTitle } from './Buttons';
import { extractCounts } from '../../backup/format';
import { formatSize, formatTime } from './util';

export default function VersionDetailSheet({ version, starName, visible, onClose, onRestore, onSave, onDeleted }) {
  const { colors } = useTheme();
  const { t, lang } = useI18n();
  const [loaded, setLoaded] = useState(null);
  const pkg = loaded?.version === version ? loaded?.pkg : null;
  const [failed, setFailed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [delAsk, setDelAsk] = useState(false);

  useEffect(() => {
    setLoaded(null);
    setDelAsk(false);
    setFailed(false);
    if (!visible || !version) return;
    let active = true;
    setLoading(true);
    readPackage(version.name).then(value => {
      if (active) {
        setLoaded({ version, pkg: value });
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [visible, version]);

  if (!version) return <Dialog sheet visible={false} onClose={onClose} />;

  const kindLabel = version.kind === 'safe' ? t('dataBackup.kindSafe')
    : version.kind === 'manual' ? t('dataBackup.kindManual')
    : t('dataBackup.kindAuto');
  const counts = pkg ? extractCounts(pkg.data) : { records: version.records, focus: '?', trips: '?' };
  const isStar = version.name === starName;

  const handleDelete = async () => {
    if (!delAsk) { setDelAsk(true); return; }
    if (deleting) return;
    setDeleting(true);
    try {
      const result = await deleteVersion(version.name, pkg);
      if (!result.ok) { setFailed(true); return; }
      onDeleted(version.name);
    } catch {
      setFailed(true);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog sheet busy={deleting} visible={visible} onClose={onClose}>
      <SheetTitle
        title={t('dataBackup.verTitle', { time: formatTime(pkg ? Date.parse(pkg.createdAt) : version.at, lang) })}
        sub={`${t('dataBackup.verSub', { kind: kindLabel, size: formatSize(version.size) })}${isStar ? ` · ${t('dataBackup.verStarTag')}` : ''}`}
      />

      {!loading && !pkg ? (
        <View style={[styles.errBox, { backgroundColor: colors.errBg }]}>
          <Text style={{ color: colors.err, fontSize: 13, lineHeight: 18 }}>{t('dataBackup.verReadFail')}</Text>
        </View>
      ) : (
        <CountTiles counts={counts} />
      )}

      {failed && <Text style={{ color: colors.err }}>{t('backup_deleteFailed')}</Text>}
      <View style={styles.btnStack}>
        <Btn
          label={t('dataBackup.verRestore')}
          onPress={() => onRestore(pkg, version)}
          disabled={!pkg || deleting}
        />
        <Btn
          variant="ghost"
          label={t('dataBackup.verSave')}
          disabled={!pkg || deleting}
          onPress={() => onSave(version, pkg)}
        />
        <Btn
          variant="danger"
          label={delAsk ? t('dataBackup.verDeleteConfirm') : t('dataBackup.verDelete')}
          disabled={loading || deleting}
          onPress={handleDelete}
        />
      </View>
      <Btn variant="ghost" label={t('common_close')} disabled={deleting} onPress={onClose} />
    </Dialog>
  );
}

const styles = StyleSheet.create({
  btnStack: { gap: 10, marginTop: 16, marginBottom: 10 },
  errBox: { borderRadius: 14, padding: 14 },
});
