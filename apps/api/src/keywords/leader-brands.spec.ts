import { SerpLeader } from '../scoring/score-signals';
import {
  LEADER_BRAND_RANKS,
  LEADER_FAMILY_LEAD_FACTOR,
  LEADER_FAMILY_MIN_CARRIERS,
  LEADER_IMITATOR_GROUPS,
  LEADER_NAME_MIN_LEADERS,
  LEADER_NAMESAKE_GROUPS,
  LEADER_PUBLISHER_MIN,
  LEADER_PUBLISHER_RANKS,
  namedByLeaders,
  namedByOneDeveloper,
  namedByOwnLeaders,
  sharesLeaderName,
} from './leader-brands';
import { isOwnLeader, OwnIdentity } from './leader-words';
import { developerWordsOf } from './brand-words';

const leader = (
  title: string,
  developer: string | null = null,
  storeAppId: string | null = null,
): SerpLeader => ({ title, developer, storeAppId });

const OWN: OwnIdentity = { appIds: [], developerWords: [] };

const BANCO = 'Banco Santander Mexico SA - Mexico';

const SANTANDER_LEADERS = [
  leader('App Santander', BANCO, '498944221'),
  leader('Santander Nómina', BANCO, '1447292951'),
  leader(
    'Nu: Haz más con tu dinero',
    'NU PAGAMENTOS S/A INSTITUICAO DE PAGAMENTO',
    '814456780',
  ),
];

const FILLER = [
  leader('Budget Planner', 'Studio A'),
  leader('Money Manager', 'Studio B'),
  leader('Expense Tracker', 'Studio C'),
];

describe('namedByLeaders', () => {
  it('reads a bank whose own apps lead its name', () => {
    expect(namedByLeaders(['santander'], SANTANDER_LEADERS, OWN)).toBe(true);
  });

  it('reads a game whose leader carries a registered mark', () => {
    expect(
      namedByLeaders(
        ['scrabble'],
        [
          leader('Scrabble® GO – Fun with Words!', 'Scopely'),
          leader('Classic Words Solo', 'Lulo Apps'),
          leader('Easy Words - Word Puzzle Games', 'Easybrain'),
        ],
        OWN,
      ),
    ).toBe(true);
  });

  it('reads a name the second leader starts with when both come from one developer', () => {
    expect(
      namedByLeaders(
        ['words', 'friends'],
        [
          leader('Classic Words With Friends', 'Zynga'),
          leader('Words With Friends Word Game', 'Zynga'),
          leader('Snap Assist for WWF', 'Firecracker Software LLC'),
        ],
        OWN,
      ),
    ).toBe(true);
  });

  it('reads a name only the third leader carries as a word', () => {
    expect(
      namedByLeaders(
        ['elster'],
        [
          leader('MeinELSTER+', 'Bayerisches Landesamt fuer Steuern'),
          leader('ElsterSecure', 'Bayerisches Landesamt fuer Steuern'),
          leader('Elster & Steuererklärung Tax', 'Sanzhar Baibolotov'),
        ],
        OWN,
      ),
    ).toBe(true);
  });

  it('reads a word two developers both lead with as no brand', () => {
    expect(
      namedByLeaders(
        ['turkiye'],
        [
          leader('e-Devlet', 'T.C. Cumhurbaşkanlığı', '976505454'),
          leader(
            'Türkiye Sigorta Mobil',
            'Turkiye Hayat ve Emeklilik Anonim Sirketi',
          ),
          leader('Türkiye Yaşam Simülasyonu', 'MUSTAFA YOKUS'),
        ],
        { appIds: ['976505454'], developerWords: [] },
      ),
    ).toBe(false);
  });

  it('reads the first three leaders only', () => {
    expect(LEADER_BRAND_RANKS).toBe(3);
    const named = leader('Acme Notes', 'Acme Corp');
    expect(namedByLeaders(['acme'], [...FILLER, named], OWN)).toBe(false);
    expect(namedByLeaders(['acme'], [FILLER[0], FILLER[1], named], OWN)).toBe(
      true,
    );
  });

  it('never reads the own app as a competitor', () => {
    const own = leader('App Santander', BANCO, '498944221');
    expect(
      namedByLeaders(['santander'], [own, ...FILLER], {
        appIds: ['498944221'],
        developerWords: [],
      }),
    ).toBe(false);
    expect(
      namedByLeaders(['santander'], [own, ...FILLER], {
        appIds: [],
        developerWords: ['banco', 'santander', 'mexico', 'mexico'],
      }),
    ).toBe(false);
    expect(
      namedByLeaders(['santander'], [own, ...FILLER], {
        appIds: [],
        developerWords: ['banco'],
      }),
    ).toBe(true);
  });

  it('never lets the own app name a word a lower rival only carries', () => {
    expect(
      namedByLeaders(
        ['acme'],
        [
          leader('Acme Notes', 'Own Studio', 'own'),
          ...FILLER,
          leader('Acme Tools', 'Rival Studio'),
        ],
        { appIds: ['own'], developerWords: [] },
      ),
    ).toBe(false);
  });

  it('reads the developers that carry the name as one family', () => {
    const family = [
      leader('App Santander', BANCO),
      leader('Santander España', 'Banco Santander'),
      leader('Santander Consumer', 'Santander Consumer USA Inc.'),
    ];
    expect(namedByLeaders(['santander'], family, OWN)).toBe(true);
    expect(
      namedByLeaders(
        ['santander'],
        [family[0], family[1], leader('Bank Tracker for Santander', 'Dev X')],
        OWN,
      ),
    ).toBe(false);
  });

  it('reads a developer name only when it holds the words in a row', () => {
    expect(
      namedByLeaders(['zynga'], [leader('Classic Words', 'Zynga Inc.')], OWN),
    ).toBe(true);
    expect(
      namedByLeaders(
        ['banco', 'mexico'],
        [leader('Classic Words', 'Banco Santander Mexico SA')],
        OWN,
      ),
    ).toBe(false);
  });

  it('reads no brand for a keyword of four words or none', () => {
    const leaders = [leader('One Two Three Four', 'Studio')];
    expect(namedByLeaders(['one', 'two', 'three', 'four'], leaders, OWN)).toBe(
      false,
    );
    expect(namedByLeaders([], leaders, OWN)).toBe(false);
  });

  it('reads a leader it cannot read as naming nothing', () => {
    const blank = leader('');
    expect(() => namedByLeaders(['acme'], [blank], OWN)).not.toThrow();
    expect(namedByLeaders(['acme'], [blank], OWN)).toBe(false);
  });

  it('groups a naming leader with no developer and no id by its title', () => {
    expect(namedByLeaders(['acme'], [leader('Acme Notes')], OWN)).toBe(true);
    expect(
      namedByLeaders(
        ['acme'],
        [leader('Acme Notes'), leader('Acme Tasks')],
        OWN,
      ),
    ).toBe(false);
  });
});

