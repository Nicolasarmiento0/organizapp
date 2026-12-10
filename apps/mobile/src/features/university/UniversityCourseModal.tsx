import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type {
  UniversityCourseColor,
  UniversityCourseRecord,
} from '@organiza/shared/schema';
import {
  Check,
  Folder,
  GraduationCap,
  Trash2,
  X,
} from '../../components/icons';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { MacIconBadge } from '../../components/glass/MacIconBadge';
import { iconMetrics, radii, shadows, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import {
  resolveCoursePalette,
  UNIVERSITY_COLOR_LIST,
} from './universityUtils';
import {
  webModalBackdropSafeStyle,
  webVerticalScrollStyle,
} from '../../utils/webSafeArea';

export interface UniversityCourseModalProps {
  visible: boolean;
  course?: UniversityCourseRecord | null;
  onClose: () => void;
  onSave: (payload: { name: string; color: UniversityCourseColor }) => void;
  onToggleArchive?: (courseId: string) => void;
  onDelete?: (courseId: string) => void;
}

export const UniversityCourseModal: React.FC<UniversityCourseModalProps> = ({
  visible,
  course,
  onClose,
  onSave,
  onToggleArchive,
  onDelete,
}) => {
  const { theme, isDark } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isEditing = Boolean(course);

  const topBackdropPad = Math.max(insets.top + 8, spacing.md);
  const bottomBackdropPad = Math.max(
    insets.bottom + 8,
    Platform.OS === 'ios' ? spacing.xl : spacing.lg
  );
  const availableViewportHeight = Math.max(
    320,
    windowHeight - topBackdropPad - bottomBackdropPad - 12
  );
  const sheetMaxHeight = Math.min(
    Math.round(windowHeight * 0.88),
    availableViewportHeight
  );
  const scrollMaxHeight = Math.max(150, sheetMaxHeight - 178);

  const [name, setName] = useState('');
  const [color, setColor] = useState<UniversityCourseColor>('sand');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const initSessionKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!visible) {
      initSessionKeyRef.current = null;
      return;
    }
    const sessionKey = course ? `edit:${course.id}` : 'new';
    if (initSessionKeyRef.current === sessionKey) return;
    initSessionKeyRef.current = sessionKey;

    setErrorMsg(null);
    setConfirmDelete(false);
    if (course) {
      setName(course.name);
      setColor(course.color);
    } else {
      setName('');
      setColor('blue');
    }
  }, [visible, course]);

  const previewPalette = resolveCoursePalette(color, isDark);

  const handleSubmit = () => {
    const clean = name.trim();
    if (!clean) {
      setErrorMsg('Escribe el nombre del ramo (ej. CLOUD, Análisis de Datos).');
      return;
    }
    onSave({ name: clean, color });
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        enabled={Platform.OS !== 'web'}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[
          styles.backdrop,
          {
            paddingTop: topBackdropPad,
            paddingBottom: bottomBackdropPad,
            backgroundColor: isDark
              ? 'rgba(5, 7, 10, 0.74)'
              : 'rgba(15, 17, 21, 0.30)',
          },
          webModalBackdropSafeStyle,
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <LiquidGlassCard
          variant="floating"
          intensity={85}
          style={[styles.sheetContainer, { maxHeight: sheetMaxHeight }]}
          contentStyle={styles.sheetContent}
        >
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <MacIconBadge
                icon={GraduationCap}
                module="reminders"
                containerSize={36}
                size={18}
              />
              <View style={styles.headerTitleCol}>
                <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>
                  {isEditing ? 'Editar Ramo' : 'Nuevo Ramo'}
                </Text>
                <Text
                  style={[styles.sheetSubtitle, { color: theme.textSecondary }]}
                >
                  Columna del tablero Por Ramo estilo Notion
                </Text>
              </View>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeButton, { backgroundColor: theme.pillBg }]}
              hitSlop={10}
            >
              <X
                size={18}
                color={theme.textSecondary}
                strokeWidth={iconMetrics.strokeWidth}
              />
            </Pressable>
          </View>

          <ScrollView
            style={[
              styles.formScrollView,
              { maxHeight: scrollMaxHeight },
              webVerticalScrollStyle,
            ]}
            showsVerticalScrollIndicator
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.formBody}
          >
            {/* Vista previa del badge del ramo */}
            <View
              style={[
                styles.previewBox,
                {
                  backgroundColor: previewPalette.columnBg,
                  borderColor: previewPalette.columnBorder,
                },
              ]}
            >
              <View
                style={[
                  styles.previewPill,
                  { backgroundColor: previewPalette.pillBg },
                ]}
              >
                <Text
                  style={[
                    styles.previewPillText,
                    { color: previewPalette.pillText },
                  ]}
                  numberOfLines={1}
                >
                  {name.trim() || 'Nombre del Ramo'}
                </Text>
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Nombre del ramo
              </Text>
              <TextInput
                value={name}
                onChangeText={(val) => {
                  setName(val);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Ej. INTERNET OF THINGS, CLOUD, Práctica Laboral..."
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.glassBorder,
                    color: theme.textPrimary,
                  },
                ]}
                returnKeyType="done"
                onSubmitEditing={handleSubmit}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Color de columna
              </Text>
              <View style={styles.colorRow}>
                {UNIVERSITY_COLOR_LIST.map((item) => {
                  const selected = color === item.key;
                  const itemPal = resolveCoursePalette(item.key, isDark);
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => setColor(item.key)}
                      style={[
                        styles.colorChip,
                        {
                          backgroundColor: itemPal.pillBg,
                          borderColor: selected
                            ? item.swatch
                            : itemPal.columnBorder,
                          borderWidth: selected ? 2 : 1,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.colorDot,
                          { backgroundColor: item.swatch },
                        ]}
                      />
                      <Text
                        style={[styles.colorLabel, { color: itemPal.pillText }]}
                      >
                        {item.label}
                      </Text>
                      {selected ? (
                        <Check
                          size={12}
                          color={itemPal.pillText}
                          strokeWidth={2.5}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {errorMsg ? (
              <View
                style={[
                  styles.errorBanner,
                  { backgroundColor: theme.dangerSoft },
                ]}
              >
                <Text style={[styles.errorText, { color: theme.danger }]}>
                  {errorMsg}
                </Text>
              </View>
            ) : null}

            {/* Acciones de archivo y eliminación al editar */}
            {isEditing && course ? (
              <View style={styles.dangerActionsRow}>
                {onToggleArchive ? (
                  <Pressable
                    onPress={() => {
                      onToggleArchive(course.id);
                      onClose();
                    }}
                    style={({ pressed }) => [
                      styles.secondaryActionBtn,
                      {
                        backgroundColor: theme.pillBg,
                        borderColor: theme.glassBorder,
                      },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Folder
                      size={14}
                      color={theme.textSecondary}
                      strokeWidth={2}
                    />
                    <Text
                      style={[
                        styles.secondaryActionText,
                        { color: theme.textPrimary },
                      ]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {course.isArchived
                        ? 'Restaurar ramo'
                        : 'Archivar semestre'}
                    </Text>
                  </Pressable>
                ) : null}

                {onDelete ? (
                  <Pressable
                    onPress={() => {
                      if (!confirmDelete) {
                        setConfirmDelete(true);
                        return;
                      }
                      onDelete(course.id);
                      onClose();
                    }}
                    style={({ pressed }) => [
                      styles.secondaryActionBtn,
                      {
                        backgroundColor: theme.dangerSoft,
                        borderColor: confirmDelete
                          ? theme.danger
                          : theme.glassBorder,
                      },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Trash2 size={14} color={theme.danger} strokeWidth={2} />
                    <Text
                      style={[
                        styles.secondaryActionText,
                        { color: theme.danger },
                      ]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {confirmDelete ? 'Confirmar borrar' : 'Eliminar'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.footerRow}>
            <Pressable
              onPress={onClose}
              style={[
                styles.cancelBtn,
                {
                  backgroundColor: theme.pillBg,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <Text
                style={[styles.cancelBtnText, { color: theme.textSecondary }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                Cancelar
              </Text>
            </Pressable>
            <Pressable
              onPress={handleSubmit}
              style={({ pressed }) => [
                styles.saveBtn,
                { backgroundColor: theme.accentPrimary },
                pressed && { opacity: 0.88 },
              ]}
            >
              <Text
                style={[
                  styles.saveBtnText,
                  { color: theme.accentPrimaryText },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {isEditing ? 'Guardar cambios' : 'Crear ramo'}
              </Text>
            </Pressable>
          </View>
        </LiquidGlassCard>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end',
    paddingHorizontal: spacing.md,
    paddingBottom: Platform.OS === 'ios' ? spacing.xxl : spacing.lg,
  },
  sheetContainer: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    borderRadius: radii.xl,
    maxHeight: '88%',
    ...shadows.modal,
  },
  sheetContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  headerTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  sheetTitle: {
    fontSize: 16,
    ...typography.cardTitle,
  },
  sheetSubtitle: {
    fontSize: 12,
    ...typography.caption,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  formScrollView: {
    flexShrink: 1,
    minHeight: 0,
  },
  formBody: {
    gap: spacing.md,
    paddingBottom: spacing.xs,
  },
  previewBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    alignItems: 'flex-start',
  },
  previewPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    maxWidth: '100%',
    minWidth: 0,
    overflow: 'hidden',
  },
  previewPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    minWidth: 0,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    height: 44,
    fontSize: Platform.OS === 'web' ? 16 : 14,
  },
  colorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  colorChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  colorDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  colorLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  errorBanner: {
    borderRadius: radii.squircle,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  dangerActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingTop: 4,
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  secondaryActionText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    paddingTop: 4,
  },
  cancelBtn: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 16,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  saveBtn: {
    borderRadius: radii.pill,
    paddingHorizontal: 18,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
});

export default UniversityCourseModal;
