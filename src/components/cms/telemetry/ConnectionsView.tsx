import type { JSX } from 'react';
import { useUsageSummary } from '../../../hooks/useUsage';
import type { UsageDays, UsageFeature } from '../../../lib/usage-api';
import {
  attempts,
  formatCount,
  formatInstant,
  formatPlural,
  tapsOn,
} from '../../../lib/usage-report';
import { cn } from '../../../lib/utils';
import { Panel, UsageContent } from './Parts';
import { dataCell, headCell, nameCell, table } from './styles';

/** The ways in, in the order an athlete meets them. The app reports only their successes. */
const ACCOUNT_STEPS = ['sign_up', 'log_in', 'create_password', 'reset_password', 'onboarding'];
/** What an athlete connects. The app reports each attempt as worked or failed. */
const CONNECTIONS = ['connect_band', 'connect_health', 'connect_whoop'];

/** Who gets through sign-up, and whether each connection worked. */
export function ConnectionsView({ days }: { days: UsageDays }): JSX.Element {
  return (
    <UsageContent read={useUsageSummary(days)}>
      {({ features }) => {
        const pick = (keys: readonly string[]) =>
          keys.flatMap((key) => features.find((f) => f.key === key) ?? []);
        return (
          <div className="grid gap-4">
            <AccountSteps features={pick(ACCOUNT_STEPS)} />
            <Connections features={pick(CONNECTIONS)} />
          </div>
        );
      }}
    </UsageContent>
  );
}

function AccountSteps({ features }: { features: readonly UsageFeature[] }) {
  return (
    <Panel title="Account" note="failed attempts are not recorded here" flush>
      <div className="overflow-x-auto">
        <table className={table}>
          <thead>
            <tr>
              <th scope="col" className={cn(headCell, 'text-left')}>
                Step
              </th>
              <th scope="col" className={headCell}>
                Opened
              </th>
              <th scope="col" className={headCell}>
                Completed
              </th>
              <th scope="col" className={headCell}>
                Last used
              </th>
            </tr>
          </thead>
          <tbody>
            {features.map((feature) => (
              <tr key={feature.key}>
                <th scope="row" className={nameCell}>
                  {feature.label}
                </th>
                <td className={dataCell}>{formatCount(feature.opens)}</td>
                <td className={dataCell}>{formatCount(feature.succeeded)}</td>
                <td className={dataCell}>{formatInstant(feature.lastUsedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-border px-5 py-3 text-[13px] text-faint">
        The app’s usual log-in form is a sheet over Welcome, and only its successes are known. So
        more log-ins can complete than open, with no time of last use.
      </p>
    </Panel>
  );
}

function Connections({ features }: { features: readonly UsageFeature[] }) {
  return (
    <Panel
      title="Devices"
      aside={
        <div aria-hidden className="flex gap-4 text-[13px] text-muted">
          <span className="inline-flex items-center gap-2">
            <span className="size-2.5 rounded-xs bg-primary" />
            Worked
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="size-2.5 rounded-xs bg-danger" />
            Failed
          </span>
        </div>
      }
    >
      <ul>
        {features.map((feature) => {
          const { succeeded, failed } = feature;
          return (
            <li
              key={feature.key}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-b border-border py-3 text-sm first:pt-0 last:border-0 last:pb-0 sm:grid-cols-[170px_minmax(0,1fr)_170px]"
            >
              <span>
                {feature.label}
                <span className="block text-[13px] text-faint">
                  Connect tapped {formatPlural(tapsOn(feature, 'connect'), 'time')}
                </span>
              </span>
              <span
                aria-hidden
                className="flex h-2.5 gap-0.5 max-sm:order-last max-sm:col-span-full"
              >
                {succeeded > 0 && (
                  <span className="rounded-xs bg-primary" style={{ flexGrow: succeeded }} />
                )}
                {failed > 0 && (
                  <span className="rounded-xs bg-danger" style={{ flexGrow: failed }} />
                )}
              </span>
              <span className="text-right font-mono text-[13px] text-muted">
                {attempts(feature) > 0
                  ? `${formatCount(succeeded)} worked, ${formatCount(failed)} failed`
                  : 'no attempts'}
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