const KUAISHOU_LEADERS = [
  leader('快手', 'Beijing Kwai Technology Co., Ltd.'),
  leader('快手极速版', '华艺汇龙'),
  leader('抖音', 'Beijing Douyin Technology Co., Ltd.'),
  leader('小红书 - 你的生活兴趣社区', 'Xingin'),
  leader('抖音极速版', 'Beijing Douyin Technology Co., Ltd.'),
  leader('汽水音乐 - 随时听好歌', 'Beijing Douyin Technology Co., Ltd.'),
  leader(
    '快影-快手官方AI视频剪辑创作工具',
    'Beijing Kwai Technology Co., Ltd.',
  ),
  leader(
    '红果短剧 - 好内容多品类随心看',
    'Beijing Bimo Liuxiang Technology Co., Ltd.',
  ),
  leader('QQ', 'Tencent Technology (Shenzhen) Company Limited'),
  leader('微信', 'WeChat'),
];

const LINEAGE_LEADERS = [
  leader('리니지M', 'NC Corporation'),
  leader('리니지W', 'NC Corporation'),
  leader('리니지2M', 'NC Corporation'),
  leader('리니지M(12)', 'NC Corporation'),
  leader('리니지2 레볼루션', 'Netmarble'),
  leader('리니지2M(12)', 'NC Corporation'),
  leader('리니지 클래식 가이드', 'Ain Studio'),
  leader('퍼플: 게임 플레이와 채팅을 한 곳에서', 'NC Corporation'),
  leader('AION2', 'NC Corporation'),
  leader('린M:잊혀진 유산', 'Ujoy Games'),
];

const GOOGLE_PHOTOS_LEADERS = [
  leader('Google フォト', 'Google LLC'),
  leader('Gallery', 'Google LLC'),
  leader('フォトスキャン by Google フォト', 'Google LLC'),
  leader('Amazon Photos', 'Amazon Mobile LLC'),
  leader('F-Stop Gallery', 'Seelye Engineering'),
  leader('家族アルバム みてね - 子供の写真や動画を共有、整理', 'MIXI, Inc.'),
  leader(
    'ギャラリー - フォトビューア フォトギャラリ アルバム',
    'PhotoZen Studio',
  ),
  leader('Synology Photos', 'Synology Inc.'),
  leader('ギャラリー - アルバム & 写真、編集アプリ 画像', 'InShot Inc.'),
  leader('ギャラリー - フォトギャラリー & アルバム', 'Mobile_V5'),
];

const ZERO_LEADERS = [
  leader('Zero : AI Detector & Humanizer', 'jahanzaib Hameed'),
  leader('Humanize AI: ZeroAI', 'Pablo Paciello'),
  leader('GPTZero- AI Detector Humanizer', 'Shahzaib Ali'),
  leader('Humanize AI: Paraphrase Tools', 'LACIO BILISIM VE DIJITAL HIZMETLER'),
  leader('Zero: Fasting & Food Tracker', 'Zero Longevity Science, Inc.'),
  leader('BypassGPT - AI Detector Check', 'Warrance Tougas'),
  leader('AI-0: AI Media Generator', 'SEVENSOFT TECHNOLOGIES INC.'),
  leader('AIZero - AI Detector', 'BRIDGES HULL LTD'),
  leader('GPTZero: AI Detector Humanizer', 'Appzone Dijital Hizmetler'),
  leader('ScamZero: AI Scam Check', 'Miguel Palma'),
];

const ENGLISH_TO_HINDI = [
  leader('Google Translate', 'Google'),
  leader('Hindi-English Translator', 'Md Robi Ullah'),
  leader('English to Hindi', 'margaret kovatch'),
  leader('Desh Hindi Keyboard', 'ClusterDev Technologies Private Limited'),
  leader('Hindi to English Translate', 'Bhuvan Gupta'),
  leader('Hindi Dictionary & Translator', 'Puju Dekivadiya'),
  leader('English to Hindi & Hindi to English Dictionary', 'Nasreen Zulfiqar'),
  leader('Hindi Dictionary Offline', 'Piyush Parsaniya'),
  leader('Google - More ways to search', 'Google'),
  leader('Translate Voice Translator App', 'Nayer AbuAlSoud'),
];

const SURVIVAL_CRAFT = [
  leader('Survivalcraft 2', 'Candy Rufus Games'),
  leader('Survivalcraft', 'Candy Rufus Games'),
  leader('Survivalcraft Demo', 'Candy Rufus Games'),
  leader('Survivalcraft 2 Day One', 'Candy Rufus Games'),
  leader(
    'Survival Craft Quest',
    'Wooden Toys: slime games, antistress simulators',
  ),
  leader('MainOraft | 2D-Survival Craft', 'BUG-Studio'),
  leader('Survival & Craft: Multiplayer', 'Megame, LLC'),
  leader('Survivor Craft', 'Yso Corp'),
  leader('WinterCraft Survival Simulator', 'Go Dreams'),
  leader('Beardie Craft Survival', 'STELLAR FORGE'),
];

describe('a brand other apps also carry', () => {
  it('reads the exact name of the first leader as a brand though one other developer carries it', () => {
    expect(namedByLeaders(['快手'], KUAISHOU_LEADERS, OWN)).toBe(true);
  });

  it('reads a name most of whose carriers are one developer as a brand', () => {
    expect(namedByLeaders(['리니지'], LINEAGE_LEADERS, OWN)).toBe(true);
  });

  it('reads an exact name two other developers carry as no brand', () => {
    expect(
      namedByLeaders(
        ['calculator'],
        [
          leader('Calculator', 'Studio A'),
          leader('Calculator Plus', 'Studio B'),
          leader('Calculator', 'Studio C'),
        ],
        OWN,
      ),
    ).toBe(false);
  });

  it('reads a word three developers open their names with as no brand', () => {
    expect(
      namedByLeaders(
        ['weather'],
        [
          leader('Weather', 'Studio A'),
          leader('Weather Live', 'Studio B'),
          leader('Weather Radar', 'Studio C'),
        ],
        OWN,
      ),
    ).toBe(false);
  });

  it('allows one other developer only beside an exact name', () => {
    expect(LEADER_IMITATOR_GROUPS).toBe(1);
    const exact = leader('Acme', 'Studio A');
    expect(
      namedByLeaders(['acme'], [exact, leader('Acme Lite', 'Clone A')], OWN),
    ).toBe(true);
    expect(
      namedByLeaders(
        ['acme'],
        [exact, leader('Acme Lite', 'Clone A'), leader('Acme Pro', 'Clone B')],
        OWN,
      ),
    ).toBe(false);
  });

  it('tolerates the other developer only beside the first result', () => {
    expect(
      namedByLeaders(
        ['acme'],
        [FILLER[0], leader('Acme', 'Studio A'), leader('Acme Lite', 'Clone A')],
        OWN,
      ),
    ).toBe(false);
    expect(
      namedByLeaders(['english', 'to', 'hindi'], ENGLISH_TO_HINDI, OWN),
    ).toBe(false);
  });

  it('reads two apps of one exact name as a shared word', () => {
    expect(namedByLeaders(['zero', 'ai'], ZERO_LEADERS, OWN)).toBe(false);
    expect(
      namedByLeaders(
        ['acme'],
        [leader('Acme', 'Studio A'), leader('Acme', 'Studio B')],
        OWN,
      ),
    ).toBe(false);
  });

  it('never tolerates another developer whose title only contains the name', () => {
    expect(namedByLeaders(['gallery'], GOOGLE_PHOTOS_LEADERS, OWN)).toBe(false);
  });

  it('needs three carriers of one developer, twice the rest, to read a family', () => {
    expect(LEADER_FAMILY_MIN_CARRIERS).toBe(3);
    expect(LEADER_FAMILY_LEAD_FACTOR).toBe(2);
    const family = (carriers: number, others: number) => [
      ...Array.from({ length: carriers }, (_, index) =>
        leader(`Zeta ${index + 1}`, 'Zeta Games'),
      ),
      ...Array.from({ length: others }, (_, index) =>
        leader(`Zeta Guide ${index + 1}`, `Fan ${index + 1}`),
      ),
    ];
    expect(namedByLeaders(['zeta'], family(4, 2), OWN)).toBe(true);
    expect(namedByLeaders(['zeta'], family(3, 2), OWN)).toBe(false);
    expect(namedByLeaders(['zeta'], family(2, 1), OWN)).toBe(false);
    expect(namedByLeaders(['zeta'], family(3, 3), OWN)).toBe(false);
  });

  it('reads a family that ranks below another carrier', () => {
    expect(
      namedByLeaders(
        ['zeta'],
        [
          leader('Zeta Guide', 'Fan'),
          ...FILLER,
          leader('Zeta 1', 'Zeta Games'),
          leader('Zeta 2', 'Zeta Games'),
          leader('Zeta 3', 'Zeta Games'),
        ],
        OWN,
      ),
    ).toBe(true);
  });

  it('reads a word one other developer names an app with in another form as no brand', () => {
    expect(
      namedByLeaders(
        ['calculators'],
        [leader('Calculators', 'Studio A'), leader('Calculator', 'Studio B')],
        OWN,
      ),
    ).toBe(false);
  });

  it('reads a phrase a series is named after and others use as a shared phrase', () => {
    expect(namedByLeaders(['survival', 'craft'], SURVIVAL_CRAFT, OWN)).toBe(
      false,
    );
  });
});

