import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { ChoiceSelect, ChoiceToggles, ErrorBanner, Field, GroupLabel, StatusTag } from './FormBits';
import { EquipmentEditor } from './EquipmentEditor';
import { SearchPicker } from './SearchPicker';
import { SubstitutePicker } from './SubstitutePicker';
import { Button } from '../../primitives/Button';
import { fieldClass, fieldErrorClass } from '../../primitives/field-styles';
import { useModalDialog } from '../../../hooks/useModalDialog';
import { CmsApiError, type CmsFieldError } from '../../../lib/cms-api';
import {
  emptyExercise,
  errorsByField,
  isWellFormedCode,
  storedToForm,
  suggestCode,
  toggle,
  toPayload,
} from '../../../lib/exercise-form';
import {
  checkIdentity,
  createExercise,
  getExercise,
  LOAD_MODES,
  METRIC_REQUIREMENTS,
  PRIMARY_METRICS,
  setExerciseStatus,
  updateExercise,
  validateExercise,
  type ExerciseForm,
  type ExerciseStatus,
  type FormOption,
  type FormOptions,
  type IdentityCheck,
  type StoredExercise,
} from '../../../lib/exercise-library-api';
import { cn } from '../../../lib/utils';

/** Wait this long after the last key before asking whether a code or name is free. */
const CHECK_DELAY_MS = 400;

/** What the modal is for: a new exercise, or an existing one by its code. */
export type ExerciseModalTarget = { kind: 'create' } | { kind: 'edit'; exerciseCode: string };

/** The stored exercise the form was opened from (or last saved as). */
interface Stored {
  exerciseCode: string;
  status: ExerciseStatus;
  rowVersion: number;
  /** The form as saved, to tell whether anything changed since. */
  snapshot: string;
}

const LABELS: Record<string, string> = {
  required: 'Required',
  optional: 'Optional',
  band: 'Band level instead of weight',
  assistance: 'Assistance (kg of help)',
  LOAD: 'Load',
  REPS: 'Reps',
  TIME: 'Time',
  DISTANCE: 'Distance',
};

/** An exercise as read for the form, with what it still needs to publish. */
type Loaded = { exercise: StoredExercise; warnings: CmsFieldError[] } | { error: string };

/** Read an exercise and ask the service what publishing it would still need. */
async function readExercise(code: string): Promise<Loaded> {
  try {
    const exercise = await getExercise(code);
    const report = await validateExercise(toPayload(storedToForm(exercise)), exercise.exerciseCode);
    return { exercise, warnings: report.warnings };
  } catch (caught) {
    return { error: caught instanceof Error ? caught.message : 'The exercise could not be loaded.' };
  }
}

/** Fixed lists the service defines, as dropdown options. */
function fixedOptions(values: readonly string[]): FormOption[] {
  return values.map((v) => ({ code: v, name: LABELS[v] ?? v, description: null, active: true, parents: {} }));
}

/**
 * Add or edit an exercise, in a modal over the list. Saving keeps the modal
 * open, with what the draft still needs to publish listed; Publish saves
 * first. The service is the one judge: its errors show under each field, and
 * a save from a stale copy offers to reload.
 */
