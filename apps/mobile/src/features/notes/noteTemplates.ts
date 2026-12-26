import {
  createBlock,
  serializeBlocksToMarkdown,
  type NoteBlock,
} from './noteBlocks';
import { createDefaultDatabase } from './database/noteDatabaseTypes';
import {
  createPageProperty,
  type NotePageMeta,
} from './noteDocument';

export type NoteTemplateId =
  | 'university_hub'
  | 'personal_home'
  | 'journaling_3min'
  | 'weekly_review'
  | 'meeting_notes'
  | 'project_spec';

export interface NoteTemplateDefinition {
  id: NoteTemplateId;
  title: string;
  subtitle: string;
  icon: string;
  iconColor: string;
  coverPreset: string;
  tags: string[];
  previewChips: string[];
}

export const NOTE_TEMPLATES: readonly NoteTemplateDefinition[] = [
  {
    id: 'university_hub',
    title: 'Hub Universidad (Udla)',
    subtitle: 'Centro académico con evaluaciones en vivo, calendario académico y apuntes por ramo',
    icon: 'GraduationCap',
    iconColor: '#EA580C',
    coverPreset: 'amber-campus',
    tags: ['Universidad', 'Hub'],
    previewChips: ['Universidad en vivo', 'Base Académica', 'Portada'],
  },
  {
    id: 'personal_home',
    title: 'Dashboard Personal (Home)',
    subtitle: 'Página principal estilo Notion en 2 columnas con agenda, tareas y hábitos en vivo',
    icon: 'Home',
    iconColor: '#FA6B6B',
    coverPreset: 'titanium-slate',
    tags: ['Home', 'Hub'],
    previewChips: ['2 Columnas', 'Agenda viva', 'Tareas & Hábitos'],
  },
  {
    id: 'journaling_3min',
    title: 'Journaling 3 min',
    subtitle: 'Claridad mental rápida: gratitud, prioridad única y cierre del día',
    icon: 'Lightbulb',
    iconColor: '#D97706',
    coverPreset: 'warm-sand',
    tags: ['Journaling', 'Diario'],
    previewChips: ['Callout Enfoque', 'Checklist x3', 'Reflexión'],
  },
  {
    id: 'weekly_review',
    title: 'Revisión Semanal',
    subtitle: 'Balance semanal con victorias, aprendizajes y Top 3 accionables',
    icon: 'Compass',
    iconColor: '#2563EB',
    coverPreset: 'ocean-dusk',
    tags: ['Revisión', 'Semanal'],
    previewChips: ['Logros H2', 'Toggle', 'Top 3 → Hoy'],
  },
  {
    id: 'meeting_notes',
    title: 'Nota de Reunión',
    subtitle: 'Contexto en caja destacada, tabla de acuerdos y tareas listas para enviar',
    icon: 'Briefcase',
    iconColor: '#9333EA',
    coverPreset: 'violet-aurora',
    tags: ['Reunión', 'Trabajo'],
    previewChips: ['Contexto', 'Tabla Acuerdos', 'Checklist'],
  },
  {
    id: 'project_spec',
    title: 'Proyecto / Spec',
    subtitle: 'Especificación técnica con base de tareas Kanban, código e hitos',
    icon: 'Rocket',
    iconColor: '#10B981',
    coverPreset: 'emerald-mist',
    tags: ['Proyecto', 'Spec'],
    previewChips: ['Base Kanban', 'Código', 'Propiedades'],
  },
];