const JAGRAN = 'Jagran Prakashan Limited';

const JAGRAN_LEADERS = [
  leader('Jagran Hindi News & Epaper App', JAGRAN),
  leader('The Daily Jagran', JAGRAN),
  leader('Jagran Local', JAGRAN),
  leader('Jagran Josh: Govt Jobs & Exams', JAGRAN),
  leader('Jagran TV', JAGRAN),
  leader('Amar Ujala Hindi News', 'Amar Ujala Limited'),
  leader('Dainik Bhaskar Hindi News', 'Dainik Bhaskar'),
];

const LEUMI_LEADERS = [
  leader('לאומי', 'Bank Leumi Le Israel'),
  leader('בנק מסד', 'הבנק הבינלאומי'),
  leader('לאומי עסקים', 'Bank Leumi Le Israel'),
  leader('הבנק הבינלאומי', 'הבנק הבינלאומי'),
  leader('לאומי טרייד Leumi Trade', 'Bank Leumi Le Israel'),
  leader('PEPPER – Mobile Banking', 'Bank Leumi Le Israel'),
  leader('bit ביט', 'BankHapoalim'),
  leader('בנק הפועלים - ניהול החשבון', 'BankHapoalim'),
  leader('בנק דיסקונט', 'Israel Discount Bank ltd.'),
  leader('Klarna: Smarter everyday money', 'Klarna Bank AB (publ)'),
];

describe('a publisher that fills the top of a search', () => {
  it("reads the publisher's name inside a keyword as its brand", () => {
    expect(namedByLeaders(['dainik', 'jagran'], JAGRAN_LEADERS, OWN)).toBe(
      true,
    );
  });

  it("reads a developer's name inside a keyword though its titles are in another script", () => {
    expect(
      namedByLeaders(['google', 'photos'], GOOGLE_PHOTOS_LEADERS, OWN),
    ).toBe(true);
  });

  it('reads no brand from words the publisher name does not hold', () => {
    expect(namedByLeaders(['hindi', 'news'], JAGRAN_LEADERS, OWN)).toBe(false);
  });

  it('reads no brand from a word only the titles hold', () => {
    expect(
      namedByLeaders(
        ['pro', 'camera'],
        [
          leader('Night Camera', 'Lumen Studio'),
          leader('Camera Pro X', 'Lumen Studio'),
          leader('Snap Editor', 'Other Studio'),
          leader('Pro Camera', 'Lumen Studio'),
        ],
        OWN,
      ),
    ).toBe(false);
  });

  it('reads no brand from a word another developer also titles with', () => {
    expect(
      namedByLeaders(
        ['camera'],
        [
          leader('Night Camera', 'Camera Vision Inc'),
          leader('Snap Editor', 'Other Studio'),
          leader('Selfie Camera', 'Camera Vision Inc'),
          leader('Pro Shot Camera', 'Camera Vision Inc'),
          leader('Open Camera', 'Mark Harman'),
        ],
        OWN,
      ),
    ).toBe(false);
  });

  it('reads no brand from a developer word no title leads with', () => {
    expect(
      namedByLeaders(
        ['mobile', 'shopping'],
        [
          leader('Amazon Shopping', 'Amazon Mobile LLC'),
          leader('Amazon Prime Video', 'Amazon Mobile LLC'),
          leader('Amazon Music', 'Amazon Mobile LLC'),
          leader('Shopping List', 'List Studio'),
        ],
        OWN,
      ),
    ).toBe(false);
    expect(namedByLeaders(['bank', 'transfer'], LEUMI_LEADERS, OWN)).toBe(
      false,
    );
  });

  it('needs three of the first four results by one publisher', () => {
    expect(LEADER_PUBLISHER_RANKS).toBe(4);
    expect(LEADER_PUBLISHER_MIN).toBe(3);
    const other = (title: string) => leader(title, 'Other Studio');
    const jagran = (title: string) => leader(title, JAGRAN);
    expect(
      namedByLeaders(
        ['dainik', 'jagran'],
        [
          other('Hindi Samachar'),
          jagran('The Daily Jagran'),
          other('Khabar Live'),
          jagran('Jagran TV'),
        ],
        OWN,
      ),
    ).toBe(false);
    expect(
      namedByLeaders(
        ['dainik', 'jagran'],
        [
          jagran('The Daily Jagran'),
          other('Hindi Samachar'),
          other('Khabar Live'),
          jagran('Jagran TV'),
          jagran('Jagran Local'),
        ],
        OWN,
      ),
    ).toBe(false);
  });

  it('never reads the own publisher as a rival brand', () => {
    expect(
      namedByLeaders(['dainik', 'jagran'], JAGRAN_LEADERS, {
        appIds: [],
        developerWords: ['jagran', 'prakashan'],
      }),
    ).toBe(false);
  });

  it('still needs a keyword of one to three words', () => {
    expect(
      namedByLeaders(
        ['dainik', 'jagran', 'hindi', 'epaper'],
        JAGRAN_LEADERS,
        OWN,
      ),
    ).toBe(false);
  });
});

