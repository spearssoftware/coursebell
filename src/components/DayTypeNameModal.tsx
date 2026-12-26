import { useEffect, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { dayTypeNameError } from '../store/schedule-store';
import { colors, spacing, borderRadius, fontSize } from '../theme';
import type { DayType } from '../types';

interface DayTypeNameModalProps {
  visible: boolean;
  title: string;
  initialName?: string;
  dayTypes: DayType[];
  /** The day type being renamed, so its own name doesn't count as a duplicate. */
  exceptId?: string;
  onSave: (name: string) => void;
  onCancel: () => void;
}

/** Asks for a day type name; Save is disabled while it is empty and duplicates are refused. */
export function DayTypeNameModal({
  visible,
  title,
  initialName = '',
  dayTypes,
  exceptId,
  onSave,
  onCancel,
}: DayTypeNameModalProps) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setName(initialName);
      setError(null);
    }
  }, [visible, initialName]);

  const empty = name.trim() === '';

  const handleSave = () => {
    const problem = dayTypeNameError(name, dayTypes, exceptId);
    if (problem) {
      setError(problem);
      return;
    }
    onSave(name.trim());
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <View style={styles.content}>
          <Text style={styles.title}>{title}</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={(text) => {
              setName(text);
              setError(null);
            }}
            placeholder="Early Release"
            placeholderTextColor={colors.textTertiary}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => !empty && handleSave()}
            accessibilityLabel="Day type name"
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <View style={styles.buttons}>
            <TouchableOpacity style={styles.button} onPress={onCancel}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.button}
              onPress={handleSave}
              disabled={empty}
              accessibilityState={{ disabled: empty }}
            >
              <Text style={[styles.saveText, empty && styles.disabledText]}>Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  content: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
  },
  title: {
    fontSize: fontSize.xl,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.md,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.sm,
    padding: spacing.sm,
    fontSize: fontSize.md,
    color: colors.text,
  },
  error: {
    color: colors.danger,
    fontSize: fontSize.sm,
    marginTop: spacing.sm,
  },
  buttons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  button: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  cancelText: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
  },
  saveText: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.primary,
  },
  disabledText: {
    color: colors.textTertiary,
  },
});
