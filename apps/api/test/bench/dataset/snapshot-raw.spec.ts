import { Store } from '@prisma/client';
import {
  primaryGenreName,
  releaseNotesFor,
} from '../../../src/store-providers/raw-facts';
import { snapshotRaw } from './snapshot-raw';

describe('snapshotRaw', () => {
  it.each([Store.APP_STORE, Store.GOOGLE_PLAY])(
    'gives %s a category name and release notes the parser reads',
    (store) => {
      const raw = snapshotRaw(store);
      expect(primaryGenreName(store, raw)).toEqual(expect.any(String));
      expect(releaseNotesFor(store, raw)).toEqual(expect.any(String));
    },
  );
});