describe("a keyword that holds the first leader's name", () => {
  const led = (first: SerpLeader, ...rest: SerpLeader[]) => [
    first,
    ...rest,
    ...FILLER,
  ];

  it("reads a keyword made of a common word and the first leader's name", () => {
    expect(namedByLeaders(['בנק', 'לאומי'], LEUMI_LEADERS, OWN)).toBe(true);
  });

  it("accepts one imitator of the first leader's name", () => {
    expect(
      namedByLeaders(
        ['בנק', 'לאומי'],
        [...LEUMI_LEADERS, leader('לאומי פלוס', 'Fan Studio')],
        OWN,
      ),
    ).toBe(true);
  });

  it('reads no brand from a first name other developers carry', () => {
    expect(
      namedByLeaders(
        ['pro', 'camera'],
        led(
          leader('Camera', 'Studio A'),
          leader('Camera+', 'Studio B'),
          leader('Open Camera', 'Studio C'),
        ),
        OWN,
      ),
    ).toBe(false);
    expect(
      namedByLeaders(
        ['hindi', 'news'],
        led(
          leader('News', 'Studio A'),
          leader('News Hindi Live', 'Studio B'),
          leader('Daily News', 'Studio C'),
        ),
        OWN,
      ),
    ).toBe(false);
    expect(
      namedByLeaders(
        ['scientific', 'calculator'],
        led(
          leader('Calculator', 'Google LLC'),
          leader('Calculator Plus', 'Studio B'),
          leader('Calculator Pro', 'Studio C'),
          leader('Smart Calculator', 'Studio D'),
        ),
        OWN,
      ),
    ).toBe(false);
  });

  it('reads no brand when another developer only holds the name in its title', () => {
    expect(
      namedByLeaders(
        ['photo', 'gallery'],
        led(
          leader('Gallery', 'Google LLC'),
          leader('F-Stop Gallery', 'Seelye Engineering'),
        ),
        OWN,
      ),
    ).toBe(false);
  });

  it('reads no brand from a first name an app of your own carries', () => {
    expect(
      namedByLeaders(
        ['בנק', 'לאומי'],
        [...LEUMI_LEADERS, leader('לאומי קארד', 'Hapoalim Cards', 'own-app')],
        { appIds: ['own-app'], developerWords: [] },
      ),
    ).toBe(false);
  });

  it('leaves a name equal to the keyword to the first three leaders', () => {
    const own = (title: string, id: string) => leader(title, 'Own Studio', id);
    expect(
      namedByLeaders(
        ['acme'],
        [
          own('Notes Plus', 'own-1'),
          own('Paint Plus', 'own-2'),
          own('Clock Plus', 'own-3'),
          leader('Acme', 'Acme Corp'),
          ...FILLER,
          leader('Notes', 'Studio D'),
        ],
        { appIds: ['own-1', 'own-2', 'own-3'], developerWords: [] },
      ),
    ).toBe(false);
  });

  it('reads the first leader only', () => {
    expect(
      namedByLeaders(
        ['בנק', 'לאומי'],
        [leader('בנק דיסקונט', 'Israel Discount Bank ltd.'), ...LEUMI_LEADERS],
        OWN,
      ),
    ).toBe(false);
  });

  it('needs five stored leaders', () => {
    expect(LEADER_NAME_MIN_LEADERS).toBe(5);
    const thin = [leader('לאומי', 'Bank Leumi Le Israel'), ...FILLER];
    expect(namedByLeaders(['בנק', 'לאומי'], thin, OWN)).toBe(false);
    expect(
      namedByLeaders(
        ['בנק', 'לאומי'],
        [...thin, leader('Notes', 'Studio D')],
        OWN,
      ),
    ).toBe(true);
  });

  it('needs the name in a row inside a longer keyword', () => {
    const leumi = leader('לאומי טרייד', 'Bank Leumi Le Israel');
    expect(
      namedByLeaders(
        ['לאומי', 'בנק', 'טרייד'],
        led(leumi, leader('Notes', 'Studio D')),
        OWN,
      ),
    ).toBe(false);
    expect(
      namedByLeaders(
        ['בנק', 'לאומי', 'טרייד'],
        led(leumi, leader('Notes', 'Studio D')),
        OWN,
      ),
    ).toBe(true);
  });
});

describe('a cyrillic keyword', () => {
  it('reads a cyrillic keyword a latin leader name spells', () => {
    expect(
      namedByLeaders(
        ['приват24'],
        [
          leader('Privat24 – mobile bank', 'PrivatBank'),
          leader('Дія', 'Ministry of Digital Transformation of Ukraine'),
          leader('Telegram Messenger', 'Telegram FZ-LLC'),
          leader('TikTok - Videos, Music & LIVE', 'TikTok Ltd.'),
          leader('monobank — digital mobile bank', 'UNIVERSAL BANK, PRAT'),
        ],
        OWN,
      ),
    ).toBe(true);
  });

  it('keeps a cyrillic generic word generic', () => {
    expect(
      namedByLeaders(
        ['банк'],
        [
          leader('Bank of America', 'Bank of America'),
          leader('Bank Mobile', 'Studio B'),
          ...FILLER,
        ],
        OWN,
      ),
    ).toBe(false);
  });

  it('counts carriers in both spellings', () => {
    expect(
      namedByLeaders(
        ['радио'],
        [
          leader('Погода', 'Studio W'),
          leader('Radio Garden', 'Studio A'),
          leader('Радио Рекорд', 'Studio B'),
          leader('Радио Онлайн', 'Studio C'),
        ],
        OWN,
      ),
    ).toBe(false);
  });

  it('reads a latin exact name with an imitator in cyrillic', () => {
    expect(
      namedByLeaders(
        ['каспи'],
        [
          leader('Kaspi', 'Studio A'),
          leader('Каспи Guide', 'Studio B'),
          ...FILLER,
        ],
        OWN,
      ),
    ).toBe(true);
  });

  it('counts one name in both alphabets as two carriers, not an imitator', () => {
    expect(
      namedByLeaders(
        ['каспи'],
        [leader('Каспи', 'Studio A'), leader('Kaspi', 'Studio B'), ...FILLER],
        OWN,
      ),
    ).toBe(false);
  });

  it('still matches a cyrillic keyword against a cyrillic name', () => {
    expect(
      namedByLeaders(
        ['каспи'],
        [leader('Каспи', 'Kaspi Bank'), ...FILLER],
        OWN,
      ),
    ).toBe(true);
  });
});

const VIPPS = 'Vipps MobilePay AS';

const MOBILEPAY_LEADERS = [
  leader('MobilePay', VIPPS),
  leader('Get paid - by Vipps MobilePay', VIPPS),
  leader('Vipps', VIPPS),
  leader('Mobily Pay', 'Etihad Digital Financial Company'),
  leader('PayPal - Send, Manage, Pay', 'PayPal, Inc.'),
  leader('Mobile Point-of-sale', VIPPS),
  leader('ChatGPT', 'OpenAI OpCo, LLC'),
];

const VIPPS_IDENTITY: OwnIdentity = {
  appIds: [],
  developerWords: developerWordsOf(VIPPS),
};

