import { describe, expect, it } from 'vitest';
import {
  emptyExercise,
  errorsByField,
  fieldRoot,
  isWellFormedCode,
  move,
  searchOptions,
  storedToForm,
  suggestCode,
  toggle,
  toPayload,
} from './exercise-form';
import type { FormOption } from './exercise-library-api';

const option = (code: string, name: string, active = true): FormOption => ({
  code,
  name,
  description: null,
  active,
  parents: {},
});

const muscles = [
  option('rectus_femoris', 'Rectus Femoris'),
  option('vastus_lateralis', 'Vastus Lateralis'),
  option('knee_flexors', 'Knee Flexors'),
  option('gastrocnemius', 'Gastrocnemius (behind the knee)'),
  option('old_muscle', 'Knee Old', false),
];

describe('searchOptions', () => {
  it('shows nothing until the first letter', () => {
    expect(searchOptions(muscles, '')).toEqual([]);
    expect(searchOptions(muscles, '   ')).toEqual([]);
  });

  it('puts a word starting with the text before one only containing it', () => {
    expect(searchOptions(muscles, 'kn').map((o) => o.code)).toEqual(['knee_flexors', 'gastrocnemius']);
  });

  it('matches any word of the name, the code, and ignores case and spacing', () => {
    expect(searchOptions(muscles, 'LATERALIS').map((o) => o.code)).toEqual(['vastus_lateralis']);
    expect(searchOptions(muscles, 'rectus_').map((o) => o.code)).toEqual(['rectus_femoris']);
    expect(searchOptions(muscles, '  rectus   fem ').map((o) => o.code)).toEqual(['rectus_femoris']);
  });

  it('never offers a retired row or one already picked', () => {
    expect(searchOptions(muscles, 'knee old')).toEqual([]);
    expect(searchOptions(muscles, 'kn', ['knee_flexors']).map((o) => o.code)).toEqual(['gastrocnemius']);
  });

  it('keeps the display order among equal matches, and stops at the limit', () => {
    const many = Array.from({ length: 15 }, (_, i) => option(`m${i}`, `Muscle ${i}`));
    const found = searchOptions(many, 'muscle');
    expect(found).toHaveLength(10);
    expect(found[0].code).toBe('m0');
    expect(searchOptions(many, 'muscle', [], 3)).toHaveLength(3);
  });
});

describe('codes', () => {
  it('suggests a code from the name', () => {
    expect(suggestCode('Dumbbell Goblet Squat')).toBe('dumbbell_goblet_squat');
    expect(suggestCode('  90/90 Hip Switch (Bodyweight) ')).toBe('90_90_hip_switch_bodyweight');
    expect(suggestCode('Café Squat')).toBe('cafe_squat');
    expect(suggestCode('x'.repeat(100))).toHaveLength(80);
  });

  it('knows a well-formed code', () => {
    expect(isWellFormedCode('goblet_squat_2')).toBe(true);
    expect(isWellFormedCode('Goblet')).toBe(false);
    expect(isWellFormedCode('')).toBe(false);
    expect(isWellFormedCode('a'.repeat(81))).toBe(false);
  });
});

describe('the form', () => {
  it('starts with every field present and empty', () => {
    const form = emptyExercise();
    expect(form.exerciseCode).toBe('');
    expect(form.equipment).toEqual([]);
    expect(form.rehabStage).toBeNull();
  });

  it('reads a stored exercise without its status and version, every field present', () => {
    const form = storedToForm({
      exerciseCode: 'wall_sit',
      name: 'Wall Sit',
      status: 'published',
      rowVersion: 4,
      goals: ['strength'],
    });
    expect(form).not.toHaveProperty('status');
    expect(form).not.toHaveProperty('rowVersion');
    expect(form.goals).toEqual(['strength']);
    expect(form.tags).toEqual([]);
  });

  it('cleans text and equipment before sending, and leaves the rest to the service', () => {
    const payload = toPayload({
      ...emptyExercise(),
      exerciseCode: ' wall_sit ',
      name: '  Wall   Sit ',
      tempoNote: '   ',
      coachingCue: ' Back flat ',
      equipment: [{ items: [{ code: 'dumbbell', quantity: 2 }, { code: '' }] }, { items: [{ code: '' }] }],
      complexity: 9,
    });
    expect(payload).toMatchObject({
      exerciseCode: 'wall_sit',
      name: 'Wall Sit',
      tempoNote: null,
      coachingCue: 'Back flat',
      equipment: [{ items: [{ code: 'dumbbell', quantity: 2 }] }],
      complexity: 9,
    });
  });
});

describe('field errors', () => {
  it('pins each error on the input it is about', () => {
    expect(fieldRoot('primaryMuscles[1]')).toBe('primaryMuscles');
    expect(fieldRoot('equipment[0].items[2].quantity')).toBe('equipment');
    expect(fieldRoot('')).toBe('');
    const grouped = errorsByField([
      { field: 'goals', code: 'required_to_publish', message: 'Add a goal.', level: 'error' },
      { field: 'tags[0]', code: 'retired_code', message: 'Home is retired.', level: 'error' },
      { field: 'tags[2]', code: 'unknown_code', message: 'No tag x.', level: 'error' },
      { field: '', code: 'refused_by_database', message: 'Reload.', level: 'error' },
    ]);
    expect(Object.keys(grouped).sort()).toEqual(['', 'goals', 'tags']);
    expect(grouped.tags).toHaveLength(2);
  });
});

describe('lists', () => {
  it('toggles a value in and out', () => {
    expect(toggle(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggle(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('moves an item one place, and not past either end', () => {
    expect(move(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(move(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(move(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });
});
