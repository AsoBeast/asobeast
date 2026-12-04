import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { ComponentType } from 'react';
import { render } from 'react-email';

jest.mock('@nestjs/common', () => {
  throw new Error('The preview server cannot run @nestjs/common');
});

const PREVIEWS = join(__dirname, 'previews');
const previews = readdirSync(PREVIEWS).filter((file) => file.endsWith('.tsx'));

describe('email previews', () => {
  it.each(previews)('renders %s without loading Nest', async (file) => {
    const { default: Preview } = jest.requireActual<{
      default: ComponentType;
    }>(join(PREVIEWS, file));

    await expect(render(<Preview />)).resolves.toContain('</html>');
  });
});