describe('namedByOwnLeaders', () => {
  it('reads a name an own leader leads with', () => {
    expect(
      namedByOwnLeaders(['mobilepay'], MOBILEPAY_LEADERS, VIPPS_IDENTITY),
    ).toBe(true);
  });

  it('reads no own name a rival also carries', () => {
    expect(
      namedByOwnLeaders(
        ['mobilepay'],
        [...MOBILEPAY_LEADERS, leader('Mobilepay Wallet', 'Other Dev')],
        VIPPS_IDENTITY,
      ),
    ).toBe(false);
  });

  it('reads the first three leaders only', () => {
    expect(
      namedByOwnLeaders(
        ['mobilepay'],
        [...FILLER, leader('MobilePay', VIPPS)],
        VIPPS_IDENTITY,
      ),
    ).toBe(false);
  });

  it('reads no own name from a word an own title holds later', () => {
    expect(
      namedByOwnLeaders(
        ['wallet'],
        [leader('Pay Wallet', VIPPS), ...FILLER],
        VIPPS_IDENTITY,
      ),
    ).toBe(false);
  });
});

describe('joined and spaced leader names', () => {
  const LEBONCOIN = leader('leboncoin', 'LBC France', '484115113');
  const EDEVLET = leader(
    'e-Devlet',
    'T.C. CUMHURBAŞKANLIĞI SİBER GÜVENLİK BAŞKANLIĞI',
    '976505454',
  );

  it('reads a leader whose name the keyword spells spaced or joined', () => {
    expect(namedByLeaders(['le', 'bon', 'coin'], [LEBONCOIN], OWN)).toBe(true);
    expect(namedByLeaders(['edevlet'], [EDEVLET], OWN)).toBe(true);
  });

  it('never reads the own app spelled another way', () => {
    expect(
      namedByLeaders(['le', 'bon', 'coin'], [LEBONCOIN], {
        appIds: ['484115113'],
        developerWords: [],
      }),
    ).toBe(false);
    expect(
      namedByLeaders(['edevlet'], [EDEVLET], {
        appIds: ['976505454'],
        developerWords: [],
      }),
    ).toBe(false);
  });

  it('reads a spaced name past the first three leaders as nothing', () => {
    expect(
      namedByLeaders(
        ['le', 'bon', 'coin'],
        [
          ...FILLER,
          leader('Other', 'Studio D'),
          leader('Le bon coin des petite annonce', 'tawfik yassine'),
        ],
        OWN,
      ),
    ).toBe(false);
  });
});

describe('common words the search leaders share', () => {
  it('reads a word other top ten apps carry as no brand', () => {
    const preguntados = { appIds: ['own'], developerWords: ['etermax'] };
    expect(
      namedByLeaders(
        ['trivia'],
        [
          leader('Preguntados: Juegos de Trivia', 'etermax', 'own'),
          leader('Preguntados Retro Trivia', 'etermax'),
          leader('TRIVIA 360: Juego de preguntas', 'Smart Owl Apps'),
          leader(
            'Millonario: Juego de preguntas',
            'Trivia & Quiz Games by Nuomondo',
          ),
          leader(
            'Trivia Madera: Trivia Blocks',
            'Quiz & Trivia Games by Mno Go Apps',
          ),
        ],
        preguntados,
      ),
    ).toBe(false);
    expect(
      namedByLeaders(
        ['banco'],
        [
          leader('Banco del Bienestar Movil', 'Banco del Bienestar'),
          leader('BBVA México', 'BBVA Bancomer, S.A.'),
          leader('Nu: Haz más con tu dinero', 'NU PAGAMENTOS'),
          leader('Banco Azteca', 'Banco Azteca'),
          leader('Revolut — Banco y más', 'Revolut Ltd'),
        ],
        OWN,
      ),
    ).toBe(false);
  });

  it('counts a lower leader that spells the words joined as another app carrying them', () => {
    expect(
      namedByLeaders(
        ['storm', 'tracker'],
        [
          leader('Storm Tracker°', 'Impala Studios'),
          leader(
            'Storm Radar: Weather Tracker',
            'The Weather Channel Interactive',
          ),
          leader(
            'The Weather Channel - Radar',
            'The Weather Channel Interactive',
          ),
          leader('WDAY StormTRACKER', 'Forum Communications Company'),
        ],
        OWN,
      ),
    ).toBe(false);
  });

  it('reads a developer as naming the words only when its name starts with them', () => {
    const health = [
      leader('Apple Health', 'Apple'),
      leader('e-Nabız', 'T.C. Saglik Bakanligi'),
      leader('CDAS', 'T.C. Saglik Bakanligi'),
    ];
    expect(namedByLeaders(['saglik'], health, OWN)).toBe(false);
    expect(namedByLeaders(['apple'], health, OWN)).toBe(true);
  });

  it('never merges unrelated developers that share a common word into one family', () => {
    expect(
      namedByLeaders(
        ['bank'],
        [
          leader('Chase Mobile', 'JPMorgan Chase & Co.'),
          leader('Bank of America', 'Bank of America'),
          leader('Wells Fargo', 'Wells Fargo'),
          leader('Capital One', 'Capital One'),
          leader('U.S. Bank', 'U.S. Bank'),
        ],
        OWN,
      ),
    ).toBe(false);
    expect(
      namedByLeaders(
        ['quiz'],
        [
          leader('Millonario', 'Trivia & Quiz Games by Nuomondo'),
          leader('Brain Test', 'Unico Studio'),
          leader('Trivia Madera', 'Quiz & Trivia Games by Mno Go Apps'),
        ],
        OWN,
      ),
    ).toBe(false);
  });

  it('reads a developer as naming only a keyword that is its whole name', () => {
    expect(
      namedByLeaders(
        ['simple'],
        [leader('Weather Live', 'Simple Design Ltd.')],
        OWN,
      ),
    ).toBe(false);
    expect(
      namedByLeaders(
        ['savings'],
        [leader('SavingsBox App', 'Savings Box Global Impact Ltd')],
        OWN,
      ),
    ).toBe(false);
    expect(
      namedByLeaders(['spotify'], [leader('Music', 'Spotify AB')], OWN),
    ).toBe(true);
    expect(
      namedByLeaders(
        ['super', 'cell'],
        [leader('Clash Royale', 'Supercell')],
        OWN,
      ),
    ).toBe(true);
  });

  it('reads no rival brand in a word the own app also carries', () => {
    expect(
      namedByLeaders(
        ['acme'],
        [
          leader('Acme Notes', 'Own Studio', 'own'),
          leader('Acme Tools', 'Rival'),
        ],
        { appIds: ['own'], developerWords: [] },
      ),
    ).toBe(false);
  });

  it('keeps an app of a family developer in the family when its title says something else', () => {
    expect(
      namedByLeaders(
        ['santander'],
        [
          leader('App Santander', BANCO),
          leader('Santander Nómina', BANCO),
          leader('Nu: Haz más con tu dinero', 'NU PAGAMENTOS'),
          leader('Enlace Móvil (BET)', BANCO),
          leader('Santander España', 'Banco Santander'),
        ],
        OWN,
      ),
    ).toBe(true);
  });

  it('reads a possessive title the same way when it names and when it carries', () => {
    expect(
      namedByLeaders(
        ['victoria', 'secret'],
        [leader("Victoria's Secret", 'L Brands'), leader('Fashion', 'Zara')],
        OWN,
      ),
    ).toBe(true);
  });

  it('keeps two developers apart when only one spells the words apart', () => {
    expect(
      namedByLeaders(
        ['cheap', 'tickets'],
        [
          leader('CheapTickets Hotels & Flights', 'cheaptickets.com'),
          leader('Cheap Tickets Online', 'Cheap Tickets Finder ltd.'),
          leader('Expedia: Hotels, Flights, Cars', 'Expedia'),
        ],
        OWN,
      ),
    ).toBe(false);
  });

  it('groups leaders without a stored developer apart', () => {
    expect(
      namedByLeaders(
        ['santander'],
        [
          leader('App Santander', null, '498944221'),
          leader('Santander Nómina', null, '1447292951'),
          leader('Santander Empresas', null, '1061513591'),
        ],
        OWN,
      ),
    ).toBe(false);
  });

  it('reads a spaceless word only at the start of a leader name', () => {
    expect(
      namedByLeaders(
        ['은행'],
        [
          leader('KB스타뱅킹', 'Kookmin Bank Co., Ltd.'),
          leader('하나은행, 새로워진 하나원큐를 경험해 보세요', 'Hana Bank'),
          leader('케이뱅크', '케이뱅크'),
        ],
        OWN,
      ),
    ).toBe(false);
    expect(
      namedByLeaders(['하나'], [leader('하나은행', 'Hana Bank')], OWN),
    ).toBe(true);
  });
});

