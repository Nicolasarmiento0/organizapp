import React, { useEffect, useMemo, useState } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { UniversityCourseRecord } from '@organiza/shared/schema';
import {
  ArrowUpRight,
  Calendar,
  Check,
  GraduationCap,
  Hash,
  Link,
  Plus,
  Sparkles,
  TagPrice,
  X,
} from '../../components/icons';
import { radii, spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { localStore, subscribeDatabaseChanges } from '../../db/client';
import { resolveCoursePalette } from '../university/universityUtils';
import {
  createPageProperty,
  PAGE_PROPERTY_STATUS_OPTIONS,
  PAGE_PROPERTY_TEMPLATES,
  type NotePageProperty,
  type NotePagePropertyType,
} from './noteDocument';

export interface NotePropertiesPanelProps {
  properties: NotePageProperty[];
  onChangeProperties: (next: NotePageProperty[]) => void;
}

const STATUS_BADGE_COLORS: Record<string, { bg: string; text: string }> = {
  Borrador: { bg: 'rgba(100,116,139,0.14)', text: '#64748B' },
  'En curso': { bg: 'rgba(37,99,235,0.14)', text: '#2563EB' },
  Revisar: { bg: 'rgba(217,119,6,0.15)', text: '#D97706' },
  Listo: { bg: 'rgba(16,185,129,0.15)', text: '#10B981' },
  Archivado: { bg: 'rgba(100,116,139,0.12)', text: '#94A3B8' },
  Alta: { bg: 'rgba(250,107,107,0.16)', text: '#FA6B6B' },
  Media: { bg: 'rgba(217,119,6,0.15)', text: '#D97706' },
  Baja: { bg: 'rgba(100,116,139,0.14)', text: '#64748B' },
};

export const NotePropertiesPanel: React.FC<NotePropertiesPanelProps> = ({
  properties,
  onChangeProperties,
}) => {
  const { theme, isDark } = useTheme();
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [tagDraftByPropId, setTagDraftByPropId] = useState<Record<string, string>>({});

  const [dbTick, setDbTick] = useState(0);

  useEffect(() => {
    return subscribeDatabaseChanges(() => setDbTick((t) => t + 1));
  }, []);

  const universityCourses: UniversityCourseRecord[] = useMemo(() => {
    void dbTick;
    return localStore.getUniversityCourses(false);
  }, [dbTick]);

  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.07)'
    : 'rgba(15, 17, 21, 0.07)';

  const handleAddProperty = (type: NotePagePropertyType) => {
    const created = createPageProperty(type);
    onChangeProperties([...properties, created]);
    setAddMenuOpen(false);
  };

  const updateProp = (id: string, patch: Partial<NotePageProperty>) => {
    onChangeProperties(
      properties.map((p) => (p.id === id ? { ...p, ...patch } : p))
    );
  };

  const removeProp = (id: string) => {
    onChangeProperties(properties.filter((p) => p.id !== id));
  };

  const cycleChoice = (prop: NotePageProperty) => {
    const options =
      prop.options && prop.options.length > 0
        ? prop.options
        : prop.type === 'status'
          ? [...PAGE_PROPERTY_STATUS_OPTIONS]
          : ['Alta', 'Media', 'Baja'];
    const current = typeof prop.value === 'string' ? prop.value : '';
    const idx = options.indexOf(current);
    const next = options[(idx + 1) % options.length] ?? options[0] ?? '';
    updateProp(prop.id, { value: next });
  };

  const cycleCourse = (prop: NotePageProperty) => {
    if (universityCourses.length === 0) return;
    const currentId = typeof prop.value === 'string' ? prop.value : null;
    const idx = universityCourses.findIndex((c) => c.id === currentId);
    const nextCourse = universityCourses[(idx + 1) % universityCourses.length];
    updateProp(prop.id, { value: nextCourse ? nextCourse.id : null });
  };

  if (properties.length === 0 && !addMenuOpen) {
    return null;
  }

  return (
    <View style={[styles.container, { borderBottomColor: subtleBorder }]}>
      {properties.map((prop) => {
        const badgeStyle =
          typeof prop.value === 'string' ? STATUS_BADGE_COLORS[prop.value] : undefined;

        const linkedCourse =
          prop.type === 'course_ref' && typeof prop.value === 'string'
            ? universityCourses.find((c) => c.id === prop.value) ?? null
            : null;
        const coursePalette = linkedCourse
          ? resolveCoursePalette(linkedCourse.color, isDark)
          : null;

        return (
          <View key={prop.id} style={styles.propRow}>
            {/* Nombre de propiedad */}
            <View style={styles.propNameCol}>
              {prop.type === 'date' ? (
                <Calendar size={13} color={theme.textMuted} />
              ) : prop.type === 'course_ref' ? (
                <GraduationCap size={13} color="#EA580C" />
              ) : prop.type === 'url' ? (
                <Link size={13} color={theme.textMuted} strokeWidth={2} />
              ) : prop.type === 'number' ? (
                <Hash size={13} color={theme.textMuted} strokeWidth={2} />
              ) : prop.type === 'multi_select' ? (
                <TagPrice size={13} color={theme.textMuted} />
              ) : (
                <Sparkles size={13} color={theme.textMuted} />
              )}
              <TextInput
                value={prop.name}
                onChangeText={(txt) => updateProp(prop.id, { name: txt })}
                style={[styles.propNameInput, { color: theme.textMuted }]}
                placeholder="Propiedad"
                placeholderTextColor={theme.textMuted}
              />
            </View>

            {/* Valor de propiedad */}
            <View style={styles.propValueCol}>
              {prop.type === 'status' || prop.type === 'select' ? (
                <Pressable
                  onPress={() => cycleChoice(prop)}
                  style={[
                    styles.choiceChip,
                    {
                      backgroundColor: badgeStyle?.bg ?? theme.pillBg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      { color: badgeStyle?.text ?? theme.textPrimary },
                    ]}
                  >
                    {typeof prop.value === 'string' && prop.value
                      ? prop.value
                      : 'Seleccionar'}
                  </Text>
                </Pressable>
              ) : prop.type === 'course_ref' ? (
                <Pressable
                  onPress={() => cycleCourse(prop)}
                  style={[
                    styles.choiceChip,
                    {
                      backgroundColor: coursePalette
                        ? coursePalette.pillBg
                        : theme.pillBg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      {
                        color: coursePalette
                          ? coursePalette.pillText
                          : theme.textMuted,
                      },
                    ]}
                  >
                    {linkedCourse
                      ? linkedCourse.name
                      : universityCourses.length > 0
                        ? 'Elegir ramo...'
                        : 'Sin ramos aún'}
                  </Text>
                </Pressable>
              ) : prop.type === 'checkbox' ? (
                <Pressable
                  onPress={() => updateProp(prop.id, { value: !prop.value })}
                  style={[
                    styles.checkboxBox,
                    {
                      backgroundColor: prop.value
                        ? theme.accentPrimary
                        : 'transparent',
                      borderColor: prop.value
                        ? theme.accentPrimary
                        : theme.textMuted,
                    },
                  ]}
                >
                  {prop.value ? (
                    <Check size={12} color="#FFFFFF" strokeWidth={2.5} />
                  ) : null}
                </Pressable>
              ) : prop.type === 'multi_select' ? (
                <View style={styles.tagsWrap}>
                  {(Array.isArray(prop.value) ? prop.value : []).map((tag) => (
                    <Pressable
                      key={tag}
                      onPress={() =>
                        updateProp(prop.id, {
                          value: (Array.isArray(prop.value) ? prop.value : []).filter(
                            (t) => t !== tag
                          ),
                        })
                      }
                      style={[
                        styles.miniTag,
                        { backgroundColor: theme.pillBg, borderColor: subtleBorder },
                      ]}
                    >
                      <Text style={[styles.miniTagText, { color: theme.textPrimary }]}>
                        {tag} ×
                      </Text>
                    </Pressable>
                  ))}
                  <TextInput
                    value={tagDraftByPropId[prop.id] ?? ''}
                    onChangeText={(txt) =>
                      setTagDraftByPropId((prev) => ({ ...prev, [prop.id]: txt }))
                    }
                    onSubmitEditing={() => {
                      const clean = (tagDraftByPropId[prop.id] ?? '').trim();
                      if (!clean) return;
                      const current = Array.isArray(prop.value) ? prop.value : [];
                      if (!current.includes(clean)) {
                        updateProp(prop.id, { value: [...current, clean] });
                      }
                      setTagDraftByPropId((prev) => ({ ...prev, [prop.id]: '' }));
                    }}
                    placeholder="+ etiqueta"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.inlineValueInput, { color: theme.textPrimary, minWidth: 74 }]}
                  />
                </View>
              ) : prop.type === 'url' ? (
                <View style={styles.urlValueRow}>
                  <TextInput
                    value={typeof prop.value === 'string' ? prop.value : ''}
                    onChangeText={(txt) => updateProp(prop.id, { value: txt })}
                    placeholder="https://..."
                    placeholderTextColor={theme.textMuted}
                    autoCapitalize="none"
                    style={[styles.inlineValueInput, { color: theme.accentPrimaryLink }]}
                  />
                  {typeof prop.value === 'string' && prop.value.startsWith('http') ? (
                    <Pressable
                      onPress={() => void Linking.openURL(String(prop.value))}
                      hitSlop={6}
                    >
                      <ArrowUpRight size={13} color={theme.accentPrimaryLink} strokeWidth={2} />
                    </Pressable>
                  ) : null}
                </View>
              ) : (
                <TextInput
                  value={prop.value !== null && prop.value !== undefined ? String(prop.value) : ''}
                  onChangeText={(txt) =>
                    updateProp(prop.id, {
                      value:
                        prop.type === 'number'
                          ? txt.trim() === ''
                            ? null
                            : Number(txt) || txt
                          : txt,
                    })
                  }
                  placeholder={prop.type === 'date' ? 'YYYY-MM-DD' : 'Vacío'}
                  placeholderTextColor={theme.textMuted}
                  style={[styles.inlineValueInput, { color: theme.textPrimary }]}
                />
              )}
            </View>

            <Pressable
              onPress={() => removeProp(prop.id)}
              hitSlop={6}
              accessibilityLabel={`Eliminar propiedad ${prop.name}`}
              style={styles.removeBtn}
            >
              <X size={12} color={theme.textMuted} strokeWidth={2} />
            </Pressable>
          </View>
        );
      })}

      {/* Agregar nueva propiedad */}
      <View style={styles.addPropWrap}>
        <Pressable
          onPress={() => setAddMenuOpen((prev) => !prev)}
          style={styles.addPropTrigger}
        >
          <Plus size={12} color={theme.textMuted} strokeWidth={2} />
          <Text style={[styles.addPropText, { color: theme.textMuted }]}>
            Añadir propiedad
          </Text>
        </Pressable>

        {addMenuOpen ? (
          <View style={styles.addMenuPills}>
            {PAGE_PROPERTY_TEMPLATES.map((tpl) => (
              <Pressable
                key={tpl.type}
                onPress={() => handleAddProperty(tpl.type)}
                style={[
                  styles.addMenuPill,
                  {
                    backgroundColor: theme.cardElevated,
                    borderColor: subtleBorder,
                  },
                ]}
              >
                <Text style={[styles.addMenuPillText, { color: theme.textPrimary }]}>
                  + {tpl.label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingBottom: 12,
    borderBottomWidth: 1,
    gap: 6,
  },
  propRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 30,
  },
  propNameCol: {
    width: 132,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  propNameInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 12.5,
    fontWeight: '500',
    paddingVertical: 2,
  },
  propValueCol: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  choiceChip: {
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  choiceChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  checkboxBox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  miniTag: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
  },
  miniTagText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  urlValueRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inlineValueInput: {
    flex: 1,
    minWidth: 0,
    fontSize: Platform.OS === 'web' ? 13.5 : 13,
    paddingVertical: 2,
  },
  removeBtn: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.65,
  },
  addPropWrap: {
    gap: 8,
    marginTop: 2,
  },
  addPropTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingVertical: 3,
  },
  addPropText: {
    fontSize: 12,
    fontWeight: '500',
  },
  addMenuPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  addMenuPill: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  addMenuPillText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
});

export default NotePropertiesPanel;
