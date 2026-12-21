import { ProxyPoolMaintenance } from '../../store-providers/egress/proxy-pool.maintenance';

type WritingHook = 'onApplicationBootstrap';
type ProviderClass = abstract new (...args: never[]) => object;

const WRITING_HOOKS: ReadonlyArray<readonly [ProviderClass, WritingHook]> = [
  [ProxyPoolMaintenance, 'onApplicationBootstrap'],
];

const skipped = (): void => undefined;

export function withoutBootWrites(instance: unknown): unknown {
  const hook = WRITING_HOOKS.find(([type]) => instance instanceof type)?.[1];
  return hook
    ? Object.defineProperty(instance, hook, { value: skipped })
    : instance;
}