describe('isOwnLeader', () => {
  it('reads the own id or the own developer and nothing else', () => {
    const own = { appIds: ['1'], developerWords: ['zynga'] };
    expect(isOwnLeader(leader('A', null, '1'), own)).toBe(true);
    expect(isOwnLeader(leader('A', 'Zynga Inc.', '2'), own)).toBe(true);
    expect(isOwnLeader(leader('A', 'Zynga Poker', '2'), own)).toBe(false);
    expect(isOwnLeader(leader('A'), OWN)).toBe(false);
  });
});

describe('a family below another carrier', () => {
  it('reads a family three times as large as the rest as one brand', () => {
    const leaders = [
      leader('Dash Runner', 'Indie One'),
      leader('Dash Rivals', 'Indie Two'),
      leader('Geometry Dash', 'RobTop Games AB'),
      leader('Geometry Dash Lite', 'RobTop Games AB'),
      leader('Geometry Dash Meltdown', 'RobTop Games AB'),
      leader('Geometry Dash World', 'RobTop Games AB'),
    ];
    expect(namedByLeaders(['geometry', 'dash'], leaders, OWN)).toBe(true);
    expect(
      namedByLeaders(
        ['geometry', 'dash'],
        [...leaders.slice(0, 4), leader('Geometry Dash Clone', 'Indie Three')],
        OWN,
      ),
    ).toBe(false);
  });
});

describe('namedByOneDeveloper', () => {
  const family = [
    leader('App Santander', BANCO),
    leader('Santander España', 'Banco Santander'),
    leader('Santander Consumer', 'Santander Consumer USA Inc.'),
  ];

  it('reads a name only one developer carries', () => {
    expect(namedByOneDeveloper(['santander'], [family[0]], OWN)).toBe(true);
  });

  it('never merges developers into a family', () => {
    expect(namedByLeaders(['santander'], family, OWN)).toBe(true);
    expect(namedByOneDeveloper(['santander'], family, OWN)).toBe(false);
  });
});

describe("a phrase that holds a rival's own name", () => {
  const stickers = (...others: SerpLeader[]) => [
    leader('Sticker Maker', 'Studio One'),
    leader('Sticker Packs', 'Studio Two'),
    leader('Sticker Studio', 'Studio Five'),
    leader('WhatsApp', 'WhatsApp Inc.'),
    ...others,
  ];

  it('reads the phrase as a brand when the rival publishes under that name', () => {
    expect(
      namedByLeaders(
        ['whatsapp', 'stickers'],
        stickers(leader('Memes Stickers For WhatsApp', 'Studio Three')),
        OWN,
      ),
    ).toBe(true);
  });

  it('reads no brand while another developer leads a title with the name', () => {
    expect(
      namedByLeaders(
        ['whatsapp', 'stickers'],
        stickers(leader('WhatsApp Stickers Pro', 'Studio Three')),
        OWN,
      ),
    ).toBe(false);
  });

  it('reads no brand when two other developers carry the name', () => {
    expect(
      namedByLeaders(
        ['whatsapp', 'stickers'],
        stickers(
          leader('Memes Stickers For WhatsApp', 'Studio Three'),
          leader('Love Stickers for WhatsApp', 'Studio Four'),
        ),
        OWN,
      ),
    ).toBe(false);
  });

  it('reads no brand from a name its developer does not open with', () => {
    expect(
      namedByLeaders(
        ['watch', 'tv'],
        [
          leader('Watch Party', 'Streaming Friends'),
          leader('TV Guide', 'Guides'),
        ],
        OWN,
      ),
    ).toBe(false);
  });
});

describe('a package that names the publisher', () => {
  it('reads a keyword a leader publishes under as a brand', () => {
    expect(
      namedByLeaders(
        ['paymaya'],
        [
          leader(
            'Maya - savings, loans, cards',
            'Maya Philippines',
            'com.paymaya',
          ),
        ],
        OWN,
      ),
    ).toBe(true);
  });

  it('reads only the first two package segments', () => {
    expect(
      namedByLeaders(
        ['tasks'],
        [leader('Planner Pro', 'Planner Studio', 'com.planner.tasks')],
        OWN,
      ),
    ).toBe(false);
  });

  it('needs the publisher to write the package name', () => {
    expect(
      namedByLeaders(
        ['photo'],
        [
          leader(
            'Beauty Lens',
            'Lens Studio',
            'photo.camera.beauty.makeup.camera',
          ),
        ],
        OWN,
      ),
    ).toBe(false);
  });

  it('needs a package and a name of at least four letters', () => {
    expect(
      namedByLeaders(
        ['cib'],
        [leader('Mobile', 'Bank', 'com.cib.mobile')],
        OWN,
      ),
    ).toBe(false);
    expect(
      namedByLeaders(['cibeg'], [leader('Mobile', 'Bank', 'cibeg')], OWN),
    ).toBe(false);
  });
});

