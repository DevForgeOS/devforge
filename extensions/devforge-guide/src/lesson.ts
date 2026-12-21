export type Step = { id: string; title: string; description: string; action?: 'openSearch'; actionLabel?: string };
export type Lesson = { id: string; version: 1; title: string; steps: Step[] };
export type Event = 'next' | 'previous' | 'restart' | 'action';
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 1000;
const keys = (v: Record<string, unknown>, allowed: string[]) => Object.keys(v).every(k => allowed.includes(k));

/** Accept only bounded declarative data and known actions; never accept commands from data. */
export function parseLesson(input: unknown): Lesson {
  if (!record(input) || !keys(input, ['id', 'version', 'title', 'steps']) || input.version !== 1 || !text(input.id) || !/^[a-z0-9-]+$/.test(input.id) || !text(input.title) || !Array.isArray(input.steps) || input.steps.length < 1 || input.steps.length > 30) throw new Error('Invalid guide lesson');
  const ids = new Set<string>();
  const steps = input.steps.map((value: unknown): Step => {
    if (!record(value) || !keys(value, ['id', 'title', 'description', 'action', 'actionLabel']) || !text(value.id) || !/^[a-z0-9-]+$/.test(value.id) || ids.has(value.id) || !text(value.title) || !text(value.description) || (value.action !== undefined && value.action !== 'openSearch') || (value.action !== undefined && !text(value.actionLabel)) || (value.action === undefined && value.actionLabel !== undefined)) throw new Error('Invalid guide step');
    ids.add(value.id);
    return { id: value.id, title: value.title, description: value.description, ...(value.action === 'openSearch' ? { action: value.action, actionLabel: value.actionLabel as string } : {}) };
  });
  return { id: input.id, version: 1, title: input.title, steps };
}

export function transition(lesson: Lesson, current: number, event: unknown): { index: number; command?: string } {
  const index = Number.isInteger(current) && current >= 0 && current < lesson.steps.length ? current : 0;
  switch (event) {
    case 'next': return { index: Math.min(index + 1, lesson.steps.length - 1) };
    case 'previous': return { index: Math.max(index - 1, 0) };
    case 'restart': return { index: 0 };
    case 'action': return lesson.steps[index].action === 'openSearch' ? { index, command: 'workbench.action.replaceInFiles' } : { index };
    default: return { index };
  }
}
