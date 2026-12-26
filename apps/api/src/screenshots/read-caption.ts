import { TimedOutError } from '../common/async/with-timeout';
import { type OcrLine, selectCaption } from './caption-text';
import type { PreparedImage } from './image-preprocess';
import type { OcrEngine, OcrThresholding } from './ocr-engine';
import { mergeOverlapping } from './ocr-merge';
import type { OcrLanguage } from './ocr-languages';

export interface CaptionRead {
  caption: string | null;
  timedOut: OcrThresholding[];
}

export async function readCaption(
  engine: OcrEngine,
  prepared: PreparedImage,
  languages: readonly OcrLanguage[],
): Promise<CaptionRead> {
  const passes: OcrLine[][] = [];
  const timedOut: OcrThresholding[] = [];
  for (const { image, thresholding } of prepared.passes) {
    try {
      passes.push(await engine.read(image, languages, thresholding));
    } catch (error) {
      if (!(error instanceof TimedOutError)) throw error;
      timedOut.push(thresholding);
    }
  }
  return {
    caption: selectCaption(mergeOverlapping(passes), prepared.height),
    timedOut,
  };
}