export function ExerciseFormModal({
  target,
  options,
  onClose,
  onChanged,
}: {
  target: ExerciseModalTarget;
  options: FormOptions;
  onClose: () => void;
  /** Something was written: the list should reload. */
  onChanged: () => void;
}) {
  const [values, setValues] = useState<ExerciseForm>(emptyExercise);
  const [stored, setStored] = useState<Stored | null>(null);
  const [isLoading, setIsLoading] = useState(target.kind === 'edit');
  const [loadError, setLoadError] = useState<string>();
  const [errors, setErrors] = useState<CmsFieldError[]>([]);
  const [warnings, setWarnings] = useState<CmsFieldError[]>([]);
  const [banner, setBanner] = useState<{ message: string; isStale?: boolean }>();
  const [notice, setNotice] = useState<string>();
  const [isCodeEdited, setIsCodeEdited] = useState(target.kind === 'edit');
  const [identity, setIdentity] = useState<IdentityCheck | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const dialogRef = useModalDialog(() => {
    if (!isSaving) onClose();
  });
  const nameRef = useRef<HTMLInputElement>(null);

  // `showModal` focuses the first button (Close); a new exercise starts at its
  // name instead. Runs after the dialog's own effect, so it wins.
  useEffect(() => {
    if (target.kind === 'create') nameRef.current?.focus();
  }, [target.kind]);

  const list = (master: string): FormOption[] => options.masters[master] ?? [];
  // An error replaces the warning it repeats ("Add a goal" as both).
  const byField = useMemo(() => {
    const refused = new Set(errors.map((e) => `${e.field}:${e.code}`));
    return errorsByField([...errors, ...warnings.filter((w) => !refused.has(`${w.field}:${w.code}`))]);
  }, [errors, warnings]);
  const fieldErrors = (field: string) => byField[field];
  const hasError = (field: string) => (byField[field] ?? []).some((e) => e.level === 'error');
  const isDirty = stored === null || JSON.stringify(toPayload(values)) !== stored.snapshot;
  const isCodeLocked = stored !== null && stored.status !== 'draft';

  /** Show a freshly read exercise, or why it could not be read. */
  const applyLoaded = (loaded: Loaded) => {
    setIsLoading(false);
    if ('error' in loaded) {
      setLoadError(loaded.error);
      return;
    }
    const form = storedToForm(loaded.exercise);
    setValues(form);
    setStored({
      exerciseCode: loaded.exercise.exerciseCode,
      status: loaded.exercise.status,
      rowVersion: loaded.exercise.rowVersion,
      snapshot: JSON.stringify(toPayload(form)),
    });
    setErrors([]);
    setBanner(undefined);
    setWarnings(loaded.warnings);
  };

  /** Drop the unsaved changes and read the saved version again. */
  const reload = (code: string) => {
    setIsLoading(true);
    setLoadError(undefined);
    void readExercise(code).then(applyLoaded);
  };

  useEffect(() => {
    if (target.kind !== 'edit') return;
    let isLive = true;
    void readExercise(target.exerciseCode).then((loaded) => isLive && applyLoaded(loaded));
    return () => {
      isLive = false;
    };
    // Reads once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Is the code, is the name, free? Asked while the expert types.
  useEffect(() => {
    const code = values.exerciseCode.trim();
    const name = values.name.trim();
    if (code === '' && name === '') return;
    let isLive = true;
    const timer = setTimeout(() => {
      checkIdentity({
        code: code || undefined,
        name: name || undefined,
        currentCode: stored?.exerciseCode,
      }).then(
        (result) => isLive && setIdentity(result),
        () => undefined,
      );
    }, CHECK_DELAY_MS);
    return () => {
      isLive = false;
      clearTimeout(timer);
    };
  }, [values.exerciseCode, values.name, stored?.exerciseCode]);

  const update = <K extends keyof ExerciseForm>(field: K, value: ExerciseForm[K]) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => current.filter((e) => !e.field.startsWith(field)));
    setNotice(undefined);
  };

  const updateName = (name: string) => {
    setValues((current) => ({
      ...current,
      name,
      // The code follows the name on a new exercise until the expert edits it.
      exerciseCode: isCodeEdited ? current.exerciseCode : suggestCode(name),
    }));
    setErrors((current) => current.filter((e) => e.field !== 'name' && e.field !== 'exerciseCode'));
    setNotice(undefined);
  };

  /** Show what the service refused, where it belongs. */
  const showFailure = (caught: unknown, fallback: string) => {
    if (!(caught instanceof CmsApiError)) {
      setBanner({ message: fallback });
      return;
    }
    if (caught.code === 'stale_version') {
      setBanner({ message: caught.message, isStale: true });
      return;
    }
    const onFields = caught.fieldErrors.filter((e) => e.field !== '');
    setErrors(caught.fieldErrors);
    setBanner(
      onFields.length > 0 && onFields.length === caught.fieldErrors.length
        ? { message: `${caught.message} See the highlighted fields.` }
        : { message: caught.message },
    );
  };

  /** Save the form; resolves with the stored state, or `null` when refused. */
  const save = async (): Promise<Stored | null> => {
    const payload = toPayload(values);
    setErrors([]);
    setBanner(undefined);
    try {
      const saved = stored
        ? await updateExercise(stored.exerciseCode, payload, stored.rowVersion)
        : await createExercise(payload);
      const next: Stored = {
        exerciseCode: saved.exerciseCode,
        status: saved.status,
        rowVersion: saved.rowVersion,
        snapshot: JSON.stringify(payload),
      };
      setStored(next);
      setWarnings(saved.warnings);
      setIsCodeEdited(true);
      if (saved.changed) onChanged();
      return next;
    } catch (caught) {
      showFailure(caught, 'The exercise could not be saved.');
      return null;
    }
  };

  const run = async (work: () => Promise<void>) => {
    setIsSaving(true);
    setNotice(undefined);
    await work();
    setIsSaving(false);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (stored && !isDirty) {
        setNotice('No changes to save.');
        return;
      }
      const saved = await save();
      if (saved) setNotice(saved.status === 'draft' ? 'Draft saved.' : 'Saved.');
    });
  };

  const changeStatus = (status: ExerciseStatus) =>
    void run(async () => {
      const current = isDirty ? await save() : stored;
      if (!current) return;
      try {
        const saved = await setExerciseStatus(current.exerciseCode, status, current.rowVersion);
        setStored({ ...current, status: saved.status, rowVersion: saved.rowVersion });
        setWarnings([]);
        onChanged();
        setNotice(status === 'published' ? 'Published.' : status === 'archived' ? 'Archived.' : 'Saved.');
      } catch (caught) {
        showFailure(caught, 'The status could not be changed.');
      }
    });

  const publishWarnings = warnings.filter((w) => w.code === 'required_to_publish');
  const status = stored?.status;
  const codeCheck = identity?.code;
  const nameCheck = identity?.name;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="exercise-modal-title"
      className="relative m-auto max-h-[calc(100dvh-4rem)] w-[min(920px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-surface p-0 text-ink shadow-[0_24px_80px_rgb(0_0_0/0.55)] backdrop:bg-bg/75 backdrop:backdrop-blur-sm open:flex open:flex-col"
    >
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <header className="relative border-b border-border px-8 pt-7 pb-5">
          <span className="inline-flex items-center gap-2.5">
            <span aria-hidden className="h-px w-7 bg-primary" />
            <span className="label text-primary">Periodization · {stored ? 'Edit exercise' : 'New exercise'}</span>
            {status && <StatusTag status={status} />}
          </span>
          <h2 id="exercise-modal-title" className="mt-3 text-[28px] leading-[1.15] font-medium tracking-[-0.02em]">
            {values.name.trim() || (stored ? stored.exerciseCode : 'Add exercise')}
          </h2>
          <p className="mt-1.5 text-[13px] text-faint">
            A code and a name are enough for a draft. Publishing needs the rest; what is missing is listed
            below.
          </p>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close"
            className="absolute top-6 right-6 grid size-9 place-items-center rounded-md border border-border text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <X aria-hidden className="size-4" />
          </button>
        </header>

        {isLoading ? (
          <p className="px-8 py-10 text-sm text-muted">Loading the exercise…</p>
        ) : loadError ? (
          <div className="px-8 py-10">
            <ErrorBanner message={loadError} />
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-x-5 gap-y-4.5 overflow-y-auto px-8 py-6 sm:grid-cols-2">
            {banner && (
              <div className="sm:col-span-2">
                <ErrorBanner message={banner.message} onDismiss={() => setBanner(undefined)} />
                {banner.isStale && stored && (
                  <button
                    type="button"
                    onClick={() => reload(stored.exerciseCode)}
                    className="mt-2 text-[13px] text-primary underline-offset-4 hover:underline"
                  >
                    Reload the saved version (your unsaved changes are dropped)
                  </button>
                )}
              </div>
            )}
            {publishWarnings.length > 0 && status !== 'published' && (
              <div className="rounded-md border border-warning/40 bg-warning/8 px-3.5 py-3 text-[13px] sm:col-span-2">
                <p className="font-medium text-ink">Still needed before publishing</p>
                <p className="mt-1 text-muted">{publishWarnings.map((w) => w.message.replace(/^Add | before publishing\.$/g, '')).join(' · ')}</p>
              </div>
            )}

            <GroupLabel>Identity</GroupLabel>
            <Field label="Name" htmlFor="ex-name" errors={fieldErrors('name')} wide
              hint={nameCheck && !nameCheck.free && nameCheck.takenBy ? undefined : 'Unique, ignoring case and spacing. It can change at any time.'}>
              <input
                id="ex-name"
                ref={nameRef}
                value={values.name}
                onChange={(e) => updateName(e.target.value)}
                className={cn(fieldClass, (hasError('name') || nameCheck?.free === false) && fieldErrorClass)}
              />
              {nameCheck && !nameCheck.free && nameCheck.takenBy && (
                <p className="mt-1.5 text-xs text-danger">{nameCheck.takenBy.name} already has this name.</p>
              )}
            </Field>
            <Field
              label="Code"
              htmlFor="ex-code"
              errors={fieldErrors('exerciseCode')}
              wide
              hint={
                isCodeLocked
                  ? 'Fixed once published: plans and logs point at it.'
                  : 'Suggested from the name. Lowercase letters, digits and _. Fixed once published.'
              }
            >
              <input
                id="ex-code"
                value={values.exerciseCode}
                readOnly={isCodeLocked}
                onChange={(e) => {
                  setIsCodeEdited(true);
                  update('exerciseCode', e.target.value);
                }}
                spellCheck={false}
                className={cn(
                  fieldClass,
                  'font-mono',
                  isCodeLocked && 'border-dashed text-muted',
                  (hasError('exerciseCode') || codeCheck?.free === false || (values.exerciseCode !== '' && !isWellFormedCode(values.exerciseCode))) && fieldErrorClass,
                )}
              />
              {codeCheck && !codeCheck.free && codeCheck.takenBy && (
                <p className="mt-1.5 text-xs text-danger">{codeCheck.takenBy.name} already uses this code.</p>
              )}
            </Field>

            <GroupLabel>Where it goes</GroupLabel>
            <Field label="Session parts" errors={fieldErrors('sessionParts')} wide>
              <ChoiceToggles label="Session parts" options={list('session_parts')} value={values.sessionParts ?? []}
                onToggle={(c) => update('sessionParts', toggle(values.sessionParts ?? [], c))} />
            </Field>
            <Field label="Main training focus" htmlFor="ex-focus" errors={fieldErrors('trainingFocus')}>
              <SearchPicker id="ex-focus" isSingle options={list('training_focus')} picked={values.trainingFocus ? [values.trainingFocus] : []}
                onPick={(c) => update('trainingFocus', c)} onRemove={() => update('trainingFocus', null)} hasError={hasError('trainingFocus')} />
            </Field>
            <Field label="Other training focus" htmlFor="ex-focus-other" errors={fieldErrors('otherTrainingFocus')} optional>
              <SearchPicker id="ex-focus-other" options={list('training_focus')} picked={values.otherTrainingFocus ?? []}
                onPick={(c) => update('otherTrainingFocus', [...(values.otherTrainingFocus ?? []), c])}
                onRemove={(c) => update('otherTrainingFocus', (values.otherTrainingFocus ?? []).filter((x) => x !== c))} />
            </Field>
            <Field label="Main movement pattern" htmlFor="ex-pattern" errors={fieldErrors('movementPattern')}>
              <SearchPicker id="ex-pattern" isSingle options={list('movement_patterns')} picked={values.movementPattern ? [values.movementPattern] : []}
                onPick={(c) => update('movementPattern', c)} onRemove={() => update('movementPattern', null)} hasError={hasError('movementPattern')} />
            </Field>
            <Field label="Other movement patterns" htmlFor="ex-pattern-other" errors={fieldErrors('otherMovementPatterns')} optional>
              <SearchPicker id="ex-pattern-other" options={list('movement_patterns')} picked={values.otherMovementPatterns ?? []}
                onPick={(c) => update('otherMovementPatterns', [...(values.otherMovementPatterns ?? []), c])}
                onRemove={(c) => update('otherMovementPatterns', (values.otherMovementPatterns ?? []).filter((x) => x !== c))} />
            </Field>
            <Field label="Complexity" htmlFor="ex-complexity" errors={fieldErrors('complexity')}>
              <ChoiceSelect id="ex-complexity" options={list('complexity_levels')} value={values.complexity == null ? null : String(values.complexity)}
                onChange={(v) => update('complexity', v === null ? null : Number(v))} hasError={hasError('complexity')} />
            </Field>
            <Field label="Movement type" htmlFor="ex-type" errors={fieldErrors('movementType')}>
              <ChoiceSelect id="ex-type" options={list('movement_types')} value={values.movementType} onChange={(v) => update('movementType', v)} hasError={hasError('movementType')} />
            </Field>
            <Field label="Body region" htmlFor="ex-region" errors={fieldErrors('bodyRegion')}>
              <ChoiceSelect id="ex-region" options={list('body_regions')} value={values.bodyRegion} onChange={(v) => update('bodyRegion', v)} hasError={hasError('bodyRegion')} />
            </Field>
            <Field label="Laterality" htmlFor="ex-laterality" errors={fieldErrors('laterality')}>
              <ChoiceSelect id="ex-laterality" options={list('lateralities')} value={values.laterality} onChange={(v) => update('laterality', v)} hasError={hasError('laterality')} />
            </Field>
            <Field label="Kinetic chain" htmlFor="ex-kinetic" errors={fieldErrors('kineticChain')}>
              <ChoiceSelect id="ex-kinetic" options={list('kinetic_chains')} value={values.kineticChain} onChange={(v) => update('kineticChain', v)} hasError={hasError('kineticChain')} />
            </Field>
            <Field label="Rehab stage" htmlFor="ex-rehab" errors={fieldErrors('rehabStage')} hint="The earliest stage it is safe from. None = not a rehab exercise.">
              <ChoiceSelect id="ex-rehab" options={list('rehab_stages')} value={values.rehabStage == null ? null : String(values.rehabStage)}
                onChange={(v) => update('rehabStage', v === null ? null : Number(v))} placeholder="Not a rehab exercise" />
            </Field>
            <Field label="Planes" errors={fieldErrors('planes')}>
              <ChoiceToggles label="Planes" options={list('planes')} value={values.planes ?? []} onToggle={(c) => update('planes', toggle(values.planes ?? [], c))} />
            </Field>
            <Field label="Contractions" errors={fieldErrors('contractions')}>
              <ChoiceToggles label="Contractions" options={list('contraction_types')} value={values.contractions ?? []}
                onToggle={(c) => update('contractions', toggle(values.contractions ?? [], c))} />
            </Field>
            <Field label="Chains" errors={fieldErrors('chains')} optional>
              <ChoiceToggles label="Chains" options={list('chains')} value={values.chains ?? []} onToggle={(c) => update('chains', toggle(values.chains ?? [], c))} />
            </Field>

            <GroupLabel>Muscles</GroupLabel>
            {(['primaryMuscles', 'secondaryMuscles', 'synergistMuscles'] as const).map((field) => (
              <Field key={field} label={field === 'primaryMuscles' ? 'Primary' : field === 'secondaryMuscles' ? 'Secondary' : 'Synergists'}
                htmlFor={`ex-${field}`} errors={fieldErrors(field)} optional={field !== 'primaryMuscles'} wide={field === 'primaryMuscles'}>
                <SearchPicker id={`ex-${field}`} options={list('muscles')} picked={values[field] ?? []}
                  onPick={(c) => update(field, [...(values[field] ?? []), c])}
                  onRemove={(c) => update(field, (values[field] ?? []).filter((x) => x !== c))} hasError={hasError(field)} />
              </Field>
            ))}

            <GroupLabel>What the athlete logs</GroupLabel>
            <Field label="Progress judged on" htmlFor="ex-primary-metric" errors={fieldErrors('primaryMetric')}>
              <ChoiceSelect id="ex-primary-metric" options={fixedOptions(PRIMARY_METRICS)} value={values.primaryMetric}
                onChange={(v) => update('primaryMetric', v as ExerciseForm['primaryMetric'])} hasError={hasError('primaryMetric')} />
            </Field>
            <Field label="Weight" htmlFor="ex-load" errors={fieldErrors('load')}>
              <ChoiceSelect id="ex-load" options={fixedOptions(LOAD_MODES)} value={values.load} placeholder="Not logged"
                onChange={(v) => update('load', v as ExerciseForm['load'])} hasError={hasError('load')} />
            </Field>
            <Field label="Reps" htmlFor="ex-reps" errors={fieldErrors('reps')}>
              <ChoiceSelect id="ex-reps" options={fixedOptions(METRIC_REQUIREMENTS)} value={values.reps} placeholder="Not logged"
                onChange={(v) => update('reps', v as ExerciseForm['reps'])} />
            </Field>
            <Field label="Uses body weight as load" htmlFor="ex-bodyweight">
              <label className="flex h-11 items-center gap-2.5 text-sm text-muted">
                <input id="ex-bodyweight" type="checkbox" checked={values.usesBodyweight ?? false}
                  onChange={(e) => update('usesBodyweight', e.target.checked)} className="size-4 accent-primary" />
                Body weight counts as load
              </label>
            </Field>
            <MetricWithUnit metric="TIME" label="Time" values={values} options={options} update={update} errors={fieldErrors} />
            <MetricWithUnit metric="DISTANCE" label="Distance" values={values} options={options} update={update} errors={fieldErrors} />
            <Field label="Tempo tracking" htmlFor="ex-tempo" errors={fieldErrors('tempoTracking')}>
              <ChoiceSelect id="ex-tempo" options={list('tempo_tracking_modes')} value={values.tempoTracking}
                onChange={(v) => update('tempoTracking', v)} hasError={hasError('tempoTracking')} />
            </Field>
            <Field label="Tempo note" htmlFor="ex-tempo-note" errors={fieldErrors('tempoNote')} optional>
              <input id="ex-tempo-note" value={values.tempoNote ?? ''} onChange={(e) => update('tempoNote', e.target.value)}
                placeholder="3 s lowering" className={cn(fieldClass, hasError('tempoNote') && fieldErrorClass)} />
            </Field>

            <GroupLabel>Equipment</GroupLabel>
            <Field label="Needs" errors={fieldErrors('equipment')} wide>
              <EquipmentEditor options={list('equipment')} groups={values.equipment ?? []}
                onChange={(groups) => update('equipment', groups)} hasError={hasError('equipment')} />
            </Field>

            <GroupLabel>Goals and tags</GroupLabel>
            <Field label="Goals" htmlFor="ex-goals" errors={fieldErrors('goals')} hint="The engine picks exercises by goal: at least one to publish.">
              <SearchPicker id="ex-goals" options={list('goals')} picked={values.goals ?? []}
                onPick={(c) => update('goals', [...(values.goals ?? []), c])}
                onRemove={(c) => update('goals', (values.goals ?? []).filter((x) => x !== c))} hasError={hasError('goals')} />
            </Field>
            <Field label="Tags" htmlFor="ex-tags" errors={fieldErrors('tags')} optional>
              <SearchPicker id="ex-tags" options={list('tags')} picked={values.tags ?? []}
                onPick={(c) => update('tags', [...(values.tags ?? []), c])}
                onRemove={(c) => update('tags', (values.tags ?? []).filter((x) => x !== c))} hasError={hasError('tags')} />
            </Field>

            <GroupLabel>Substitutes</GroupLabel>
            <Field label="Can be replaced by, best first" errors={fieldErrors('substitutes')} wide optional
              hint="Handed out when equipment is missing or the athlete reports pain. A published exercise lists only published ones.">
              <SubstitutePicker currentCode={values.exerciseCode} picked={values.substitutes ?? []}
                onChange={(codes) => update('substitutes', codes)} hasError={hasError('substitutes')} />
            </Field>

            <GroupLabel>Coaching</GroupLabel>
            <Field label="Coaching cue" htmlFor="ex-cue" errors={fieldErrors('coachingCue')} wide optional>
              <textarea id="ex-cue" value={values.coachingCue ?? ''} onChange={(e) => update('coachingCue', e.target.value)}
                className={cn(fieldClass, 'h-20 resize-y py-2.5')} />
            </Field>
            <Field label="Notes" htmlFor="ex-notes" errors={fieldErrors('notes')} wide optional>
              <textarea id="ex-notes" value={values.notes ?? ''} onChange={(e) => update('notes', e.target.value)}
                className={cn(fieldClass, 'h-20 resize-y py-2.5')} />
            </Field>
            <Field label="Never dropped from a session" htmlFor="ex-non-negotiable">
              <label className="flex h-11 items-center gap-2.5 text-sm text-muted">
                <input id="ex-non-negotiable" type="checkbox" checked={values.nonNegotiable ?? false}
                  onChange={(e) => update('nonNegotiable', e.target.checked)} className="size-4 accent-primary" />
                Non-negotiable
              </label>
            </Field>
          </div>
        )}

        <footer className="flex flex-wrap items-center gap-2 border-t border-border bg-bg px-8 py-4">
          <span className="mr-auto font-mono text-xs text-faint" role="status">
            {notice ?? (stored ? (isDirty ? 'Unsaved changes' : 'All changes saved') : 'Not saved yet')}
          </span>
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Close
          </Button>
          {status === 'published' && (
            <Button variant="secondary" onClick={() => changeStatus('archived')} disabled={isSaving || isLoading}>
              Archive
            </Button>
          )}
          <Button type="submit" variant={status === 'published' ? 'primary' : 'secondary'} disabled={isSaving || isLoading || !!loadError}>
            {isSaving ? 'Saving…' : stored ? 'Save' : 'Save draft'}
          </Button>
          {status !== 'published' && (
            <Button onClick={() => changeStatus('published')} disabled={isSaving || isLoading || !!loadError}>
              {status === 'archived' ? 'Save and republish' : 'Save and publish'}
            </Button>
          )}
        </footer>
      </form>
    </dialog>
  );
}