function formatShortTodayLabel(): string {
  try {
    return new Date().toLocaleDateString('es-CL', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return 'Hoy';
  }
}

export function instantiateNoteTemplate(templateId: NoteTemplateId): {
  title: string;
  icon: string;
  tags: string[];
  meta: NotePageMeta;
  blocks: NoteBlock[];
  contentMarkdown: string;
} {
  const dateLabel = formatShortTodayLabel();
  let title = 'Nueva Nota';
  let icon = 'FileText';
  let tags = ['Notas'];
  let meta: NotePageMeta = {};
  let blocks: NoteBlock[] = [];

  switch (templateId) {
    case 'university_hub':
      title = 'Udla · Semestre';
      icon = 'GraduationCap';
      tags = ['Universidad', 'Hub'];
      meta = {
        cover: { type: 'gradient', value: 'amber-campus', positionY: 50 },
        iconStyle: { kind: 'vector', value: 'GraduationCap', color: '#EA580C' },
        fullWidth: true,
        pageKind: 'hub',
        properties: [
          { ...createPageProperty('status', 'Estado'), value: 'En curso' },
          createPageProperty('date', 'Inicio semestre'),
        ],
      };
      blocks = [
        createBlock('callout', {
          tone: 'focus',
          text: 'Centro académico conectado en tiempo real a tus ramos, evaluaciones y calendario de Organiza.',
        }),
        createBlock('h2', { text: 'Ramos y Evaluaciones en vivo' }),
        createBlock('live_widget', {
          liveWidget: {
            kind: 'university_board',
            title: 'Universidad en vivo',
          },
        }),
        createBlock('h2', { text: 'Calendario Académico & Entregas' }),
        createBlock('database', {
          database: createDefaultDatabase('academic', 'table'),
        }),
        createBlock('toggle', {
          text: 'Apuntes rápidos y recursos del semestre',
          isOpen: true,
          children: [
            createBlock('paragraph', { text: '• Portal académico, bibliografía y horarios clave.' }),
          ],
        }),
      ];
      break;

    case 'personal_home':
      title = 'Home';
      icon = 'Home';
      tags = ['Home', 'Hub'];
      meta = {
        cover: { type: 'gradient', value: 'titanium-slate', positionY: 50 },
        iconStyle: { kind: 'vector', value: 'Home', color: '#FA6B6B' },
        fullWidth: true,
        pageKind: 'hub',
        properties: [
          { ...createPageProperty('status', 'Foco'), value: 'En curso' },
        ],
      };
      blocks = [
        createBlock('callout', {
          tone: 'idea',
          text: 'Tu panel central estilo Notion: consulta tus próximos eventos, completa tareas y navega tus áreas clave.',
        }),
        createBlock('columns', {
          columns: [
            [
              createBlock('live_widget', {
                liveWidget: {
                  kind: 'upcoming_events',
                  title: 'Próximos eventos',
                  daysAhead: 14,
                },
              }),
            ],
            [
              createBlock('live_widget', {
                liveWidget: {
                  kind: 'today_tasks',
                  title: 'Tareas de Hoy',
                },
              }),
            ],
          ],
        }),
        createBlock('live_widget', {
          liveWidget: {
            kind: 'habits_today',
            title: 'Hábitos de hoy',
          },
        }),
      ];
      break;

    case 'journaling_3min':
      title = `Journaling · ${dateLabel}`;
      icon = 'Lightbulb';
      tags = ['Journaling', 'Diario'];
      meta = {
        cover: { type: 'gradient', value: 'warm-sand', positionY: 50 },
        iconStyle: { kind: 'vector', value: 'Lightbulb', color: '#D97706' },
        properties: [createPageProperty('date', 'Fecha')],
      };
      blocks = [
        createBlock('callout', {
          tone: 'focus',
          text: 'Intención del día: ¿Cuál es la única cosa que hará que hoy valga la pena?',
        }),
        createBlock('h2', { text: '3 cosas por las que agradezco hoy' }),
        createBlock('checklist', { text: 'Salud, energía y claridad para avanzar' }),
        createBlock('checklist', { text: 'Un avance concreto en mis proyectos' }),
        createBlock('checklist', { text: 'Momento de calma o descanso consciente' }),
        createBlock('h2', { text: 'Nota rápida de mentalidad' }),
        createBlock('quote', {
          text: 'Hoy suelto distracciones y ejecuto con foco total en bloques cortos.',
        }),
      ];
      break;

    case 'weekly_review':
      title = `Revisión Semanal · ${dateLabel}`;
      icon = 'Compass';
      tags = ['Revisión', 'Semanal'];
      meta = {
        cover: { type: 'gradient', value: 'ocean-dusk', positionY: 50 },
        iconStyle: { kind: 'vector', value: 'Compass', color: '#2563EB' },
        properties: [
          createPageProperty('date', 'Semana'),
          { ...createPageProperty('status', 'Estado'), value: 'En curso' },
        ],
      };
      blocks = [
        createBlock('h2', { text: 'Victorias de la semana' }),
        createBlock('paragraph', { text: '• Lo que salió mejor de lo esperado:' }),
        createBlock('toggle', {
          text: 'Reflexión profunda y bloqueos detectados',
          isOpen: true,
          children: [
            createBlock('callout', {
              tone: 'idea',
              text: 'Aprendizaje clave / Ajuste para la próxima semana:',
            }),
          ],
        }),
        createBlock('h2', { text: 'Top 3 Prioridades (desliza a la derecha → Hoy)' }),
        createBlock('checklist', { text: 'Prioridad #1 de alto impacto' }),
        createBlock('checklist', { text: 'Prioridad #2 pendiente importante' }),
        createBlock('checklist', { text: 'Prioridad #3 orden / cierre' }),
      ];
      break;

    case 'meeting_notes':
      title = `Reunión · ${dateLabel}`;
      icon = 'Briefcase';
      tags = ['Reunión', 'Trabajo'];
      meta = {
        cover: { type: 'gradient', value: 'violet-aurora', positionY: 50 },
        iconStyle: { kind: 'vector', value: 'Briefcase', color: '#9333EA' },
        properties: [
          createPageProperty('date', 'Fecha'),
          { ...createPageProperty('status', 'Estado'), value: 'En curso' },
        ],
      };
      blocks = [
        createBlock('callout', {
          tone: 'info',
          text: 'Participantes & Objetivo: Definir alcance, responsables y fechas.',
        }),
        createBlock('h2', { text: 'Puntos tratados & Acuerdos' }),
        createBlock('table', {
          tableHeader: true,
          tableRows: [
            ['Tema', 'Acuerdo', 'Responsable'],
            ['Alcance inicial', '', ''],
            ['Siguiente entrega', '', ''],
          ],
        }),
        createBlock('h2', { text: 'Próximos pasos (envía directo a Hoy)' }),
        createBlock('checklist', { text: 'Enviar resumen y confirmar entregables' }),
        createBlock('checklist', { text: 'Agendar seguimiento en calendario' }),
      ];
      break;

    case 'project_spec':
      title = 'Spec de Proyecto';
      icon = 'Rocket';
      tags = ['Proyecto', 'Spec'];
      meta = {
        cover: { type: 'gradient', value: 'emerald-mist', positionY: 50 },
        iconStyle: { kind: 'vector', value: 'Rocket', color: '#10B981' },
        fullWidth: true,
        properties: [
          { ...createPageProperty('status', 'Estado'), value: 'En curso' },
          { ...createPageProperty('select', 'Prioridad'), value: 'Alta' },
        ],
      };
      blocks = [
        createBlock('callout', {
          tone: 'focus',
          text: 'Objetivo central: Resolver un problema concreto con latencia cero y diseño mínimo.',
        }),
        createBlock('h2', { text: 'Tablero de Hitos' }),
        createBlock('database', {
          database: createDefaultDatabase('projects', 'board'),
        }),
        createBlock('h2', { text: 'Arquitectura & Notas Técnicas' }),
        createBlock('code', {
          language: 'ts',
          text: '// Define contratos, rutas clave o pseudocódigo aquí\nexport const status = "ready";',
        }),
      ];
      break;
  }

  return {
    title,
    icon,
    tags,
    meta,
    blocks,
    contentMarkdown: serializeBlocksToMarkdown(blocks),
  };
}