describe('a name no leader title writes', () => {
  const vodafone = [
    leader('Ana Vodafone', 'Vodafone International Services'),
    leader('Vodafone Business', 'Vodafone Egypt Telecommunications S.A.E'),
    leader('WhatsApp', 'WhatsApp Inc.'),
    leader('Vodafone Yanımda', 'Vodafone Holding'),
  ];

  it('reads a search the first two results of one publisher answer as a brand', () => {
    expect(namedByLeaders(['فودافون', 'كاش'], vodafone, OWN)).toBe(true);
  });

  it('needs three titles of that publisher', () => {
    expect(namedByLeaders(['فودافون', 'كاش'], vodafone.slice(0, 3), OWN)).toBe(
      false,
    );
  });

  it('needs both of the first two results from that publisher', () => {
    expect(
      namedByLeaders(
        ['فودافون', 'كاش'],
        [vodafone[0], vodafone[2], vodafone[1], vodafone[3]],
        OWN,
      ),
    ).toBe(false);
  });

  it('keeps one developer whose titles leave out its name', () => {
    const banque = [
      leader('BM Online', 'Banque Misr S.A.E'),
      leader('BM Soft Token', 'Banque Misr S.A.E'),
      leader('WhatsApp', 'WhatsApp Inc.'),
      leader('BM Business', 'Banque Misr S.A.E'),
    ];
    expect(namedByLeaders(['بنك', 'مصر'], banque, OWN)).toBe(true);
  });

  it('never joins developers that share only a first word', () => {
    const beijing = [
      leader('Kids Puzzle', 'Beijing Sunrise Technology'),
      leader('Learn ABC', 'Beijing River Software'),
      leader('Baby Games', 'Beijing Mountain Network'),
      leader('WhatsApp', 'WhatsApp Inc.'),
    ];
    expect(namedByLeaders(['ألعاب', 'أطفال'], beijing, OWN)).toBe(false);
  });

  it('never counts a developer that shares only a first word', () => {
    const beijing = [
      leader('Kids Puzzle', 'Beijing Sunrise Technology'),
      leader('Learn ABC', 'Beijing Sunrise Technology'),
      leader('WhatsApp', 'WhatsApp Inc.'),
      leader('Instagram', 'Instagram, Inc.'),
      leader('Baby Games', 'Beijing River Software'),
    ];
    expect(namedByLeaders(['ألعاب', 'أطفال'], beijing, OWN)).toBe(false);
    expect(
      namedByLeaders(
        ['ألعاب', 'أطفال'],
        [
          ...beijing.slice(0, 4),
          leader('Math Kids', 'Beijing Sunrise Technology'),
        ],
        OWN,
      ),
    ).toBe(true);
  });

  it('counts a developer whose name opens with the first developer name', () => {
    expect(
      namedByLeaders(
        ['百佳'],
        [
          leader('PNS 網購', 'AS Watson & Company, Limited'),
          leader('MoneyBack', 'AS Watson & Company, Limited'),
          leader('WhatsApp', 'WhatsApp Inc.'),
          leader('屈臣氏香港', "Watson's The Chemist"),
        ],
        OWN,
      ),
    ).toBe(true);
  });

  it('reads no brand when a title writes a word of the keyword', () => {
    expect(
      namedByLeaders(
        ['فودافون', 'كاش'],
        [...vodafone, leader('كاش موبايل', 'Pay Studio')],
        OWN,
      ),
    ).toBe(false);
  });

  it('reads no brand from a keyword in latin letters', () => {
    expect(namedByLeaders(['vodafone', 'cash'], vodafone, OWN)).toBe(false);
  });

  it('reads no brand when the publisher is the own app', () => {
    const own = { appIds: [], developerWords: ['vodafone', 'holding'] };
    expect(
      namedByLeaders(
        ['فودافون', 'كاش'],
        [vodafone[3], vodafone[0], vodafone[1]],
        own,
      ),
    ).toBe(false);
  });
});

describe('a phrase other publishers describe their apps with', () => {
  const games = (...others: SerpLeader[]) => [
    leader('Kids Games: Toddler Fun', 'Joy Studio'),
    leader('Toddler Games for Kids', 'Play Studio'),
    leader('Learning Games for Kids', 'Smart Studio'),
    leader('Baby Games', 'Baby Studio'),
    ...others,
  ];

  it('reads a phrase one app opens with as generic when three other publishers use its words', () => {
    expect(namedByLeaders(['kids', 'games'], games(), OWN)).toBe(false);
  });

  it('needs three other publishers to use its words', () => {
    expect(namedByLeaders(['kids', 'games'], games().slice(0, 3), OWN)).toBe(
      true,
    );
  });

  it('needs every word of the phrase used by another publisher', () => {
    expect(
      namedByLeaders(
        ['kids', 'arcade'],
        [
          leader('Kids Arcade', 'Joy Studio'),
          leader('Toddler Games for Kids', 'Play Studio'),
          leader('Learning Games for Kids', 'Smart Studio'),
          leader('Baby Kids', 'Baby Studio'),
        ],
        OWN,
      ),
    ).toBe(true);
  });

  it('keeps a phrase several apps of one publisher carry a brand', () => {
    expect(
      namedByLeaders(
        ['kids', 'games'],
        games(leader('Kids Games 2', 'Joy Studio')),
        OWN,
      ),
    ).toBe(true);
  });

  it('splits a spaceless keyword into its words', () => {
    expect(
      namedByLeaders(
        ['美妝相機'],
        [
          leader('美妝相機 Pro', '美圖'),
          leader('美妝 教學', 'Studio A'),
          leader('相機 濾鏡', 'Studio B'),
          leader('自拍相機', 'Studio C'),
        ],
        OWN,
      ),
    ).toBe(false);
  });
});