/** Time or distance: whether it is logged, and in which unit (the metric's allowed ones). */
function MetricWithUnit({
  metric,
  label,
  values,
  options,
  update,
  errors,
}: {
  metric: 'TIME' | 'DISTANCE';
  label: string;
  values: ExerciseForm;
  options: FormOptions;
  update: <K extends keyof ExerciseForm>(field: K, value: ExerciseForm[K]) => void;
  errors: (field: string) => CmsFieldError[] | undefined;
}): ReactNode {
  const field = metric === 'TIME' ? 'time' : 'distance';
  const unitField = metric === 'TIME' ? 'timeUnit' : 'distanceUnit';
  const unitNames = new Map((options.masters.units ?? []).map((u) => [u.code, u.name]));
  const units: FormOption[] = options.metricUnits
    .filter((mu) => mu.metric === metric)
    .map((mu) => ({
      code: mu.unit,
      name: `${unitNames.get(mu.unit) ?? mu.unit}${mu.isDefault ? ' (default)' : ''}`,
      description: null,
      active: true,
      parents: {},
    }));
  return (
    <>
      <Field label={label} htmlFor={`ex-${field}`} errors={errors(field)}>
        <ChoiceSelect id={`ex-${field}`} options={fixedOptions(METRIC_REQUIREMENTS)} value={values[field]} placeholder="Not logged"
          onChange={(v) => {
            update(field, v as ExerciseForm['time']);
            if (v === null) update(unitField, null);
          }} />
      </Field>
      <Field label={`${label} unit`} htmlFor={`ex-${unitField}`} errors={errors(unitField)} optional>
        <ChoiceSelect id={`ex-${unitField}`} options={units} value={values[unitField]} placeholder="The default unit"
          onChange={(v) => update(unitField, v)} />
      </Field>
    </>
  );
}
