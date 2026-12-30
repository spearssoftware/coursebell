import { useEffect, useState, useRef } from 'react';
import {
  AppState,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  FlatList,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useSettingsStore } from '../src/store/settings-store';
import { requestNotificationPermissions } from '../src/lib/bell-engine';
import { canScheduleExactAlarms, openExactAlarmSettings } from '../modules/exact-alarms';
import { colors, spacing, borderRadius, fontSize } from '../src/theme';

const { width } = Dimensions.get('window');

interface OnboardingStep {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  action?: 'notifications' | 'exactAlarms';
}

const STEPS: OnboardingStep[] = [
  {
    icon: 'school-outline',
    title: 'Welcome to CourseBell',
    description:
      'CourseBell helps you never miss a bell. Set up your school schedule and get notified before each period starts and ends.',
  },
  {
    icon: 'calendar-outline',
    title: 'Build Your Schedule',
    description:
      'Create your weekly schedule with custom periods, start and end times, and bell preferences for each day.',
  },
  {
    icon: 'notifications-outline',
    title: 'Stay on Time',
    description:
      "Get bell notifications so you always know when it's time to wrap up or move to your next class.",
    action: 'notifications',
  },
  {
    icon: 'alarm-outline',
    title: 'Ring on the Minute',
    description:
      'Android needs one more setting so bells ring on time instead of minutes late. Turn on Alarms & reminders for CourseBell.',
    action: 'exactAlarms',
  },
  {
    icon: 'qr-code-outline',
    title: "You're All Set!",
    description:
      'Head to the Schedule tab to build your first day. You can also share schedules with QR codes.',
  },
];

export default function OnboardingScreen() {
  // The exact-alarm step only shows on Android, and only while the setting is off.
  const [exactAlarmsAllowed, setExactAlarmsAllowed] = useState(canScheduleExactAlarms);
  const [steps] = useState(() =>
    exactAlarmsAllowed ? STEPS.filter((s) => s.action !== 'exactAlarms') : STEPS,
  );
  const [currentStep, setCurrentStep] = useState(0);
  const [notificationsRequested, setNotificationsRequested] = useState(false);
  const flatListRef = useRef<FlatList>(null);
  const finishing = useRef(false);
  const router = useRouter();
  const completeOnboarding = useSettingsStore((s) => s.completeOnboarding);

  // Checked again on return from Settings, so the button stays until the
  // teacher has actually turned the switch on.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setExactAlarmsAllowed(canScheduleExactAlarms());
    });
    return () => sub.remove();
  }, []);

  const goToStep = (step: number) => {
    setCurrentStep(step);
    flatListRef.current?.scrollToIndex({ index: step, animated: true });
  };

  const handleNext = async () => {
    if (currentStep < steps.length - 1) {
      goToStep(currentStep + 1);
    } else {
      // A second tap while the permission prompt is up would queue another one.
      if (finishing.current) return;
      finishing.current = true;
      try {
        // On Android the scheduler never asks for the permission by itself, so
        // ask here when the button on the notifications step was skipped.
        if (Platform.OS === 'android' && !notificationsRequested) {
          await requestNotificationPermissions().catch((error) => {
            console.warn('Failed to ask for notification permission', error);
          });
        }
        await completeOnboarding();
        router.replace('/(tabs)');
      } finally {
        finishing.current = false;
      }
    }
  };

  const handleRequestNotifications = async () => {
    await Notifications.requestPermissionsAsync();
    setNotificationsRequested(true);
  };

  const step = steps[currentStep];
  const isLast = currentStep === steps.length - 1;
  const showNotificationButton =
    step.action === 'notifications' && !notificationsRequested;
  const showExactAlarmButton = step.action === 'exactAlarms' && !exactAlarmsAllowed;

  return (
    <View style={styles.container}>
      <FlatList
        ref={flatListRef}
        data={steps}
        renderItem={({ item }) => (
          <View style={styles.stepContainer}>
            <View style={styles.iconCircle}>
              <Ionicons name={item.icon} size={64} color={colors.primary} />
            </View>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.description}>
              {item.action === 'exactAlarms' && exactAlarmsAllowed
                ? 'Alarms & reminders is on, so your bells will ring on time.'
                : item.description}
            </Text>
          </View>
        )}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEnabled={false}
        keyExtractor={(_, i) => String(i)}
      />

      <View style={styles.footer}>
        <View style={styles.dots}>
          {steps.map((_, i) => (
            <View
              key={i}
              style={[styles.dot, i === currentStep && styles.dotActive]}
            />
          ))}
        </View>

        {showNotificationButton && (
          <TouchableOpacity
            style={styles.notificationButton}
            onPress={handleRequestNotifications}
            activeOpacity={0.8}
          >
            <Ionicons name="notifications" size={20} color={colors.white} />
            <Text style={styles.notificationButtonText}>
              Enable Notifications
            </Text>
          </TouchableOpacity>
        )}

        {showExactAlarmButton && (
          <TouchableOpacity
            style={styles.notificationButton}
            onPress={openExactAlarmSettings}
            activeOpacity={0.8}
          >
            <Ionicons name="alarm" size={20} color={colors.white} />
            <Text style={styles.notificationButtonText}>
              Allow Alarms & reminders
            </Text>
          </TouchableOpacity>
        )}

        <View style={styles.buttons}>
          {currentStep > 0 && (
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => goToStep(currentStep - 1)}
              activeOpacity={0.7}
            >
              <Text style={styles.backButtonText}>Back</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.nextButton, isLast && styles.doneButton]}
            onPress={handleNext}
            activeOpacity={0.8}
          >
            <Text style={styles.nextButtonText}>
              {isLast ? 'Get Started' : 'Next'}
            </Text>
            {!isLast && (
              <Ionicons name="arrow-forward" size={18} color={colors.white} />
            )}
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  stepContainer: {
    width,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  iconCircle: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xl,
  },
  title: {
    fontSize: fontSize.xxl,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  description: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 24,
    maxWidth: 320,
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl * 2,
    gap: spacing.md,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.border,
  },
  dotActive: {
    backgroundColor: colors.primary,
    width: 24,
  },
  notificationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accent,
    paddingVertical: spacing.md,
    borderRadius: borderRadius.md,
  },
  notificationButtonText: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.white,
  },
  buttons: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  backButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  backButtonText: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  nextButton: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: colors.primary,
  },
  doneButton: {
    backgroundColor: colors.primary,
  },
  nextButtonText: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.white,
  },
});
