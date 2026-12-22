import { Writable } from 'node:stream';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Logger as NestPinoLogger, PinoLogger } from 'nestjs-pino';
import { pino, type Logger as RootLogger } from 'pino';
import type { Env } from '../../config/env';
import { WorkspaceContext } from '../tenancy/workspace-context';
import { loggerParams, pinoOptions } from './logger-options';

export const LOGGED_AUTH_SECRET = '0123456789abcdef0123456789abcdef';

export interface LoggedError {
  type: string;
  message: string;
  stack: string;
  code?: unknown;
}

export type LoggedLine = Record<string, unknown> & { err: LoggedError };

export interface ProductionLog {
  lines: LoggedLine[];
  root: RootLogger;
  bridge: PinoLogger;
}

export function useProductionLogger(): ProductionLog {
  const values: Record<string, unknown> = {
    NODE_ENV: 'production',
    LOG_LEVEL: 'debug',
    AUTH_SECRET: LOGGED_AUTH_SECRET,
  };
  const config = {
    get: (key: string) => values[key],
  } as unknown as ConfigService<Env, true>;
  const workspace = new WorkspaceContext();
  const lines: LoggedLine[] = [];
  const root = pino(
    pinoOptions(config, workspace),
    new Writable({
      write(chunk, _encoding, callback) {
        lines.push(JSON.parse(String(chunk)) as LoggedLine);
        callback();
      },
    }),
  );
  const params = {
    pinoHttp: {
      ...(loggerParams(config, workspace).pinoHttp as object),
      logger: root,
    },
  };
  const bridge = new PinoLogger(params);
  Logger.overrideLogger(new NestPinoLogger(bridge, params));
  return { lines, root, bridge };
}
