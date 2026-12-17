import { KeywordClass, SerpFlag } from '@asobeast/shared';
import { SerpLeader } from '../scoring/score-signals';
import { brandProfileOf, classifyKeyword } from './keyword-class';
import STORED_SEARCHES from './stored-searches.fixture.json';

interface StoredSearch {
  app: {
    title: string;
    developer: string | null;
    storeAppId: string;
    competitorTitles: string[];
  };
  text: string;
  serpRelevance: number;
  flags: string[];
  leaders: SerpLeader[];
}

type SearchName = keyof typeof STORED_SEARCHES;

const classOf = (name: SearchName): KeywordClass => {
  const search: StoredSearch = STORED_SEARCHES[name];
  return classifyKeyword(
    {
      text: search.text,
      flags: search.flags as SerpFlag[],
      serpRelevance: search.serpRelevance,
      leaders: search.leaders,
    },
    brandProfileOf(search.app),
  );
};

describe('keyword classes of stored searches', () => {
  it.each<[string, SearchName]>([
    [
      'a game a family leads below an imitator',
      'GEOMETRY_DASH_FOR_HEXAGON_AS_US',
    ],
    ['a game series of one developer', 'IMPOSSIBLE_GAME_FOR_HEXAGON_AS_US'],
    ['a series a family carries', 'MY_TOWN_FOR_TOCA_GP_NZ'],
    ['a game a family names', 'ASPHALT_FOR_HILLCLIMB_GP_NO'],
    ['a name one publisher holds in a phrase', 'DUOLINGO_ABC_FOR_KHAN_AS_US'],
    ['a messenger a phrase holds', 'WHATSAPP_STICKERS_FOR_STICKERS_AS_US'],
    ['a bank its package names', 'CIB_FOR_INSTAPAY_AS_EG'],
    ['a bank its package names on Google Play', 'CIB_FOR_INSTAPAY_GP_EG'],
    ['a wallet its package names', 'PAYMAYA_FOR_GCASH_GP_PH'],
    ['a store most results name', 'AMAZON_FOR_ALLEGRO_AS_PL'],
    ['a store most results name on Google Play', 'AMAZON_FOR_TAKEALOT_GP_ZA'],
    ['a network most results name', 'NBC_FOR_PEACOCK_GP_US'],
    [
      'a game a family names in another script',
      'LINEAGE_FOR_DRAGONSWORD_GP_KR',
    ],
    [
      'a wallet no title writes in its script',
      'VODAFONE_CASH_FOR_INSTAPAY_AS_EG',
    ],
    ['a bank no title writes in its script', 'BANQUE_MISR_FOR_INSTAPAY_AS_EG'],
    ['a store no title writes in its script', 'PARKNSHOP_FOR_HKTVMALL_AS_HK'],
    ['a game one developer names', 'WORDS_WITH_FRIENDS_FOR_WORDSCAPES_GP_US'],
    ['an app published under its name', 'PUSHOVER_FOR_PUSHNOW_AS_US'],
    ['an app its maker shares a name with', 'ANKI_FOR_KEYSTONE_AS_GB'],
    ['a world the brand flag names', 'AVATAR_WORLD_FOR_TOCA_GP_NZ'],
  ])('reads %s as a competitor brand', (_, name) => {
    expect(classOf(name)).toBe('competitorBrand');
  });

  it.each<[string, SearchName]>([
    ['language learning', 'LANGUAGE_LEARNING_FOR_DUOLINGO_AS_US'],
    ['learn spanish', 'LEARN_SPANISH_FOR_DUOLINGO_AS_US'],
    ['musik', 'MUSIK_FOR_SPOTIFY_GP_SE'],
    ['podcast', 'PODCAST_FOR_SPOTIFY_GP_SE'],
    ['betaling', 'BETALING_FOR_VIPPS_AS_NO'],
    ['bank', 'BANK_FOR_VIPPS_AS_NO'],
    ['streaming', 'STREAMING_FOR_DRTV_AS_DK'],
    ['ad blocker', 'AD_BLOCKER_FOR_ADGUARD_AS_US'],
    ['camera', 'CAMERA_FOR_HALIDE_AS_US'],
    ['parking', 'PARKING_FOR_PANGO_AS_IL'],
    ['hindi news', 'HINDI_NEWS_FOR_AMARUJALA_GP_IN'],
    ['card games', 'CARD_GAMES_FOR_UNO_GP_US'],
    ['pay bills', 'PAY_BILLS_FOR_GCASH_GP_PH'],
    ['watch tv', 'WATCH_TV_FOR_CRAVE_AS_CA'],
    ['preschool games', 'PRESCHOOL_GAMES_FOR_KHAN_AS_CA'],
    ['text stickers', 'TEXT_STICKERS_FOR_STICKERS_AS_US'],
    ['kids games', 'KIDS_GAMES_FOR_TOCA_GP_NZ'],
    ['美妝相機', 'BEAUTY_CAMERA_FOR_YOUCAM_GP_TW'],
    ['battle league', 'BATTLE_LEAGUE_FOR_POKEMON_GP_MX'],
    ['go battle', 'GO_BATTLE_FOR_POKEMON_GP_MX'],
    ['dragon sword', 'DRAGON_SWORD_FOR_DRAGONSWORD_GP_KR'],
    ['rain', 'RAIN_FOR_CARROT_AS_US'],
    ['hourly', 'HOURLY_FOR_CARROT_AS_US'],
    ['bill tracker', 'BILL_TRACKER_FOR_ZEROBUDGET_AS_US'],
    ['call recorder', 'CALL_RECORDER_FOR_PHONE_GP_US'],
  ])('keeps %s generic', (_, name) => {
    expect(classOf(name)).toBe('generic');
  });
});
