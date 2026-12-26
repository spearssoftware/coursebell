import { useEffect, useMemo, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, StyleSheet, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { listCountries } from '../lib/holidays';
import { colors, spacing, borderRadius, fontSize } from '../theme';

interface CountryPickerProps {
  visible: boolean;
  /** Preselected country code, such as the device's region. */
  initialCode?: string;
  onConfirm: (code: string) => void;
  onCancel: () => void;
}


/** A searchable list of the countries with bundled public holidays. */
export function CountryPicker({ visible, initialCode, onConfirm, onCancel }: CountryPickerProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const countries = useMemo(() => (visible ? listCountries() : []), [visible]);

  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setSelected(countries.some((c) => c.code === initialCode) ? initialCode : undefined);
  }, [visible, initialCode, countries]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) return countries.filter((c) => c.name.toLowerCase().includes(q));
    // The device's region goes first, so its preselected row is in view.
    const region = countries.find((c) => c.code === initialCode);
    return region ? [region, ...countries.filter((c) => c !== region)] : countries;
  }, [query, initialCode, countries]);

  // Add only what the user can see selected, never a country the search hides.
  const canAdd = selected !== undefined && shown.some((c) => c.code === selected);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onCancel}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onCancel}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Add Public Holidays</Text>
          <TouchableOpacity
            onPress={() => canAdd && onConfirm(selected)}
            disabled={!canAdd}
            accessibilityState={{ disabled: !canAdd }}
          >
            <Text style={[styles.addText, !canAdd && styles.disabledText]}>Add</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.note}>Public holidays only. Add school breaks and teacher workdays yourself.</Text>
        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder="Search countries"
          placeholderTextColor={colors.textTertiary}
          autoCorrect={false}
          accessibilityLabel="Search countries"
        />
        <FlatList
          accessibilityLabel="Countries"
          data={shown}
          keyExtractor={(c) => c.code}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={30}
          renderItem={({ item }) => {
            const isSelected = item.code === selected;
            return (
              <TouchableOpacity
                style={styles.row}
                onPress={() => setSelected(item.code)}
                accessibilityState={{ selected: isSelected }}
              >
                <Text style={[styles.rowText, isSelected && styles.rowSelected]}>{item.name}</Text>
                {isSelected && <Ionicons name="checkmark-circle" size={22} color={colors.primary} />}
              </TouchableOpacity>
            );
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
  },
  title: {
    fontSize: fontSize.lg,
    fontWeight: '600',
    color: colors.text,
  },
  cancelText: {
    fontSize: fontSize.md,
    color: colors.textSecondary,
  },
  addText: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.primary,
  },
  disabledText: {
    color: colors.textTertiary,
  },
  note: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  search: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    fontSize: fontSize.md,
    color: colors.text,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowText: {
    fontSize: fontSize.md,
    color: colors.text,
  },
  rowSelected: {
    color: colors.primary,
    fontWeight: '600',
  },
});
