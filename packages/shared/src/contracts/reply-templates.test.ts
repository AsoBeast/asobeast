import { describe, expect, it } from 'vitest';
import {
  fillReplyTemplate,
  hasStrayBrace,
  replyTemplateProblem,
  replyVariablesIn,
  reviewerName,
  unknownReplyVariables,
} from './reply-templates';

const VALUES = { author: 'Jordan', app: 'Reply Lab', version: '3.2.1' };

describe('fillReplyTemplate', () => {
  it('fills in the variables of a template', () => {
    expect(
      fillReplyTemplate('Hi {author}, thanks for using {app}.', VALUES),
    ).toEqual({
      text: 'Hi Jordan, thanks for using Reply Lab.',
      missing: [],
    });
  });

  it('fills every place a variable is used', () => {
    expect(
      fillReplyTemplate('{app}, {app} and {app} {version}', VALUES).text,
    ).toBe('Reply Lab, Reply Lab and Reply Lab 3.2.1');
  });

  it.each([null, '', '  '])(
    'keeps a variable with no value and names it once, for %j',
    (author) => {
      expect(
        fillReplyTemplate('Hi {author}, {author}! {version}', {
          ...VALUES,
          author,
        }),
      ).toEqual({ text: 'Hi {author}, {author}! 3.2.1', missing: ['author'] });
    },
  );

  it('names only the missing variables the template uses', () => {
    const none = { author: null, app: null, version: null };

    expect(fillReplyTemplate('{version} {author}', none).missing).toEqual([
      'author',
      'version',
    ]);
    expect(fillReplyTemplate('Thank you!', none).missing).toEqual([]);
  });

  it('fills in one pass', () => {
    expect(
      fillReplyTemplate('Hi {author}', { ...VALUES, author: '{app}' }),
    ).toEqual({ text: 'Hi {app}', missing: [] });
  });

  it('puts a name with a dollar sign in as it is', () => {
    expect(
      fillReplyTemplate('Hi {author}!', { ...VALUES, author: '$& $1' }).text,
    ).toBe('Hi $& $1!');
  });

  it('keeps line breaks and emoji', () => {
    expect(fillReplyTemplate('Hi {author} 👋\n\nThanks 🎉', VALUES).text).toBe(
      'Hi Jordan 👋\n\nThanks 🎉',
    );
  });

  it('trims the values and the text', () => {
    expect(
      fillReplyTemplate(' Hi {author}, thanks. \n', {
        ...VALUES,
        author: ' Jordan ',
      }).text,
    ).toBe('Hi Jordan, thanks.');
  });
});

describe('unknownReplyVariables', () => {
  it.each([
    ['{name}', 'name'],
    ['{Author}', 'Author'],
    ['{ author }', ' author '],
    ['{}', ''],
    ['{app_name}', 'app_name'],
  ])('answers what stands in the braces of %s', (text, content) => {
    expect(unknownReplyVariables(`Hi ${text}`)).toEqual([content]);
  });

  it.each(['{author}{app}{version}', 'Thank you!', 'Hi { there', 'Thanks :}'])(
    'finds none in %s',
    (text) => {
      expect(unknownReplyVariables(text)).toEqual([]);
    },
  );

  it('keeps the order and names a repeated one once', () => {
    expect(unknownReplyVariables('{user} {author} {name} {user}')).toEqual([
      'user',
      'name',
    ]);
  });
});

describe('replyVariablesIn', () => {
  it('answers each variable once in the order of the list', () => {
    expect(replyVariablesIn('{version} {author} {author}')).toEqual([
      'author',
      'version',
    ]);
  });

  it('skips words that are not variables', () => {
    expect(replyVariablesIn('{Author} {name} author')).toEqual([]);
  });
});

describe('reviewerName', () => {
  it.each([
    'A Google user',
    'Un usuari de Google',
    'Ein Google-Nutzer',
    'Google 用户',
    'أحد مستخدمي Google',
    'GOOGLE kullanıcısı',
  ])('reads the Google Play placeholder as no name: %s', (userName) => {
    expect(reviewerName('GOOGLE_PLAY', userName)).toBeNull();
  });

  it('keeps the name of a person', () => {
    expect(reviewerName('GOOGLE_PLAY', 'Jordan')).toBe('Jordan');
    expect(reviewerName('APP_STORE', 'google fan')).toBe('google fan');
  });

  it.each([null, '', '  '])('reads %j as no name', (userName) => {
    expect(reviewerName('GOOGLE_PLAY', userName)).toBeNull();
    expect(reviewerName('APP_STORE', userName)).toBeNull();
  });
});

describe('hasStrayBrace', () => {
  it.each(['{author', 'author}', '{{author}}', '｛author｝', 'Hi {author} :}'])(
    'finds a brace outside a variable in %s',
    (text) => {
      expect(hasStrayBrace(text)).toBe(true);
    },
  );

  it.each(['Hi {author}, thanks for {app}.', 'No braces', '{unknown}'])(
    'finds none in %s',
    (text) => {
      expect(hasStrayBrace(text)).toBe(false);
    },
  );
});

describe('replyTemplateProblem', () => {
  it('names a variable that does not exist', () => {
    expect(replyTemplateProblem('Hi {name}')).toBe(
      '{name} is not a variable. Use {author}, {app} or {version}.',
    );
  });

  it('says when the text is too long, not counting the ends', () => {
    expect(replyTemplateProblem('a'.repeat(2001))).toBe(
      'A template can have at most 2000 characters',
    );
    expect(replyTemplateProblem(` ${'a'.repeat(2000)}\n`)).toBeNull();
  });

  it('refuses a brace that belongs to no variable', () => {
    expect(replyTemplateProblem('Hi ｛author｝')).toBe(
      'Braces are only for variables. Write {author}, {app} or {version}.',
    );
  });

  it('has nothing against a good text or an empty one', () => {
    expect(
      replyTemplateProblem('Hi {author}, {app} {version} is out.'),
    ).toBeNull();
    expect(replyTemplateProblem('')).toBeNull();
  });
});
