import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Platform,
  ScrollView,
  Share,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import { useScheduleStore } from '../../src/store/schedule-store';
import { useSettingsStore } from '../../src/store/settings-store';
import { decodeShare, encodeShare } from '../../src/lib/qr-codec';
import {
  IMPORT_FAILED,
  MAX_QR_CHARS,
  nothingForFreeMessage,
  encodeLinkData,
  importedDayCount,
  importedMessage,
  nothingForFreeUser,
} from '../../src/lib/share-import';
import { utf8Length } from '../../src/lib/base64';
import { selectIsPro, useProStore } from '../../src/store/pro-store';
import { isProNow, isProOffered } from '../../src/components/ProLock';
import { EmptyState } from '../../src/components/EmptyState';
import { colors, spacing, borderRadius, fontSize } from '../../src/theme';

type Tab = 'share' | 'import';

export default function ShareScreen() {
  const { days, dayTypes, weekdayChoices, overrides, importShared } = useScheduleStore();
  const { warningMinutes, setWarningMinutes } = useSettingsStore();
  const isPro = useProStore(selectIsPro);
  const [activeTab, setActiveTab] = useState<Tab>('share');
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const scanLock = useRef(false);
  // Chromebooks often have only a front camera, and some devices have none.
  const [camera, setCamera] = useState<'back' | 'front' | 'none'>('back');

  const shareState = { days, dayTypes, weekdayChoices, overrides, warningMinutes };
  const qrData = encodeShare(shareState, { isPro, includeOverrides: false });
  const linkData = encodeShare(shareState, { isPro, includeOverrides: true });
  const qrTooLarge = qrData !== null && qrData.startsWith('3|') && utf8Length(qrData) > MAX_QR_CHARS;

  const handleBarCodeScanned = ({ data }: { data: string }) => {
    if (scanLock.current) return;
    scanLock.current = true;
    setScanned(true);

    const result = decodeShare(data);
    if (!result) {
      Alert.alert('Invalid QR Code', 'This QR code does not contain a valid CourseBell schedule.', [
        { text: 'OK', onPress: () => { scanLock.current = false; setScanned(false); } },
      ]);
      return;
    }

    const dayCount = importedDayCount(result);
    Alert.alert(
      'Import Schedule',
      `Found schedule with ${dayCount} day(s) configured.\n\nThis will replace your current schedule.`,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => { scanLock.current = false; setScanned(false); } },
        {
          text: 'Import',
          onPress: async () => {
            const pro = isProNow();
            if (nothingForFreeUser(result, pro)) {
              Alert.alert('Nothing to Import', nothingForFreeMessage(isProOffered()), [
                { text: 'OK', onPress: () => { scanLock.current = false; setScanned(false); } },
              ]);
              return;
            }
            try {
              await importShared(result, { isPro: pro, source: 'qr' });
            } catch (e) {
              console.warn('Import failed', e);
              Alert.alert('Import Failed', IMPORT_FAILED, [
                { text: 'OK', onPress: () => { scanLock.current = false; setScanned(false); } },
              ]);
              return;
            }
            setActiveTab('share');
            await setWarningMinutes(result.warningMinutes);
            setTimeout(() => {
              Alert.alert('Imported!', importedMessage(result, pro, isProOffered()));
            }, 0);
          },
        },
      ],
    );
  };

  const handleShareLink = async () => {
    if (!linkData) return;
    // A web link, because Android messaging apps don't make coursebell:// links
    // tappable. app/+native-intent.ts explains why the data follows a "#".
    const url = `https://coursebell.app/import/#${encodeLinkData(linkData)}`;
    try {
      await Share.share({ message: url });
    } catch {
      // user cancelled
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'share' && styles.activeTab]}
          onPress={() => setActiveTab('share')}
        >
          <Text style={[styles.tabText, activeTab === 'share' && styles.activeTabText]}>
            Share
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'import' && styles.activeTab]}
          onPress={() => {
            setActiveTab('import');
            setCamera('back');
            scanLock.current = false;
            setScanned(false);
          }}
        >
          <Text style={[styles.tabText, activeTab === 'import' && styles.activeTabText]}>
            Import
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'share' ? (
        <ScrollView contentContainerStyle={styles.shareContent}>
          {linkData ? (
            <>
              {qrData && (
                <>
                  <View style={styles.qrCard}>
                    {qrTooLarge ? <QRTooLarge size={220} /> : <SafeQRCode value={qrData} size={220} />}
                  </View>
                  <Text style={styles.shareHint}>
                    Have another teacher scan this QR code to share your schedule
                  </Text>
                </>
              )}
              {qrData && isPro && overrides.length > 0 && (
                <Text style={styles.shareHint}>Calendar dates are only included in Share Link.</Text>
              )}
              <TouchableOpacity style={styles.shareButton} onPress={handleShareLink}>
                <Text style={styles.shareButtonText}>Share Link</Text>
              </TouchableOpacity>
            </>
          ) : (
            <EmptyState
              icon="qr-code-outline"
              title="Nothing to share"
              subtitle="Add periods to your schedule first"
            />
          )}
        </ScrollView>
      ) : (
        <View style={styles.importContent}>
          {camera === 'none' ? (
            <View style={styles.permissionContainer}>
              <EmptyState
                icon="camera-outline"
                title="Camera unavailable"
                subtitle="To import a schedule without a camera, ask for its Share Link and open it on this device"
              />
            </View>
          ) : !permission?.granted ? (
            <View style={styles.permissionContainer}>
              <EmptyState
                icon="camera-outline"
                title="Camera access needed"
                subtitle="Allow camera access to scan QR codes"
              />
              <TouchableOpacity style={styles.permissionButton} onPress={requestPermission}>
                <Text style={styles.permissionButtonText}>Continue</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.cameraContainer}>
              <CameraView
                style={styles.camera}
                facing={camera}
                onMountError={() => {
                  // iOS also reports a camera it has already restarted.
                  if (Platform.OS === 'android') setCamera(camera === 'back' ? 'front' : 'none');
                }}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
              />
              <View style={styles.overlay}>
                <View style={styles.scanFrame} />
              </View>
              <Text style={styles.scanHint}>Point your camera at a CourseBell QR code</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function QRTooLarge({ size }: { size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: colors.textSecondary, textAlign: 'center', fontSize: fontSize.sm }}>
        Schedule is too large to display as a QR code. Use Share Link instead.
      </Text>
    </View>
  );
}