describe('a leader published under the keyword', () => {
  const PUSHOVER = leader('Pushover Notifications', 'Pushover, LLC');
  const carrying = (count: number, name = 'Pushover') =>
    Array.from({ length: count }, (_, index) =>
      leader(`${name} ${index}D`, `Studio ${index}`),
    );
  const published = (
    word: string,
    title: string,
    developer: string,
    own: OwnIdentity = OWN,
  ) =>
    namedByLeaders(
      [word],
      [
        leader(title, developer),
        leader('Storm Alerts', 'Studio X'),
        leader('Route Finder', 'Studio Y'),
        ...carrying(2, word),
      ],
      own,
    );

  it('reads the keyword as its brand beside two other developers', () => {
    expect(LEADER_NAMESAKE_GROUPS).toBe(2);
    expect(
      namedByLeaders(
        ['pushover'],
        [PUSHOVER, ...FILLER, ...carrying(LEADER_NAMESAKE_GROUPS)],
        OWN,
      ),
    ).toBe(true);
  });

  it('reads the exact name of a company as its brand beside two imitators', () => {
    expect(
      namedByLeaders(
        ['acme'],
        [
          leader('Acme', 'Acme Corp'),
          leader('Acme Lite', 'Clone A'),
          leader('Acme Pro', 'Clone B'),
        ],
        OWN,
      ),
    ).toBe(true);
  });

  it('reads a word three other developers carry as no brand', () => {
    expect(
      namedByLeaders(
        ['pushover'],
        [PUSHOVER, ...FILLER, ...carrying(LEADER_NAMESAKE_GROUPS + 1)],
        OWN,
      ),
    ).toBe(false);
  });

  it.each([
    ['dave', 'Dave: Credit & Cash', 'Dave'],
    ['twitch', 'Twitch: Live Streaming', 'Twitch Interactive, Inc.'],
    ['mano', 'MANO food & products delivery', 'Mano group Ltd'],
  ])('reads %s in "%s" by %s', (word, title, developer) => {
    expect(published(word, title, developer)).toBe(true);
  });

  it.each([
    ['budget', 'Budget: Money Planner', 'Budget Apps'],
    ['calculator', 'Calculator Plus', 'Calculator Labs'],
    ['piano', 'Piano Lessons', 'Piano Studio'],
    ['chess', 'Chess Online', 'Chess Mobile Ltd'],
    ['zeta', 'Zeta 1', 'Zeta Games'],
    ['weather', 'Weather Radar', 'Weather Team'],
    ['coffee', 'Coffee Maps', 'Coffee Company'],
    ['shop', 'Shop: Track, Pay, Discover', 'Shopify Inc.'],
    ['sans', 'SANS OnDemand', 'SANS Institute'],
    ['fish', 'Fishbrain - Fishing App', 'FishBrain'],
  ])('reads no brand in %s from "%s" by %s', (word, title, developer) => {
    expect(published(word, title, developer)).toBe(false);
  });

  it('reads a title that joins the keyword to a capitalised word', () => {
    expect(
      namedByLeaders(
        ['anki'],
        [
          leader('AnkiMobile Flashcards', 'Anki Software, LLC'),
          leader('Noji (formerly Anki Pro)', 'DELIGHTHUB PTE. LTD.'),
          leader('Anki Flashcards by Renki', 'TheRoaming, Inc'),
        ],
        OWN,
      ),
    ).toBe(true);
  });

  it.each([
    ['memo', 'Memorise: Learn Texts', 'Memo Ltd'],
    ['note', 'Notebook', 'Note, Inc.'],
    ['note', 'NOTEBOOK', 'Note, Inc.'],
  ])(
    'reads no brand in %s from the longer word that opens "%s"',
    (word, title, developer) => {
      expect(published(word, title, developer)).toBe(false);
    },
  );

  it('needs the title to open with the keyword too', () => {
    expect(published('weather', 'Storm Radar', 'Weather Inc')).toBe(false);
  });

  it('reads the same class wherever the app ranks in the first three', () => {
    const others = [...FILLER, ...carrying(2)];
    const at = (rank: number) =>
      namedByLeaders(
        ['pushover'],
        [...others.slice(0, rank), PUSHOVER, ...others.slice(rank)],
        OWN,
      );

    expect([0, 1, 2, 3].map(at)).toEqual([true, true, true, false]);
  });

  it('reads no rival brand in a name the own app carries too', () => {
    const own = leader('Pushover 3D', 'Gameloops', '42');

    expect(
      namedByLeaders(['pushover'], [PUSHOVER, ...FILLER, own], {
        appIds: ['42'],
        developerWords: [],
      }),
    ).toBe(false);
  });

  it('reads no rival brand in a word the own listing holds', () => {
    const listing = (...listingWords: string[]): OwnIdentity => ({
      ...OWN,
      listingWords,
    });
    const budget = (own: OwnIdentity) =>
      published('budget', 'Budget: Money Planner', 'Budget, Inc.', own);

    expect(budget(listing('budget', 'planner'))).toBe(false);
    expect(budget(listing('budgets'))).toBe(false);
    expect(budget(listing('expense', 'tracker'))).toBe(true);
  });

  it('never reads the own app', () => {
    expect(
      namedByLeaders(['pushover'], [PUSHOVER, ...FILLER, ...carrying(2)], {
        appIds: [],
        developerWords: developerWordsOf('Pushover, LLC'),
      }),
    ).toBe(false);
  });
});

describe('sharesLeaderName', () => {
  const WORDS = [
    leader('Notes: Write Ideas', 'Studio D'),
    leader('Markdown Editor', 'Studio E'),
  ];

  it.each([
    ['habitify', 'Habitify: Habit Tracker'],
    ['obsidian', 'Obsidian - Connected Notes'],
    ['calendar', 'Calendars'],
  ])('questions %s when a leader is named "%s"', (word, title) => {
    expect(
      sharesLeaderName([word], [...WORDS, leader(title, 'Studio F')], OWN),
    ).toBe(true);
  });

  it('questions a word the developer name opens with and the title holds', () => {
    const viber = leader('Rakuten Viber Messenger', 'Viber Media SARL.');

    expect(sharesLeaderName(['viber'], [viber], OWN)).toBe(true);
    expect(sharesLeaderName(['messenger'], [viber], OWN)).toBe(false);
    expect(
      sharesLeaderName(['viber'], [leader('Messenger', 'Viber Media')], OWN),
    ).toBe(false);
  });

  describe('a word the package name of a leader publishes under', () => {
    const spanishDict = leader(
      'SpanishDictionary.com Learning',
      'Curiosity Media, Inc.',
      'com.spanishdict.spanishdict',
    );
    const questions = (
      word: string,
      leaders: SerpLeader[],
      own: OwnIdentity = OWN,
    ) => sharesLeaderName([word], leaders, own);

    it('questions the word though the title spells the name another way', () => {
      expect(questions('spanishdict', [spanishDict, ...FILLER])).toBe(true);
    });

    it('leaves a word another publisher titles with alone', () => {
      const radar = leader('Radar Live', 'TWC', 'com.weather.Weather');

      expect(questions('weather', [radar, ...FILLER])).toBe(true);
      expect(
        questions('weather', [radar, leader('Weather Forecast', 'Studio A')]),
      ).toBe(false);
    });

    it('leaves a word another publisher packages under alone', () => {
      const radar = leader('Radar Live', 'TWC', 'com.weather.alpha');
      const clouds = (developer: string) =>
        leader('Cloud Forecast', developer, 'com.weather.bravo');

      expect(questions('weather', [radar, clouds('TWC')])).toBe(true);
      expect(questions('weather', [radar, clouds('Studio A')])).toBe(false);
    });

    it('reads the publisher segment only', () => {
      const sounds = leader('Sleep Sounds', 'Studio F', 'info.zen.relaxation');

      expect(questions('info', [sounds])).toBe(false);
      expect(questions('relaxation', [sounds])).toBe(false);
      expect(
        questions('art', [leader('Sketch', 'Studio F', 'com.art.sketch')]),
      ).toBe(false);
    });

    it('never questions the package of the own app', () => {
      expect(
        questions('spanishdict', [spanishDict], {
          appIds: ['com.spanishdict.spanishdict'],
          developerWords: [],
        }),
      ).toBe(false);
    });

    it('reads the first three leaders only', () => {
      expect(questions('spanishdict', [...FILLER, spanishDict])).toBe(false);
    });
  });

  it('leaves a word the own listing already shows alone', () => {
    const leaders = [leader('Chess', 'Studio F'), leader('Viber', 'Studio G')];
    const own = { ...OWN, listingWords: ['chess', 'play'] };

    expect(sharesLeaderName(['chess'], leaders, own)).toBe(false);
    expect(sharesLeaderName(['viber'], leaders, own)).toBe(true);
  });

  it('leaves a phrase and an empty keyword alone', () => {
    const tuner = leader('Guitar Tuner', 'Studio F');

    expect(sharesLeaderName(['guitar', 'tuner'], [tuner], OWN)).toBe(false);
    expect(sharesLeaderName([], [tuner], OWN)).toBe(false);
  });

  it('leaves a word that only opens a longer name alone', () => {
    expect(
      sharesLeaderName(['habit'], [leader('Habit Tracker', 'Studio F')], OWN),
    ).toBe(false);
  });

  it('reads the first three leaders only', () => {
    const named = leader('Obsidian', 'Dynalist Inc.');

    expect(sharesLeaderName(['obsidian'], [...FILLER, named], OWN)).toBe(false);
  });

  it('never questions the name of the own app', () => {
    expect(
      sharesLeaderName(['obsidian'], [leader('Obsidian', 'Dynalist', '7')], {
        appIds: ['7'],
        developerWords: [],
      }),
    ).toBe(false);
  });
});
