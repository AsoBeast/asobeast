import { AlertsWorker } from '../../alerts/alerts.worker';
import { ProxyPoolMaintenance } from '../../store-providers/egress/proxy-pool.maintenance';
import { withoutBootWrites } from './read-only-boot';

const instanceOf = <T extends object>(type: { prototype: T }): T =>
  Object.create(type.prototype) as T;

describe('withoutBootWrites', () => {
  it('keeps the alerts worker from registering its schedules', () => {
    const worker = instanceOf(AlertsWorker);
    const register = jest.spyOn(worker, 'registerSchedules');

    (withoutBootWrites(worker) as AlertsWorker).onModuleInit();

    expect(register).not.toHaveBeenCalled();
  });

  it('keeps the proxy pool from refreshing its endpoints', () => {
    const maintenance = instanceOf(ProxyPoolMaintenance);
    const ensure = jest.spyOn(maintenance, 'ensureInitialized');

    (
      withoutBootWrites(maintenance) as ProxyPoolMaintenance
    ).onApplicationBootstrap();

    expect(ensure).not.toHaveBeenCalled();
  });

  it('leaves every other provider as it is', () => {
    const hook = jest.fn();
    const other = { onModuleInit: hook };

    expect(withoutBootWrites(other)).toBe(other);
    expect(other.onModuleInit).toBe(hook);
  });
});