class SafeQRCode extends React.Component<
  { value: string; size: number },
  { error: boolean }
> {
  state = { error: false };

  static getDerivedStateFromError() {
    return { error: true };
  }

  render() {
    if (this.state.error) return <QRTooLarge size={this.props.size} />;
    return <QRCode value={this.props.value} size={this.props.size} backgroundColor={colors.white} />;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  tabBar: {
    flexDirection: 'row',
    margin: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: borderRadius.sm,
    padding: 3,
  },
  tab: {
    flex: 1,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    borderRadius: borderRadius.sm - 2,
  },
  activeTab: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  tabText: {
    fontSize: fontSize.sm,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  activeTabText: {
    color: colors.primary,
  },
  shareContent: {
    alignItems: 'center',
    padding: spacing.lg,
    paddingTop: spacing.xl,
  },
  qrCard: {
    backgroundColor: colors.white,
    padding: spacing.lg,
    borderRadius: borderRadius.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  shareHint: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  shareButton: {
    marginTop: spacing.lg,
    backgroundColor: colors.primary,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.xl,
    borderRadius: borderRadius.sm,
  },
  shareButtonText: {
    color: colors.white,
    fontWeight: '600',
    fontSize: fontSize.md,
  },
  importContent: {
    flex: 1,
  },
  permissionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  permissionButton: {
    backgroundColor: colors.primary,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.xl,
    borderRadius: borderRadius.sm,
  },
  permissionButtonText: {
    color: colors.white,
    fontWeight: '600',
    fontSize: fontSize.md,
  },
  cameraContainer: {
    flex: 1,
  },
  camera: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanFrame: {
    width: 240,
    height: 240,
    borderWidth: 2,
    borderColor: colors.white,
    borderRadius: borderRadius.md,
  },
  scanHint: {
    position: 'absolute',
    bottom: spacing.xl * 2,
    left: 0,
    right: 0,
    textAlign: 'center',
    color: colors.white,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
});
