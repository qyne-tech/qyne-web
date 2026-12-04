import { useCallback, useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { cmsKeys, formListQuery, METRIC_UNITS } from '../lib/cms-query';
import type { FormMetricUnit, FormOption, FormOptions } from '../lib/exercise-library-api';

/** Whether one list is here: never asked for is `undefined`. */
export type FormListStatus = 'loading' | 'ready' | 'error';

const STATUS = { pending: 'loading', error: 'error', success: 'ready' } as const;

/**
 * The exercise form's lists, from the CMS query cache, loaded only when
 * `ensure` asks for them: a column the cursor reaches. Lists asked for
 * together go out as one request, and a list loaded once is answered from
 * memory for as long as the CMS is open, unless a master write marks it stale.
 */
export function useFormLists(): {
  options: FormOptions;
  stateOf: (master: string) => FormListStatus | undefined;
  /** Load these lists if they are not loaded; stable, so it can sit in a callback. */
  ensure: (masters: readonly string[]) => void;
  retry: (masters: readonly string[]) => void;
} {
  const client = useQueryClient();
  const [wanted, setWanted] = useState<readonly string[]>([]);
  const results = useQueries({ queries: wanted.map(formListQuery) });

  const ensure = useCallback((masters: readonly string[]) => {
    setWanted((current) => {
      const added = masters.filter((m) => !current.includes(m));
      return added.length === 0 ? current : [...current, ...added];
    });
  }, []);

  const retry = useCallback(
    (masters: readonly string[]) => {
      masters.forEach((m) => void client.refetchQueries({ queryKey: cmsKeys.formList(m) }));
    },
    [client],
  );

  const masters: Record<string, FormOption[]> = {};
  let metricUnits: FormMetricUnit[] = [];
  const statuses = new Map<string, FormListStatus>();
  wanted.forEach((master, i) => {
    const result = results[i];
    statuses.set(master, STATUS[result.status]);
    if (result.data === undefined) return;
    if (master === METRIC_UNITS) metricUnits = result.data as FormMetricUnit[];
    else masters[master] = result.data as FormOption[];
  });

  return {
    options: { masters, metricUnits },
    stateOf: (master) => statuses.get(master),
    ensure,
    retry,
  };
}
