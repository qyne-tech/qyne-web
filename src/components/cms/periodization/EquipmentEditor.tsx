import { Plus, X } from 'lucide-react';
import { SearchPicker } from './SearchPicker';
import type { EquipmentGroup, FormOption } from '../../../lib/exercise-library-api';

/** The most of one item an exercise needs; the service refuses more. */
const QUANTITY_MAX = 99;

/**
 * The equipment an exercise needs, as groups: every group is needed, and the
 * items inside one group are alternatives ("a dumbbell or a kettlebell").
 * No group at all is a real answer: a run needs nothing.
 */
export function EquipmentEditor({
  options,
  groups,
  onChange,
  hasError,
}: {
  options: readonly FormOption[];
  groups: readonly EquipmentGroup[];
  onChange: (groups: EquipmentGroup[]) => void;
  hasError?: boolean;
}) {
  const byCode = new Map(options.map((o) => [o.code, o]));
  const setGroup = (index: number, group: EquipmentGroup) =>
    onChange(groups.map((g, i) => (i === index ? group : g)));
  const removeGroup = (index: number) => onChange(groups.filter((_, i) => i !== index));

  return (
    <div className="flex flex-col gap-3">
      {groups.length === 0 && (
        <p className="text-sm text-faint">No equipment needed (a run, a bodyweight drill).</p>
      )}
      {groups.map((group, index) => (
        <div key={index} className="rounded-md border border-border bg-bg/40 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="label text-faint">
              {index === 0 ? 'Needs' : 'And also needs'} · any one of
            </span>
            <button
              type="button"
              onClick={() => removeGroup(index)}
              aria-label={`Remove group ${index + 1}`}
              className="grid size-7 place-items-center rounded text-faint hover:bg-surface-2 hover:text-ink"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
          {group.items.length > 0 && (
            <ul className="mb-2 flex flex-col gap-1.5">
              {group.items.map((item) => {
                const option = byCode.get(item.code);
                const isPerPiece = option?.parents.loadEntry?.code === 'per_implement';
                return (
                  <li key={item.code} className="flex items-center gap-2 text-sm">
                    <span className="flex-1 text-ink">
                      {option?.name ?? item.code}
                      {option && !option.active && <span className="ml-1 text-warning">(retired)</span>}
                    </span>
                    <label className="flex items-center gap-1.5 text-xs text-faint">
                      How many
                      <input
                        type="number"
                        min={1}
                        max={QUANTITY_MAX}
                        value={item.quantity ?? 1}
                        disabled={!isPerPiece}
                        title={isPerPiece ? undefined : 'Only items counted per implement take a count.'}
                        onChange={(e) =>
                          setGroup(index, {
                            items: group.items.map((it) =>
                              it.code === item.code
                                ? { ...it, quantity: Number(e.target.value) || 1 }
                                : it,
                            ),
                          })
                        }
                        className="h-8 w-16 rounded-md border border-border bg-surface-2 px-2 text-sm text-ink disabled:opacity-50"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setGroup(index, { items: group.items.filter((it) => it.code !== item.code) })
                      }
                      aria-label={`Remove ${option?.name ?? item.code}`}
                      className="grid size-7 place-items-center rounded text-faint hover:bg-surface-2 hover:text-ink"
                    >
                      <X aria-hidden className="size-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <SearchPicker
            id={`equipment-${index}`}
            options={options}
            picked={[]}
            onPick={(code) => setGroup(index, { items: [...group.items, { code, quantity: 1 }] })}
            onRemove={() => undefined}
            placeholder={group.items.length === 0 ? 'Type an item…' : 'Or another item…'}
            hasError={hasError}
          />
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...groups, { items: [] }])}
        className="inline-flex h-9 w-fit items-center gap-1.5 rounded-md border border-dashed border-border px-3 text-[13px] text-muted hover:border-faint hover:text-ink"
      >
        <Plus aria-hidden className="size-3.5" />
        {groups.length === 0 ? 'Add equipment' : 'Add another needed item'}
      </button>
    </div>
  );
}
