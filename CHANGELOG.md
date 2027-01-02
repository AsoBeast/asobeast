# Changelog

All notable changes to asobeast are documented here. This project adheres to
[Semantic Versioning](https://semver.org/).

## [2.5.0](https://github.com/AsoBeast/asobeast/compare/v2.4.0...v2.5.0) (2027-01-02)


### Features

* **web:** list each product page in the store funnel card ([#1362](https://github.com/AsoBeast/asobeast/issues/1362)) ([2fb8f33](https://github.com/AsoBeast/asobeast/commit/2fb8f33880bd63a8ece30fcfbe2ffdb2552a9efb))
* **web:** say the level of a difficulty in plain words ([#1336](https://github.com/AsoBeast/asobeast/issues/1336)) ([88c8d7b](https://github.com/AsoBeast/asobeast/commit/88c8d7b58e9dae375b2d4af0c94a45315a74a64f))


### Performance

* **web:** render only the visible rows of the competitor matrix ([#1371](https://github.com/AsoBeast/asobeast/issues/1371)) ([d660d7d](https://github.com/AsoBeast/asobeast/commit/d660d7d0dcef0e463d76da15f078fbf04e91d3e6))

## [2.4.0](https://github.com/AsoBeast/asobeast/compare/v2.3.0...v2.4.0) (2027-01-02)


### Features

* **alerts:** word alert email times in the recipient's time zone ([#1285](https://github.com/AsoBeast/asobeast/issues/1285)) ([6adcb18](https://github.com/AsoBeast/asobeast/commit/6adcb1865073ab847f1d74f3cc22c48112498766))
* **api:** add admin AI provider settings endpoints and resolver ([#1220](https://github.com/AsoBeast/asobeast/issues/1220)) ([d15d140](https://github.com/AsoBeast/asobeast/commit/d15d140ff63d99a2456cdd8196b7d67f7d9d5819))
* **web:** add a report page for one app ([#1289](https://github.com/AsoBeast/asobeast/issues/1289)) ([86163a2](https://github.com/AsoBeast/asobeast/commit/86163a21e522cfb067b40776985cc5af0a623245))
* **web:** add admin AI provider settings page ([#1334](https://github.com/AsoBeast/asobeast/issues/1334)) ([d8829ea](https://github.com/AsoBeast/asobeast/commit/d8829ea4a0a642916f6fba674710631c589d6dab))
* **web:** finish the app report and link to it ([#1290](https://github.com/AsoBeast/asobeast/issues/1290)) ([cc49c2e](https://github.com/AsoBeast/asobeast/commit/cc49c2e9377451486e6ee243d9e5d223f1381d46))


### Bug Fixes

* **actions:** keep an unexplained drop open while its keywords are down ([#1374](https://github.com/AsoBeast/asobeast/issues/1374)) ([8114d7e](https://github.com/AsoBeast/asobeast/commit/8114d7e2006f5743d85201b5d63e6d581f4202be))
* **actions:** keep one action for one ranking drop ([#1394](https://github.com/AsoBeast/asobeast/issues/1394)) ([0b9cc2f](https://github.com/AsoBeast/asobeast/commit/0b9cc2ffbda5d92139a71a5b3e3d36212e8f1827))
* **actions:** keep the AI summary of a waiting action from advising it ([#1383](https://github.com/AsoBeast/asobeast/issues/1383)) ([8aacfb6](https://github.com/AsoBeast/asobeast/commit/8aacfb6dc52b6029fdb2024540e70f327dc9b8d4))
* **actions:** keep the figures of an open rank drop through one bad day ([#1379](https://github.com/AsoBeast/asobeast/issues/1379)) ([7104258](https://github.com/AsoBeast/asobeast/commit/7104258f8410174e07816d5770a4d5bd45718bee))
* **actions:** keep the trend of a rank drop through one bad day ([#1391](https://github.com/AsoBeast/asobeast/issues/1391)) ([275e374](https://github.com/AsoBeast/asobeast/commit/275e374412809cf25d932f4ed4dd89e8cf8013a9))
* **actions:** wait for a second day before reporting a rank drop ([#1297](https://github.com/AsoBeast/asobeast/issues/1297)) ([1eddddd](https://github.com/AsoBeast/asobeast/commit/1edddddea99d6d385e7df96e89a99ab29276ead3))
* **actions:** word advice so it can be followed as written ([#1302](https://github.com/AsoBeast/asobeast/issues/1302)) ([b7a44a3](https://github.com/AsoBeast/asobeast/commit/b7a44a34d6ade06054a13dcfc4813647fd6b61e7))
* **analytics:** leave false audit moves out of the weekly digest ([#1382](https://github.com/AsoBeast/asobeast/issues/1382)) ([5fce76b](https://github.com/AsoBeast/asobeast/commit/5fce76b95337e6f6cca74830e01cebdb8b014a52))
* **analytics:** load the dashboard history of very large workspaces ([#1429](https://github.com/AsoBeast/asobeast/issues/1429)) ([cc13780](https://github.com/AsoBeast/asobeast/commit/cc137806232f0e2e27d0eb4d001a60ec427a1c44))
* **api:** answer the conversion and capacity reports on long histories ([#1282](https://github.com/AsoBeast/asobeast/issues/1282)) ([15973b6](https://github.com/AsoBeast/asobeast/commit/15973b6979c15c58477351b588b5dec475af5e29))
* **api:** answer the stripe webhook at once while redis is away ([#1419](https://github.com/AsoBeast/asobeast/issues/1419)) ([fbd2dec](https://github.com/AsoBeast/asobeast/commit/fbd2dec5781eb7dfede8921ee8fbfc81b5d693f0))
* **api:** keep serving requests while redis refuses writes ([#1403](https://github.com/AsoBeast/asobeast/issues/1403)) ([ade1fa7](https://github.com/AsoBeast/asobeast/commit/ade1fa7121a09429dd30e4c59997b927092922d7))
* **api:** record a downgrade scheduled at stripe when reconciling ([#1422](https://github.com/AsoBeast/asobeast/issues/1422)) ([d0f7b95](https://github.com/AsoBeast/asobeast/commit/d0f7b95a5bebb46d34452165e5fe3abeafb7f40d))
* **audit:** advise no leftovers of a claim keyword ([#1377](https://github.com/AsoBeast/asobeast/issues/1377)) ([7c7cf74](https://github.com/AsoBeast/asobeast/commit/7c7cf74c980bf8b27c8cc9fc5a229898145d5b07))
* **audit:** leave an unread subtitle out of the score and the advice ([#1376](https://github.com/AsoBeast/asobeast/issues/1376)) ([16a69cb](https://github.com/AsoBeast/asobeast/commit/16a69cb4b7e51f8cc929bce27a0c5cbf564bff2c))
* **audit:** stop marking listings down for what is not wrong ([#1299](https://github.com/AsoBeast/asobeast/issues/1299)) ([fecdeb3](https://github.com/AsoBeast/asobeast/commit/fecdeb374296b43b4b3eadca93910ed84c4809b3))
* **auth:** ask for a signed in session to open billing ([#1408](https://github.com/AsoBeast/asobeast/issues/1408)) ([836540f](https://github.com/AsoBeast/asobeast/commit/836540f954331dbe25e5d3b809b5c1c017a86f1b))
* **auth:** leave the detected time zone out of the export ([#1404](https://github.com/AsoBeast/asobeast/issues/1404)) ([295cdbb](https://github.com/AsoBeast/asobeast/commit/295cdbb570b7e4f86515e8083b25843717a6127e))
* **auth:** let a session sign out once the day is spent ([#1390](https://github.com/AsoBeast/asobeast/issues/1390)) ([a7f3879](https://github.com/AsoBeast/asobeast/commit/a7f38791ec8acf9996dde4c337ccac31fc29ae47))
* **auth:** let a signed in person stop a token that spends every limit ([#1413](https://github.com/AsoBeast/asobeast/issues/1413)) ([0a2001a](https://github.com/AsoBeast/asobeast/commit/0a2001a0c44f3c1b630caed2cd3af4b1a75c5829))
* **auth:** let an owner out of daily requests open billing ([#1375](https://github.com/AsoBeast/asobeast/issues/1375)) ([fdd3332](https://github.com/AsoBeast/asobeast/commit/fdd3332457b0f24c3202156849b718e01b5cc199))
* **auth:** let an owner out of daily requests stop an api token ([#1397](https://github.com/AsoBeast/asobeast/issues/1397)) ([875914c](https://github.com/AsoBeast/asobeast/commit/875914cdc9b0feac98d1ee5a96a7b491cb865b58))
* **auth:** stop early page exits from locking a workspace out ([#1310](https://github.com/AsoBeast/asobeast/issues/1310)) ([95c8315](https://github.com/AsoBeast/asobeast/commit/95c83152d3e0571ecdbcd95f7052de00d8a743ac))
* **jobs:** finish the daily run when one workspace fails ([#1407](https://github.com/AsoBeast/asobeast/issues/1407)) ([dbbdaa1](https://github.com/AsoBeast/asobeast/commit/dbbdaa1dc60a6004dbddf7475ad2966005628fd3))
* **jobs:** keep the daily run from getting redis killed ([#1329](https://github.com/AsoBeast/asobeast/issues/1329)) ([66e717b](https://github.com/AsoBeast/asobeast/commit/66e717bcb37f30c7b058c41bfb11cf927a904f15))
* **jobs:** log a full redis once instead of on every retry ([#1331](https://github.com/AsoBeast/asobeast/issues/1331)) ([5d70cb0](https://github.com/AsoBeast/asobeast/commit/5d70cb054ed24dfeeaeef42195634e352c38c3e6))
* **keywords:** ask about App Store names a title does not show ([#1307](https://github.com/AsoBeast/asobeast/issues/1307)) ([0aef9fc](https://github.com/AsoBeast/asobeast/commit/0aef9fcc9d50047034d1a55730976986822fe524))
* **keywords:** ask before suggesting another app's name ([#1298](https://github.com/AsoBeast/asobeast/issues/1298)) ([c5a08df](https://github.com/AsoBeast/asobeast/commit/c5a08dfa44cf8d76e9e171d45ad2ce1e98d58745))
* **keywords:** keep the keywords page of very large apps from timing out ([#1333](https://github.com/AsoBeast/asobeast/issues/1333)) ([be1f737](https://github.com/AsoBeast/asobeast/commit/be1f737dad151db3c46a2d9b943b2191cf2f0175))
* **keywords:** tag every selected keyword in one request ([#1323](https://github.com/AsoBeast/asobeast/issues/1323)) ([6ad1e60](https://github.com/AsoBeast/asobeast/commit/6ad1e603fc43ec0e7db6ce7831b11853d70eb596))
* **metadata:** keep captions when a screenshot read times out ([#1328](https://github.com/AsoBeast/asobeast/issues/1328)) ([dab33be](https://github.com/AsoBeast/asobeast/commit/dab33bee26cea04eb1b78cd03721a69ee3030f71))
* **metadata:** keep claims to be the best out of app store drafts ([#1355](https://github.com/AsoBeast/asobeast/issues/1355)) ([2d0d325](https://github.com/AsoBeast/asobeast/commit/2d0d3258a82c81b5dbac3ef52fdaed9384ea81f8))
* **metadata:** keep the captions after an undeliverable screenshot ([#1385](https://github.com/AsoBeast/asobeast/issues/1385)) ([53d1f4c](https://github.com/AsoBeast/asobeast/commit/53d1f4cdc463f66a2c8f34d2c086b9d4d2f1af8d))
* **metadata:** never suggest a claim the app cannot back ([#1301](https://github.com/AsoBeast/asobeast/issues/1301)) ([d588f9a](https://github.com/AsoBeast/asobeast/commit/d588f9a7cf554cee1e74434d4ebac2b07edbeee4))
* **metadata:** stop calling tiny words repeats ([#1300](https://github.com/AsoBeast/asobeast/issues/1300)) ([ddebca6](https://github.com/AsoBeast/asobeast/commit/ddebca63d63381ae63cd3b852cdc7ebb0c164862))
* **metadata:** stop the suggested keyword field from wasting room ([#1309](https://github.com/AsoBeast/asobeast/issues/1309)) ([45b1adf](https://github.com/AsoBeast/asobeast/commit/45b1adf54313eed1b1c2742151ccee4a426b6d77))
* **providers:** proxy App Store product pages and reject redirects ([#1222](https://github.com/AsoBeast/asobeast/issues/1222)) ([1af24bb](https://github.com/AsoBeast/asobeast/commit/1af24bbda0738c10a05312e924004972e2e822d1))
* **shared:** raise the indie read budget to 600 a minute ([#1322](https://github.com/AsoBeast/asobeast/issues/1322)) ([82b8870](https://github.com/AsoBeast/asobeast/commit/82b8870d2e69b79ec2266efdd00747fab55193c0))
* **shared:** recognise more ways to promise no ads ([#1381](https://github.com/AsoBeast/asobeast/issues/1381)) ([7c4d177](https://github.com/AsoBeast/asobeast/commit/7c4d177850c5266dff1b542cabbd68b4275ee4d0))
* **shared:** split a keyword field at every comma people type ([#1386](https://github.com/AsoBeast/asobeast/issues/1386)) ([c663490](https://github.com/AsoBeast/asobeast/commit/c663490cebb317656ef9c0e180f1d28927680caa))
* **web:** check the plan with stripe after the billing portal ([#1418](https://github.com/AsoBeast/asobeast/issues/1418)) ([e852417](https://github.com/AsoBeast/asobeast/commit/e852417781c76bbe714ed0524c4e62e56dab9a96))
* **web:** complete the pages of very large apps by themselves ([#1427](https://github.com/AsoBeast/asobeast/issues/1427)) ([b6027f3](https://github.com/AsoBeast/asobeast/commit/b6027f34215a2b609a051ee8e73dd246b5fa83d8))
* **web:** follow the first run in an open report ([#1378](https://github.com/AsoBeast/asobeast/issues/1378)) ([d328b38](https://github.com/AsoBeast/asobeast/commit/d328b38d52a1de5876222bb70032ce0b20ebfc84))
* **web:** keep a reply typed before the page is ready ([#1412](https://github.com/AsoBeast/asobeast/issues/1412)) ([5047917](https://github.com/AsoBeast/asobeast/commit/5047917aa0df2a4eb46b09c398c0060d053e910c))
* **web:** keep the tag picker on screen with many tags ([#1384](https://github.com/AsoBeast/asobeast/issues/1384)) ([3e30d30](https://github.com/AsoBeast/asobeast/commit/3e30d30140205713c7ddacdb7443ba20293b65f1))
* **web:** leave for the sign in page when the session already ended ([875914c](https://github.com/AsoBeast/asobeast/commit/875914cdc9b0feac98d1ee5a96a7b491cb865b58))
* **web:** let pages and keyword edits wait out a busy server ([e7c92cf](https://github.com/AsoBeast/asobeast/commit/e7c92cf17006a5dcbdf238b13d723d35746b0c8e))
* **web:** let sign in forms wait until the page is ready ([#1430](https://github.com/AsoBeast/asobeast/issues/1430)) ([0fe1b30](https://github.com/AsoBeast/asobeast/commit/0fe1b30308e701c1933b505e9cc098650c58c349))
* **web:** open a link to a section at that section on every page ([#1346](https://github.com/AsoBeast/asobeast/issues/1346)) ([c8749c5](https://github.com/AsoBeast/asobeast/commit/c8749c5fcad6513f55674a3ab5414c5ed2a04708))
* **web:** open a settings link at its section ([#1343](https://github.com/AsoBeast/asobeast/issues/1343)) ([3f5fd8a](https://github.com/AsoBeast/asobeast/commit/3f5fd8af548c6b1603841f95c95cb5c6fc5ca2e2))
* **web:** open links at the right section after an email link ([#1380](https://github.com/AsoBeast/asobeast/issues/1380)) ([1ac8378](https://github.com/AsoBeast/asobeast/commit/1ac837805ad6507fa08bc268bbfe9d0aa49328c4))
* **web:** open section links and keep the reply caret while a page loads ([#1414](https://github.com/AsoBeast/asobeast/issues/1414)) ([30ec516](https://github.com/AsoBeast/asobeast/commit/30ec51606403ed13143cee3b161c82328f66d644))
* **web:** say when the workspace deletion status cannot be read ([#1393](https://github.com/AsoBeast/asobeast/issues/1393)) ([eeaa2df](https://github.com/AsoBeast/asobeast/commit/eeaa2df4343a74514dcc18f3f8d137c9ec1b15e8))


### Performance

* **actions:** read competitor positions one competitor at a time ([#1406](https://github.com/AsoBeast/asobeast/issues/1406)) ([7bd2fdc](https://github.com/AsoBeast/asobeast/commit/7bd2fdc9a102247aa6b7d1f86088b96683ae0400))
* **analytics:** load the share of voice of long lists faster ([#1415](https://github.com/AsoBeast/asobeast/issues/1415)) ([c44ab90](https://github.com/AsoBeast/asobeast/commit/c44ab909cbf410bb0ebcd3f97e3c050c7387c93e))
* **analytics:** read the share of voice by day ([#1353](https://github.com/AsoBeast/asobeast/issues/1353)) ([b205763](https://github.com/AsoBeast/asobeast/commit/b2057632f5cfbe5c88cbac4f2e465cb764b3c0c7))
* **analytics:** read the share of voice one competitor at a time ([#1352](https://github.com/AsoBeast/asobeast/issues/1352)) ([7286584](https://github.com/AsoBeast/asobeast/commit/72865842961a91c81f52a338a95a0d11371fe8f3))
* **api:** keep room for other workspaces while small lists load ([#1409](https://github.com/AsoBeast/asobeast/issues/1409)) ([9d450aa](https://github.com/AsoBeast/asobeast/commit/9d450aa60430d0b15827def01dce0c7f8a9ddee2))
* **api:** let large keyword lists take turns ([#1339](https://github.com/AsoBeast/asobeast/issues/1339)) ([e7c92cf](https://github.com/AsoBeast/asobeast/commit/e7c92cf17006a5dcbdf238b13d723d35746b0c8e))
* **api:** read only the search results a workspace tracks ([#1284](https://github.com/AsoBeast/asobeast/issues/1284)) ([bbb3365](https://github.com/AsoBeast/asobeast/commit/bbb33651990ad48bce63f896edb8d4d71a458e56))
* **apps:** read only the newest snapshot of each app ([#1287](https://github.com/AsoBeast/asobeast/issues/1287)) ([17dab34](https://github.com/AsoBeast/asobeast/commit/17dab34e9f219629849e5cd3d87fb4f32f519039))
* **auth:** share a credential lookup between parallel requests ([#1410](https://github.com/AsoBeast/asobeast/issues/1410)) ([bd86f6c](https://github.com/AsoBeast/asobeast/commit/bd86f6c1848c7df95fe7fd5617cdeb3392d93dcd))
* **competitors:** load the gap analysis of large apps in seconds ([#1428](https://github.com/AsoBeast/asobeast/issues/1428)) ([b1ad666](https://github.com/AsoBeast/asobeast/commit/b1ad666348678b8cc46d0f8e7b882426928d3854))
* **competitors:** read an app and its competitors one at a time ([#1351](https://github.com/AsoBeast/asobeast/issues/1351)) ([28d6f22](https://github.com/AsoBeast/asobeast/commit/28d6f22c3955adbf6d4c0ff62feeea8ae0784cca))
* **db:** analyze growing tables that lost their activity counters ([#1286](https://github.com/AsoBeast/asobeast/issues/1286)) ([a310b8f](https://github.com/AsoBeast/asobeast/commit/a310b8f2c4b2f1d26e8dc53e7e5585841d0e02d0))
* **keywords:** clean each search result's name once to class a keyword ([#1340](https://github.com/AsoBeast/asobeast/issues/1340)) ([849b92a](https://github.com/AsoBeast/asobeast/commit/849b92ac82bbc63ae38697063a04cc54c9016b2c))
* **keywords:** look back only at the keywords each app missed ([#1288](https://github.com/AsoBeast/asobeast/issues/1288)) ([e666871](https://github.com/AsoBeast/asobeast/commit/e666871df32b95fcca987073aee77b436c7452b3))
* **keywords:** match competitor names through an index ([#1405](https://github.com/AsoBeast/asobeast/issues/1405)) ([9ce76fe](https://github.com/AsoBeast/asobeast/commit/9ce76fede3057ef1765fa9a10b5a75b03e703af7))
* **metadata:** read the tracked keywords once per audit ([#1345](https://github.com/AsoBeast/asobeast/issues/1345)) ([9c1c5b6](https://github.com/AsoBeast/asobeast/commit/9c1c5b64a4a4b0878627c9f8fb0049eed15b0526))
* **rankings:** read keyword position histories as one row per keyword ([#1341](https://github.com/AsoBeast/asobeast/issues/1341)) ([9d97312](https://github.com/AsoBeast/asobeast/commit/9d97312bf76e813aeb63c1deb68781d31804e610))
* **web:** keep the competitor matrix out of the server render ([#1402](https://github.com/AsoBeast/asobeast/issues/1402)) ([41b9e49](https://github.com/AsoBeast/asobeast/commit/41b9e49ce89b679646a8b3d004092fad49864672))

## [2.3.0](https://github.com/AsoBeast/asobeast/compare/v2.2.1...v2.3.0) (2026-12-23)


### Features

* **alerts:** alert when a competitor's ratings jump ([#1204](https://github.com/AsoBeast/asobeast/issues/1204)) ([dc924ab](https://github.com/AsoBeast/asobeast/commit/dc924abdf7efc20d065e4250f0f90e97e0dcc658))
* **api:** check the store for a newer reply before posting ([#1208](https://github.com/AsoBeast/asobeast/issues/1208)) ([e39eff3](https://github.com/AsoBeast/asobeast/commit/e39eff3a9fb603305ebdc5c957a6ce352971de23))
* **api:** compare review themes with the period before ([#1210](https://github.com/AsoBeast/asobeast/issues/1210)) ([695283a](https://github.com/AsoBeast/asobeast/commit/695283aade2812ecc01ccfffe92c151c52eb34ee))
* **api:** follow up on a declined charge and an unfinished sign up ([#1218](https://github.com/AsoBeast/asobeast/issues/1218)) ([071c6f3](https://github.com/AsoBeast/asobeast/commit/071c6f379a4c4fe1222cd8fb96f21770a95a6711))
* **api:** keep reply templates for a workspace ([#1201](https://github.com/AsoBeast/asobeast/issues/1201)) ([4ad75a6](https://github.com/AsoBeast/asobeast/commit/4ad75a65ad627808d689bc01e53ebfa7e238c34d))
* **api:** keep the first dates and the score at reply of a review ([#1192](https://github.com/AsoBeast/asobeast/issues/1192)) ([4e71314](https://github.com/AsoBeast/asobeast/commit/4e71314ce2069492fd38ca518ad226ce375abc7f))
* **api:** list the reviews of every app in one queue ([#1196](https://github.com/AsoBeast/asobeast/issues/1196)) ([c41b468](https://github.com/AsoBeast/asobeast/commit/c41b4680565456e29f9dbe3c964078762fa56f1f))
* **api:** mark several reviews as replied at once ([#1200](https://github.com/AsoBeast/asobeast/issues/1200)) ([0bbe3e8](https://github.com/AsoBeast/asobeast/commit/0bbe3e8092ad01a241665278d829d9bf7968defe))
* **api:** read developer replies from App Store Connect ([#1205](https://github.com/AsoBeast/asobeast/issues/1205)) ([1709a8a](https://github.com/AsoBeast/asobeast/commit/1709a8abee7c8f5ad86e1f593fd25dd93a33d346))
* **api:** show the reply rate and the time to reply ([#1209](https://github.com/AsoBeast/asobeast/issues/1209)) ([e07d8b8](https://github.com/AsoBeast/asobeast/commit/e07d8b8c3c798dda2004765e1a0e4e495760ed7c))
* **auth:** confirm an email without signing in another device ([#1250](https://github.com/AsoBeast/asobeast/issues/1250)) ([91f6de2](https://github.com/AsoBeast/asobeast/commit/91f6de216617b9a589b4a2de935a63a84b266fc1))
* **auth:** limit repeated sign ups and confirmation links ([#1252](https://github.com/AsoBeast/asobeast/issues/1252)) ([11d5ab4](https://github.com/AsoBeast/asobeast/commit/11d5ab4ee003f5d42243448d3fa31de3f0d680ba))
* **mcp:** add review_themes tool ([#1199](https://github.com/AsoBeast/asobeast/issues/1199)) ([60d4c73](https://github.com/AsoBeast/asobeast/commit/60d4c73d206759d9e126dc64192f0edd5ce31ddb))
* **mcp:** filter list_reviews by reply state, date, and sort ([#1191](https://github.com/AsoBeast/asobeast/issues/1191)) ([1b7745e](https://github.com/AsoBeast/asobeast/commit/1b7745e9df3afa6fffa0b2466427ad3da3058a89))
* **mcp:** list reviews from every app in one call ([#1247](https://github.com/AsoBeast/asobeast/issues/1247)) ([a5d5c64](https://github.com/AsoBeast/asobeast/commit/a5d5c64cb60e0256b713a86c828ed47565be2224))
* **web:** answer a review from a reply template ([#1202](https://github.com/AsoBeast/asobeast/issues/1202)) ([268ac75](https://github.com/AsoBeast/asobeast/commit/268ac755a46ac3cac69079dc42f0e1c1843980c8))
* **web:** answer the reviews of every app on one page ([#1198](https://github.com/AsoBeast/asobeast/issues/1198)) ([f4a46ed](https://github.com/AsoBeast/asobeast/commit/f4a46ed94421a0eb1b38ed6a3d828ff81afbaafa))
* **web:** mark several reviews as replied at once ([#1253](https://github.com/AsoBeast/asobeast/issues/1253)) ([f483504](https://github.com/AsoBeast/asobeast/commit/f483504998a0c80ee86db439ffd466306c242bfb))


### Bug Fixes

* **actions:** keep the action run within the default heap on large workspaces ([#1231](https://github.com/AsoBeast/asobeast/issues/1231)) ([9b7f511](https://github.com/AsoBeast/asobeast/commit/9b7f511bf04e535713a0523faf40245cee9a77d6))
* **actions:** read the action run's apps in turn with bounded reads ([#1230](https://github.com/AsoBeast/asobeast/issues/1230)) ([87ebd3c](https://github.com/AsoBeast/asobeast/commit/87ebd3ca0c39304c4985c9f575bd4b6a2bf30c87))
* **actions:** record an opened action and its alert together ([#1248](https://github.com/AsoBeast/asobeast/issues/1248)) ([8ad4458](https://github.com/AsoBeast/asobeast/commit/8ad445808c43ddc152c40f435883c07988ba6a94))
* **alerts:** hold a late report until the workspace is fully checked ([#1219](https://github.com/AsoBeast/asobeast/issues/1219)) ([27bf0f2](https://github.com/AsoBeast/asobeast/commit/27bf0f23e37cff08041ce5300083f77f26271e0b))
* **alerts:** keep a daily report trying until it arrives ([#1228](https://github.com/AsoBeast/asobeast/issues/1228)) ([48eb4f3](https://github.com/AsoBeast/asobeast/commit/48eb4f3bf865fb2cf9dd05474f01627b207d5435))
* **alerts:** keep a flush retry to the alerts its first attempt had ([#1265](https://github.com/AsoBeast/asobeast/issues/1265)) ([dd213a0](https://github.com/AsoBeast/asobeast/commit/dd213a03d648a6856e78852730d735c28d6243d8))
* **api:** keep negations and short words in review themes ([#1268](https://github.com/AsoBeast/asobeast/issues/1268)) ([90a7692](https://github.com/AsoBeast/asobeast/commit/90a76927229c4c272ec214f4e602e5c3d4debab6))
* **api:** keep the word not when a review writes dont ([#1278](https://github.com/AsoBeast/asobeast/issues/1278)) ([01eed43](https://github.com/AsoBeast/asobeast/commit/01eed435f4155d2702851815c47370c2b28dc59b))
* **api:** log the error passed after a message ([#1240](https://github.com/AsoBeast/asobeast/issues/1240)) ([a1d4a78](https://github.com/AsoBeast/asobeast/commit/a1d4a788776d9ac49d886d4c98ec555f89fb192c))
* **api:** log the status code of a finished request ([#1244](https://github.com/AsoBeast/asobeast/issues/1244)) ([2c9392b](https://github.com/AsoBeast/asobeast/commit/2c9392b088931e3c2fab1a34bec45104f5113cc5))
* **api:** log unhandled errors with their type, code and causes ([#1245](https://github.com/AsoBeast/asobeast/issues/1245)) ([03ff5e3](https://github.com/AsoBeast/asobeast/commit/03ff5e39cf5dfd46380d8985a12caeef42250a43))
* **api:** name the team when a reply targets an app the key cannot see ([#1207](https://github.com/AsoBeast/asobeast/issues/1207)) ([3369688](https://github.com/AsoBeast/asobeast/commit/3369688ad6cdaaa1637417ce10da67cba5951b1d))
* **api:** pass handled errors to the logger instead of their text ([#1246](https://github.com/AsoBeast/asobeast/issues/1246)) ([5d96bd9](https://github.com/AsoBeast/asobeast/commit/5d96bd9a672df8f9104f139c2469213851e6aa52))
* **apps:** skip localization probes for apps the store no longer lists ([#1235](https://github.com/AsoBeast/asobeast/issues/1235)) ([45cf245](https://github.com/AsoBeast/asobeast/commit/45cf245fe81cefe5cdfe04f2a98a18d18ec02980))
* **auth:** give the plan back when an old unpaid invoice is paid ([#1270](https://github.com/AsoBeast/asobeast/issues/1270)) ([fed9235](https://github.com/AsoBeast/asobeast/commit/fed9235747d5235a13dfd8a086386c2583d2470d))
* **auth:** refuse a sign up address with an invisible character ([#1249](https://github.com/AsoBeast/asobeast/issues/1249)) ([083b62e](https://github.com/AsoBeast/asobeast/commit/083b62e7999ae36b3627d40dd86074182077f1bc))
* **auth:** send a declined charge email once mail works again ([#1266](https://github.com/AsoBeast/asobeast/issues/1266)) ([b9fb4f6](https://github.com/AsoBeast/asobeast/commit/b9fb4f67bd3f628e3808138928050ce6b5a37bdb))
* **db:** bound background statements and size pool and heap explicitly ([#1236](https://github.com/AsoBeast/asobeast/issues/1236)) ([795c627](https://github.com/AsoBeast/asobeast/commit/795c627d803ee50faba966b79376865d1ccd75aa))
* **jobs:** end a weekly score quietly after a day without a proxy ([#1237](https://github.com/AsoBeast/asobeast/issues/1237)) ([f41210e](https://github.com/AsoBeast/asobeast/commit/f41210e2ff87c332de71d5ffeed45e0e3fbd0c4a))
* **jobs:** keep slow or failing steps from delaying the daily alerts ([#1215](https://github.com/AsoBeast/asobeast/issues/1215)) ([9bd8379](https://github.com/AsoBeast/asobeast/commit/9bd8379377331528abc9cda8bf7c210cd944e81d))
* **jobs:** send the daily alerts on time when a store is slow ([#1213](https://github.com/AsoBeast/asobeast/issues/1213)) ([c5f4390](https://github.com/AsoBeast/asobeast/commit/c5f4390e841d38653af551540b327a2d11dc25a7))
* **repo:** fix the minor findings of the 2.3.0 code review ([#1272](https://github.com/AsoBeast/asobeast/issues/1272)) ([bea0841](https://github.com/AsoBeast/asobeast/commit/bea0841b1b39c27d1a1cbffb291b4217328736de))
* **repo:** fix the minor findings of the 2.3.0 regression test ([#1273](https://github.com/AsoBeast/asobeast/issues/1273)) ([58d940c](https://github.com/AsoBeast/asobeast/commit/58d940ce50fd99e06aaf462549b36282ccbfc14a))
* **web:** keep a typed review reply that was not saved yet ([#1269](https://github.com/AsoBeast/asobeast/issues/1269)) ([c1b7a05](https://github.com/AsoBeast/asobeast/commit/c1b7a05ac2c4ab9a1028220f0ada504204ae09d5))
* **web:** post only the reply and the store answer the person has seen ([#1263](https://github.com/AsoBeast/asobeast/issues/1263)) ([2cd6d53](https://github.com/AsoBeast/asobeast/commit/2cd6d530b4118857f1c76dde2c89cbc6b42a387a))
* **web:** stop the waiting confirm page from closing an open checkout ([#1264](https://github.com/AsoBeast/asobeast/issues/1264)) ([4a83a90](https://github.com/AsoBeast/asobeast/commit/4a83a901c13a0c7070a81313d9f0f45ba5273ba7))

## [2.2.1](https://github.com/AsoBeast/asobeast/compare/v2.2.0...v2.2.1) (2026-12-17)


### Features

* **docker:** analyze growing postgres tables sooner and log lock waits ([edb4bc2](https://github.com/AsoBeast/asobeast/commit/edb4bc26d04163f2b4636db4ba06f4e74dbd83cb))
* **docker:** log slow postgres statements and load pg_stat_statements ([edb4bc2](https://github.com/AsoBeast/asobeast/commit/edb4bc26d04163f2b4636db4ba06f4e74dbd83cb))
* **docker:** size postgres memory from the root env file ([#1138](https://github.com/AsoBeast/asobeast/issues/1138)) ([edb4bc2](https://github.com/AsoBeast/asobeast/commit/edb4bc26d04163f2b4636db4ba06f4e74dbd83cb))
* **web:** ask people to check suggestions before they act on them ([#1163](https://github.com/AsoBeast/asobeast/issues/1163)) ([3b7544c](https://github.com/AsoBeast/asobeast/commit/3b7544c85e7b12f1ce44ac814063e411e1907c33))
* **web:** say when an app page waits for a slow or busy server ([bc269ed](https://github.com/AsoBeast/asobeast/commit/bc269ed17b188b187c8628599a2ecfa049f73e4b))


### Bug Fixes

* **actions:** hold doubtful suggestions until a person checks them ([#1169](https://github.com/AsoBeast/asobeast/issues/1169)) ([11b5289](https://github.com/AsoBeast/asobeast/commit/11b5289b2fe3b2f154382a6285e96b4f007fc772))
* **actions:** stop advice that costs rankings, confirm only real fixes ([#1167](https://github.com/AsoBeast/asobeast/issues/1167)) ([508ef77](https://github.com/AsoBeast/asobeast/commit/508ef77fc2cebdb3ca7f9868f374c8b63f1288d4))
* **api:** answer polled reads on accounts with a long history ([#1162](https://github.com/AsoBeast/asobeast/issues/1162)) ([b1beac6](https://github.com/AsoBeast/asobeast/commit/b1beac68e2a309ec5ab7166b6f90e85353483073))
* **apps:** finish the setup of an import that stopped after its capture ([#1151](https://github.com/AsoBeast/asobeast/issues/1151)) ([d16bc2b](https://github.com/AsoBeast/asobeast/commit/d16bc2bfc710286e31bf6be7976d4573d5ea1761))
* **db:** answer a request the database has no room for with 503 ([#1147](https://github.com/AsoBeast/asobeast/issues/1147)) ([cfe1e4a](https://github.com/AsoBeast/asobeast/commit/cfe1e4abceb279d93740609046077d58e4a53067))
* **db:** stop database statements a request waits on at a time limit ([#1137](https://github.com/AsoBeast/asobeast/issues/1137)) ([b8091a0](https://github.com/AsoBeast/asobeast/commit/b8091a0956f72dde30194307d61b012965f360d5))
* **jobs:** delete old search results in short chunks by day ([#1161](https://github.com/AsoBeast/asobeast/issues/1161)) ([3c680e0](https://github.com/AsoBeast/asobeast/commit/3c680e0f64c74bf2e116c3b9ea0ded435ad8909f))
* **jobs:** queue weekly and formula rescores behind the daily run ([#1134](https://github.com/AsoBeast/asobeast/issues/1134)) ([c8190aa](https://github.com/AsoBeast/asobeast/commit/c8190aab32a36c2c62306d1aefc3b18d3eac89c4))
* **keywords:** compute held rank facts without self joins ([#1133](https://github.com/AsoBeast/asobeast/issues/1133)) ([e615cf5](https://github.com/AsoBeast/asobeast/commit/e615cf5e6e9bbcb9f3feac20fc4c49ab01acd661))
* **keywords:** stop merging first scores into the weekly score job ([#1135](https://github.com/AsoBeast/asobeast/issues/1135)) ([f7358ba](https://github.com/AsoBeast/asobeast/commit/f7358ba8819280ae8a883daa08db2431db00debf))
* **metadata:** keep title words out of the suggested keyword field ([#1174](https://github.com/AsoBeast/asobeast/issues/1174)) ([29ba381](https://github.com/AsoBeast/asobeast/commit/29ba381015223f62abc3380afda6493fc82a56b3))
* **repo:** fix the minor findings of the 2.2.1 regression ([#1176](https://github.com/AsoBeast/asobeast/issues/1176)) ([7672ed8](https://github.com/AsoBeast/asobeast/commit/7672ed8c29192fa93614cad8258cfc12cdffd7cd))
* **repo:** verify the backup archive with a full read ([#1150](https://github.com/AsoBeast/asobeast/issues/1150)) ([05bb3e8](https://github.com/AsoBeast/asobeast/commit/05bb3e8a0779f44f75e9c2c2e2abed86c93e82f1))
* **web:** keep the overview when one of its sections fails ([#1166](https://github.com/AsoBeast/asobeast/issues/1166)) ([bc269ed](https://github.com/AsoBeast/asobeast/commit/bc269ed17b188b187c8628599a2ecfa049f73e4b))
* **web:** retry a failed read at most once and never after a timeout ([#1164](https://github.com/AsoBeast/asobeast/issues/1164)) ([c1c12b0](https://github.com/AsoBeast/asobeast/commit/c1c12b05f60007436254db4caab4477c07b3f196))
* **web:** wait for long ai answers and never charge a timeout ([#1175](https://github.com/AsoBeast/asobeast/issues/1175)) ([b42e4df](https://github.com/AsoBeast/asobeast/commit/b42e4dfe80ee39a755c1451b26ec46aa7afd3f41))


### Performance

* **keywords:** read recent checks first for the latest positions ([#1165](https://github.com/AsoBeast/asobeast/issues/1165)) ([529335c](https://github.com/AsoBeast/asobeast/commit/529335cc3d73eab96b7ec666526eee9349993ba1))


### Chores

* **web:** prepare release notes and their test for 2.2.1 ([#1172](https://github.com/AsoBeast/asobeast/issues/1172)) ([93bd357](https://github.com/AsoBeast/asobeast/commit/93bd3571e9233cf0e7484dc30e8d9672db7c9f12))

## [2.2.0](https://github.com/AsoBeast/asobeast/compare/v2.1.0...v2.2.0) (2026-12-12)


### Features

* **alerts:** alert on a browse, install or new country spike ([#1023](https://github.com/AsoBeast/asobeast/issues/1023)) ([091feaa](https://github.com/AsoBeast/asobeast/commit/091feaadb59578d5c59c5b10548829ae57df68d9))
* **alerts:** name the release and markets a rating drop follows ([#1033](https://github.com/AsoBeast/asobeast/issues/1033)) ([b68d451](https://github.com/AsoBeast/asobeast/commit/b68d4519132d355c92d0ceed85199c975ced7654))
* **analytics:** collect a quiet daily store index per store and country ([#1004](https://github.com/AsoBeast/asobeast/issues/1004)) ([0eaac9d](https://github.com/AsoBeast/asobeast/commit/0eaac9db819610098611c9fa3b577355e87e0603))
* **analytics:** compare an app's top 10 share with its peers ([#1061](https://github.com/AsoBeast/asobeast/issues/1061)) ([18c0135](https://github.com/AsoBeast/asobeast/commit/18c01357ec71a0768a63fc045587c0dfc1936a3c))
* **analytics:** compare rankings between two dates ([#1008](https://github.com/AsoBeast/asobeast/issues/1008)) ([795b234](https://github.com/AsoBeast/asobeast/commit/795b234f6389dfba1d9be4f24c5fb95d6d4f4934))
* **api:** find spike days in the store funnel ([#1017](https://github.com/AsoBeast/asobeast/issues/1017)) ([bab2f79](https://github.com/AsoBeast/asobeast/commit/bab2f79ef3d49d5b8fb293d715650ab78ddcb350))
* **api:** word api prose in the requested locale ([#1016](https://github.com/AsoBeast/asobeast/issues/1016)) ([ef741b7](https://github.com/AsoBeast/asobeast/commit/ef741b7b5104b78d7ebfdc8cf95c1bce7f714cd1))
* **apps:** add app folders to organize and filter workspace apps ([#1005](https://github.com/AsoBeast/asobeast/issues/1005)) ([0121737](https://github.com/AsoBeast/asobeast/commit/0121737153b03321b7bfa3acace82d30759c833f))
* **audit:** read in-app event freshness from app store connect ([#1056](https://github.com/AsoBeast/asobeast/issues/1056)) ([9867793](https://github.com/AsoBeast/asobeast/commit/98677933c8407cb44b864faafb5dbdb380a6bc3f))
* **auth:** remember the interface locale and mail in it ([#1021](https://github.com/AsoBeast/asobeast/issues/1021)) ([becb979](https://github.com/AsoBeast/asobeast/commit/becb9790f2b0d7baab8b4149f30813ec87e84509))
* **competitors:** answer what competitors did since yesterday ([#1064](https://github.com/AsoBeast/asobeast/issues/1064)) ([ca7f98c](https://github.com/AsoBeast/asobeast/commit/ca7f98c5edfe7937d23bf87ac5afb54d4b57cf89))
* **competitors:** track which competitors' pages recommend an app ([#1006](https://github.com/AsoBeast/asobeast/issues/1006)) ([c739754](https://github.com/AsoBeast/asobeast/commit/c7397541787dae48ad2c87f6f5bc799e046856e6))
* **metadata:** show unknown coverage in the draft coverage preview ([#1066](https://github.com/AsoBeast/asobeast/issues/1066)) ([d01e394](https://github.com/AsoBeast/asobeast/commit/d01e394b3646ac0f5eae36289d3fc469fa0df5e4))
* **rankings:** judge unfollowed play results on kept short descriptions ([#1028](https://github.com/AsoBeast/asobeast/issues/1028)) ([78df34e](https://github.com/AsoBeast/asobeast/commit/78df34ece47970a55b6b05af34a148fa73587bda))
* **web:** add a Snoozed tab to the Action Center ([#1092](https://github.com/AsoBeast/asobeast/issues/1092)) ([832a6f7](https://github.com/AsoBeast/asobeast/commit/832a6f79938d759baf1634d223991970349e5f5e))
* **web:** chart the top 10 share against peers on the overview ([#1063](https://github.com/AsoBeast/asobeast/issues/1063)) ([bb02a29](https://github.com/AsoBeast/asobeast/commit/bb02a2997fd8e6b0324bd8db8d5f5edd8667a234))
* **web:** compare rankings between two dates ([#1009](https://github.com/AsoBeast/asobeast/issues/1009)) ([f8aa4d2](https://github.com/AsoBeast/asobeast/commit/f8aa4d28ca7076de89b2651ed60bc94ff91b5891))
* **web:** let a person choose their time zone and a 24 hour clock ([#1085](https://github.com/AsoBeast/asobeast/issues/1085)) ([d0f4240](https://github.com/AsoBeast/asobeast/commit/d0f4240ed4f372298b0562ab147d1ba16d4d8be1))
* **web:** mark missed days on more charts and date late rank alerts ([#1051](https://github.com/AsoBeast/asobeast/issues/1051)) ([f81bd03](https://github.com/AsoBeast/asobeast/commit/f81bd03785c871963a0fd7c472c5c2969a70ce60))
* **web:** mark releases on the rankings and visibility charts ([#1011](https://github.com/AsoBeast/asobeast/issues/1011)) ([6695e58](https://github.com/AsoBeast/asobeast/commit/6695e58675fb6388bc2679c6707f91bf3a2277e6))
* **web:** mark store funnel spikes on the funnel and rankings ([#1022](https://github.com/AsoBeast/asobeast/issues/1022)) ([c138635](https://github.com/AsoBeast/asobeast/commit/c1386354f9848fa03da4e7e6918cfaf4985ebbe2))
* **web:** resolve and forward the interface locale ([#1010](https://github.com/AsoBeast/asobeast/issues/1010)) ([605ca8a](https://github.com/AsoBeast/asobeast/commit/605ca8a5642f81b3b4622e6f84a1bcc4f15f37b2))
* **web:** say when a chart day had no daily run ([#1045](https://github.com/AsoBeast/asobeast/issues/1045)) ([1277baa](https://github.com/AsoBeast/asobeast/commit/1277baac683668a2cbaeb5ccd302547e6124db6b))
* **web:** show every remaining date in the viewer's own zone ([#1076](https://github.com/AsoBeast/asobeast/issues/1076)) ([d213fb7](https://github.com/AsoBeast/asobeast/commit/d213fb7d349a2df2243debafdae6738d55b1405c))
* **web:** show releases and price changes as separate marks ([#1002](https://github.com/AsoBeast/asobeast/issues/1002)) ([a94a33f](https://github.com/AsoBeast/asobeast/commit/a94a33f1beb5cdeeae6bdb0abc165c1b44838168))
* **web:** show short descriptions in google play keyword inspections ([#1029](https://github.com/AsoBeast/asobeast/issues/1029)) ([08efaaa](https://github.com/AsoBeast/asobeast/commit/08efaaac9dd5dde3e9ebbf95db70df88c6837607))
* **web:** show times in the viewer's own time zone ([#1067](https://github.com/AsoBeast/asobeast/issues/1067)) ([d9ce069](https://github.com/AsoBeast/asobeast/commit/d9ce069e04999108b420e5be48dba78e260a665e))
* **web:** show what competitors did since yesterday on the overview ([#1065](https://github.com/AsoBeast/asobeast/issues/1065)) ([f8884f2](https://github.com/AsoBeast/asobeast/commit/f8884f289dab98d1b048e7cf89d7aeae050915cf))
* **web:** show which actions a listing draft resolves or opens ([#1055](https://github.com/AsoBeast/asobeast/issues/1055)) ([d80d51d](https://github.com/AsoBeast/asobeast/commit/d80d51d340dc837ea57aa87563c2409ed1c5e944))


### Bug Fixes

* **actions:** advise only fields a keyword can go into ([#1053](https://github.com/AsoBeast/asobeast/issues/1053)) ([b46e829](https://github.com/AsoBeast/asobeast/commit/b46e829bdcbb746e0c5f10ccd558bcd75d84ff2a))
* **actions:** advise the words a listing really needs ([#1090](https://github.com/AsoBeast/asobeast/issues/1090)) ([6e4ca55](https://github.com/AsoBeast/asobeast/commit/6e4ca5531f5f1398a3e362cc712ef7d6633de860))
* **actions:** blame drops on latest change and ignore paused keywords ([#1123](https://github.com/AsoBeast/asobeast/issues/1123)) ([e720285](https://github.com/AsoBeast/asobeast/commit/e7202854fc5641e6ba86713399515f404bd2d7a5))
* **actions:** close an action only after two fresh judgements ([#1099](https://github.com/AsoBeast/asobeast/issues/1099)) ([9a26338](https://github.com/AsoBeast/asobeast/commit/9a263384f0ca6765048608bfffa0e90b996e583d))
* **actions:** give listing advice that fits the listing it reads ([#1077](https://github.com/AsoBeast/asobeast/issues/1077)) ([e2bd0ac](https://github.com/AsoBeast/asobeast/commit/e2bd0ac0c6faefc577c16556d2cfc9217b742a68))
* **actions:** harden the action run against partial failures ([#1093](https://github.com/AsoBeast/asobeast/issues/1093)) ([a33d5ae](https://github.com/AsoBeast/asobeast/commit/a33d5ae76f36aaf360f9a7adec5080e0ae063cf5))
* **actions:** hold action advice the run cannot judge ([#1078](https://github.com/AsoBeast/asobeast/issues/1078)) ([ab114d0](https://github.com/AsoBeast/asobeast/commit/ab114d0cbbaadd941af054860133f37e8af957ad))
* **actions:** hold listing advice while a subtitle is unread ([#1125](https://github.com/AsoBeast/asobeast/issues/1125)) ([bd86506](https://github.com/AsoBeast/asobeast/commit/bd865067bc14f689a3d1e93a86ddca60ba93367b))
* **actions:** judge review and funnel rules on data that can carry them ([#1101](https://github.com/AsoBeast/asobeast/issues/1101)) ([3333d56](https://github.com/AsoBeast/asobeast/commit/3333d5617a1920ba0da2f9adf41081e8a8ce18ef))
* **actions:** judge rule windows on the data they really hold ([#1091](https://github.com/AsoBeast/asobeast/issues/1091)) ([9d50784](https://github.com/AsoBeast/asobeast/commit/9d5078484ee8b909d161db0dbfd1396e76ace5bc))
* **actions:** minor findings from the 2.2.0 regression, part 2 ([#1128](https://github.com/AsoBeast/asobeast/issues/1128)) ([79f4f93](https://github.com/AsoBeast/asobeast/commit/79f4f93b7968d4a5c23c1d407a25dd929afdd519))
* **actions:** never report a negative number of free characters ([#1074](https://github.com/AsoBeast/asobeast/issues/1074)) ([84aacff](https://github.com/AsoBeast/asobeast/commit/84aacffaa4393dac9a34e8d373b971df9a46182e))
* **actions:** plan listing advice once per shared localization ([#1100](https://github.com/AsoBeast/asobeast/issues/1100)) ([a082583](https://github.com/AsoBeast/asobeast/commit/a082583815e02ccbd5675d6a3c94a217cb9781fb))
* **actions:** report lasting drops and blame the change that caused them ([#1097](https://github.com/AsoBeast/asobeast/issues/1097)) ([a083cee](https://github.com/AsoBeast/asobeast/commit/a083cee47fd5c0f5b9ec90977fad8c03d11a100f))
* **actions:** report the room a plan leaves a placement without room ([#1057](https://github.com/AsoBeast/asobeast/issues/1057)) ([802f3fc](https://github.com/AsoBeast/asobeast/commit/802f3fc52804947fa236728d87a8ea2e42812c1a))
* **actions:** resolve, return and wake actions only for real ([#1089](https://github.com/AsoBeast/asobeast/issues/1089)) ([fb03771](https://github.com/AsoBeast/asobeast/commit/fb037711c8dcd2171b2e6328c8231c66aa125f26))
* **actions:** say where a dry run draft file stops being JSON ([802f3fc](https://github.com/AsoBeast/asobeast/commit/802f3fc52804947fa236728d87a8ea2e42812c1a))
* **actions:** stop advising brands and misreading drops and declines ([#1103](https://github.com/AsoBeast/asobeast/issues/1103)) ([0e6bea8](https://github.com/AsoBeast/asobeast/commit/0e6bea82c810ca0334b75c5b1c58e3a361b0b8fd))
* **alerts:** blame the release behind a rating drop, not the hotfix ([#1075](https://github.com/AsoBeast/asobeast/issues/1075)) ([4a4ad01](https://github.com/AsoBeast/asobeast/commit/4a4ad0118034000e2dd1056e5aab49441314a6d9))
* **alerts:** judge a new country's first day only as a new country ([#1124](https://github.com/AsoBeast/asobeast/issues/1124)) ([0f94e5e](https://github.com/AsoBeast/asobeast/commit/0f94e5eed60f4f49d8dd958b2832aaea3030a85e))
* **analytics:** read added, paused and unchecked keywords in compare ([#1122](https://github.com/AsoBeast/asobeast/issues/1122)) ([4d1077b](https://github.com/AsoBeast/asobeast/commit/4d1077bacec80cebd9d53ba08b611ac04a102301))
* **api:** drop integer bounds from structured output schemas ([#1079](https://github.com/AsoBeast/asobeast/issues/1079)) ([edc0b83](https://github.com/AsoBeast/asobeast/commit/edc0b83d9216d958efb435c5ae87a95af276f47e))
* **api:** read each nomination state in its own request ([#1060](https://github.com/AsoBeast/asobeast/issues/1060)) ([89ba6d5](https://github.com/AsoBeast/asobeast/commit/89ba6d592d081b1fa474159ffd96f6908c9d0e23))
* **api:** render the email previews again ([#1024](https://github.com/AsoBeast/asobeast/issues/1024)) ([0296a8b](https://github.com/AsoBeast/asobeast/commit/0296a8b78af40b69a94cff7b640610bdaa5492f7))
* **apps:** read localized subtitles from the localization asked for ([#1020](https://github.com/AsoBeast/asobeast/issues/1020)) ([42ddcc0](https://github.com/AsoBeast/asobeast/commit/42ddcc04ccf6870fa6a0f5d1022393807c657d14))
* **db:** scope tenant policies by role so workspace indexes serve them ([#1044](https://github.com/AsoBeast/asobeast/issues/1044)) ([4b70cc6](https://github.com/AsoBeast/asobeast/commit/4b70cc67594b0219b5c5c7dc1c9bc8abf240b32c))
* **jobs:** adopt a day an earlier version ran when redis starts empty ([#1119](https://github.com/AsoBeast/asobeast/issues/1119)) ([43881aa](https://github.com/AsoBeast/asobeast/commit/43881aab1a70a9b439ee6050b816da71ac1164dd))
* **jobs:** catch up a missed daily run and keep schedules on restart ([#1041](https://github.com/AsoBeast/asobeast/issues/1041)) ([5d78911](https://github.com/AsoBeast/asobeast/commit/5d7891185f60cf63374b07f9f69054b85b1246e8))
* **keywords:** keep competitor brands out of listing advice ([#1086](https://github.com/AsoBeast/asobeast/issues/1086)) ([f1b7533](https://github.com/AsoBeast/asobeast/commit/f1b7533b8378db2eb8f7567d5c098450fa8323f0))
* **keywords:** read rival brand phrases and dotted developer suffixes ([#1121](https://github.com/AsoBeast/asobeast/issues/1121)) ([589a33c](https://github.com/AsoBeast/asobeast/commit/589a33c4ebb2cbea2aa1163f4e19cf40c8a5aa17))
* **keywords:** recognize more competitor brands and keyword spellings ([#1098](https://github.com/AsoBeast/asobeast/issues/1098)) ([18265b7](https://github.com/AsoBeast/asobeast/commit/18265b784c38077c0dfde30a2568f7fb5934155a))
* **mcp:** say when compare_rankings or funnel_spikes needs a newer api ([#1095](https://github.com/AsoBeast/asobeast/issues/1095)) ([facf6de](https://github.com/AsoBeast/asobeast/commit/facf6deda12ededb3bc0d9235e708d6598bf3c95))
* **repo:** close the gaps in the interface locale foundation ([#1025](https://github.com/AsoBeast/asobeast/issues/1025)) ([c55b008](https://github.com/AsoBeast/asobeast/commit/c55b008b7849b70e453e72c1c268da5d76cec2dc))
* **repo:** word a missing translation in English and track a broken one ([#1027](https://github.com/AsoBeast/asobeast/issues/1027)) ([a156084](https://github.com/AsoBeast/asobeast/commit/a1560841976d11ef63131b8bfd6e39344c0f180e))
* **shared:** exempt covered phrase words in short description lint ([#1012](https://github.com/AsoBeast/asobeast/issues/1012)) ([b378cb4](https://github.com/AsoBeast/asobeast/commit/b378cb4f56da4aa4bf0bd3b5238587313fc9d321))
* **web:** close the gaps a review found in the time zone settings ([#1088](https://github.com/AsoBeast/asobeast/issues/1088)) ([0c80894](https://github.com/AsoBeast/asobeast/commit/0c808944efa3f50865e84c3d47f922d36a973a65))
* **web:** keep the change impact visibility on one row ([#1031](https://github.com/AsoBeast/asobeast/issues/1031)) ([2545f6a](https://github.com/AsoBeast/asobeast/commit/2545f6a1e31081eca6cd53d6c2c036c2dc0c7d24))
* **web:** keep the Today label inside the ranking chart ([2545f6a](https://github.com/AsoBeast/asobeast/commit/2545f6a1e31081eca6cd53d6c2c036c2dc0c7d24))
* **web:** mark an unread subtitle as not read in the coverage table ([#1068](https://github.com/AsoBeast/asobeast/issues/1068)) ([dda24bb](https://github.com/AsoBeast/asobeast/commit/dda24bb55943f4af532edfa682339f502bed5800))
* **web:** minor findings from the 2.2.0 regression, part 1 ([#1129](https://github.com/AsoBeast/asobeast/issues/1129)) ([f429b7c](https://github.com/AsoBeast/asobeast/commit/f429b7c6ba9b59ff5ea6eb71e47abfa346a43062))
* **web:** minor findings from the 2.2.0 regression, part 3 ([#1130](https://github.com/AsoBeast/asobeast/issues/1130)) ([dbc9dcd](https://github.com/AsoBeast/asobeast/commit/dbc9dcdd49fc1a36c2afaaebdf556168cf5dff94))
* **web:** open address kept sheets once the page has settled ([#1131](https://github.com/AsoBeast/asobeast/issues/1131)) ([94f6f2e](https://github.com/AsoBeast/asobeast/commit/94f6f2e1266a6f6963d931bbfc5be5a4eb27d9b6))
* **web:** say a cancelled paid plan ends on the billing wall ([#1080](https://github.com/AsoBeast/asobeast/issues/1080)) ([4553155](https://github.com/AsoBeast/asobeast/commit/455315520609fd82985e4b7f6b5968f8182b1b14))
* **web:** say a lapsed paid plan ended instead of its old trial ([#1127](https://github.com/AsoBeast/asobeast/issues/1127)) ([0139d90](https://github.com/AsoBeast/asobeast/commit/0139d90025fdb6a9ad09c9a58134489d147e0111))
* **web:** say a lapsed plan ended instead of that the free plan renews ([#1120](https://github.com/AsoBeast/asobeast/issues/1120)) ([21eaab4](https://github.com/AsoBeast/asobeast/commit/21eaab4fab10230ab4966578a1394ca5885f7772))
* **web:** show the viewer's own day beside a local time ([#1071](https://github.com/AsoBeast/asobeast/issues/1071)) ([36acf4e](https://github.com/AsoBeast/asobeast/commit/36acf4ee76151faadf7b13ab22cab0b7687b1cf2))

## [2.1.0](https://github.com/AsoBeast/asobeast/compare/v2.0.0...v2.1.0) (2026-12-02)


### Features

* **actions:** judge every market listing in the metadata action rules ([#904](https://github.com/AsoBeast/asobeast/issues/904)) ([b7d870a](https://github.com/AsoBeast/asobeast/commit/b7d870ac1177e79ed78babbc181a3a7364a1911f))
* **actions:** measure a market lint action by its store rule problems ([#948](https://github.com/AsoBeast/asobeast/issues/948)) ([c901658](https://github.com/AsoBeast/asobeast/commit/c901658b9c6120e20b6e78ce089cc0b443f13549))
* **actions:** push keywords toward the top 10 in every market listing ([#949](https://github.com/AsoBeast/asobeast/issues/949)) ([274a03c](https://github.com/AsoBeast/asobeast/commit/274a03cda487a0825bcebb95c657ae7312b38175))
* **keywords:** pick target keywords for each localization ([#937](https://github.com/AsoBeast/asobeast/issues/937)) ([e301eca](https://github.com/AsoBeast/asobeast/commit/e301eca1d20af48001ac236a4d1e2b8f3a491408))
* **keywords:** suggest where each target keyword belongs ([#939](https://github.com/AsoBeast/asobeast/issues/939)) ([912eff4](https://github.com/AsoBeast/asobeast/commit/912eff4e9ffc5832eb2ea57c54a37cb9f3bf5ceb))
* **metadata:** preview the keywords a draft listing would cover ([#920](https://github.com/AsoBeast/asobeast/issues/920)) ([ecf327f](https://github.com/AsoBeast/asobeast/commit/ecf327fb6fd1ee5a12fbc593044def8e941d1609))
* **rankings:** judge google play short descriptions in search results ([#956](https://github.com/AsoBeast/asobeast/issues/956)) ([0e47f3d](https://github.com/AsoBeast/asobeast/commit/0e47f3d2d0b500da826adf2bda598e7d4c5014be))
* **rankings:** record that the store search returned no results ([#916](https://github.com/AsoBeast/asobeast/issues/916)) ([8750894](https://github.com/AsoBeast/asobeast/commit/8750894e57d9c1742bd6b5998aeae1f544d8eb73))
* **rankings:** show where each ranking app puts the keyword ([#943](https://github.com/AsoBeast/asobeast/issues/943)) ([72f2bb6](https://github.com/AsoBeast/asobeast/commit/72f2bb6a9745fff1aa349b99f3ccbfed15cff7b8))
* **shared:** skip russian, ukrainian, korean and arabic function words ([#959](https://github.com/AsoBeast/asobeast/issues/959)) ([c77efea](https://github.com/AsoBeast/asobeast/commit/c77efeaac45aa7256f430371899e546dcb999896))
* **web:** compare new ratings with tracked competitors ([#958](https://github.com/AsoBeast/asobeast/issues/958)) ([6cb074a](https://github.com/AsoBeast/asobeast/commit/6cb074aca1f7163e78bc47b8b8fa06748a4183e4))
* **web:** draft a listing on the metadata page ([#921](https://github.com/AsoBeast/asobeast/issues/921)) ([9a2c266](https://github.com/AsoBeast/asobeast/commit/9a2c2666ce06d6cdac3b4dcaf80630ae554abe15))
* **web:** open keyword ideas from a tracked keyword row ([#919](https://github.com/AsoBeast/asobeast/issues/919)) ([6a13ec0](https://github.com/AsoBeast/asobeast/commit/6a13ec0da9df7df3a0bd2145683cfa7b0a3fb12a))
* **web:** pick target keywords at the top of the draft ([#938](https://github.com/AsoBeast/asobeast/issues/938)) ([9765b3b](https://github.com/AsoBeast/asobeast/commit/9765b3bd21bdc450a257b1da4f4a321e17380583))
* **web:** preview the listing in the store with its cut off point ([#933](https://github.com/AsoBeast/asobeast/issues/933)) ([fe69f67](https://github.com/AsoBeast/asobeast/commit/fe69f67951fffe23b7a7b01a1ea94ce7716f0bc3))
* **web:** put the draft coverage verdict beside the listing draft ([#963](https://github.com/AsoBeast/asobeast/issues/963)) ([c23e1a8](https://github.com/AsoBeast/asobeast/commit/c23e1a8083962401c4c555a132aedc95bd9572b0))
* **web:** redesign the share card for social feeds ([#945](https://github.com/AsoBeast/asobeast/issues/945)) ([3d0e0a2](https://github.com/AsoBeast/asobeast/commit/3d0e0a275eb56ab84d930acf20a3e4ff53b71b1c))
* **web:** say while more native languages are still being read ([#973](https://github.com/AsoBeast/asobeast/issues/973)) ([ef6c3da](https://github.com/AsoBeast/asobeast/commit/ef6c3da73388747503ac7ef9a6855629309a260f))
* **web:** share a rank chart as a social card ([#942](https://github.com/AsoBeast/asobeast/issues/942)) ([9753283](https://github.com/AsoBeast/asobeast/commit/9753283e97add2489190e0d9e146e3bb0a427f22))
* **web:** show description word density and count words like the stores ([#944](https://github.com/AsoBeast/asobeast/issues/944)) ([214c1b9](https://github.com/AsoBeast/asobeast/commit/214c1b9d26baa402bda5a813296ad60757d5cda1))
* **web:** show the average of new ratings beside the overall average ([#941](https://github.com/AsoBeast/asobeast/issues/941)) ([528a7c0](https://github.com/AsoBeast/asobeast/commit/528a7c0a9d3ab2bbd22037297ca07da8004ccfe2))
* **web:** work out the new ratings average on google play ([#957](https://github.com/AsoBeast/asobeast/issues/957)) ([a392148](https://github.com/AsoBeast/asobeast/commit/a392148839f3cb37b9824f369d5ea4fbc8f55cf3))


### Bug Fixes

* **actions:** keep the actions of an app the run could not load ([b7d870a](https://github.com/AsoBeast/asobeast/commit/b7d870ac1177e79ed78babbc181a3a7364a1911f))
* **analytics:** weight the newest day by its own popularity during a run ([#991](https://github.com/AsoBeast/asobeast/issues/991)) ([701e80c](https://github.com/AsoBeast/asobeast/commit/701e80cb004e17eca571765daa995015f9b221d5))
* **api:** name the Marketing role and trim the promotional text ([#890](https://github.com/AsoBeast/asobeast/issues/890)) ([870f96e](https://github.com/AsoBeast/asobeast/commit/870f96e1f7562638212571e666d926818525bb8a))
* **apps:** name a home listing whose storefront omits its language ([#962](https://github.com/AsoBeast/asobeast/issues/962)) ([727ed3d](https://github.com/AsoBeast/asobeast/commit/727ed3da34b1d933d953264cea1a898bc114ac29))
* **apps:** name an english listing english in a non english storefront ([#960](https://github.com/AsoBeast/asobeast/issues/960)) ([5226542](https://github.com/AsoBeast/asobeast/commit/52265421503e5e1a8d2c12dc77e30742adcca4c5))
* **apps:** name czech, norwegian and danish home listings natively ([#970](https://github.com/AsoBeast/asobeast/issues/970)) ([a5f0a39](https://github.com/AsoBeast/asobeast/commit/a5f0a391923c298dfc3a9eeb2aaca69bf0957e4f))
* **apps:** read the default listing for its own localization tag ([#925](https://github.com/AsoBeast/asobeast/issues/925)) ([dd7901f](https://github.com/AsoBeast/asobeast/commit/dd7901fa9141f55547a726348008c47d473d02b9))
* **apps:** retry the native localizations an import could not read ([#972](https://github.com/AsoBeast/asobeast/issues/972)) ([821c52a](https://github.com/AsoBeast/asobeast/commit/821c52adadfb010a41ce8f6b19f36737a5dc7032))
* **keywords:** label a native only default listing by its language ([#953](https://github.com/AsoBeast/asobeast/issues/953)) ([39d531a](https://github.com/AsoBeast/asobeast/commit/39d531a4075d4fbac6c909de41d3393dd4844ac6))
* **keywords:** stop joining korean words across a skipped word ([#975](https://github.com/AsoBeast/asobeast/issues/975)) ([ed2af4f](https://github.com/AsoBeast/asobeast/commit/ed2af4f7136b63b01262a48199d21c3d5c87a0e6))
* **metadata:** audit the default listing for its own localization tag ([#924](https://github.com/AsoBeast/asobeast/issues/924)) ([79f7f48](https://github.com/AsoBeast/asobeast/commit/79f7f484f5fba40a425e142715d14cdc062c50bb))
* **providers:** read a store failure without the words of its address ([#988](https://github.com/AsoBeast/asobeast/issues/988)) ([8643dde](https://github.com/AsoBeast/asobeast/commit/8643dde0a8a07292f35f6cceba552afb65ce444e))
* **providers:** show no rating for an app store app with zero ratings ([#974](https://github.com/AsoBeast/asobeast/issues/974)) ([ed74ae3](https://github.com/AsoBeast/asobeast/commit/ed74ae392373458311b40908258cd62748d3dc06))
* **providers:** sync google play reviews in every storefront language ([#978](https://github.com/AsoBeast/asobeast/issues/978)) ([3a14dc5](https://github.com/AsoBeast/asobeast/commit/3a14dc502b52837b57362f647ce2c22156162cc3))
* **providers:** tell a refusing proxy from a broken parser ([#929](https://github.com/AsoBeast/asobeast/issues/929)) ([debc48f](https://github.com/AsoBeast/asobeast/commit/debc48f5eb99b5d95e66d8c3a1a8aee0fcb5303c))
* **rankings:** judge google play results on captured short descriptions ([#986](https://github.com/AsoBeast/asobeast/issues/986)) ([01d4b8c](https://github.com/AsoBeast/asobeast/commit/01d4b8cb23a3fd0cd666507958285cfca821cc19))
* **repo:** fix the minor findings of the 2.1.0 regression pass ([#989](https://github.com/AsoBeast/asobeast/issues/989)) ([6f9c5b6](https://github.com/AsoBeast/asobeast/commit/6f9c5b658780427ad03e4507ad4cb64c331683c2))
* **repo:** fix the minor findings of the 50 country import pass ([#977](https://github.com/AsoBeast/asobeast/issues/977)) ([a4eddce](https://github.com/AsoBeast/asobeast/commit/a4eddceb959f6f4c402472d151c80771731c6ca8))
* **shared:** end a keyword phrase at sentence punctuation ([#976](https://github.com/AsoBeast/asobeast/issues/976)) ([c0e6441](https://github.com/AsoBeast/asobeast/commit/c0e6441f32f0ef31a419dda75a866395ea7f6c4f))
* **web:** keep the metadata page still while its last parts load ([#952](https://github.com/AsoBeast/asobeast/issues/952)) ([04c1952](https://github.com/AsoBeast/asobeast/commit/04c195288e9b6179db1b986dba39cbd720c72f73))
* **web:** keep the word density from moving the page when it renders ([#950](https://github.com/AsoBeast/asobeast/issues/950)) ([4ff7ae9](https://github.com/AsoBeast/asobeast/commit/4ff7ae9b757ddc5e961f297ece3f633e8080da9d))
* **web:** scale the share of voice axis to the data ([#931](https://github.com/AsoBeast/asobeast/issues/931)) ([161877c](https://github.com/AsoBeast/asobeast/commit/161877cfeeed5912c1612b540569dc2a236bc754))
* **web:** show a scheduled plan switch and a declined trial card ([#930](https://github.com/AsoBeast/asobeast/issues/930)) ([ec636bf](https://github.com/AsoBeast/asobeast/commit/ec636bf1ac0e43a484af724e83012abf6942cd17))

## [2.0.0](https://github.com/AsoBeast/asobeast/compare/v1.16.0...v2.0.0) (2026-11-22)


### Features

* **api:** answer the month whose play report named no search terms ([8b940af](https://github.com/AsoBeast/asobeast/commit/8b940af364ad1a09be72102f276fa44b4886b9dc))
* **api:** break the portfolio history down by app and store ([cad8b87](https://github.com/AsoBeast/asobeast/commit/cad8b878fb3fe9fbf6c435955179afa7233d1f3b))
* **api:** give emails the app's typeface, colours and shapes ([#851](https://github.com/AsoBeast/asobeast/issues/851)) ([5374b7c](https://github.com/AsoBeast/asobeast/commit/5374b7c89d5cb614445b5129787701f97ff9411a))
* **api:** offer google sign in only once its consent is published ([ddbcda6](https://github.com/AsoBeast/asobeast/commit/ddbcda623304d481163f8f794e9352723c2cb5d0))
* **api:** record who leaves and report conversion to the operator ([#825](https://github.com/AsoBeast/asobeast/issues/825)) ([8bc93b5](https://github.com/AsoBeast/asobeast/commit/8bc93b59a5e414b9c798af767b91e68357757d6b))
* **api:** serve requests someone waits for first on a busy server ([#865](https://github.com/AsoBeast/asobeast/issues/865)) ([01de9da](https://github.com/AsoBeast/asobeast/commit/01de9daadfcc2a7d0897bc629ef2483dbae377ee))
* **apps:** answer the stored description, genre, developer and dates ([#868](https://github.com/AsoBeast/asobeast/issues/868)) ([7843059](https://github.com/AsoBeast/asobeast/commit/784305997616961892590f22a3d27e90e975aff3))
* **audit:** answer featuring readiness beside the audit score ([#847](https://github.com/AsoBeast/asobeast/issues/847)) ([b73a491](https://github.com/AsoBeast/asobeast/commit/b73a491448c8497f85219100108426f9e0797963))
* **audit:** read featuring nominations and promotional text ([#875](https://github.com/AsoBeast/asobeast/issues/875)) ([d5c4340](https://github.com/AsoBeast/asobeast/commit/d5c434073b36d32e3ba280f91002a39c070aeb68))
* **audit:** score preview video from the store page extract ([#766](https://github.com/AsoBeast/asobeast/issues/766)) ([49d2658](https://github.com/AsoBeast/asobeast/commit/49d2658a6cfef6898f0a2680e2756a713f70e613))
* **changes:** record app events and featuring as change events ([#834](https://github.com/AsoBeast/asobeast/issues/834)) ([b664438](https://github.com/AsoBeast/asobeast/commit/b6644382e51e71582c447d6960b1846c1c08400b))
* **keywords:** inspect any keyword on demand ([#754](https://github.com/AsoBeast/asobeast/issues/754)) ([035b5c3](https://github.com/AsoBeast/asobeast/commit/035b5c3d92a9627092f08785b4496d3fb69d19dc))
* **providers:** parse app store page shelves into snapshot raw ([#752](https://github.com/AsoBeast/asobeast/issues/752)) ([ffef243](https://github.com/AsoBeast/asobeast/commit/ffef243979c63ccb1d2f2259310fd26385bf0e4b))
* **web:** bring the brand orange back and make the app readable again ([#793](https://github.com/AsoBeast/asobeast/issues/793)) ([bd26a1f](https://github.com/AsoBeast/asobeast/commit/bd26a1fea54cd0133b66676ec3cde767fbb3ec17))
* **web:** chart every overview figure and fill the movers panel ([#762](https://github.com/AsoBeast/asobeast/issues/762)) ([cedaa31](https://github.com/AsoBeast/asobeast/commit/cedaa31351cd905085698e2f586304ee7bb3a2a9))
* **web:** fix the shared parts every screen is built from ([#790](https://github.com/AsoBeast/asobeast/issues/790)) ([64ceb45](https://github.com/AsoBeast/asobeast/commit/64ceb4544b5e90aa977145300313afb700fa7f42))
* **web:** gather keyword finding on the discovered tab ([#767](https://github.com/AsoBeast/asobeast/issues/767)) ([e88c71c](https://github.com/AsoBeast/asobeast/commit/e88c71cb70afa6f9d78270b500e5ba3d8323225b))
* **web:** keep the setup steps and their one button in view ([#812](https://github.com/AsoBeast/asobeast/issues/812)) ([c0d2422](https://github.com/AsoBeast/asobeast/commit/c0d2422f269d7835248ed12185c3387b7a2951b3))
* **web:** lead the app overview with four figures and what moved ([#759](https://github.com/AsoBeast/asobeast/issues/759)) ([83c5088](https://github.com/AsoBeast/asobeast/commit/83c5088d54c6ec7efafc301b9c7271295ca30c56))
* **web:** lead the audit page with the score and the fixes ([#806](https://github.com/AsoBeast/asobeast/issues/806)) ([e12dbe2](https://github.com/AsoBeast/asobeast/commit/e12dbe2765b8b189df8bb0bd4ce7d5465e1b6a37))
* **web:** let the keywords trend column show 30 days ([#848](https://github.com/AsoBeast/asobeast/issues/848)) ([a85dd76](https://github.com/AsoBeast/asobeast/commit/a85dd769e80647ce02f42d2d70a28086ad1a26f6))
* **web:** make rankings readable without hovering the chart ([#798](https://github.com/AsoBeast/asobeast/issues/798)) ([516efab](https://github.com/AsoBeast/asobeast/commit/516efab143699f8efcd41415aa70a88018756da2))
* **web:** make settings and integrations scannable panels ([#811](https://github.com/AsoBeast/asobeast/issues/811)) ([35917ff](https://github.com/AsoBeast/asobeast/commit/35917ffd1e54a2d7b5c07a68f27c2bef10707ab0))
* **web:** make the alerts page one feed that says what is new ([#795](https://github.com/AsoBeast/asobeast/issues/795)) ([e91ee8e](https://github.com/AsoBeast/asobeast/commit/e91ee8eb0b3dc2720b8a421143f528328a5a78b1))
* **web:** make the keyword inspector and what's new quick to read ([#814](https://github.com/AsoBeast/asobeast/issues/814)) ([533e7c5](https://github.com/AsoBeast/asobeast/commit/533e7c5842d31c0b01d4d6e4447fa5163248968b))
* **web:** make the keywords row pressable and step through the sheet ([#770](https://github.com/AsoBeast/asobeast/issues/770)) ([9d20889](https://github.com/AsoBeast/asobeast/commit/9d208896c01ffecf4cdf5fe51b00bfe1e5c7e7c8))
* **web:** open a sheet with everything about a keyword ([#769](https://github.com/AsoBeast/asobeast/issues/769)) ([7ed5f8e](https://github.com/AsoBeast/asobeast/commit/7ed5f8e212c8a63107bab44934b7856e7540d703))
* **web:** open a workspace's details from the admin workspaces table ([#873](https://github.com/AsoBeast/asobeast/issues/873)) ([a3da4ec](https://github.com/AsoBeast/asobeast/commit/a3da4ecded324248a0865ac90b6ad5d384323f06))
* **web:** open the metadata page with the work left ([#802](https://github.com/AsoBeast/asobeast/issues/802)) ([b9a3935](https://github.com/AsoBeast/asobeast/commit/b9a3935e1585bb02c9b5fd9c01a6e525c7ccff53))
* **web:** open the reviews page with what needs a reply ([#800](https://github.com/AsoBeast/asobeast/issues/800)) ([facf2ce](https://github.com/AsoBeast/asobeast/commit/facf2ce543742fc38e0e4005ee2937ec290b0a13))
* **web:** rebuild the action center around what to do first ([#797](https://github.com/AsoBeast/asobeast/issues/797)) ([750a524](https://github.com/AsoBeast/asobeast/commit/750a524df0aadc68db669026e614c6180a314633))
* **web:** rebuild the dashboard around a range and four charts ([#724](https://github.com/AsoBeast/asobeast/issues/724)) ([bb43208](https://github.com/AsoBeast/asobeast/commit/bb432081514895f53ea38424db922ed6be276ffb))
* **web:** rebuild the keywords page with a trend line and top apps ([#764](https://github.com/AsoBeast/asobeast/issues/764)) ([6e34de1](https://github.com/AsoBeast/asobeast/commit/6e34de1f7e5abf917479ba08c03a7841bcfdc8f5))
* **web:** rebuild the signed out pages on one centred column ([#849](https://github.com/AsoBeast/asobeast/issues/849)) ([9e7f905](https://github.com/AsoBeast/asobeast/commit/9e7f905262b7e5b5617f366944ad12b66ed80c46))
* **web:** redesign error pages, account bars and toasts ([#850](https://github.com/AsoBeast/asobeast/issues/850)) ([d2495bf](https://github.com/AsoBeast/asobeast/commit/d2495bfb3804c4a94032dac89c7ca0bdd64cd991))
* **web:** refresh the design tokens and shared components ([#722](https://github.com/AsoBeast/asobeast/issues/722)) ([ff674a1](https://github.com/AsoBeast/asobeast/commit/ff674a192c2e2d6a1d2c528861d1fa07baf182eb))
* **web:** say how many five-star ratings reach a target average ([#842](https://github.com/AsoBeast/asobeast/issues/842)) ([5beb9b9](https://github.com/AsoBeast/asobeast/commit/5beb9b9c8d37ea9110fb8d5166ad0a6719086323))
* **web:** say when the play report named no search terms ([8b940af](https://github.com/AsoBeast/asobeast/commit/8b940af364ad1a09be72102f276fa44b4886b9dc))
* **web:** send selected keywords to the keyword field editor ([#854](https://github.com/AsoBeast/asobeast/issues/854)) ([2ec4fcd](https://github.com/AsoBeast/asobeast/commit/2ec4fcdab087d54313cc21f2f741bdd7b7ea64e8))
* **web:** show how early the store suggests a keyword ([#751](https://github.com/AsoBeast/asobeast/issues/751)) ([b7d9bb9](https://github.com/AsoBeast/asobeast/commit/b7d9bb925b14adfe1809bbaabb8d218efae39832))
* **web:** show paying workspaces by plan and interval on the admin page ([#827](https://github.com/AsoBeast/asobeast/issues/827)) ([35b7983](https://github.com/AsoBeast/asobeast/commit/35b7983e19b6f315f343ce81bccc3c1767207bde))
* **web:** show the operator who converts and who leaves ([#826](https://github.com/AsoBeast/asobeast/issues/826)) ([08be865](https://github.com/AsoBeast/asobeast/commit/08be865e325a3e3abe8091e8d63e232ebab243e7))
* **web:** show the sign up steps above the register form ([#872](https://github.com/AsoBeast/asobeast/issues/872)) ([65b4d83](https://github.com/AsoBeast/asobeast/commit/65b4d83efaac3735ea501e94a1edc8122a43817e))
* **web:** show what each listing change did on the changes page ([#805](https://github.com/AsoBeast/asobeast/issues/805)) ([39a3de1](https://github.com/AsoBeast/asobeast/commit/39a3de1ecfce7d1b39e5afcd5cd72a66369b9ca2))
* **web:** show what moved in the keywords table and fit a laptop ([#765](https://github.com/AsoBeast/asobeast/issues/765)) ([04edbe7](https://github.com/AsoBeast/asobeast/commit/04edbe7f72545cd574323385a7ceaad2ee08896e))
* **web:** show where you stand at the top of top charts ([#801](https://github.com/AsoBeast/asobeast/issues/801)) ([e7a08a3](https://github.com/AsoBeast/asobeast/commit/e7a08a393709e58c77ae068fc76d79178197d7c9))
* **web:** show which app moved on the dashboard ([#876](https://github.com/AsoBeast/asobeast/issues/876)) ([cad8b87](https://github.com/AsoBeast/asobeast/commit/cad8b878fb3fe9fbf6c435955179afa7233d1f3b))
* **web:** show who is ahead on the competitors page ([#799](https://github.com/AsoBeast/asobeast/issues/799)) ([0df6c69](https://github.com/AsoBeast/asobeast/commit/0df6c69387b97ad83ace546439da0af51a265284))
* **web:** track several keyword suggestions at once ([#852](https://github.com/AsoBeast/asobeast/issues/852)) ([223256a](https://github.com/AsoBeast/asobeast/commit/223256a0c398db8abf481c0af3a072e2b447e357))


### Bug Fixes

* **alerts:** record a review spike alert with the reviews it reports ([#838](https://github.com/AsoBeast/asobeast/issues/838)) ([6f999ac](https://github.com/AsoBeast/asobeast/commit/6f999ac32a545cc4ae077e86a002ab176631a8c1))
* **alerts:** record a transition alert durably with the state it reports ([#837](https://github.com/AsoBeast/asobeast/issues/837)) ([18b7301](https://github.com/AsoBeast/asobeast/commit/18b73019569fd8fa115ce2c1db4c6ddeaf2c2d42))
* **analytics:** read one baseline check per keyword in every comparison ([#853](https://github.com/AsoBeast/asobeast/issues/853)) ([ab598aa](https://github.com/AsoBeast/asobeast/commit/ab598aa62fd504e34b3756191bd0c66baa408fbe))
* **api:** count a card trial as a trial in the admin area ([#824](https://github.com/AsoBeast/asobeast/issues/824)) ([6b52856](https://github.com/AsoBeast/asobeast/commit/6b52856749a0ef7a3463cc773953e544b58103bc))
* **api:** judge summary and audit coverage with the coverage judge ([#886](https://github.com/AsoBeast/asobeast/issues/886)) ([aa62d4d](https://github.com/AsoBeast/asobeast/commit/aa62d4d395938c76b2af73e90517c8de0b98d583))
* **api:** keep the connection when apple refuses a featuring read ([#899](https://github.com/AsoBeast/asobeast/issues/899)) ([588a7af](https://github.com/AsoBeast/asobeast/commit/588a7afd38b0e315e737ebf8213897ff8dddd029))
* **api:** make hosted sign-up and trial billing clear and accurate ([#740](https://github.com/AsoBeast/asobeast/issues/740)) ([44de0b8](https://github.com/AsoBeast/asobeast/commit/44de0b8b71472cb73abd32a5372f0f3dff4b0934))
* **api:** read play search terms from explore and map referral sources ([#755](https://github.com/AsoBeast/asobeast/issues/755)) ([8b940af](https://github.com/AsoBeast/asobeast/commit/8b940af364ad1a09be72102f276fa44b4886b9dc))
* **api:** stop ai calls failing on image downloads and output limits ([#753](https://github.com/AsoBeast/asobeast/issues/753)) ([00757b0](https://github.com/AsoBeast/asobeast/commit/00757b002ce040b636dedf3a05543d589aa7d944))
* **api:** stop reporting refused console keys and unreachable stores ([#768](https://github.com/AsoBeast/asobeast/issues/768)) ([57707f3](https://github.com/AsoBeast/asobeast/commit/57707f35cf0ba11fb4107f573f9c39dd1951946e))
* **apps:** fill an app store search to its limit in rank order ([#846](https://github.com/AsoBeast/asobeast/issues/846)) ([6d63b6c](https://github.com/AsoBeast/asobeast/commit/6d63b6ce275442faeadc2afdb5c61c4e5e78fa82))
* **apps:** queue an import's first checks before its first scores ([#866](https://github.com/AsoBeast/asobeast/issues/866)) ([dcaea62](https://github.com/AsoBeast/asobeast/commit/dcaea62ce0cc2405439c2dfc263c297c42a7f6d4))
* **competitors:** read app store similar suggestions from the page shelf ([#860](https://github.com/AsoBeast/asobeast/issues/860)) ([3df8878](https://github.com/AsoBeast/asobeast/commit/3df88784b88f934288d19d01d3b84c91bbf2764c))
* **jobs:** force close workers still reconnecting when the api stops ([#813](https://github.com/AsoBeast/asobeast/issues/813)) ([a664723](https://github.com/AsoBeast/asobeast/commit/a66472326b142901d17748bd5a0178f2b96752bc))
* **jobs:** keep store queues running through database and proxy faults ([#743](https://github.com/AsoBeast/asobeast/issues/743)) ([b17b62d](https://github.com/AsoBeast/asobeast/commit/b17b62d8eee596cb2715cb9a36a7e12c75ee1b2e))
* **keywords:** queue first position checks for keywords a refresh tracks ([#845](https://github.com/AsoBeast/asobeast/issues/845)) ([e574354](https://github.com/AsoBeast/asobeast/commit/e574354af00484d8a252a6e8d4613148a9e0c8ba))
* name what a refresh picked up for in-app events and featuring ([b73a491](https://github.com/AsoBeast/asobeast/commit/b73a491448c8497f85219100108426f9e0797963))
* **providers:** ask google play again before trusting a not found answer ([#843](https://github.com/AsoBeast/asobeast/issues/843)) ([d7ce6be](https://github.com/AsoBeast/asobeast/commit/d7ce6be0f46e4986a386bcb8e4077357bd592567))
* **providers:** keep proxy capacity free for requests someone waits for ([#859](https://github.com/AsoBeast/asobeast/issues/859)) ([c0fbe08](https://github.com/AsoBeast/asobeast/commit/c0fbe08316d7700e65a95d2d58d48f553ea151e0))
* **providers:** read google play release dates in the store language ([#870](https://github.com/AsoBeast/asobeast/issues/870)) ([699d736](https://github.com/AsoBeast/asobeast/commit/699d7360f2256f709df3a8518048954d01ec393e))
* **rankings:** record the depth a rank check actually reached ([#844](https://github.com/AsoBeast/asobeast/issues/844)) ([ee5a455](https://github.com/AsoBeast/asobeast/commit/ee5a455714df5210c4b265607bac5ea3fe626967))
* **repo:** correct listing advice, keyword coverage and figure labels ([#885](https://github.com/AsoBeast/asobeast/issues/885)) ([014d95c](https://github.com/AsoBeast/asobeast/commit/014d95cfeb614f7d89c45de9398e6ee46fd03fa3))
* **repo:** count pending checks at their last position and allow a year ([#901](https://github.com/AsoBeast/asobeast/issues/901)) ([66f511d](https://github.com/AsoBeast/asobeast/commit/66f511d7e77247c3c662625e2d2f2644d35bbab9))
* **repo:** fill play inspection details and keep field words whole ([#902](https://github.com/AsoBeast/asobeast/issues/902)) ([3778011](https://github.com/AsoBeast/asobeast/commit/3778011368f1e337096c1115d45f795c659d1fcd))
* **repo:** keep brands out of action advice and fix queue bulk and keys ([#900](https://github.com/AsoBeast/asobeast/issues/900)) ([f3705b7](https://github.com/AsoBeast/asobeast/commit/f3705b75db4aba12f813f58840413334339ed926))
* **web:** hyphenate open-source and self-hosted in interface copy ([#878](https://github.com/AsoBeast/asobeast/issues/878)) ([90f3de7](https://github.com/AsoBeast/asobeast/commit/90f3de7babe89cc58aa8b84de948b9b50ee64a3c))
* **web:** keep a trialing owner off the wall on a stale account answer ([#741](https://github.com/AsoBeast/asobeast/issues/741)) ([9cfcd35](https://github.com/AsoBeast/asobeast/commit/9cfcd35759b6821caa641af8f26fc8097bb1bb9d))
* **web:** keep focus in the section when a retried read recovers ([#810](https://github.com/AsoBeast/asobeast/issues/810)) ([e177cd0](https://github.com/AsoBeast/asobeast/commit/e177cd01f0942ab05ca48395f7f741261e9deac4))
* **web:** keep request controls focusable while they run ([#791](https://github.com/AsoBeast/asobeast/issues/791)) ([df0c6b9](https://github.com/AsoBeast/asobeast/commit/df0c6b91ef829898618e3e8e945f02c7ea3c2feb))
* **web:** keep the signed out pages accessible and honest ([#832](https://github.com/AsoBeast/asobeast/issues/832)) ([1c79602](https://github.com/AsoBeast/asobeast/commit/1c79602f4c81578a96ef9c613358ddb58c7c95a4))
* **web:** make every screen agree and lock the design rules ([#815](https://github.com/AsoBeast/asobeast/issues/815)) ([2b7ed97](https://github.com/AsoBeast/asobeast/commit/2b7ed979cd7c2350c95c8152506748560bcbad1f))
* **web:** make the dashboard, overview and keywords pages agree ([#771](https://github.com/AsoBeast/asobeast/issues/771)) ([b825663](https://github.com/AsoBeast/asobeast/commit/b82566393fb9a0926d0a481d5756076d9b3915a3))
* **web:** offer a retry when the paywall cannot load the plan or prices ([#757](https://github.com/AsoBeast/asobeast/issues/757)) ([deeb1de](https://github.com/AsoBeast/asobeast/commit/deeb1deb97815ed8b21706148a20d8d404a66875))
* **web:** read a day without a fall as 0 in the movement tooltip ([cad8b87](https://github.com/AsoBeast/asobeast/commit/cad8b878fb3fe9fbf6c435955179afa7233d1f3b))
* **web:** say when api tokens or the team cannot be loaded ([#808](https://github.com/AsoBeast/asobeast/issues/808)) ([f38a18a](https://github.com/AsoBeast/asobeast/commit/f38a18a556e15320feb1611dc87ae9d6f57e8415))
* **web:** say why a store refused the console connection ([#804](https://github.com/AsoBeast/asobeast/issues/804)) ([ddbcda6](https://github.com/AsoBeast/asobeast/commit/ddbcda623304d481163f8f794e9352723c2cb5d0))
* **web:** show a focus ring on the billing wall plan cards ([#903](https://github.com/AsoBeast/asobeast/issues/903)) ([1137931](https://github.com/AsoBeast/asobeast/commit/113793124c533a28129e8c4605e7672476506a18))
* **web:** stop a stale account answer sending a checkout return to the wall ([#744](https://github.com/AsoBeast/asobeast/issues/744)) ([c32c80e](https://github.com/AsoBeast/asobeast/commit/c32c80eea354011db3ed71d4e289c02885388b5a))
* **web:** stop cached app reads updating during another render ([#807](https://github.com/AsoBeast/asobeast/issues/807)) ([21f0d1c](https://github.com/AsoBeast/asobeast/commit/21f0d1c0f65075fb00d5819bea2b7324da354cb5))


### Documentation

* **repo:** rewrite the readme for asobeast 2 ([#887](https://github.com/AsoBeast/asobeast/issues/887)) ([4441fe7](https://github.com/AsoBeast/asobeast/commit/4441fe77b67ca95b03c1eff5c01e5fa11d8b1741))

## [1.16.0](https://github.com/AsoBeast/asobeast/compare/v1.15.0...v1.16.0) (2026-11-07)


### Features

* **alerts:** alert on a rating drop and a review spike ([#700](https://github.com/AsoBeast/asobeast/issues/700)) ([7c4df58](https://github.com/AsoBeast/asobeast/commit/7c4df58bda2906b858778fd8500cf5c4da2950ce))
* **alerts:** alert when an app is delisted or unlisted in a market ([#701](https://github.com/AsoBeast/asobeast/issues/701)) ([d5197e0](https://github.com/AsoBeast/asobeast/commit/d5197e0227b56fcc97d3a44fec00b3f2f122addb))
* **alerts:** list the events the run detected on an alerts page ([#706](https://github.com/AsoBeast/asobeast/issues/706)) ([ec2ad3b](https://github.com/AsoBeast/asobeast/commit/ec2ad3be9029595f8e60184ed899c924738d479d))
* **alerts:** turn on essential alerts for a new workspace ([#703](https://github.com/AsoBeast/asobeast/issues/703)) ([0a7adff](https://github.com/AsoBeast/asobeast/commit/0a7adffcc626146b2c65b985cb621d224b37d78e))
* **api:** require a verified card to start the seven day trial ([#572](https://github.com/AsoBeast/asobeast/issues/572)) ([674c22e](https://github.com/AsoBeast/asobeast/commit/674c22e806601919f3db8fb7c443a8d796ef27d0))
* **competitors:** show keyword gaps, threats and share of voice ([#711](https://github.com/AsoBeast/asobeast/issues/711)) ([69ee0b7](https://github.com/AsoBeast/asobeast/commit/69ee0b739e19ce304c309d6c1b4b03ee14b323be))
* **docker:** add a portainer app template ([#695](https://github.com/AsoBeast/asobeast/issues/695)) ([ae97792](https://github.com/AsoBeast/asobeast/commit/ae97792fb1af6a942d2ab1a93b08fc154717ca78))
* **docker:** let the web host port be set with ASOBEAST_PORT ([#719](https://github.com/AsoBeast/asobeast/issues/719)) ([692fc65](https://github.com/AsoBeast/asobeast/commit/692fc6508f9a3ecc7f9ae574cfc5ddfced902466))
* **keywords:** classify each keyword as brand or generic ([#707](https://github.com/AsoBeast/asobeast/issues/707)) ([6741ca5](https://github.com/AsoBeast/asobeast/commit/6741ca59cbe191242f1ddec0cee092a2a3d11120))
* **keywords:** discover the keywords an app already ranks for ([#712](https://github.com/AsoBeast/asobeast/issues/712)) ([05d2dbf](https://github.com/AsoBeast/asobeast/commit/05d2dbf4eee35248e2c8eee8ff9047f7c3189b0d))
* **keywords:** lay the foundation for keyword discovery ([#693](https://github.com/AsoBeast/asobeast/issues/693)) ([8b13965](https://github.com/AsoBeast/asobeast/commit/8b1396533ef3f0953da65eeac5f6079fb28465e7))
* **keywords:** show the last position of a keyword that lost its rank ([#708](https://github.com/AsoBeast/asobeast/issues/708)) ([c717c4b](https://github.com/AsoBeast/asobeast/commit/c717c4bf55cbab193d138036057577a8b72e297b))
* **shared:** lift the competitor cap on self hosted instances ([#663](https://github.com/AsoBeast/asobeast/issues/663)) ([19217b0](https://github.com/AsoBeast/asobeast/commit/19217b0fe16b4c2b28b41c2fce06e26805fc8bd2))
* **web:** add a what's new page with release notes in plain language ([#690](https://github.com/AsoBeast/asobeast/issues/690)) ([0923de0](https://github.com/AsoBeast/asobeast/commit/0923de001b90bee0ae1c172e34378c5b16c43014))
* **web:** add a workspace setup checklist and goal ([#713](https://github.com/AsoBeast/asobeast/issues/713)) ([c5da40a](https://github.com/AsoBeast/asobeast/commit/c5da40a85bfd218820b38cfce9fea6ff87df10fb))
* **web:** add insight badges and a totals row to the keywords table ([#698](https://github.com/AsoBeast/asobeast/issues/698)) ([1eb30d9](https://github.com/AsoBeast/asobeast/commit/1eb30d92eaef445569d82717d354c1f52cae281f))
* **web:** chart the selected keywords' dynamics in the keywords table ([#702](https://github.com/AsoBeast/asobeast/issues/702)) ([b629dce](https://github.com/AsoBeast/asobeast/commit/b629dce6ae115805037e124d2f86a19953b82ba6))
* **web:** confirm email first, then a paywall branded after the page ([#619](https://github.com/AsoBeast/asobeast/issues/619)) ([93cd17d](https://github.com/AsoBeast/asobeast/commit/93cd17deefb4b0ca3e569c2ec4fc827c051c1d8f))
* **web:** fold accents in keyword table search ([#680](https://github.com/AsoBeast/asobeast/issues/680)) ([3e62b16](https://github.com/AsoBeast/asobeast/commit/3e62b164c65a154bc616869635c13d238dca53f9))
* **web:** give the paywall a hero, a payment panel and plan cards ([#682](https://github.com/AsoBeast/asobeast/issues/682)) ([cedb874](https://github.com/AsoBeast/asobeast/commit/cedb8747d64347594c2bcb03b2e3409720aa9662))
* **web:** link the store connections to step by step setup guides ([#691](https://github.com/AsoBeast/asobeast/issues/691)) ([ecf87a0](https://github.com/AsoBeast/asobeast/commit/ecf87a05e744e4c7dbacd012863ea761c361b3d4))
* **web:** map tracked keywords by popularity and difficulty ([#694](https://github.com/AsoBeast/asobeast/issues/694)) ([cd935d2](https://github.com/AsoBeast/asobeast/commit/cd935d2b88730c76be6852c8601a2424e15dedcd))
* **web:** mark the words each listing holds in the keyword table ([#699](https://github.com/AsoBeast/asobeast/issues/699)) ([a86e2c9](https://github.com/AsoBeast/asobeast/commit/a86e2c92871ec7442acdb67b778ac15ab4c77ecb))
* **web:** show discovered keywords beside the tracked ones ([#716](https://github.com/AsoBeast/asobeast/issues/716)) ([fb28fff](https://github.com/AsoBeast/asobeast/commit/fb28fff4ab65e53dcfa3909e1a94f3b4a8c9e6a0))


### Bug Fixes

* **api:** end a lost trial once when the webhook and reconcile race ([#687](https://github.com/AsoBeast/asobeast/issues/687)) ([afdb83e](https://github.com/AsoBeast/asobeast/commit/afdb83e11111a674a9263c3303a3673964661402))
* **api:** open the billing portal only for a workspace with a customer ([#731](https://github.com/AsoBeast/asobeast/issues/731)) ([0045a2b](https://github.com/AsoBeast/asobeast/commit/0045a2b241319caa48b3571a0f5be59bd495b6e6))
* **api:** project the ended trial after reconcile ends a lost claim ([#730](https://github.com/AsoBeast/asobeast/issues/730)) ([6019c41](https://github.com/AsoBeast/asobeast/commit/6019c4179d138032984bc3a19768c9b5bcaa993d))
* **apps:** record no listing loss after a capture found the app ([#718](https://github.com/AsoBeast/asobeast/issues/718)) ([d14aa99](https://github.com/AsoBeast/asobeast/commit/d14aa99c4f8d78e51ccf870842545e923b4c68fc))
* **jobs:** score keywords only for workspaces that may collect ([#658](https://github.com/AsoBeast/asobeast/issues/658)) ([c49f547](https://github.com/AsoBeast/asobeast/commit/c49f547b75b8899d27aeeda45b6bea7191c0acaa))
* **keywords:** answer the next discovery run for every accepted cron ([#735](https://github.com/AsoBeast/asobeast/issues/735)) ([91563db](https://github.com/AsoBeast/asobeast/commit/91563db0eb0be4c5c6ed62166b41bc94fc419541))
* **repo:** fix the minor findings of the 1.16.0 regression ([#732](https://github.com/AsoBeast/asobeast/issues/732)) ([f733d16](https://github.com/AsoBeast/asobeast/commit/f733d16babd5dcec583e03bc81f8441d05f4c0b2))
* **web:** complete the 1.16.0 notes and show the trial end in local time ([#737](https://github.com/AsoBeast/asobeast/issues/737)) ([77d0de3](https://github.com/AsoBeast/asobeast/commit/77d0de389d422a688ac738b752bec373ac47429d))
* **web:** grade a rating by the one decimal it shows ([#697](https://github.com/AsoBeast/asobeast/issues/697)) ([a079c64](https://github.com/AsoBeast/asobeast/commit/a079c64eae2a7cd418ce8039eea1a95a911986d4))
* **web:** keep the captured day picker e2e cases independent of the date ([#665](https://github.com/AsoBeast/asobeast/issues/665)) ([5d78c2c](https://github.com/AsoBeast/asobeast/commit/5d78c2cedd431f30a086453ad9f7e9fcac73cd94))
* **web:** keep the keywords toolbar at its final height before hydration ([#715](https://github.com/AsoBeast/asobeast/issues/715)) ([d7deec1](https://github.com/AsoBeast/asobeast/commit/d7deec135c4606b48e935a0485962a7e2efbc040))
* **web:** list every 1.16.0 feature on the what's new page ([77d0de3](https://github.com/AsoBeast/asobeast/commit/77d0de389d422a688ac738b752bec373ac47429d))
* **web:** open one embedded checkout at a time and keep its refusal ours ([#683](https://github.com/AsoBeast/asobeast/issues/683)) ([a29b713](https://github.com/AsoBeast/asobeast/commit/a29b7132b461fdaa1761ce3e5093c81e80ae54df))
* **web:** read a repeated filter value in the url once ([91563db](https://github.com/AsoBeast/asobeast/commit/91563db0eb0be4c5c6ed62166b41bc94fc419541))
* **web:** stop the hydration races behind recurring e2e flakes ([#736](https://github.com/AsoBeast/asobeast/issues/736)) ([f783f97](https://github.com/AsoBeast/asobeast/commit/f783f9798a48ac2f9466d48ee119bdd2be5cd479))

## [1.15.0](https://github.com/AsoBeast/asobeast/compare/v1.14.0...v1.15.0) (2026-10-31)


### Features

* **alerts:** add a new review alert with a star filter ([#631](https://github.com/AsoBeast/asobeast/issues/631)) ([78ab6e3](https://github.com/AsoBeast/asobeast/commit/78ab6e34d5571abf158e949e459a539a15b90abe))
* **alerts:** alert when an owned app enters or leaves a top chart ([#630](https://github.com/AsoBeast/asobeast/issues/630)) ([0e5b758](https://github.com/AsoBeast/asobeast/commit/0e5b758826df578f98d1c5e1f174ad39b01c48a7))
* **alerts:** report a rank drop only after the next check confirms it ([#629](https://github.com/AsoBeast/asobeast/issues/629)) ([00eb4a7](https://github.com/AsoBeast/asobeast/commit/00eb4a742cdce6d28c6b11ca7982ebb761c01fcd))
* **api:** import the app store connect keyword field ([#636](https://github.com/AsoBeast/asobeast/issues/636)) ([494c10e](https://github.com/AsoBeast/asobeast/commit/494c10e257b6e597f9622194918c9738c195147a))
* **api:** send ai requests to a configurable openai compatible address ([#641](https://github.com/AsoBeast/asobeast/issues/641)) ([a2ac800](https://github.com/AsoBeast/asobeast/commit/a2ac80094aa8b8f607999ac60435009ee46c7e18))
* **apps:** compare the rating of an app across its markets ([#633](https://github.com/AsoBeast/asobeast/issues/633)) ([d95d458](https://github.com/AsoBeast/asobeast/commit/d95d4583ed73583b0b387fdc2d3eaed290cba272))
* **keywords:** add the added date and top 10 competitors to the keyword table ([#634](https://github.com/AsoBeast/asobeast/issues/634)) ([15dc65e](https://github.com/AsoBeast/asobeast/commit/15dc65e15e20dffe96e7ef7eb40edec33495a860))
* **keywords:** change many tracked keywords in one request ([#635](https://github.com/AsoBeast/asobeast/issues/635)) ([09152ad](https://github.com/AsoBeast/asobeast/commit/09152ad189feb2052c6bc6698a71faa3803c423b))
* **scoring:** label when Apple answered its floor popularity value ([#632](https://github.com/AsoBeast/asobeast/issues/632)) ([9f42d35](https://github.com/AsoBeast/asobeast/commit/9f42d35cb4828bdbe319fbff778d671d6dacff98))
* **web:** import a long keyword file in parts ([#642](https://github.com/AsoBeast/asobeast/issues/642)) ([d65e7da](https://github.com/AsoBeast/asobeast/commit/d65e7da6f4a632ba3567841febcaed7fcf506e69))
* **web:** import keyword files from Astro, Sonar and AppFollow ([#638](https://github.com/AsoBeast/asobeast/issues/638)) ([7296dd2](https://github.com/AsoBeast/asobeast/commit/7296dd2558fc268a658b2e5f125c92287790e0c4))
* **web:** share a rank chart as a PNG ([#637](https://github.com/AsoBeast/asobeast/issues/637)) ([b8ee76a](https://github.com/AsoBeast/asobeast/commit/b8ee76a3bcd7d9b2e4b56872d958ba41c171e31f))
* **web:** show a keyword's position history from the position cell ([#620](https://github.com/AsoBeast/asobeast/issues/620)) ([38760e5](https://github.com/AsoBeast/asobeast/commit/38760e572f8c3ae00c0e4c5e666198249fc7683e))
* **web:** show the top 50 search results with icons and movement ([#645](https://github.com/AsoBeast/asobeast/issues/645)) ([e593762](https://github.com/AsoBeast/asobeast/commit/e5937625d88147fb591ca650634463318feb94ac))


### Bug Fixes

* **api:** apply large store reports and settle empty keyword searches ([#611](https://github.com/AsoBeast/asobeast/issues/611)) ([32e4723](https://github.com/AsoBeast/asobeast/commit/32e4723ea55314b0fc3baa86c4788f54a37571bf))
* **api:** fix google play proxy waits and sparse empty charts ([#621](https://github.com/AsoBeast/asobeast/issues/621)) ([c677fc8](https://github.com/AsoBeast/asobeast/commit/c677fc86539b23b5bb5cf6d4330f5b250c29634b))
* **api:** keep imported keyword fields on an unreadable apple answer ([#650](https://github.com/AsoBeast/asobeast/issues/650)) ([7fb5e3f](https://github.com/AsoBeast/asobeast/commit/7fb5e3fed3313110ac4397da1b48cfb70d891247))
* **api:** name the ai provider failure when an answer has no choices ([#651](https://github.com/AsoBeast/asobeast/issues/651)) ([1ec6ea8](https://github.com/AsoBeast/asobeast/commit/1ec6ea892a4218585a654decb3be25591686880c))
* **api:** retry a store report sync before it warns about failed reports ([#643](https://github.com/AsoBeast/asobeast/issues/643)) ([5bf216f](https://github.com/AsoBeast/asobeast/commit/5bf216f7c6b91fd04dcd4213b7837ffcfac8a0ba))
* **changes:** record an icon change only when its pixels change ([#600](https://github.com/AsoBeast/asobeast/issues/600)) ([e874c30](https://github.com/AsoBeast/asobeast/commit/e874c30cf58c9a697dd7c3c0e7365a55a3ac2c05))
* **docker:** keep env example comments out of compose values ([#616](https://github.com/AsoBeast/asobeast/issues/616)) ([961b401](https://github.com/AsoBeast/asobeast/commit/961b40155feaf90668e211b1d266cee41be8332a))
* **web:** keep a focus hand off until the stopped row is removed ([#618](https://github.com/AsoBeast/asobeast/issues/618)) ([1b552e6](https://github.com/AsoBeast/asobeast/commit/1b552e6a26dbeffa40ff754c81eb905c2c4795e6))
* **web:** keep translated pages current when text changes in place ([#653](https://github.com/AsoBeast/asobeast/issues/653)) ([d0eeada](https://github.com/AsoBeast/asobeast/commit/d0eeadaba86694a048f025e1fd93825f9b69aa7c))
* **web:** stop translated pages crashing in selects, import and results ([#649](https://github.com/AsoBeast/asobeast/issues/649)) ([30249fc](https://github.com/AsoBeast/asobeast/commit/30249fc9bc7159145203f2f2b7fbad992b01cc1e))
* **web:** stop translated pages crashing when a button shows a spinner ([#613](https://github.com/AsoBeast/asobeast/issues/613)) ([2e89001](https://github.com/AsoBeast/asobeast/commit/2e89001db5fac34ac6fbf147fa53e1c89aa34d2e))

## [1.14.0](https://github.com/AsoBeast/asobeast/compare/v1.13.0...v1.14.0) (2026-10-25)


### Features

* **alerts:** carry the app icon and storefront in every alert ([#594](https://github.com/AsoBeast/asobeast/issues/594)) ([3b99922](https://github.com/AsoBeast/asobeast/commit/3b999223b7cf330c6333c2a65416b2da7e13e3b8))
* **alerts:** deliver reports to microsoft teams, telegram and google chat ([#598](https://github.com/AsoBeast/asobeast/issues/598)) ([a1f9f21](https://github.com/AsoBeast/asobeast/commit/a1f9f21be69cff2f4dc03bc5dcaf10dfa130a378))
* **alerts:** draw discord and slack reports with icons, colour and local time ([#596](https://github.com/AsoBeast/asobeast/issues/596)) ([56ff7e0](https://github.com/AsoBeast/asobeast/commit/56ff7e07097f3098875cc99a106aa0bda8a46e07))
* **alerts:** show app icons and icon changes as images in alert emails ([#597](https://github.com/AsoBeast/asobeast/issues/597)) ([a3a7ffc](https://github.com/AsoBeast/asobeast/commit/a3a7ffc8f36f6a5c29e765a1414eff2ecc83d6ab))
* **alerts:** write alert wording once in a channel neutral report ([#595](https://github.com/AsoBeast/asobeast/issues/595)) ([98d09c2](https://github.com/AsoBeast/asobeast/commit/98d09c213ed2a07de846ee156c627bdde01ceb1b))
* **analytics:** read app store conversion from app store connect ([#412](https://github.com/AsoBeast/asobeast/issues/412)) ([3a9ec2d](https://github.com/AsoBeast/asobeast/commit/3a9ec2d83c6eff734e8af838ac20ba6a13da4bb5))
* **analytics:** read store listing acquisitions from the play console ([#414](https://github.com/AsoBeast/asobeast/issues/414)) ([7f45e86](https://github.com/AsoBeast/asobeast/commit/7f45e86c3dca67135250fd1558721ee3b56499b8))
* **api:** post review replies to the app store and google play ([#550](https://github.com/AsoBeast/asobeast/issues/550)) ([769dec5](https://github.com/AsoBeast/asobeast/commit/769dec50536368e40d42abbad6c84c1c8430a2e5))
* **apps:** annotate rank charts with named events ([#573](https://github.com/AsoBeast/asobeast/issues/573)) ([1d6364b](https://github.com/AsoBeast/asobeast/commit/1d6364ba7c6ec041ec6a6feb14d71a5fead44607))
* **apps:** flag an app the store no longer lists ([#570](https://github.com/AsoBeast/asobeast/issues/570)) ([8a4ea6d](https://github.com/AsoBeast/asobeast/commit/8a4ea6d57aa16030df3d2726d0d9421715b092b2))
* **changes:** measure every listing change by store conversion too ([#413](https://github.com/AsoBeast/asobeast/issues/413)) ([4cfdd39](https://github.com/AsoBeast/asobeast/commit/4cfdd39cf049b8c198f3cf1ff628163b3cab9d2c))
* **keywords:** show when a keyword position was last checked ([#567](https://github.com/AsoBeast/asobeast/issues/567)) ([25b1345](https://github.com/AsoBeast/asobeast/commit/25b1345c169e0a91b791567b8cf42237756b6606))


### Bug Fixes

* **api:** keep the app store connect sync going when one report listing fails ([#604](https://github.com/AsoBeast/asobeast/issues/604)) ([6241b96](https://github.com/AsoBeast/asobeast/commit/6241b96b7a8296623965e3f574bb88d763ea1850))
* **api:** read store console reports in the shape the stores send ([#592](https://github.com/AsoBeast/asobeast/issues/592)) ([f08a12b](https://github.com/AsoBeast/asobeast/commit/f08a12b216d3b327cc389aae86a9311c7663e634))
* **apps:** finish a listing refresh quietly when the store delists the app ([#568](https://github.com/AsoBeast/asobeast/issues/568)) ([82ed242](https://github.com/AsoBeast/asobeast/commit/82ed2422fe2c975b1c60bb190fe6ea580531769c))
* **jobs:** complete the run of an app a market does not sell ([#571](https://github.com/AsoBeast/asobeast/issues/571)) ([a5d185c](https://github.com/AsoBeast/asobeast/commit/a5d185c6991e50947f1ce7c0814054cab57ec575))
* **providers:** keep google play requests on a local proxy endpoint ([#585](https://github.com/AsoBeast/asobeast/issues/585)) ([2156d89](https://github.com/AsoBeast/asobeast/commit/2156d89246b42cd91aa1cf7ccea87737394f992a))
* **web:** keep focus on request buttons and dialog openers ([#605](https://github.com/AsoBeast/asobeast/issues/605)) ([91e7891](https://github.com/AsoBeast/asobeast/commit/91e7891e870970eefd3dbd5ebc0960cab4f504a0))

## [1.13.0](https://github.com/AsoBeast/asobeast/compare/v1.12.0...v1.13.0) (2026-10-21)


### Features

* **scoring:** recognize inflected word forms in cyrillic ([#484](https://github.com/AsoBeast/asobeast/issues/484)) ([bf2f1b1](https://github.com/AsoBeast/asobeast/commit/bf2f1b16206b75f690f4993850b9eee3af8a41fd))
* **web:** remember the keywords table sort per viewer ([#559](https://github.com/AsoBeast/asobeast/issues/559)) ([1115de4](https://github.com/AsoBeast/asobeast/commit/1115de4f272ca7e6c7d5fc45662385a19f800adb))


### Bug Fixes

* **api:** disconnect postgres after open requests and jobs finish ([#558](https://github.com/AsoBeast/asobeast/issues/558)) ([3d98a97](https://github.com/AsoBeast/asobeast/commit/3d98a9707fb06be82b2b8bec4cf95d8b5465ed6b))
* **api:** finish the workspace export when a drain event is lost ([#525](https://github.com/AsoBeast/asobeast/issues/525)) ([aee573d](https://github.com/AsoBeast/asobeast/commit/aee573d9815c9bacee0f5458d437b67c7fa1399b))
* **api:** keep a tessdata failure from racing the cleanup ([#491](https://github.com/AsoBeast/asobeast/issues/491)) ([e44c873](https://github.com/AsoBeast/asobeast/commit/e44c8731e43dfe85f7aea631a735244235541b23))
* **api:** page the workspace export by key so a delete skips no row ([#556](https://github.com/AsoBeast/asobeast/issues/556)) ([e3ec6b0](https://github.com/AsoBeast/asobeast/commit/e3ec6b087ff22311842636ff3785f7715f51f59c))
* **api:** read screenshots in a worker thread so a bad pack fails the job ([#557](https://github.com/AsoBeast/asobeast/issues/557)) ([a1c814a](https://github.com/AsoBeast/asobeast/commit/a1c814a1261637bf97ecafe68f1114d6cbb56fa2))
* **api:** redact secret query parameters in logged request urls ([#536](https://github.com/AsoBeast/asobeast/issues/536)) ([dec5fc9](https://github.com/AsoBeast/asobeast/commit/dec5fc921ab5da1228d0431ce949fef07c4d964c))
* **audit:** say how much of a primary keyword the title holds ([#532](https://github.com/AsoBeast/asobeast/issues/532)) ([aab1635](https://github.com/AsoBeast/asobeast/commit/aab1635f49a9d91bc9775bd0cde60fc45b439458))
* **jobs:** cut http connections still open when redis is down ([#543](https://github.com/AsoBeast/asobeast/issues/543)) ([a0336af](https://github.com/AsoBeast/asobeast/commit/a0336afaae0da6a2b7893a1dcf0410716a8f92e9))
* **jobs:** end a review sync quietly when apple's feed stays empty ([#560](https://github.com/AsoBeast/asobeast/issues/560)) ([88da2aa](https://github.com/AsoBeast/asobeast/commit/88da2aae173ac03d25046bc049bc13621c3f279e))
* **keywords:** count a phrase outside the bmp once against the 100 cap ([#555](https://github.com/AsoBeast/asobeast/issues/555)) ([faf4d0e](https://github.com/AsoBeast/asobeast/commit/faf4d0e4a68225ce8310e797c5a62f356ed7a033))
* **repo:** stop five production error reports and a failing review sync job ([#547](https://github.com/AsoBeast/asobeast/issues/547)) ([9c0cf06](https://github.com/AsoBeast/asobeast/commit/9c0cf0657ec2fe58a0921adba648a44bd47a579f))
* **shared:** count a character outside the bmp once ([#533](https://github.com/AsoBeast/asobeast/issues/533)) ([cea9596](https://github.com/AsoBeast/asobeast/commit/cea9596ba769e399f0193ef78d61710215843367))
* **web:** answer a malformed percent escape in a path with a 4xx ([#537](https://github.com/AsoBeast/asobeast/issues/537)) ([244009f](https://github.com/AsoBeast/asobeast/commit/244009fa2264c996f67a5f636e6f7648875c23af))
* **web:** keep matrix positions readable on a phone with a market column ([#527](https://github.com/AsoBeast/asobeast/issues/527)) ([46c2ff6](https://github.com/AsoBeast/asobeast/commit/46c2ff65699fee02acbced39d651af2637041fb2))
* **web:** keep overview charts visible while a range loads ([#540](https://github.com/AsoBeast/asobeast/issues/540)) ([2fab7a4](https://github.com/AsoBeast/asobeast/commit/2fab7a403a4bc96acde656e5f703c65ac8c03d3d))
* **web:** keep the keywords page when the top 10 sheet fails to load ([#526](https://github.com/AsoBeast/asobeast/issues/526)) ([e3224ad](https://github.com/AsoBeast/asobeast/commit/e3224ade85ce2b554b1e57a51428d3defd488f33))
* **web:** make capture, scrolling tables and help reachable ([#531](https://github.com/AsoBeast/asobeast/issues/531)) ([c34c9f8](https://github.com/AsoBeast/asobeast/commit/c34c9f88f661ca484a372b6afb03824572422151))
* **web:** refetch the failed shell queries when try again is pressed ([#534](https://github.com/AsoBeast/asobeast/issues/534)) ([e9f9400](https://github.com/AsoBeast/asobeast/commit/e9f9400d5a87806282087e19fb4ddb62f966b575))
* **web:** search reviews for an emoji instead of listing every review ([#539](https://github.com/AsoBeast/asobeast/issues/539)) ([577243f](https://github.com/AsoBeast/asobeast/commit/577243fb51d19478bed15bc3ab56704e907805a0))
* **web:** send one request when a suggestion is tracked twice ([#530](https://github.com/AsoBeast/asobeast/issues/530)) ([b39e4fa](https://github.com/AsoBeast/asobeast/commit/b39e4fa62caead102fe9399459b5832b7353417d))
* **web:** show the plan in force in the account menu ([#528](https://github.com/AsoBeast/asobeast/issues/528)) ([ac6a8f5](https://github.com/AsoBeast/asobeast/commit/ac6a8f5725b297b60d6acc6cd31709c54e0b1205))
* **web:** show the store currency instead of a dollar sign ([#538](https://github.com/AsoBeast/asobeast/issues/538)) ([b77de7b](https://github.com/AsoBeast/asobeast/commit/b77de7bf7360df45653281001ef46e700c13fb76))


### Performance

* **api:** read each export page by one row value range on its key ([#562](https://github.com/AsoBeast/asobeast/issues/562)) ([78d9e68](https://github.com/AsoBeast/asobeast/commit/78d9e68bf6ad0fdc4808b436b599df0ef16be2a5))

## [1.12.0](https://github.com/AsoBeast/asobeast/compare/v1.11.0...v1.12.0) (2026-10-19)


### Features

* **keywords:** add best position and held-tier days to tracked keywords ([#471](https://github.com/AsoBeast/asobeast/issues/471)) ([6bf2398](https://github.com/AsoBeast/asobeast/commit/6bf239807952fa7691b7af2753b34aa24126e0b8))
* **keywords:** show why each app ranks for a keyword ([#480](https://github.com/AsoBeast/asobeast/issues/480)) ([dd2d5bc](https://github.com/AsoBeast/asobeast/commit/dd2d5bc97e3b0b7a2b166689fe840e77f44ac6e7))
* **keywords:** suggest the searches around competitor phrases ([#483](https://github.com/AsoBeast/asobeast/issues/483)) ([e4f0711](https://github.com/AsoBeast/asobeast/commit/e4f0711f5c4926dbd200ba107cd76687aed0c255))
* **web:** collapse the sections of the competitors page ([#479](https://github.com/AsoBeast/asobeast/issues/479)) ([c6483b1](https://github.com/AsoBeast/asobeast/commit/c6483b1a36f2db98ecd7da3bba34421581bcccc6))
* **web:** link release notes and tidy the matrix and suggestion tabs ([#485](https://github.com/AsoBeast/asobeast/issues/485)) ([95b85f7](https://github.com/AsoBeast/asobeast/commit/95b85f7ba93dc383a6f22d5d6cb4c1c5c8d10319))
* **web:** show and filter the market of every comparison row ([#478](https://github.com/AsoBeast/asobeast/issues/478)) ([a0e42d6](https://github.com/AsoBeast/asobeast/commit/a0e42d668e5bb26bad812c61f70c3a69d62c1b5e))


### Bug Fixes

* **actions:** stop action center false positives and flapping ([#418](https://github.com/AsoBeast/asobeast/issues/418)) ([5aedf24](https://github.com/AsoBeast/asobeast/commit/5aedf244b9f080f9087b38b9948f85d34fa8aee1))
* **api:** document the 200 answer of POST /charts/follows ([#457](https://github.com/AsoBeast/asobeast/issues/457)) ([95185c9](https://github.com/AsoBeast/asobeast/commit/95185c9ebad489fc46dcfdd5d4faa7668cbed4c1))
* **api:** drop the query string from the error envelope path ([#468](https://github.com/AsoBeast/asobeast/issues/468)) ([1668326](https://github.com/AsoBeast/asobeast/commit/16683269a40d93148260f98c629edf799d668b89)), closes [#467](https://github.com/AsoBeast/asobeast/issues/467)
* **api:** reserve a confirmation resend before claiming its allowance ([#493](https://github.com/AsoBeast/asobeast/issues/493)) ([8d22283](https://github.com/AsoBeast/asobeast/commit/8d2228383b5a4979542397489458722edf1594cb))
* **apps:** refuse a setup market that is not a storefront ([#456](https://github.com/AsoBeast/asobeast/issues/456)) ([7ba8041](https://github.com/AsoBeast/asobeast/commit/7ba80410e9390917a419b883d055de306889d716)), closes [#428](https://github.com/AsoBeast/asobeast/issues/428)
* **auth:** answer 404 on the whole admin area to non operators ([#466](https://github.com/AsoBeast/asobeast/issues/466)) ([1a13d7a](https://github.com/AsoBeast/asobeast/commit/1a13d7a9001ff38ebf4fd61a2206d9453faa480e)), closes [#465](https://github.com/AsoBeast/asobeast/issues/465)
* **auth:** end the server side session on logout ([#492](https://github.com/AsoBeast/asobeast/issues/492)) ([d4fb2c1](https://github.com/AsoBeast/asobeast/commit/d4fb2c13a51a0054a23c0487b4835d8a72ad58f8))
* **auth:** leave credential state out of the workspace export ([d4fb2c1](https://github.com/AsoBeast/asobeast/commit/d4fb2c13a51a0054a23c0487b4835d8a72ad58f8))
* **auth:** word a throttled attempt's wait in minutes and hours ([#460](https://github.com/AsoBeast/asobeast/issues/460)) ([e992055](https://github.com/AsoBeast/asobeast/commit/e992055e6bf06d7588f5e1e3b14c7f9facc6a060)), closes [#431](https://github.com/AsoBeast/asobeast/issues/431)
* **jobs:** reconnect queue connections within two seconds ([#459](https://github.com/AsoBeast/asobeast/issues/459)) ([f8d2757](https://github.com/AsoBeast/asobeast/commit/f8d275770a461dd113d0a1b665bd007b21ca42d0)), closes [#421](https://github.com/AsoBeast/asobeast/issues/421)
* **keywords:** skip function words of languages tied on a short review ([#453](https://github.com/AsoBeast/asobeast/issues/453)) ([b878654](https://github.com/AsoBeast/asobeast/commit/b8786544d5869f8ae469b9a47d3a335ab5b84e79)), closes [#429](https://github.com/AsoBeast/asobeast/issues/429)
* **keywords:** spend the suggestions allowance only on a store lookup ([#481](https://github.com/AsoBeast/asobeast/issues/481)) ([f3f7df0](https://github.com/AsoBeast/asobeast/commit/f3f7df0a8d947c350b77d309b1dc0c7e19055f1f))
* **providers:** fail a similar apps lookup the app store refused ([#458](https://github.com/AsoBeast/asobeast/issues/458)) ([ff94a52](https://github.com/AsoBeast/asobeast/commit/ff94a5288d614838ef5664a1f3e80748de8f0b58)), closes [#422](https://github.com/AsoBeast/asobeast/issues/422)
* **web:** clear the import dialog error when the field changes ([#455](https://github.com/AsoBeast/asobeast/issues/455)) ([6a29b71](https://github.com/AsoBeast/asobeast/commit/6a29b716b4c359c7ce8ab6b8c7f47db3bea77f78)), closes [#419](https://github.com/AsoBeast/asobeast/issues/419) [#420](https://github.com/AsoBeast/asobeast/issues/420)
* **web:** format the numbers in the refresh dialog ([#464](https://github.com/AsoBeast/asobeast/issues/464)) ([c96aa99](https://github.com/AsoBeast/asobeast/commit/c96aa99064bed929681d9652242b8db829e9275a)), closes [#441](https://github.com/AsoBeast/asobeast/issues/441)
* **web:** hand focus on when a click leaves it on the page container ([#472](https://github.com/AsoBeast/asobeast/issues/472)) ([7595064](https://github.com/AsoBeast/asobeast/commit/759506497cc85771bb9764b1e4fe0e7dd7d597b7))
* **web:** keep focus in the action center after a bulk action ([#446](https://github.com/AsoBeast/asobeast/issues/446)) ([69cf33e](https://github.com/AsoBeast/asobeast/commit/69cf33e7816906e37afb8ae393d052a3739cad37)), closes [#435](https://github.com/AsoBeast/asobeast/issues/435)
* **web:** keep focus on Mark as replied while the request runs ([#445](https://github.com/AsoBeast/asobeast/issues/445)) ([46686e1](https://github.com/AsoBeast/asobeast/commit/46686e1ef39e01427a49543d6b2173b5683712b6))
* **web:** keep focus on the follow button after following a category ([#449](https://github.com/AsoBeast/asobeast/issues/449)) ([8ec3fe7](https://github.com/AsoBeast/asobeast/commit/8ec3fe7eb463297215b81ebacff70a9b123b442e)), closes [#432](https://github.com/AsoBeast/asobeast/issues/432)
* **web:** keep the bulk selection when Escape closes a menu ([#447](https://github.com/AsoBeast/asobeast/issues/447)) ([ea1404f](https://github.com/AsoBeast/asobeast/commit/ea1404f74cde9e9378fcc27d72f235e3234d0c6f)), closes [#436](https://github.com/AsoBeast/asobeast/issues/436)
* **web:** keep the visible Export CSV text in the button names ([#448](https://github.com/AsoBeast/asobeast/issues/448)) ([6edcc2d](https://github.com/AsoBeast/asobeast/commit/6edcc2d9740d4bce7fcae6b72996506c09f47a32)), closes [#437](https://github.com/AsoBeast/asobeast/issues/437)
* **web:** lay out right to left review text from its own direction ([#451](https://github.com/AsoBeast/asobeast/issues/451)) ([ab32465](https://github.com/AsoBeast/asobeast/commit/ab32465eabdd64f09abba87ec86b3ca10dfcec98))
* **web:** make try again refetch the query that failed ([#442](https://github.com/AsoBeast/asobeast/issues/442)) ([4d509e9](https://github.com/AsoBeast/asobeast/commit/4d509e963cb5ad141cd0270a9023338958a6b29e))
* **web:** retry once when try again is pressed twice ([#473](https://github.com/AsoBeast/asobeast/issues/473)) ([ff2cb7c](https://github.com/AsoBeast/asobeast/commit/ff2cb7ce675a461504f6504dcc9617f90e39efb1))
* **web:** send a refused server render to sign in before it fails ([#461](https://github.com/AsoBeast/asobeast/issues/461)) ([2a010de](https://github.com/AsoBeast/asobeast/commit/2a010de1661ce3a8cd4a0a93cf097fc2baae7c76)), closes [#434](https://github.com/AsoBeast/asobeast/issues/434)
* **web:** show the api unreachable when the proxy answers 502 or 504 ([#443](https://github.com/AsoBeast/asobeast/issues/443)) ([fa4006d](https://github.com/AsoBeast/asobeast/commit/fa4006dc0ce6f38134d3cfd3fdc82d653a4359e9)), closes [#438](https://github.com/AsoBeast/asobeast/issues/438)
* **web:** stop refetching store suggestions when app data changes ([#482](https://github.com/AsoBeast/asobeast/issues/482)) ([b988cf8](https://github.com/AsoBeast/asobeast/commit/b988cf846cc31be3d16c4d3b81d513432cfdde07))
* **web:** stop the ranking chart band labels overlapping ([#463](https://github.com/AsoBeast/asobeast/issues/463)) ([904040a](https://github.com/AsoBeast/asobeast/commit/904040a175bb438342140e767995d5db01673c7d))
* **web:** tell review buttons apart when author, stars and day match ([#450](https://github.com/AsoBeast/asobeast/issues/450)) ([7d7c9b2](https://github.com/AsoBeast/asobeast/commit/7d7c9b2b49cbe890210f36671bbc73c187f6a1f0)), closes [#424](https://github.com/AsoBeast/asobeast/issues/424)
* **web:** word the themes tip for the order and scope it counts ([#452](https://github.com/AsoBeast/asobeast/issues/452)) ([09f9d6d](https://github.com/AsoBeast/asobeast/commit/09f9d6d5eee395da513d4c508a3caaa07031d83d))
* **web:** wrap a long refused store url in the import dialog ([#474](https://github.com/AsoBeast/asobeast/issues/474)) ([22f3adf](https://github.com/AsoBeast/asobeast/commit/22f3adf7a8557ec0e2533095a80ac1bd4065858b))
* **web:** wrap a long search term in the filter chip ([#462](https://github.com/AsoBeast/asobeast/issues/462)) ([549a8d9](https://github.com/AsoBeast/asobeast/commit/549a8d93083a192850fb7ca598cf9027e5eb8f36))

## [1.11.0](https://github.com/AsoBeast/asobeast/compare/v1.10.0...v1.11.0) (2026-10-16)


### Features

* **api:** report run progress and ship the localization a market reads ([#364](https://github.com/AsoBeast/asobeast/issues/364)) ([6fcaf3d](https://github.com/AsoBeast/asobeast/commit/6fcaf3d874b092346db5a46325cef56a983d4715))
* **api:** track top charts and trending apps per country and category ([#360](https://github.com/AsoBeast/asobeast/issues/360)) ([f550c7f](https://github.com/AsoBeast/asobeast/commit/f550c7f7574f7f299d52824ff5d225abaa018bfe))
* **apps:** keep the guided setup on the account and measure activation ([#357](https://github.com/AsoBeast/asobeast/issues/357)) ([8b58506](https://github.com/AsoBeast/asobeast/commit/8b58506746898b5150594ddd3826f5b79cd93469))
* **apps:** search the store by name and suggest competitors ([#358](https://github.com/AsoBeast/asobeast/issues/358)) ([71679c4](https://github.com/AsoBeast/asobeast/commit/71679c46b982abfc280dbd678fc021c362386418))
* **web:** draft, copy and track review replies from the reviews page ([#370](https://github.com/AsoBeast/asobeast/issues/370)) ([d93d521](https://github.com/AsoBeast/asobeast/commit/d93d521e03649cf5bf2dc4ab3fbaf15d028e270a))
* **web:** rank review themes by contrast and split complaints from praise ([#373](https://github.com/AsoBeast/asobeast/issues/373)) ([583cba1](https://github.com/AsoBeast/asobeast/commit/583cba1250102e32792a9e3066814cffd4d6a513))
* **web:** read top charts side by side and capture a baseline daily ([#365](https://github.com/AsoBeast/asobeast/issues/365)) ([37fcab3](https://github.com/AsoBeast/asobeast/commit/37fcab3172c7eba7a2ba5bd7c66c2739780f557a))
* **web:** rework the guided setup into outcome steps ([#339](https://github.com/AsoBeast/asobeast/issues/339)) ([7d9c542](https://github.com/AsoBeast/asobeast/commit/7d9c5421b891ff6bf8feaa9b735006af9360a3cd))
* **web:** show review themes, filter by period and translate reviews ([#371](https://github.com/AsoBeast/asobeast/issues/371)) ([a602c17](https://github.com/AsoBeast/asobeast/commit/a602c176207a3da4880b4912205f0c1aba615a64))


### Bug Fixes

* **api:** refuse a null replied mark and align the reply composer ([#404](https://github.com/AsoBeast/asobeast/issues/404)) ([0554ad7](https://github.com/AsoBeast/asobeast/commit/0554ad7a7b425dc0e8012af37ce310c35570fb36))
* **api:** store a top chart with no apps as empty, not as a failure ([#397](https://github.com/AsoBeast/asobeast/issues/397)) ([90d70b2](https://github.com/AsoBeast/asobeast/commit/90d70b2ec961827b74a521c3c5baff058690e0ab))
* **apps:** stop detecting a localization that echoes the home listing ([#366](https://github.com/AsoBeast/asobeast/issues/366)) ([e0caaa0](https://github.com/AsoBeast/asobeast/commit/e0caaa04a3ec87b31e5ce5d46065e506b6276b62))
* **competitors:** show suggestion icons and filter play similar apps ([#372](https://github.com/AsoBeast/asobeast/issues/372)) ([6aa9c56](https://github.com/AsoBeast/asobeast/commit/6aa9c5630b796635814eb3cd8b2e746e5888707f))
* **competitors:** take a suggestion's title from the app's home market ([#403](https://github.com/AsoBeast/asobeast/issues/403)) ([06d2d48](https://github.com/AsoBeast/asobeast/commit/06d2d4889e0a38cf4cd9df1284dfdbfb57dc4c98))
* **jobs:** cap pool capacity at the worker concurrency ceiling ([#363](https://github.com/AsoBeast/asobeast/issues/363)) ([37f12bb](https://github.com/AsoBeast/asobeast/commit/37f12bb1d083aa193c829a76aec44c560894dac0))
* **jobs:** complete the run status and report a paused workspace ([#396](https://github.com/AsoBeast/asobeast/issues/396)) ([0ed87b2](https://github.com/AsoBeast/asobeast/commit/0ed87b291ec41be72bb3ab266dd8eeffb03d3ffd))
* **keywords:** complete the function word lists review ideas read ([#406](https://github.com/AsoBeast/asobeast/issues/406)) ([b0b78b7](https://github.com/AsoBeast/asobeast/commit/b0b78b7508941e64bee64ca5eff89df3ee279eff))
* **web:** harden the reviews page against long text and failures ([#405](https://github.com/AsoBeast/asobeast/issues/405)) ([06274f9](https://github.com/AsoBeast/asobeast/commit/06274f9bddf1e541433da3112b5cd4e8f0372c71))
* **web:** keep the phone header in view and guard the upgrade page ([#408](https://github.com/AsoBeast/asobeast/issues/408)) ([ec92f70](https://github.com/AsoBeast/asobeast/commit/ec92f70c6741d41c360e4af2096b9b74735facc1))
* **web:** list the reviews a pressed theme counts ([#416](https://github.com/AsoBeast/asobeast/issues/416)) ([258fbd1](https://github.com/AsoBeast/asobeast/commit/258fbd1ed861d47a4732477c207cac0914bd1561))
* **web:** polish screenshots, name search, setup wording and tabs ([#402](https://github.com/AsoBeast/asobeast/issues/402)) ([7b32aa9](https://github.com/AsoBeast/asobeast/commit/7b32aa9e3bc3789b9cf0dfc1867f970d2070a569))
* **web:** show the api unreachable once a later health poll fails ([#415](https://github.com/AsoBeast/asobeast/issues/415)) ([d15f918](https://github.com/AsoBeast/asobeast/commit/d15f9181dc07cf139f45fbe8993e01491c2d90bc))
* **web:** stop the theme toggle failing hydration once a theme is chosen ([#410](https://github.com/AsoBeast/asobeast/issues/410)) ([335c36f](https://github.com/AsoBeast/asobeast/commit/335c36f47b26937a1e96504a625cc7a54e92012b))
* **web:** top charts dialog names, focus and loading state ([#399](https://github.com/AsoBeast/asobeast/issues/399)) ([2f3a363](https://github.com/AsoBeast/asobeast/commit/2f3a363954aece2aaff91c9d89828d3ab77c6443))
* **web:** wrap the trending tabs and keep focus after a bulk action ([#411](https://github.com/AsoBeast/asobeast/issues/411)) ([e16095f](https://github.com/AsoBeast/asobeast/commit/e16095f7705e938fb6012ddec6537f6631e74169))

## [1.10.0](https://github.com/AsoBeast/asobeast/compare/v1.9.0...v1.10.0) (2026-10-14)


### Features

* **api:** send every email in a branded responsive layout ([#303](https://github.com/AsoBeast/asobeast/issues/303)) ([eca538d](https://github.com/AsoBeast/asobeast/commit/eca538d587541b92b9a390dde6dd43f001968b1f))
* **apps:** suggest markets from an app's languages and seed them ([#333](https://github.com/AsoBeast/asobeast/issues/333)) ([44de3b8](https://github.com/AsoBeast/asobeast/commit/44de3b8a45ea82964ed9f7acb672e4dc8e2cfb91))
* **keywords:** edit each app store keyword field once per localization ([#326](https://github.com/AsoBeast/asobeast/issues/326)) ([34397b6](https://github.com/AsoBeast/asobeast/commit/34397b67efa348f5b942b3443639a9b8139199fd))
* **keywords:** keep an ios keyword field for every localization ([#322](https://github.com/AsoBeast/asobeast/issues/322)) ([ed84aff](https://github.com/AsoBeast/asobeast/commit/ed84affac156f5ab383240a0fb75bbe1db07d193))
* **web:** explain how the visibility score is calculated ([#306](https://github.com/AsoBeast/asobeast/issues/306)) ([bba7a44](https://github.com/AsoBeast/asobeast/commit/bba7a44427f4b1e8ca0f2d053ebb68f5698b85f2))
* **web:** scope the overview numbers to the selected market ([#321](https://github.com/AsoBeast/asobeast/issues/321)) ([7c7a132](https://github.com/AsoBeast/asobeast/commit/7c7a1322c3ee96a23c7a130785b883a967752654))


### Bug Fixes

* **actions:** scope the in-flight action explanation to its workspace ([#307](https://github.com/AsoBeast/asobeast/issues/307)) ([a9c02b6](https://github.com/AsoBeast/asobeast/commit/a9c02b634d46854210211aaa49c3664478f48035))
* **alerts:** confirm email alert recipients before mailing them ([#314](https://github.com/AsoBeast/asobeast/issues/314)) ([5cb6b67](https://github.com/AsoBeast/asobeast/commit/5cb6b677424c790662d5f60683a288ec0af56be3))
* **auth:** close the invite, recovery and write-token takeover paths ([#310](https://github.com/AsoBeast/asobeast/issues/310)) ([1621812](https://github.com/AsoBeast/asobeast/commit/16218129aff14f384064fb4118d055e311f26547))
* **auth:** count refused credentials after a lookup on every surface ([#317](https://github.com/AsoBeast/asobeast/issues/317)) ([e64ce13](https://github.com/AsoBeast/asobeast/commit/e64ce13fa9d0fdf62e0b3ce98ef436190af2e35e))
* **auth:** never refuse an accepted credential over a shared address ([#311](https://github.com/AsoBeast/asobeast/issues/311)) ([90600a7](https://github.com/AsoBeast/asobeast/commit/90600a710c99fbb858c4da8c0c31e3c5a36130a6))
* **auth:** start one free trial per mailbox, not per address ([#313](https://github.com/AsoBeast/asobeast/issues/313)) ([3297b86](https://github.com/AsoBeast/asobeast/commit/3297b8651fd72a58de92a5e634af0cad03978023))
* **jobs:** boot, serve and stop while redis is down ([#302](https://github.com/AsoBeast/asobeast/issues/302)) ([85ca64d](https://github.com/AsoBeast/asobeast/commit/85ca64d65cb4ce44c2d1fad09cc0611dd37f4977))
* **jobs:** report queue connection errors in the json log ([#300](https://github.com/AsoBeast/asobeast/issues/300)) ([d0e3e6e](https://github.com/AsoBeast/asobeast/commit/d0e3e6ed47a14ab9a72d76ae399d5e68934fabd4))
* **keywords:** count the app store keyword field in characters ([#331](https://github.com/AsoBeast/asobeast/issues/331)) ([a9ec024](https://github.com/AsoBeast/asobeast/commit/a9ec0245ff44fc63714b00af9ae586fdba2cf62c))
* **keywords:** limit deep search to a daily on-demand allowance ([#308](https://github.com/AsoBeast/asobeast/issues/308)) ([c8ddbcb](https://github.com/AsoBeast/asobeast/commit/c8ddbcbee1a52b4af6244abb217a37ef121fe531))
* **mcp:** charge every message of a batch against the mcp allowance ([#309](https://github.com/AsoBeast/asobeast/issues/309)) ([28bd66d](https://github.com/AsoBeast/asobeast/commit/28bd66dc39df729a8de3182fa60e6aae7b776fae))
* **providers:** answer an on demand store call before the proxy gives up ([#299](https://github.com/AsoBeast/asobeast/issues/299)) ([b33eeac](https://github.com/AsoBeast/asobeast/commit/b33eeac3491214a7278205789b2513bfa7f957e0))
* **rankings:** retry an empty app store search past apple's edge cache ([#316](https://github.com/AsoBeast/asobeast/issues/316)) ([b65fce7](https://github.com/AsoBeast/asobeast/commit/b65fce7ba807e89f43b862c0f52fa5a3d86087a8))
* **repo:** link emails to the serving stack and guide every first import ([#337](https://github.com/AsoBeast/asobeast/issues/337)) ([4b8f91b](https://github.com/AsoBeast/asobeast/commit/4b8f91b8d4b14663852b9a78763aa9351c92bbdf))
* **repo:** resolve qa findings 340 to 353 ([#356](https://github.com/AsoBeast/asobeast/issues/356)) ([a3201ce](https://github.com/AsoBeast/asobeast/commit/a3201ce029b1570c39e77cdcfd99f479ed294c55))
* **shared:** scan url credentials in linear time when redacting logs ([#354](https://github.com/AsoBeast/asobeast/issues/354)) ([ccfdcfa](https://github.com/AsoBeast/asobeast/commit/ccfdcfac44dc2eef8cd3e5b02af1d1c514b842ca))
* **shared:** strip release note tags and caption noise in linear time ([#355](https://github.com/AsoBeast/asobeast/issues/355)) ([bfb35df](https://github.com/AsoBeast/asobeast/commit/bfb35df9a15f0494014c66a6e9e47486a236243b))
* **web:** refuse oversized request bodies in the backend proxy ([#312](https://github.com/AsoBeast/asobeast/issues/312)) ([14ab392](https://github.com/AsoBeast/asobeast/commit/14ab392d725a66c68cc9da28fce3beef7270c182))
* **web:** show one confirmation notice per email alert recipient ([#332](https://github.com/AsoBeast/asobeast/issues/332)) ([bc20c2e](https://github.com/AsoBeast/asobeast/commit/bc20c2e7307ffdfe0872bd137594b4e83b543a2c))

## [1.9.0](https://github.com/AsoBeast/asobeast/compare/v1.8.0...v1.9.0) (2026-10-10)


### Features

* **apps:** capture metadata snapshots per market and switch markets on app detail ([#272](https://github.com/AsoBeast/asobeast/issues/272)) ([b0333f2](https://github.com/AsoBeast/asobeast/commit/b0333f2febac7ebda6b85d2316e9a59cabc41249))
* **keywords:** import tracked keywords from a csv file ([#271](https://github.com/AsoBeast/asobeast/issues/271)) ([2e0715c](https://github.com/AsoBeast/asobeast/commit/2e0715c59cfa2225e6f1d50cda819c7c12a34cca))
* **mcp:** add opt-in write tools and the missing read tools ([#270](https://github.com/AsoBeast/asobeast/issues/270)) ([625a6ae](https://github.com/AsoBeast/asobeast/commit/625a6aec3191b945e12e003c771f6ae8a0b1cf2d))
* **metadata:** read screenshot captions into keyword coverage and change tracking ([#273](https://github.com/AsoBeast/asobeast/issues/273)) ([c2a1fdd](https://github.com/AsoBeast/asobeast/commit/c2a1fdd2f1be60f9fdc59413749bbcd95b08b7aa))
* **web:** adopt the AsoBeast orange and name across the app ([#263](https://github.com/AsoBeast/asobeast/issues/263)) ([85bcd33](https://github.com/AsoBeast/asobeast/commit/85bcd33e8473be105bd6654526747375d268d363))


### Bug Fixes

* **apps:** list every recorded change in the refresh answer ([#280](https://github.com/AsoBeast/asobeast/issues/280)) ([23a4d24](https://github.com/AsoBeast/asobeast/commit/23a4d2499d5e1e29c0a6ed333e3266dd1d343bb5))
* **db:** let the whats new migration replay without the migrations table ([#274](https://github.com/AsoBeast/asobeast/issues/274)) ([15f9f09](https://github.com/AsoBeast/asobeast/commit/15f9f091ef0cd8ff907eee79f64d034b6e37aefa))
* **keywords:** keep word fragments out of auto tracked keywords ([#292](https://github.com/AsoBeast/asobeast/issues/292)) ([5c363f3](https://github.com/AsoBeast/asobeast/commit/5c363f36d5e67e586a61eb34ed6e177030ed0a68))
* **keywords:** scope seasonal suggestions by year and storefront ([#295](https://github.com/AsoBeast/asobeast/issues/295)) ([3a1ba06](https://github.com/AsoBeast/asobeast/commit/3a1ba0679f868c804eca9fa4974e238dd8035720))
* **keywords:** skip the function words of the listing language ([#293](https://github.com/AsoBeast/asobeast/issues/293)) ([2f36bf4](https://github.com/AsoBeast/asobeast/commit/2f36bf46e31a40ea4211cd1cecc50f3cac76eb22))
* **keywords:** split thai listings with a word list before extracting ([#261](https://github.com/AsoBeast/asobeast/issues/261)) ([9444d6c](https://github.com/AsoBeast/asobeast/commit/9444d6ce73189106e81b35f856887efea73a9e1a))
* **keywords:** treat a script change as a word boundary in coverage ([#260](https://github.com/AsoBeast/asobeast/issues/260)) ([c6d2a6f](https://github.com/AsoBeast/asobeast/commit/c6d2a6f09f4d3f6438759818a40b52364f541108))
* **metadata:** read screenshot captions reliably on real listings ([#281](https://github.com/AsoBeast/asobeast/issues/281)) ([4451f81](https://github.com/AsoBeast/asobeast/commit/4451f81a89caf0e1aec285693ab8cb9dc2afb139))
* **providers:** capture the native localization of english default storefronts ([#282](https://github.com/AsoBeast/asobeast/issues/282)) ([87fa483](https://github.com/AsoBeast/asobeast/commit/87fa4835ca939c3db06236bb3cd732d14ce6055b))
* **providers:** read a play review without text as empty text ([#296](https://github.com/AsoBeast/asobeast/issues/296)) ([1fc0824](https://github.com/AsoBeast/asobeast/commit/1fc08244cf34f9f4a4a3ef9fd54e763f49e075e6))
* **providers:** read a primary category subtitle as no subtitle ([#284](https://github.com/AsoBeast/asobeast/issues/284)) ([9b2d9db](https://github.com/AsoBeast/asobeast/commit/9b2d9dbabefac8f1b08d7eb8853fd7aa92794ec4))
* **providers:** read any genre of a listing as no subtitle ([#291](https://github.com/AsoBeast/asobeast/issues/291)) ([9042f16](https://github.com/AsoBeast/asobeast/commit/9042f16cd34218967e915e213938626e47e1d91f))
* **providers:** read the traditional play listing in tw and hk ([#294](https://github.com/AsoBeast/asobeast/issues/294)) ([27fc807](https://github.com/AsoBeast/asobeast/commit/27fc8075cd435322dcdc999cab3897275d91868d))
* **web:** bring text on every route to wcag aa contrast ([#264](https://github.com/AsoBeast/asobeast/issues/264)) ([60a5c80](https://github.com/AsoBeast/asobeast/commit/60a5c80344cad1bdbe6a526634eb874c8e5d975c))
* **web:** self host the ibm plex fonts so builds stop fetching google fonts ([#256](https://github.com/AsoBeast/asobeast/issues/256)) ([c145c66](https://github.com/AsoBeast/asobeast/commit/c145c66f46fbfb63c311322a77adb7c9d6dff68d))
* **web:** stop the sign in redirect loop on a stale session answer ([#276](https://github.com/AsoBeast/asobeast/issues/276)) ([431fceb](https://github.com/AsoBeast/asobeast/commit/431fceb1bc7a9c31ab48426d22f919503ee07224))

## [1.8.0](https://github.com/AsoBeast/asobeast/compare/v1.7.0...v1.8.0) (2026-10-06)


### Features

* **api:** cap ai calls with a monthly allowance per plan ([#205](https://github.com/AsoBeast/asobeast/issues/205)) ([6e3fd97](https://github.com/AsoBeast/asobeast/commit/6e3fd97cb9afafbc1ef232d4b0cf88937fcb0c94))
* **web:** add an admin area for the platform operator ([#209](https://github.com/AsoBeast/asobeast/issues/209)) ([9e451eb](https://github.com/AsoBeast/asobeast/commit/9e451ebe4a661a31c760252ad1a70e074b2b1a5b))


### Bug Fixes

* **api:** answer 4xx for a nul character in a request ([#242](https://github.com/AsoBeast/asobeast/issues/242)) ([3d2e65f](https://github.com/AsoBeast/asobeast/commit/3d2e65fcb1f744a2766bcfa98aa5e9d1d272a687))
* **api:** answer a refused request body with 4xx instead of 500 ([#198](https://github.com/AsoBeast/asobeast/issues/198)) ([894d9b9](https://github.com/AsoBeast/asobeast/commit/894d9b98666dcb0c94f19e0b494c028af9b09d3e))
* **api:** eight small findings from the pre launch regression pass ([#228](https://github.com/AsoBeast/asobeast/issues/228)) ([c3d076e](https://github.com/AsoBeast/asobeast/commit/c3d076e1c989da3a64ad27781478948952251853))
* **api:** fail fast on redis in the auth path and the rate limiters ([#197](https://github.com/AsoBeast/asobeast/issues/197)) ([f8380fc](https://github.com/AsoBeast/asobeast/commit/f8380fcdbf46d5954f4166b5bcf156430c0bc13d))
* **api:** link the billing portal to the terms and privacy policy on ([302e21e](https://github.com/AsoBeast/asobeast/commit/302e21e1387fb37b467b6eb70d28f05a00ddb320))
* **api:** refuse to delete the workspace that holds the operator ([#227](https://github.com/AsoBeast/asobeast/issues/227)) ([7e39822](https://github.com/AsoBeast/asobeast/commit/7e39822a9fa48318c4f48ed83c5a26e05e41d106))
* **auth:** group ipv6 clients by /64 when keying rate limits ([#212](https://github.com/AsoBeast/asobeast/issues/212)) ([26c466e](https://github.com/AsoBeast/asobeast/commit/26c466e7faacb748f16d047a5d7cfbc6e12febbe))
* **auth:** keep a paid plan when its owner confirms their email ([#201](https://github.com/AsoBeast/asobeast/issues/201)) ([6ef4809](https://github.com/AsoBeast/asobeast/commit/6ef4809d749038c1abb6a25d35d2879bcaa2e4b0))
* **auth:** refuse to suspend the operator workspace ([#225](https://github.com/AsoBeast/asobeast/issues/225)) ([410185e](https://github.com/AsoBeast/asobeast/commit/410185eea645feda711d979ee2bd5505666873bd))
* **ci:** pass the sentry auth token to release image builds ([#252](https://github.com/AsoBeast/asobeast/issues/252)) ([3d99e28](https://github.com/AsoBeast/asobeast/commit/3d99e287cf2e2c5734c09772dac887582751d673))
* **deps:** move to nestjs 12, sentry 11, ioredis 6 and play scraper 1.4 ([#249](https://github.com/AsoBeast/asobeast/issues/249)) ([85677bf](https://github.com/AsoBeast/asobeast/commit/85677bf911958dee7fc1d20f44153f2ee9e983ba))
* **jobs:** queue failed jobs again when run daily is clicked ([#223](https://github.com/AsoBeast/asobeast/issues/223)) ([d6cc715](https://github.com/AsoBeast/asobeast/commit/d6cc715b29ffc3037ac8f220247a3a372b46a341))
* **keywords:** split spaceless listings into words before extracting ([#241](https://github.com/AsoBeast/asobeast/issues/241)) ([0c53aec](https://github.com/AsoBeast/asobeast/commit/0c53aecd3fe4967fe4676680778f2af70208a248))
* **web:** ask a new account to confirm its email before it pays ([#199](https://github.com/AsoBeast/asobeast/issues/199)) ([3401aa7](https://github.com/AsoBeast/asobeast/commit/3401aa76b0fee1056fd3af445cf49f36ded22acc))
* **web:** explain why the admin area is closed without a plan ([#224](https://github.com/AsoBeast/asobeast/issues/224)) ([4535192](https://github.com/AsoBeast/asobeast/commit/45351923f3e4fb19c9c8832d6d5be72b79d36ce4))
* **web:** five small findings from the final pre launch regression pass ([#244](https://github.com/AsoBeast/asobeast/issues/244)) ([3deb3cd](https://github.com/AsoBeast/asobeast/commit/3deb3cd54b24251177b12a19427f6a9b5537b62a))
* **web:** format dates and country names the same in every engine ([#238](https://github.com/AsoBeast/asobeast/issues/238)) ([52b5288](https://github.com/AsoBeast/asobeast/commit/52b5288642afb4c00a981fb8940e80487ad682ca))
* **web:** headline the chart an app competes in on category ranks ([#239](https://github.com/AsoBeast/asobeast/issues/239)) ([e8a0960](https://github.com/AsoBeast/asobeast/commit/e8a0960d77091c7f5a445af3e5c7a548b592a2f4))
* **web:** lay the metadata listing out by its own width ([#240](https://github.com/AsoBeast/asobeast/issues/240)) ([c9029bb](https://github.com/AsoBeast/asobeast/commit/c9029bb33bb6fe9c0698ee43a52e39ce412123ae))
* **web:** let a token reach the metrics scrape without a sign in ([302e21e](https://github.com/AsoBeast/asobeast/commit/302e21e1387fb37b467b6eb70d28f05a00ddb320))
* **web:** say when the browser drops the session cookie after sign in ([#226](https://github.com/AsoBeast/asobeast/issues/226)) ([e52dc19](https://github.com/AsoBeast/asobeast/commit/e52dc192e90d847550240893b4c733986e8c3a39))
* **web:** send run daily once however fast it is clicked ([#243](https://github.com/AsoBeast/asobeast/issues/243)) ([6f2ece8](https://github.com/AsoBeast/asobeast/commit/6f2ece83ba7713ac8427b0eaac3674fb7b027b2a))
* **web:** show instance capacity and api status to the operator only ([#208](https://github.com/AsoBeast/asobeast/issues/208)) ([75203dd](https://github.com/AsoBeast/asobeast/commit/75203dd6f9a5df6d6d7eddd9900903adb4355e5e))
* **web:** show stored whats new notes exactly as written ([#251](https://github.com/AsoBeast/asobeast/issues/251)) ([b0a47f9](https://github.com/AsoBeast/asobeast/commit/b0a47f9ecbd5bd634927a5e37c13279d32abb29f))
* **web:** small billing ux findings from the 1.7.0 regression pass ([#200](https://github.com/AsoBeast/asobeast/issues/200)) ([7071cb0](https://github.com/AsoBeast/asobeast/commit/7071cb03c72ec5b53ce9e34a02a0e718b9f3d103))

## [1.7.0](https://github.com/AsoBeast/asobeast/compare/v1.6.0...v1.7.0) (2026-10-01)


### Features

* **alerts:** alert on rank milestones, first rankings and overtakes ([#139](https://github.com/AsoBeast/asobeast/issues/139)) ([da5e16a](https://github.com/AsoBeast/asobeast/commit/da5e16ada729ceae8f2fb434aa05fcbb0e1f53dd))
* **changes:** report how rankings and visibility moved after each change ([#138](https://github.com/AsoBeast/asobeast/issues/138)) ([3afeab3](https://github.com/AsoBeast/asobeast/commit/3afeab3741a075e8bfbea3efa52f772b5e60bfee))
* **keywords:** tag tracked keywords and keep a note on each ([#144](https://github.com/AsoBeast/asobeast/issues/144)) ([c8ec7f8](https://github.com/AsoBeast/asobeast/commit/c8ec7f8d9c119cde45298da22b53307f586bf1b7))
* **scoring:** calibrate popularity and difficulty on published values ([#152](https://github.com/AsoBeast/asobeast/issues/152)) ([56a0ce3](https://github.com/AsoBeast/asobeast/commit/56a0ce35c5d9c4b6e9b62dae0f3ee6f0c2f23eef))
* **scoring:** refit popularity and opportunity as formula v4 ([#174](https://github.com/AsoBeast/asobeast/issues/174)) ([340eea0](https://github.com/AsoBeast/asobeast/commit/340eea0cffd66ff4be94994d2235a03158d29b35))
* **web:** export competitors, gaps, reviews and serps to csv ([#146](https://github.com/AsoBeast/asobeast/issues/146)) ([86259e5](https://github.com/AsoBeast/asobeast/commit/86259e54f638e36808b17b95560cea75329ba31d))
* **web:** list keyword combinations from the listing and track them ([#145](https://github.com/AsoBeast/asobeast/issues/145)) ([3ee53c1](https://github.com/AsoBeast/asobeast/commit/3ee53c1f39364c2c2ec25a83567599c50062c917))
* **web:** print the overview and rankings pages as reports ([#148](https://github.com/AsoBeast/asobeast/issues/148)) ([a2e37bf](https://github.com/AsoBeast/asobeast/commit/a2e37bfd7eddd8610d871c8fbcb3eebd7b6999eb))
* **web:** redesign the action center around triage and outcomes ([#157](https://github.com/AsoBeast/asobeast/issues/157)) ([d706188](https://github.com/AsoBeast/asobeast/commit/d7061880eebb296421f57cf2b7e0a52c2e6a612f))
* **web:** redesign the dashboard around decisions ([#156](https://github.com/AsoBeast/asobeast/issues/156)) ([925eaaa](https://github.com/AsoBeast/asobeast/commit/925eaaab6b4a4836dcacdbe009dca5edb0e75501))
* **web:** show the extra localizations each storefront indexes ([#140](https://github.com/AsoBeast/asobeast/issues/140)) ([223bcda](https://github.com/AsoBeast/asobeast/commit/223bcda67c3362f49aebafc0dfa2d2120bedefbf))


### Bug Fixes

* **actions:** hold rule windows to exactly their stated days ([#162](https://github.com/AsoBeast/asobeast/issues/162)) ([55e9332](https://github.com/AsoBeast/asobeast/commit/55e93325c465d8d13bc58e64f4f033edc5bad5d6))
* **actions:** record an action transition once however often it is requested ([#178](https://github.com/AsoBeast/asobeast/issues/178)) ([83e806d](https://github.com/AsoBeast/asobeast/commit/83e806d914d53ecec556f66065a570a69cdb4b37))
* **alerts:** accept service names and localhost for private webhooks ([#179](https://github.com/AsoBeast/asobeast/issues/179)) ([a1979c8](https://github.com/AsoBeast/asobeast/commit/a1979c89220fa939d102be2f1433fe80fa05bdbc))
* **alerts:** reject null fields when updating an alert channel ([#149](https://github.com/AsoBeast/asobeast/issues/149)) ([4eb9e22](https://github.com/AsoBeast/asobeast/commit/4eb9e224d703b65016d1b1bba0ea14d9f32e1e18))
* **analytics:** count new low ratings by when reviews were written ([#176](https://github.com/AsoBeast/asobeast/issues/176)) ([402fb0e](https://github.com/AsoBeast/asobeast/commit/402fb0e0534fb738888100d1474e7dd29c4967b9))
* **api:** leave a plan alone that changed while reconciliation ran ([#189](https://github.com/AsoBeast/asobeast/issues/189)) ([f41210f](https://github.com/AsoBeast/asobeast/commit/f41210f2a2e8442deb4e0ba2257ca3c2511f1d75))
* **api:** list undated reviews after the dated ones ([#147](https://github.com/AsoBeast/asobeast/issues/147)) ([88b3df6](https://github.com/AsoBeast/asobeast/commit/88b3df66bc475451ce0d622cc58aaa213d3a60b6))
* **api:** recover billing rows that point at unknown stripe objects ([#187](https://github.com/AsoBeast/asobeast/issues/187)) ([a5ef1bc](https://github.com/AsoBeast/asobeast/commit/a5ef1bc3c0d397106c4e9bf11d578a02c8ea9e86))
* **api:** reject null fields when updating keywords and actions ([#151](https://github.com/AsoBeast/asobeast/issues/151)) ([560a2e4](https://github.com/AsoBeast/asobeast/commit/560a2e4b37775155fe1c6ab0c88429f2c86f24af))
* **docker:** mount the apple ads key in the compose stacks ([#163](https://github.com/AsoBeast/asobeast/issues/163)) ([486c6cc](https://github.com/AsoBeast/asobeast/commit/486c6cca230d471b1c3de621338045544b79c992))
* **mcp:** report an unknown app as not found instead of a newer api ([#180](https://github.com/AsoBeast/asobeast/issues/180)) ([712273a](https://github.com/AsoBeast/asobeast/commit/712273ac2871adf47a46554122cd58603cce088a))
* **providers:** app store apps never get category ranks ([#175](https://github.com/AsoBeast/asobeast/issues/175)) ([408a5a9](https://github.com/AsoBeast/asobeast/commit/408a5a9914cddf5c70cde93e6faf3e866f09b11a))
* **providers:** refuse an app that iphone search never lists ([#177](https://github.com/AsoBeast/asobeast/issues/177)) ([df83b43](https://github.com/AsoBeast/asobeast/commit/df83b431d94fd0883d05b2962b2cb93207240d87))
* **providers:** render google play release notes as plain text ([#161](https://github.com/AsoBeast/asobeast/issues/161)) ([06c5cb2](https://github.com/AsoBeast/asobeast/commit/06c5cb26928fb4a8bcee8d79158bf9c0cc10df65))
* **web:** await the first run status before rendering the overview ([#186](https://github.com/AsoBeast/asobeast/issues/186)) ([5b359a3](https://github.com/AsoBeast/asobeast/commit/5b359a3d67a6f13a0c5d403efe75befe952bc207)), closes [#49](https://github.com/AsoBeast/asobeast/issues/49)
* **web:** small ux findings from the 1.7.0 regression pass ([#181](https://github.com/AsoBeast/asobeast/issues/181)) ([38255e4](https://github.com/AsoBeast/asobeast/commit/38255e474e60e26216fe6c7fec4a6ef0c0c28577))

## [1.6.0](https://github.com/AsoBeast/asobeast/compare/v1.5.0...v1.6.0) (2026-09-24)


### Features

* **api:** harden stripe checkout, catalog and operations for launch ([#126](https://github.com/AsoBeast/asobeast/issues/126)) ([6c1fd42](https://github.com/AsoBeast/asobeast/commit/6c1fd4253d5116082945e80a5b292a84fbd5ec8d))
* **web:** sort, filter and colour grade every table ([#130](https://github.com/AsoBeast/asobeast/issues/130)) ([ba85a19](https://github.com/AsoBeast/asobeast/commit/ba85a19111d53a3c3f351262f3407fdbaea0957e))


### Bug Fixes

* **web:** drop a streamed segment whose fallback was already revealed ([#129](https://github.com/AsoBeast/asobeast/issues/129)) ([6b52efd](https://github.com/AsoBeast/asobeast/commit/6b52efd8a1b6be8369d811a39f915e08934ab5c3))
* **web:** render the settings plan section on the server ([#127](https://github.com/AsoBeast/asobeast/issues/127)) ([6c2fb48](https://github.com/AsoBeast/asobeast/commit/6c2fb48439bbe226b548ebf5f521b18600a4d07a))
* **web:** report the server auth state until a consumer has hydrated ([#131](https://github.com/AsoBeast/asobeast/issues/131)) ([2d01333](https://github.com/AsoBeast/asobeast/commit/2d01333d1dbe6bba4ce4d080602c55ac9e200014))

## [1.5.0](https://github.com/AsoBeast/asobeast/compare/v1.4.0...v1.5.0) (2026-09-22)


### ⚠ BREAKING CHANGES

* **web:** the keywords CSV export names the score column popularity instead of traffic.

### Features

* **actions:** retune the defend rule for the v2 volume scale ([b2e15cf](https://github.com/AsoBeast/asobeast/commit/b2e15cff30ebaa2dc83a3650135dee81e3d511df))
* **db:** add the search term popularity table ([637fd2f](https://github.com/AsoBeast/asobeast/commit/637fd2f16624a5e2b83afcb93cbd8b4d906388dc))
* **jobs:** rescore keywords once when the formula version changes ([dcd5011](https://github.com/AsoBeast/asobeast/commit/dcd501145618bb8728a10412ee72aeab8ed6dc8b))
* **jobs:** sync apple search term popularity weekly ([5c2c27d](https://github.com/AsoBeast/asobeast/commit/5c2c27daace8f436c9c3c8ead328aeaaa7957ea4))
* **keywords:** rebucket keywords on the v2 score scale ([95d0d93](https://github.com/AsoBeast/asobeast/commit/95d0d932c22e3d61b930a49fb930f9fc7fc77eae))
* **keywords:** return score signals and the outdated formula flag ([1468f87](https://github.com/AsoBeast/asobeast/commit/1468f8700297514b9d17a435b59f33558194d1c6))
* **keywords:** shift opportunity by the app's chance in the top ten ([35ef1c5](https://github.com/AsoBeast/asobeast/commit/35ef1c5b410574c2e098e822f92efb3cb4447b17))
* **mcp:** describe v2 score signals in the keyword tools ([ec39fee](https://github.com/AsoBeast/asobeast/commit/ec39fee13fdebf064defe209633acc200d27e6f5))
* **scoring:** add rating velocity from the previous scored page ([6284611](https://github.com/AsoBeast/asobeast/commit/628461189827914c23e65b5f9771124fa76db0ab))
* **scoring:** add the apple ads popularity client ([7ca5e7f](https://github.com/AsoBeast/asobeast/commit/7ca5e7fae0894eee607f99882fb59acffc043d2b))
* **scoring:** adjust default relevance with ranking evidence ([262fa90](https://github.com/AsoBeast/asobeast/commit/262fa9057b646952f1b02627fd3d9b5ce5cb7747))
* **scoring:** estimate app store popularity from the search results ([01e6002](https://github.com/AsoBeast/asobeast/commit/01e60022732384ad358117d30015390ab213ee69))
* **scoring:** estimate traffic from suggest reach and real demand ([52ad418](https://github.com/AsoBeast/asobeast/commit/52ad418c4bedb25ee80e513cea7bead5076e1794))
* **scoring:** flag brand, weak leader and small result pages ([b4c86bd](https://github.com/AsoBeast/asobeast/commit/b4c86bd92037e9f25524aa977cafe739290d85f9))
* **scoring:** make opportunity multiplicative with a difficulty gate ([53e6cf6](https://github.com/AsoBeast/asobeast/commit/53e6cf69d0a27e5bcf23912ab7561b5cae428e9d))
* **scoring:** measure serp relevance, padding and medians ([99e5482](https://github.com/AsoBeast/asobeast/commit/99e5482904da92c6d18a9be2932e49b660727602))
* **scoring:** prefer official apple popularity and cap absent terms ([2d07211](https://github.com/AsoBeast/asobeast/commit/2d07211d4488e2d71c0d0a8bbfe2925875bedae5))
* **scoring:** probe suggest reach on both stores ([8a6b70b](https://github.com/AsoBeast/asobeast/commit/8a6b70b17f8fc203ac5ab07027ad9bfa249b4b38))
* **scoring:** rate difficulty on medians, dominance and serp flags ([3d9a655](https://github.com/AsoBeast/asobeast/commit/3d9a65572fb9632a13b3c78914672eb7e04f95cf))
* **scoring:** rebuild keyword scores on suggest reach and honest difficulty ([193f45c](https://github.com/AsoBeast/asobeast/commit/193f45c525a5b89a845fbe6cbb689458a279e5c3))
* **scoring:** report estimator agreement with apple popularity ([23294f0](https://github.com/AsoBeast/asobeast/commit/23294f0cadb75e68deb2c4465d14c82ba7df0d9d))
* **scoring:** score suggest reach by prefix length and position ([378ac6e](https://github.com/AsoBeast/asobeast/commit/378ac6eb89fbbaf4c87e53515add7aec6d11f98b))
* **scoring:** stamp v2 provenance and honest confidence ([b3d0851](https://github.com/AsoBeast/asobeast/commit/b3d0851be068340e21b1220191e9a6913b8ea525))
* **shared:** add a diacritic free search key ([9fd9706](https://github.com/AsoBeast/asobeast/commit/9fd97069b14f14d4185e3489ded52c6d64df2fc4))
* **shared:** add score signals and the outdated flag to the contract ([cdb9816](https://github.com/AsoBeast/asobeast/commit/cdb9816d95a3bb513fd7ce5f4a540e7d0b969fbf))
* **web:** call the traffic score popularity ([adb44d4](https://github.com/AsoBeast/asobeast/commit/adb44d4740bb6c579b4aeb62e9caab0b60acddf8))
* **web:** explain score signals in the score details ([1f8afd4](https://github.com/AsoBeast/asobeast/commit/1f8afd4b4941656dba450a03d03b07543e09f1fe))
* **web:** flag scores from an outdated formula ([ae6ccb7](https://github.com/AsoBeast/asobeast/commit/ae6ccb79cf648cf1b1c689a6df347cb3987b47e2))


### Bug Fixes

* **jobs:** retry an app store review feed that comes back empty ([3e4c4a0](https://github.com/AsoBeast/asobeast/commit/3e4c4a02f3f864170b415b2a89642832384b8a7d))
* **jobs:** retry an app store review feed that comes back empty ([497e25d](https://github.com/AsoBeast/asobeast/commit/497e25de76e1d6cc9ddeaa719248a187d40bc9a7))
* **keywords:** keep scores from an older formula out of buckets and actions ([15be537](https://github.com/AsoBeast/asobeast/commit/15be5370bcdec985cd19669cea1a0f537b545f03))
* **keywords:** keep the bucket of a score from an older formula ([56f12a9](https://github.com/AsoBeast/asobeast/commit/56f12a9895bdb7ea49ec39ec4288c7a3c96520e3))
* **keywords:** refuse a keyword field over 100 bytes ([edc57f6](https://github.com/AsoBeast/asobeast/commit/edc57f677e183f9e290d3d4d40b970508ee73d30))
* **keywords:** refuse a keyword field over 100 bytes ([b0dac6f](https://github.com/AsoBeast/asobeast/commit/b0dac6f796710b5e124f80d11cd27963d363f62b))
* **keywords:** weigh an app's chance only within its home market ([2c6dae9](https://github.com/AsoBeast/asobeast/commit/2c6dae94535fdbe67e9348cccde86c36ef75db57))
* **metadata:** compose keyword field draft phrases before packing ([5aab774](https://github.com/AsoBeast/asobeast/commit/5aab774129ea29a8c71a5b06cbf1a428c1f8fcf4))
* **metadata:** count the keyword field in bytes in audits and drafts ([e8a7248](https://github.com/AsoBeast/asobeast/commit/e8a72481d2b55b3e3c0908dc0e35fcd0e9203d46))
* **providers:** accept only a rating of 1 to 5 written as a string ([6ae208c](https://github.com/AsoBeast/asobeast/commit/6ae208caad6a00b53cb39776d9c8985fcfb658c5))
* **providers:** blame no proxy endpoint for an empty app store review feed ([d66e449](https://github.com/AsoBeast/asobeast/commit/d66e449a836f5753671648f1b24e4863f11325d8))
* **providers:** read app store reviews from the origin past the edge cache ([3a13012](https://github.com/AsoBeast/asobeast/commit/3a130126685dc1e41e465ac28f458cbca21545a5))
* **scoring:** accept the full developer name as the brand ([5807824](https://github.com/AsoBeast/asobeast/commit/58078242f8b37b607d8f909c93cb64476f7b2570))
* **scoring:** bound the apple popularity cap and ignore stale weeks ([0a7e55c](https://github.com/AsoBeast/asobeast/commit/0a7e55cb8d1a00beb0397b9f494fd14e1b6a32b8))
* **scoring:** fail an apple popularity week past the page limit ([4021995](https://github.com/AsoBeast/asobeast/commit/4021995b9256c12c3cb92313c60d366aa43eb64d))
* **scoring:** ignore a position below one as ranking evidence ([41a559c](https://github.com/AsoBeast/asobeast/commit/41a559c175e077566cc129419cd8b0e1ace160f3))
* **scoring:** keep a failed play detail lookup in its place ([fdaf52a](https://github.com/AsoBeast/asobeast/commit/fdaf52a0e0bfbc410343cbda1da16e5cb34bbe64))
* **scoring:** match google play completions on word boundaries ([8b6c399](https://github.com/AsoBeast/asobeast/commit/8b6c39934dc78eb6fcbdfb50ea56d1bfceb6d420))
* **scoring:** match google play suggestions by prefix ([c581c6c](https://github.com/AsoBeast/asobeast/commit/c581c6cba478fa5853a1580e789f0dcba7ea8f11))
* **scoring:** match plurals that double a z or turn y into ies ([2057b92](https://github.com/AsoBeast/asobeast/commit/2057b923280852d45e440629875ebf800120226d))
* **scoring:** match serp titles on whole words ([4af1fd4](https://github.com/AsoBeast/asobeast/commit/4af1fd434c3db8c72fa82dce52cee95c53686740))
* **scoring:** measure a brand leader against rivals that target the phrase ([e8c5fbd](https://github.com/AsoBeast/asobeast/commit/e8c5fbd1ac50462457ed24dc57befd1cd40688aa))
* **scoring:** score a phrase offered only when fully typed as listed ([502c7e0](https://github.com/AsoBeast/asobeast/commit/502c7e0b4b2fabe5716dca650c5505ce8e1eff5e))
* **scoring:** store the requested popularity week and name failures ([663f5f5](https://github.com/AsoBeast/asobeast/commit/663f5f535020bceb83103c0797c9ce7f681b9065))
* **shared:** count the keyword field in utf-8 bytes ([4240b5a](https://github.com/AsoBeast/asobeast/commit/4240b5ae1a0584626d631f37e9a61a96ffed9bb3))
* **shared:** fold diacritics only on latin and greek letters ([be73557](https://github.com/AsoBeast/asobeast/commit/be73557153a48c08c646d45fe658b677e2bb0041))
* **shared:** normalize keywords to nfc before tokenizing ([e98f947](https://github.com/AsoBeast/asobeast/commit/e98f947ec019ba8e22ce3c99fcd2d6ae48cec33b))
* **web:** count the keyword field in bytes ([2dd5e97](https://github.com/AsoBeast/asobeast/commit/2dd5e974e8cee970ff4ced7d5f52fae9c6589a91))
* **web:** describe a suggest hit without inventing its position ([35694a1](https://github.com/AsoBeast/asobeast/commit/35694a11ec889bc310c13058ccf7c274f80a2a9b))
* **web:** drop the cap wording when the apple popularity is shown ([7355bd7](https://github.com/AsoBeast/asobeast/commit/7355bd7ff7d3054ca33227acb27b6d4ac37c9f32))
* **web:** keep header actions clear of the breadcrumb on phones ([d3b86ce](https://github.com/AsoBeast/asobeast/commit/d3b86ceacd6701532c02a8ddf7fddfe03d1c61f2))
* **web:** keep header actions clear of the breadcrumb on phones ([856a3a2](https://github.com/AsoBeast/asobeast/commit/856a3a24626ca631c63274333fbb07ce2bf8b31b))


### Continuous Integration

* **repo:** squash merge pull requests and lint their titles ([#123](https://github.com/AsoBeast/asobeast/issues/123)) ([3cd1e27](https://github.com/AsoBeast/asobeast/commit/3cd1e27628583554687a33e89c87506806c3f6e1))

## [1.4.0](https://github.com/AsoBeast/asobeast/compare/v1.3.0...v1.4.0) (2026-09-18)


### Features

* **actions:** carry failing audit checks into fix factor evidence ([cb1b644](https://github.com/AsoBeast/asobeast/commit/cb1b644a04c1f807476a243f7f070671c7810f47))
* **api:** classify openai failures and control image detail ([a4ec900](https://github.com/AsoBeast/asobeast/commit/a4ec9007c24cdf250174e7ea7d5b66e60002bfc9))
* **api:** classify openai failures and control image detail ([1a6a462](https://github.com/AsoBeast/asobeast/commit/1a6a46268898135f1660771f42a33a62a8a594f9))
* **api:** default the ai model to gpt-5.6-luna ([88b4a41](https://github.com/AsoBeast/asobeast/commit/88b4a410e564dedb3dc1d90a03c44e8833bf8b67))
* **api:** store developer replies on google play reviews ([0db796f](https://github.com/AsoBeast/asobeast/commit/0db796fcfb5ed789c31a076e0a080d7e59fbacce))
* **api:** store developer replies on google play reviews ([0bef860](https://github.com/AsoBeast/asobeast/commit/0bef860c7958b8d02983df988c13b375e60087dd))
* **audit:** analyze creative with ai observations on a queue ([c863d96](https://github.com/AsoBeast/asobeast/commit/c863d968c0cba48911e5eab6e188cd57580a2666))
* **audit:** benchmark rating volume and recent reviews ([1eb2ec4](https://github.com/AsoBeast/asobeast/commit/1eb2ec43d11dccf3bef2b1b71794f65e3c8f5eae))
* **audit:** compare the listing with competitor benchmarks ([7cd3c62](https://github.com/AsoBeast/asobeast/commit/7cd3c62d1b2c7788f3ca6f4a755b365590333c30))
* **audit:** expose creative analysis runs over http ([06cbaa9](https://github.com/AsoBeast/asobeast/commit/06cbaa98a92a6e80a30e01afbe5567021ef168e7))
* **audit:** expose creative analysis runs over http ([0def8e3](https://github.com/AsoBeast/asobeast/commit/0def8e3e390a85a98b0f0e0fa83ee8e52638a56f))
* **audit:** name the keywords behind title, subtitle and field checks ([520f7be](https://github.com/AsoBeast/asobeast/commit/520f7bea1645a63725cc8c93222b95529ebfa7ec))
* **audit:** observe icon and screenshots instead of asking for scores ([289c883](https://github.com/AsoBeast/asobeast/commit/289c883221e15361d8b7ba520d6990e35f70a7fe))
* **audit:** observe icon and screenshots instead of asking for scores ([263cefb](https://github.com/AsoBeast/asobeast/commit/263cefbbcb7ad6aa5698194597cf1f9fd03bf7c6))
* **audit:** rank recommendations by score lift and effort ([882f36f](https://github.com/AsoBeast/asobeast/commit/882f36fb43993fb3559f2ef34df380e02499f3bf))
* **audit:** run the creative analysis on a queue with persisted state ([74253a5](https://github.com/AsoBeast/asobeast/commit/74253a5e98ef6489f9c2cb4679d2b73055c2bea5))
* **audit:** run the creative analysis on a queue with persisted state ([6f43728](https://github.com/AsoBeast/asobeast/commit/6f43728da4abc2bd92c84a8280acb46bc4b95ad3))
* **audit:** score google play short description and visual assets ([e072130](https://github.com/AsoBeast/asobeast/commit/e072130b6fc6350d4583f76e80efa8189d21ede5))
* **audit:** score keyword placement in google play descriptions ([e26b67a](https://github.com/AsoBeast/asobeast/commit/e26b67aa7f1cb3ba76a2c427e57cd1898e19bc49))
* **audit:** score listings with a deterministic v2 rubric ([3ef6ae7](https://github.com/AsoBeast/asobeast/commit/3ef6ae7ddab2c66577f7b9d63f9ac2cfbae5acea))
* **audit:** score rankings from visibility and competitor gaps ([be7ef52](https://github.com/AsoBeast/asobeast/commit/be7ef524043a269f19be541ead911bd7845a9b16))
* **audit:** score the review response rate on google play ([988c959](https://github.com/AsoBeast/asobeast/commit/988c9599e51f08909f563ab6fb67dfc72cae3d0e))
* **audit:** score the review response rate on google play ([8b05c61](https://github.com/AsoBeast/asobeast/commit/8b05c61f09df532a231b5163185c5ccdfb3a612f))
* **audit:** score update freshness, release notes and localizations ([d8f8223](https://github.com/AsoBeast/asobeast/commit/d8f822385fafa48f8692183f9cd8431517145607))
* **audit:** separate unmeasurable checks from checks awaiting input ([4c201ec](https://github.com/AsoBeast/asobeast/commit/4c201ecf7cbbca0c2e36528f3fc42372d2b588fb))
* **audit:** weight checks and report confidence, grade and groups ([a311b59](https://github.com/AsoBeast/asobeast/commit/a311b5984dab53590e509a9870ecc30c50238352))
* **db:** store audit rubric version, confidence and ai run state ([39a4a07](https://github.com/AsoBeast/asobeast/commit/39a4a0774c8533da4193b78d280a21001e8ea4ac))
* **mcp:** describe grades and recommendations in the audit tool ([8414cef](https://github.com/AsoBeast/asobeast/commit/8414cefb96619d0a80d52bbeadb3e96435aa50f9))
* **shared:** add optional audit v2 fields to the audit contract ([4919feb](https://github.com/AsoBeast/asobeast/commit/4919feb9e3563877aef36999a9504a46d3949033))
* **shared:** flag store policy terms in titles and short descriptions ([98784c2](https://github.com/AsoBeast/asobeast/commit/98784c214811314ae348debf40550354c7e5cbbc))
* **web:** choose the agent the connect snippets are written for ([754856f](https://github.com/AsoBeast/asobeast/commit/754856f61379f4c8f0cbc1fec28b2dd925e53002))
* **web:** compare the listing with competitors on the audit page ([27cddd5](https://github.com/AsoBeast/asobeast/commit/27cddd538055e027b5f3bc82082f1eb27f48d222))
* **web:** copy the audit as a markdown report ([c7bf1e0](https://github.com/AsoBeast/asobeast/commit/c7bf1e09bd66b87993aab3ba31391e694f2cfe09))
* **web:** describe the endpoint for any other mcp client ([e7369c2](https://github.com/AsoBeast/asobeast/commit/e7369c22da7f0aea6170f9cbf332b0dffc7d90af))
* **web:** lead the audit page with score, grade and confidence ([345f918](https://github.com/AsoBeast/asobeast/commit/345f918d9233e9dd39313ff129b049fc40cac229))
* **web:** rebuild the audit page around score, confidence and plan ([098e077](https://github.com/AsoBeast/asobeast/commit/098e0774c03bf5bad0c84229556eb3f86b087adc))
* **web:** run the creative analysis with live progress ([d5adeb2](https://github.com/AsoBeast/asobeast/commit/d5adeb2d01a3e0e7111759ae99ef52d42c7fbbd6))
* **web:** show factor checks with evidence, sources and unlocks ([402da99](https://github.com/AsoBeast/asobeast/commit/402da990a478195c7e9216c92173a85925032b55))
* **web:** show icon and screenshot observations from the analysis ([67a966a](https://github.com/AsoBeast/asobeast/commit/67a966a7ef07b9345614d9406d7ca8ad8b05ae51))
* **web:** show the audit action plan with lift, effort and fix links ([19ac870](https://github.com/AsoBeast/asobeast/commit/19ac870ea9e1720d792d2f96ca6245c1e7983bac))
* **web:** write a cursor connect snippet ([646aa1a](https://github.com/AsoBeast/asobeast/commit/646aa1aca46c023755060ab5c5d510f30e5ca634))
* **web:** write a vs code connect snippet ([5293781](https://github.com/AsoBeast/asobeast/commit/5293781682ac47d33bf539df09f9a3e02510ace9))
* **web:** write a windsurf connect snippet ([00f25f2](https://github.com/AsoBeast/asobeast/commit/00f25f224e1267e34330799194ab5a856fa9d30e))
* **web:** write codex connect snippets ([4e8ea85](https://github.com/AsoBeast/asobeast/commit/4e8ea85f4d472f23211974c9b9ce3af0d711f7d2))
* **web:** write gemini cli connect snippets ([c297072](https://github.com/AsoBeast/asobeast/commit/c297072459b51cc1558afb3b8dd68114dc0f8af3))
* **web:** write working connect snippets for every common mcp client ([7995eea](https://github.com/AsoBeast/asobeast/commit/7995eeafd0eedcdc0598265bb699d03dc2338acb))


### Bug Fixes

* **actions:** coalesce generation requests only while a run is pending ([933131b](https://github.com/AsoBeast/asobeast/commit/933131b8906074611212c16c464cde8039f1b199))
* **actions:** let generation run again and wait for the first checks ([31eac08](https://github.com/AsoBeast/asobeast/commit/31eac0816b0737b81d66d756ed9759135adfcda7))
* **actions:** record a generation run that opens no action ([6d37441](https://github.com/AsoBeast/asobeast/commit/6d37441df100d6cb811203de74a208645c28e9d9))
* **actions:** refuse a snooze date that is not on the calendar ([ff4d5d2](https://github.com/AsoBeast/asobeast/commit/ff4d5d2699c687c475c467cc78edc01831397cc8))
* **analytics:** refuse an impossible or reversed visibility window ([c4853a4](https://github.com/AsoBeast/asobeast/commit/c4853a4a914ac08dda4e45b22d23962dfcc5dd3c))
* **api:** answer get, head and delete on the mcp endpoint with 405 ([01c1ca7](https://github.com/AsoBeast/asobeast/commit/01c1ca791f9e75bc9afaacf305993f5c029475a3))
* **api:** challenge every 401 with a bearer www-authenticate header ([3b793d2](https://github.com/AsoBeast/asobeast/commit/3b793d223568758ebe4d54579eed2e411376a455))
* **api:** refuse a market that is not a storefront of the app's store ([4b9ba1c](https://github.com/AsoBeast/asobeast/commit/4b9ba1c565f4797c79189bdea9622d1f75a4dd34))
* **api:** refuse an impossible or reversed category rank window ([02d9ff8](https://github.com/AsoBeast/asobeast/commit/02d9ff835d336b64fe6574c4189975207db1fa7a))
* **api:** retry openai failures only on transient statuses ([f7468f8](https://github.com/AsoBeast/asobeast/commit/f7468f85ca1d34d8e9641238119315e1984950a9))
* **api:** retry openai failures only on transient statuses ([bc9aff8](https://github.com/AsoBeast/asobeast/commit/bc9aff8599352bb2a5a63770e0d466a0ca2579ca))
* **apps:** backfill a subtitle the import could not read ([c6a5e7e](https://github.com/AsoBeast/asobeast/commit/c6a5e7e323c459dbcfb98957e58e1a762f0c5051))
* **apps:** backfill a subtitle the import could not read ([c2ff1b8](https://github.com/AsoBeast/asobeast/commit/c2ff1b856911b3e97d4eaa6716e1031698ee6569))
* **apps:** generate the first action run after the first rank checks ([f7c1a73](https://github.com/AsoBeast/asobeast/commit/f7c1a73bb547feed5fdf6ae72a3df608f519a824))
* **apps:** keep the history of an app that is already tracked ([7e33885](https://github.com/AsoBeast/asobeast/commit/7e338852afc20ce21ed68f9f0bed894b7e1510d9))
* **apps:** keep the last known subtitle when a refresh cannot read it ([848f110](https://github.com/AsoBeast/asobeast/commit/848f110eed7475786477727b55bd5f26f0d7a5ba))
* **apps:** rank the keywords a backfilled subtitle adds ([d664ba2](https://github.com/AsoBeast/asobeast/commit/d664ba25b5f588acb17e8d0ac238f37b90cb64a5))
* **apps:** refuse an app that cannot rank in app store search ([558bbca](https://github.com/AsoBeast/asobeast/commit/558bbca60f13d991b49a14d62d6067fbb3b8f475))
* **audit:** check app ownership before sharing a legacy analysis in flight ([7b00826](https://github.com/AsoBeast/asobeast/commit/7b00826a7192aac33815f0813ddfe7115a9803b4))
* **audit:** correct keyword matching, gap scope and rounding in checks ([2af4d08](https://github.com/AsoBeast/asobeast/commit/2af4d0887ade70299adc6b28cc58705220eae607))
* **audit:** count overlapping keyword repeats once per mention ([c9f5e75](https://github.com/AsoBeast/asobeast/commit/c9f5e7575a5cfe8e1190fa078b7e92edec87bde9))
* **audit:** fail a creative run that could not be queued ([a3b289f](https://github.com/AsoBeast/asobeast/commit/a3b289fe71e608fe6f126625339d5bbe8507dedc))
* **audit:** fail a creative run that could not be queued ([8b6d65e](https://github.com/AsoBeast/asobeast/commit/8b6d65e744b9f343d25582a84d148eb79d41fa94))
* **audit:** fingerprint competitor icons in the order they were sent ([ff70776](https://github.com/AsoBeast/asobeast/commit/ff7077602add959f7153a0173513e6f3bc38b7ba))
* **audit:** flag changed creative as stale without a configured model ([15db2e0](https://github.com/AsoBeast/asobeast/commit/15db2e08e30335874837d4cca94cb2b7081a8037))
* **audit:** flag changed creative as stale without a configured model ([33abb0f](https://github.com/AsoBeast/asobeast/commit/33abb0f213c62936227202ca9ed5d917c2076362))
* **audit:** keep a finished creative analysis when its score snapshot fails ([a8adf4b](https://github.com/AsoBeast/asobeast/commit/a8adf4b8f15a125d381c7e3d48da32ee84be1d85))
* **audit:** keep a finished creative analysis when its score snapshot fails ([9c5cb01](https://github.com/AsoBeast/asobeast/commit/9c5cb014a14bc257ac1c1313721a70b81bc6ebe8))
* **audit:** keep creative runs consistent across overlapping requests ([3e55532](https://github.com/AsoBeast/asobeast/commit/3e555328222b8762edab38c352e6bf505de19c4f))
* **audit:** let a creative job claim only the run it was queued for ([97be0e5](https://github.com/AsoBeast/asobeast/commit/97be0e56141b6711e05080e01508bc3801c25764))
* **audit:** refuse an impossible or reversed audit history window ([feaee88](https://github.com/AsoBeast/asobeast/commit/feaee883a22159d0c29b46af46f57db04304f5f1))
* **audit:** resolve creative observations against the images actually sent ([1490020](https://github.com/AsoBeast/asobeast/commit/149002098aff4d3a4370ae1a0c914e28f0764956))
* **audit:** sample captions from the first screenshot positions ([7fa288a](https://github.com/AsoBeast/asobeast/commit/7fa288a2331d93ab231e6668f91a101f88dfc11b))
* **audit:** sample captions from the first screenshot positions ([82edfa5](https://github.com/AsoBeast/asobeast/commit/82edfa5f1140ed50f56a77e9832c571eb3bd2597))
* **audit:** show a stale creative analysis with the media it analyzed ([ed66f34](https://github.com/AsoBeast/asobeast/commit/ed66f3497aa9f7b727f6ef92d02b8e495333e42f))
* **audit:** show the similar icon competitor from the analyzed list ([6d7418a](https://github.com/AsoBeast/asobeast/commit/6d7418ab619f114fa6007a067273a8f8de442868))
* **auth:** accept the bearer scheme in any letter case ([9ab3a3b](https://github.com/AsoBeast/asobeast/commit/9ab3a3bda3869f564dd96de9035a2fe6f466d211))
* **auth:** tell a throttled auth request how long to wait ([0ff9265](https://github.com/AsoBeast/asobeast/commit/0ff926505b25b6aaa297a5354df2e3ba666980c6))
* **auth:** tell a throttled request how long to wait ([4c521e9](https://github.com/AsoBeast/asobeast/commit/4c521e9e97f132624f132a57d11029f1c00385fb))
* **db:** canonicalize app store ids stored with leading zeros ([b7e4f82](https://github.com/AsoBeast/asobeast/commit/b7e4f826d73db29d076ebffa7effef5133e3bafa))
* **db:** canonicalize only one of the padded ids that share a listing ([ac45d94](https://github.com/AsoBeast/asobeast/commit/ac45d9430e0c212700d96b2048fd29ac6dd8c80a))
* **db:** deactivate keywords tracked outside a storefront ([a946b0a](https://github.com/AsoBeast/asobeast/commit/a946b0a8a14cd38d0cb49154d9a299ffe4e93596))
* **db:** decode the apostrophe escape in stored play short descriptions ([d24f38e](https://github.com/AsoBeast/asobeast/commit/d24f38ea75d11dab9549ec955fcf5cef50150199))
* **db:** decode the play short descriptions already stored ([a1b036b](https://github.com/AsoBeast/asobeast/commit/a1b036b4c4c6451643d4fd67a27fa49e52539c28))
* **db:** untrack escape keywords from every stored play summary ([dabc012](https://github.com/AsoBeast/asobeast/commit/dabc0120a11a3c5c442ccb0ce093d41e02790146))
* **db:** untrack the keywords a play short description escape produced ([7a06702](https://github.com/AsoBeast/asobeast/commit/7a06702910e8c9eaed34435a5f28e9d4d4ca016f))
* explain stdio misconfiguration and refuse impossible dates ([f18d10c](https://github.com/AsoBeast/asobeast/commit/f18d10cbbc2d5878660c712d617dac3d9f783461))
* **jobs:** keep the listing stage waiting while its subtitle backfills ([c5283b0](https://github.com/AsoBeast/asobeast/commit/c5283b04f1523c5779a3bc9d0b43c86bfccacc72))
* **jobs:** refuse a subtitle backfill without an app or snapshot id ([87a4f2e](https://github.com/AsoBeast/asobeast/commit/87a4f2e7a52f2e7beeb8d3d3914e62c93ef7ab44))
* keep mcp answers intact and conformant through the web proxy ([e2d5579](https://github.com/AsoBeast/asobeast/commit/e2d557950bdd6c6d9fb69267d00347fd3f649048))
* **keywords:** discard a queued probe for a market outside the storefront ([cc830c4](https://github.com/AsoBeast/asobeast/commit/cc830c4149cab0b2ade2a13761f677d10ddd8748))
* mark auth form fields, count the keyword field and refuse mac only apps ([f608d9d](https://github.com/AsoBeast/asobeast/commit/f608d9d4fc149c9c9cc1eb7a04d04c73e037f901))
* **mcp:** accept a json content type in any letter case ([6215613](https://github.com/AsoBeast/asobeast/commit/6215613cc09f826b98d8ee88c71fbbc81a435b43))
* **mcp:** accept a token pasted with quotes or a bearer prefix ([a73b6a3](https://github.com/AsoBeast/asobeast/commit/a73b6a3a4aec86bf256341c4572406ff0752c29d))
* **mcp:** explain an api url that answers with something other than json ([22cc543](https://github.com/AsoBeast/asobeast/commit/22cc5435a8eca83844f8d931ccafa73239b595d0))
* **mcp:** name the api url variable and the form it needs when invalid ([81dcbdb](https://github.com/AsoBeast/asobeast/commit/81dcbdbf183659a0942bbada022beecb5b4c547a))
* **mcp:** name the rest api url when given the mcp endpoint instead ([760c669](https://github.com/AsoBeast/asobeast/commit/760c669c01b1a4fdbd5834585b8b90ba3d52affb))
* **mcp:** never carry the api token across a redirect ([d406486](https://github.com/AsoBeast/asobeast/commit/d406486f6204ab61e666c229ac8feb00144f0f52))
* **mcp:** refuse a tool date that is not on the calendar ([b8d22b3](https://github.com/AsoBeast/asobeast/commit/b8d22b39daa3bcec35cb78f7372b6de94c1fc7fa))
* **mcp:** refuse an api url with a query, fragment or credentials ([087deda](https://github.com/AsoBeast/asobeast/commit/087dedad5d5250f3e75c4e77e36b612628a0ba7c))
* **mcp:** warn when the api token would travel over plain http ([443bef6](https://github.com/AsoBeast/asobeast/commit/443bef63a3eb042861af8829d6c4f9489fb4f7ce))
* **providers:** decode html entities in the play short description ([e66a782](https://github.com/AsoBeast/asobeast/commit/e66a7829def304a87ce285968c9abf90f4ac6635))
* **providers:** decode html entities in the play short description ([e7b41fd](https://github.com/AsoBeast/asobeast/commit/e7b41fd9875d2db334071d59f31afb0b4d52a923))
* **providers:** decode only the escapes the play store page emits ([1028407](https://github.com/AsoBeast/asobeast/commit/1028407dcbc621edde46e6eac83fdb373aa0f357))
* **providers:** ignore an unreadable google play reply date ([0bef94b](https://github.com/AsoBeast/asobeast/commit/0bef94bf45de1a98c128d5994fdffd439ceb7a32))
* **providers:** tell an unreadable product page from a missing subtitle ([13a8735](https://github.com/AsoBeast/asobeast/commit/13a8735dfb247183def0b9f6f2d22b924768ad35))
* **rankings:** refuse a serp snapshot date that is not on the calendar ([ca8fa1e](https://github.com/AsoBeast/asobeast/commit/ca8fa1e6fdecc8760f391fa3986843dec5581f9f))
* **rankings:** refuse an impossible or reversed ranking history window ([274c5a6](https://github.com/AsoBeast/asobeast/commit/274c5a6c2a0a08e74976ed539c27c70ebadec458))
* send costly submissions once and keep tracked app history ([88e1cc1](https://github.com/AsoBeast/asobeast/commit/88e1cc1d973605f357450cc71611b91ca1892c3b))
* **shared:** accept a store url without a scheme and refuse non listing pages ([032fee7](https://github.com/AsoBeast/asobeast/commit/032fee77920705e51217a355f747d01f47d34b73))
* **shared:** count the keyword field limit in bytes like apple does ([6df2328](https://github.com/AsoBeast/asobeast/commit/6df2328206e01e725f7d8c0c377eed3f969c7c91))
* **shared:** ignore inherited keys in the storefront language table ([bb33dbd](https://github.com/AsoBeast/asobeast/commit/bb33dbda27da68f1e70b68e10c5188d1df43065a))
* **shared:** know where each store operates ([94f7515](https://github.com/AsoBeast/asobeast/commit/94f7515a5d156485acb67820ca76144a1d79f8c6))
* **shared:** refuse a store url whose storefront does not exist ([38b0b8a](https://github.com/AsoBeast/asobeast/commit/38b0b8a515911c98c575ffb5e1af5efd72c01c37))
* **shared:** resolve an app store id with leading zeros to its listing ([d060b2b](https://github.com/AsoBeast/asobeast/commit/d060b2bde93c8311db78034b7e6f4efb8684e3ca))
* **shared:** stop reporting trademark symbols as emoji in play titles ([60fb758](https://github.com/AsoBeast/asobeast/commit/60fb75859215db4261aaa14d5ac5d0ebe07908cf))
* validate store ids, urls and storefronts before reaching a store ([da8ee8f](https://github.com/AsoBeast/asobeast/commit/da8ee8fa631b205eb12e4ecc6240b7d827b520ad))
* **web:** announce a scheduled workspace deletion on every app page ([6a2b051](https://github.com/AsoBeast/asobeast/commit/6a2b0511f6abecbccec7f11752a0c2147d46ccde))
* **web:** announce analysis progress once and keep focus on page load ([bfe363f](https://github.com/AsoBeast/asobeast/commit/bfe363f7bddf3ea00d1c25e59c6d2d11780d5b6c))
* **web:** answer oauth discovery probes with a json 404 ([b2e48a6](https://github.com/AsoBeast/asobeast/commit/b2e48a6a836cebe9efd62e8bbaea69589299cf17))
* **web:** cancel the upstream request when the client disconnects ([eb3de5d](https://github.com/AsoBeast/asobeast/commit/eb3de5da01e87f69ad6b2205a335d40a7cba066b))
* **web:** connect claude desktop through mcp-remote ([d1a426a](https://github.com/AsoBeast/asobeast/commit/d1a426ae3efce5873be520e8a104f8b39b12dcf1))
* **web:** count the keyword field the way it is stored ([2a92401](https://github.com/AsoBeast/asobeast/commit/2a924017f60e71822d30343549647af632cad81e))
* **web:** end the proxy deadline when the api starts answering ([a6b3c3f](https://github.com/AsoBeast/asobeast/commit/a6b3c3fb326cda29719ef49606f923186f43f2df))
* **web:** give claude code a json snippet add-json accepts ([73270e9](https://github.com/AsoBeast/asobeast/commit/73270e96ddf5259de523b2150f5ebb4f88cfe513))
* **web:** let a failed audit load reach the error boundary ([3d64893](https://github.com/AsoBeast/asobeast/commit/3d6489361036738aca48fc968b6f89c7da78865c))
* **web:** let the action center generate again and follow the run ([e7948ee](https://github.com/AsoBeast/asobeast/commit/e7948ee586bf849091b83e0213e5d610f4a456a3))
* **web:** let the import dialog accept every form the parser accepts ([49ec4fd](https://github.com/AsoBeast/asobeast/commit/49ec4fd4560aed63a6725e8c56c073eec9b9de79))
* **web:** mark only the field an auth form error is about ([f3a0b10](https://github.com/AsoBeast/asobeast/commit/f3a0b1016826202818d9b6951580098c0bec64db))
* **web:** name an unavailable screenshot for assistive technology ([0985407](https://github.com/AsoBeast/asobeast/commit/09854071d88bf1b7eb9f54044e0a473f4f42018b))
* **web:** name the comparison column of the markdown report ([f408279](https://github.com/AsoBeast/asobeast/commit/f40827951ebc51d488e172852ad28989641b46b6))
* **web:** never show a missing recommendation lift as zero points ([1cff6aa](https://github.com/AsoBeast/asobeast/commit/1cff6aac9e8b0868d9d57fbbcfe71a644a4bd68d))
* **web:** offer no action on an analysis that is already current ([83d1d40](https://github.com/AsoBeast/asobeast/commit/83d1d40cb5c3aacc12095c5738c37db2c74c3abd))
* **web:** quote the stdio entrypoint so a path with spaces still starts ([1aec273](https://github.com/AsoBeast/asobeast/commit/1aec273b7d5384b366b0a6ac01a73f93a0d813a7))
* **web:** read older audits and keep the markdown report well formed ([87aaa0f](https://github.com/AsoBeast/asobeast/commit/87aaa0f44bbfc339d0dbe1da986c91edb353a7e0))
* **web:** refetch the listing once its subtitle backfill lands ([eca93d2](https://github.com/AsoBeast/asobeast/commit/eca93d273bd86584f7135fdcb65dca10ee66b9a3))
* **web:** refuse a market that is not a storefront before sending it ([3b7d1a3](https://github.com/AsoBeast/asobeast/commit/3b7d1a39b0afe2fdac07bef0b78dd6db63b6b995))
* **web:** release the submission guard when its request settles ([3debe81](https://github.com/AsoBeast/asobeast/commit/3debe8131a7fec7e12020b6b6c80db99631d49a4))
* **web:** return the allow and www-authenticate headers from the api ([85bcc56](https://github.com/AsoBeast/asobeast/commit/85bcc56109ebd39f66b356555a0c8d657ff96366))
* **web:** return the wait and the rate limit window through the proxy ([026a817](https://github.com/AsoBeast/asobeast/commit/026a8173e63dfcaa61ab6d27beceb77d5eb7130d))
* **web:** say where each snippet goes and what it needs ([83ae0cf](https://github.com/AsoBeast/asobeast/commit/83ae0cf132812315b07003355d79e4af742c420e))
* **web:** schedule and cancel workspace deletion from settings ([ad12ce8](https://github.com/AsoBeast/asobeast/commit/ad12ce8894efe4b751a902dff052dc7ee7c2daf9))
* **web:** send an import or a delete once however fast it is clicked ([e2d4e83](https://github.com/AsoBeast/asobeast/commit/e2d4e83f68661d6ded2bfed2bb7146dec6602166))
* **web:** send every costly submission once however fast it is clicked ([580b57c](https://github.com/AsoBeast/asobeast/commit/580b57c49069c7de9aef9e0f47df9dc891bec150))
* **web:** show and control a scheduled workspace deletion ([49d9f2c](https://github.com/AsoBeast/asobeast/commit/49d9f2c4b1ff9e13f01761e950e55ad436d79204))
* **web:** show missing benchmark data and keep queued runs polling ([34cca8c](https://github.com/AsoBeast/asobeast/commit/34cca8c83649a7b13bf3cbff8e136b511d1d3615))
* **web:** wait for the account before showing deletion controls ([f5c3d0f](https://github.com/AsoBeast/asobeast/commit/f5c3d0fdc928df3568e908b708869c527c631cdf))
* **web:** write connect snippets before the browser origin is known ([db6ff79](https://github.com/AsoBeast/asobeast/commit/db6ff79840aa9186990addecd8f78bd5a09d8eed))


### Performance

* **api:** answer remote tool calls with the shared compact text ([20e1b2e](https://github.com/AsoBeast/asobeast/commit/20e1b2e302262dbad06a336ab32dacd6127166e2))
* **mcp:** serialise tool results once, without indentation ([cbed474](https://github.com/AsoBeast/asobeast/commit/cbed47482819a4a9adc2958eb54422d2949f9c3f))
* **mcp:** serialise tool results once, without indentation ([6906208](https://github.com/AsoBeast/asobeast/commit/6906208294461fa180198adb4dc0752e4b3d6d64))


### Refactoring

* **actions:** narrow audit snapshot rows with a record guard ([404f2ae](https://github.com/AsoBeast/asobeast/commit/404f2ae600acef911dc45578b476ec9021d0efaa))
* **api:** narrow the reply check date instead of asserting it ([2828453](https://github.com/AsoBeast/asobeast/commit/2828453d75dfc1075eaeff39e970bcdf7abd28b2))
* **api:** narrow the reply check date instead of asserting it ([541a4ae](https://github.com/AsoBeast/asobeast/commit/541a4aefbc4e5dc8e38454f9493eaea0c8c788e9))
* **api:** read the earlier window bound without a type assertion ([ff6cb03](https://github.com/AsoBeast/asobeast/commit/ff6cb035971c4e99a7fd3536f79df11464b7a9b3))
* **audit:** count visible screenshots without a type assertion ([c5acbc5](https://github.com/AsoBeast/asobeast/commit/c5acbc50394118973b6782a74f0b82318c52b23e))
* **audit:** drop an unused history unlock ([0f766b2](https://github.com/AsoBeast/asobeast/commit/0f766b27eb65df7261484dd0d7d3342ff6945352))
* **audit:** narrow creative runs and captions instead of asserting ([f16fcdc](https://github.com/AsoBeast/asobeast/commit/f16fcdc0fad7368f2d6b369aa5aa104bee177ff3))
* **audit:** narrow creative runs and captions instead of asserting ([209ec68](https://github.com/AsoBeast/asobeast/commit/209ec68ae0bab39e57d245f7fb02c4dfef0a5ee6))
* **audit:** split audit checks and context loading into modules ([7077cae](https://github.com/AsoBeast/asobeast/commit/7077caef69febd66e3665c7bb6ef858f41efadee))
* **auth:** move bearer credential parsing into its own module ([0cd397d](https://github.com/AsoBeast/asobeast/commit/0cd397d6512e6b7bcf4e9c425bd9ac5207cdcf35))
* **providers:** lift the storefront language map into shared ([829c3f7](https://github.com/AsoBeast/asobeast/commit/829c3f78e6ca733ae7fe1dfc8fc504d1ea3db6ad))
* **shared:** share the keyword field parse and count with the web app ([2854469](https://github.com/AsoBeast/asobeast/commit/28544696f5dfdc3db99da973617d16b344292377))
* **web:** describe connect snippets as one typed list ([03fb8e0](https://github.com/AsoBeast/asobeast/commit/03fb8e02ee9e73b947bbad4b949a525c4ec67184))
* **web:** keep the chosen mcp agent in the url without a type assertion ([b6b576b](https://github.com/AsoBeast/asobeast/commit/b6b576bbbeda78dca5754b06ba5702ff48904197))
* **web:** name the listing invalidation set in the query layer ([2b29d57](https://github.com/AsoBeast/asobeast/commit/2b29d57d99aaf65c0730729cc8e497b7e150c697))
* **web:** narrow the audit creative instead of asserting it ([9a0b79f](https://github.com/AsoBeast/asobeast/commit/9a0b79f551c0e75330e21c623868d18edc92c5f7))
* **web:** read the audit through the query cache ([3acd7ea](https://github.com/AsoBeast/asobeast/commit/3acd7ea4f43714b9ace603db63dfdf4995771891))
* **web:** share audit status bands, bucket order and report sections ([7f4c8cf](https://github.com/AsoBeast/asobeast/commit/7f4c8cff804931ab55486d56534f97f4c51128b9))


### Documentation

* **docker:** stop suggesting an insecure cookie for plain http hosts ([a93151a](https://github.com/AsoBeast/asobeast/commit/a93151adc31d0330224826450ea131a676525c9d))
* **docs:** connect codex, cursor, vs code, gemini cli and windsurf ([9ff6154](https://github.com/AsoBeast/asobeast/commit/9ff61546594ffca7f9f3e16a3eb2d4ed510ecea6))
* **docs:** describe deleting a workspace from settings ([ade9e50](https://github.com/AsoBeast/asobeast/commit/ade9e50b0c64999633d22d5394f9e076b0038167))
* **docs:** describe how sign in throttling answers ([8282c70](https://github.com/AsoBeast/asobeast/commit/8282c7052ad2e85270f6f9250d210e0995f62af2))
* **docs:** describe the proxy timeout as a deadline for the first byte ([84d0093](https://github.com/AsoBeast/asobeast/commit/84d0093f1ccfdc1dc75c0502f27929b83d3ad0b6))
* **docs:** document audit v2 scoring and the creative analysis ([608b989](https://github.com/AsoBeast/asobeast/commit/608b98969ca653e2bc52529a10d33c0db24d9bb5))
* **docs:** explain a subtitle that fills in shortly after import ([fa710b1](https://github.com/AsoBeast/asobeast/commit/fa710b16e96f8622978626610c0ea3a0d9c063c3))
* **docs:** explain the 401 challenge, 405 and discovery answers ([dde7167](https://github.com/AsoBeast/asobeast/commit/dde7167e8d5658b18550c4db11a36cc11b8137a6))
* **docs:** give plain http operators options that boot ([2ee1985](https://github.com/AsoBeast/asobeast/commit/2ee198533ff7cf8359f76303e645c91980bc8d92))
* **docs:** list each stdio configuration message and its fix ([d24a314](https://github.com/AsoBeast/asobeast/commit/d24a3145ce5e7cbf5ba0b6f7f73db998ba2d3060))
* **docs:** list every input the import dialog accepts ([876608f](https://github.com/AsoBeast/asobeast/commit/876608f91d3e74cb929e4e9c4963292248a360e6))
* **docs:** list the queue and generic openai failure messages ([5d4230f](https://github.com/AsoBeast/asobeast/commit/5d4230f462316d17e39db92401e045b75050230d))
* **docs:** say that adding a tracked competitor again is free ([91a8857](https://github.com/AsoBeast/asobeast/commit/91a8857be1235895335e029ec2658dfa6627dd96))
* **docs:** say when the action queue is generated and regenerated ([8886ed8](https://github.com/AsoBeast/asobeast/commit/8886ed8f80ee347e5bb9106b3f0b449c5e5576c2))
* **docs:** show claude desktop and claude code snippets that connect ([9f1cabf](https://github.com/AsoBeast/asobeast/commit/9f1cabf943b55cdf947a80ce38a02a414fed6e88))
* **docs:** state that dates must exist and windows must run forwards ([d51f446](https://github.com/AsoBeast/asobeast/commit/d51f446ae973fdacfe344cc664f1d0d0d101a24d))
* **docs:** state that the play short description is stored as plain text ([d7e270c](https://github.com/AsoBeast/asobeast/commit/d7e270c05ead1beb731cfcd0100b316a1f1160c7))
* **docs:** state the compose cookie default where pages assume it is off ([26c7953](https://github.com/AsoBeast/asobeast/commit/26c7953a225151fa155fc44e38a74aef2e5a76a4))
* **docs:** state where each store operates and how to clear old failures ([af28f6b](https://github.com/AsoBeast/asobeast/commit/af28f6bfdbbf1c30d613fb5eddc4d86c2adbe3c6))
* **docs:** state which app store listings asobeast can track ([b906ce2](https://github.com/AsoBeast/asobeast/commit/b906ce2f42e9c07d59aa198f223f4761dea59217))
* give plain http operators cookie guidance that boots ([f30554a](https://github.com/AsoBeast/asobeast/commit/f30554acfe59bc7cc6a8b351f8e2a713e299b2f7))
* **repo:** describe the mcp wire check for release qa ([c417f8f](https://github.com/AsoBeast/asobeast/commit/c417f8f3dbd9047bc6a684986fd3c453862c6399))

## [1.3.0](https://github.com/AsoBeast/asobeast/compare/v1.2.0...v1.3.0) (2026-09-13)


### Features

* **api:** reconcile a workspace before refusing its checkout ([0a39ee3](https://github.com/AsoBeast/asobeast/commit/0a39ee304e1cfc160adc13b5c6f66ba604c4a70f))
* **shared:** carry the recovery a billing conflict needs ([8c3a7a5](https://github.com/AsoBeast/asobeast/commit/8c3a7a548852b7cc6446bedcc68026b278ba3ab8))
* **web:** reconcile the workspace when a checkout returns ([9118c2e](https://github.com/AsoBeast/asobeast/commit/9118c2e196809418052140eb320794510ac5831f))
* **web:** show the release version in the sidebar footer ([972fb3f](https://github.com/AsoBeast/asobeast/commit/972fb3f4fd459953d4e7c76196d0bba541c61258))
* **web:** show the release version in the sidebar footer ([f4e25f4](https://github.com/AsoBeast/asobeast/commit/f4e25f40dd30fb28610fb1ccefc09263d207d821))


### Bug Fixes

* **actions:** answer 404 for an unknown app in the action route ([6bfc29c](https://github.com/AsoBeast/asobeast/commit/6bfc29cd9526a458a15eb3db1e7c531d8fc802d7))
* **actions:** answer 404 for an unknown app in the action route ([3359ec8](https://github.com/AsoBeast/asobeast/commit/3359ec891865108f15cc8ce8f764d712b3cfc9c8))
* **api:** adopt the subscription stripe already links to the workspace ([17e45e3](https://github.com/AsoBeast/asobeast/commit/17e45e31a086dd872123c2e241ffc581a12fc06e))
* **api:** close the gaps a review found in the recovery path ([75f2529](https://github.com/AsoBeast/asobeast/commit/75f25294b3637a2454a0b352c6a0acb22e7900c8))
* **api:** recover a workspace whose subscription no webhook recorded ([08225c3](https://github.com/AsoBeast/asobeast/commit/08225c3c60912d52521d849d2e01855e62e4da1a))
* **api:** revoke only a workspace that claims a subscription ([b45f542](https://github.com/AsoBeast/asobeast/commit/b45f5424e724b993dec8d5660b6ccba846a5cd81))
* **api:** stop a dead subscription shadowing the recovery ([470668d](https://github.com/AsoBeast/asobeast/commit/470668d833bffba3fea8b81935326ad2d5528b5e))
* **api:** tell a stalled subscription what it is missing ([e47677e](https://github.com/AsoBeast/asobeast/commit/e47677e6ef7797697cb067d68711c8419509988d))
* **auth:** count password characters by code point ([6b5c585](https://github.com/AsoBeast/asobeast/commit/6b5c5852718bf95ab125306b032297c2f7bd4df1))
* **auth:** refuse a password that is only whitespace ([145c469](https://github.com/AsoBeast/asobeast/commit/145c469b8416bf5a5a96e1c09ba02debdccfdb3a))
* **auth:** refuse a password that is only whitespace ([b5e468f](https://github.com/AsoBeast/asobeast/commit/b5e468fd5a1cb668c1c5fb2b7facd259762a057f))
* **ci:** build workspace packages before linting ([996c368](https://github.com/AsoBeast/asobeast/commit/996c368dd275acd698c4c7d87604935678bb1d6d))
* **keywords:** insert new keyword rows in one order so saves cannot deadlock ([ba38a0e](https://github.com/AsoBeast/asobeast/commit/ba38a0efac9340faa825c06d97037a66f064a3f2))
* **keywords:** insert new keyword rows in text order so writes cannot deadlock ([ab3ab7b](https://github.com/AsoBeast/asobeast/commit/ab3ab7b3cc74b061856f027947fb03a453604907))
* **keywords:** make keyword inserts deadlock free and keep the field in saved order ([0b70e22](https://github.com/AsoBeast/asobeast/commit/0b70e22dc2960d1a9d8c279458cd4b583c3fabdf))
* **keywords:** read the keyword field in the order it was saved ([bcd801f](https://github.com/AsoBeast/asobeast/commit/bcd801fc34398063b70387b29ea8ee62fca53966))
* **keywords:** record keyword field membership apart from the keyword source ([d4f5cf4](https://github.com/AsoBeast/asobeast/commit/d4f5cf47a05143f349b54e049f795c359021ff11))
* **keywords:** record keyword field membership apart from the keyword source ([b4392c6](https://github.com/AsoBeast/asobeast/commit/b4392c6f9ad0099a19dac0daa8a934fb80415b31))
* **keywords:** refuse a keyword field over the 100 character limit ([09ab7b9](https://github.com/AsoBeast/asobeast/commit/09ab7b97d28b04ff451d710c4132dc008de11d21))
* **keywords:** serialize concurrent keyword field saves per app ([c47a0b9](https://github.com/AsoBeast/asobeast/commit/c47a0b9a1355c54b877b0fc6531fe4f589d13ef7))
* **keywords:** serialize the keyword field write per app ([13fd4e3](https://github.com/AsoBeast/asobeast/commit/13fd4e3a9e687fb44de102c58a00128e625a55f1))
* **repo:** close the advisories the dependency tree carries ([f842557](https://github.com/AsoBeast/asobeast/commit/f842557dcaeea387f8f446064d7237d7f892386b))
* **repo:** keep generated env files private and node recoverable ([5d42222](https://github.com/AsoBeast/asobeast/commit/5d42222db01d432e1de3454969b6fb82c63eae9e))
* **repo:** let prisma fetch the schema engine at install ([9263f52](https://github.com/AsoBeast/asobeast/commit/9263f524da497326382c9a9ebdc126e7120ec59d))
* **shared:** lowercase a capital dotted I without splitting the word ([367125a](https://github.com/AsoBeast/asobeast/commit/367125adca67190a084f310df5676cd8229255fe))
* **shared:** lowercase a capital dotted I without splitting the word ([e2faffa](https://github.com/AsoBeast/asobeast/commit/e2faffa42fcf7266565ca96a08bdea3a17f19d40))
* **shared:** lowercase a dotted I written with a combining dot as one letter ([3da7b9c](https://github.com/AsoBeast/asobeast/commit/3da7b9c276e8bc879bd57b934dbd1a34620b1c9a))
* **web:** check the whole password rule and link its error to the field ([ca5d5b2](https://github.com/AsoBeast/asobeast/commit/ca5d5b2341fe6ed3a5ce3cdcb2f32ec98af908c3))
* **web:** clamp displayed keyword scores to their 0 to 100 scale ([e9831a1](https://github.com/AsoBeast/asobeast/commit/e9831a1ca8b22c1b2c98c318cebce4458371e1b3))
* **web:** clamp the comparison matrix scores to their 0 to 100 scale ([c42bf17](https://github.com/AsoBeast/asobeast/commit/c42bf172c03836716c8c5cb0011a8982e501112e))
* **web:** clamp the displayed difficulty to its 0 to 100 scale ([968af05](https://github.com/AsoBeast/asobeast/commit/968af0595507297e781a911b4ad96a6f2b9e9d71))
* **web:** fall back to the letter placeholder when a store icon fails ([3f85494](https://github.com/AsoBeast/asobeast/commit/3f8549448c0e815fffd09da0e6b801e2a5be8cdc))
* **web:** fall back to the letter placeholder when an icon fails ([377a7d5](https://github.com/AsoBeast/asobeast/commit/377a7d51b0b97bdecb118f940c6d982d16645407))
* **web:** keep the app icon decorative whether it loads or not ([dd595b8](https://github.com/AsoBeast/asobeast/commit/dd595b84eb18842ad52ba74c4b26ea3cea173abb))
* **web:** offer the recovery a held subscription needs ([be2e369](https://github.com/AsoBeast/asobeast/commit/be2e36903646245bf320768c29b479a55416a039))
* **web:** read the dashboard action summary as the page prefetches it ([5f860db](https://github.com/AsoBeast/asobeast/commit/5f860dba96e728d621963aa911f9ead98912aabc))
* **web:** read the ratings histogram as its page prefetches it ([2004584](https://github.com/AsoBeast/asobeast/commit/2004584c349fa41c72255999296985fae240e5ce))
* **web:** render relative times from one instant ([55fefbd](https://github.com/AsoBeast/asobeast/commit/55fefbd3442eaee9126c996facf8e59ca522b2f9))
* **web:** render the dashboard and its relative times from one server state ([44b8991](https://github.com/AsoBeast/asobeast/commit/44b89919ba9e29b3dd614882b2eaebcee9d54e90))
* **web:** retry an icon whose url comes back after a failure ([3f44e3c](https://github.com/AsoBeast/asobeast/commit/3f44e3cd94e3edbca8ba01fa0ab15a467e649c76))
* **web:** state the password rule beside the password field ([4ecabcc](https://github.com/AsoBeast/asobeast/commit/4ecabcc42bd914e17e9195bbfd6110415f12bc9e))


### Performance

* **keywords:** leave inactive phrases alone when a keyword field save deactivates ([83eadc5](https://github.com/AsoBeast/asobeast/commit/83eadc5a7e0a7b5e5fae754b33e6ab407831f4d8))


### Refactoring

* **api:** give a subscription status one table and three outcomes ([01319e4](https://github.com/AsoBeast/asobeast/commit/01319e4905688ca86a33c19c343ad8737f091586))
* **api:** pick a held subscription by one rule ([9dc36e7](https://github.com/AsoBeast/asobeast/commit/9dc36e7c6312e809656a6b41095871b83b5fe84b))
* **api:** write a workspace from one subscription projection ([68bc73d](https://github.com/AsoBeast/asobeast/commit/68bc73d604cc3ecfa8d2170491e2855b92d116df))
* **shared:** keep the score display maximum private ([5c99263](https://github.com/AsoBeast/asobeast/commit/5c9926309ab6bab04529dc510e56f918811c841e))
* **shared:** share the password rule predicate with the web app ([6c24708](https://github.com/AsoBeast/asobeast/commit/6c247085872ee164e951024c31229885f0a86b37))
* **web:** move the comparison matrix score label into its own module ([0b9ad37](https://github.com/AsoBeast/asobeast/commit/0b9ad37ec891aac778bc8efa52d9a2f783a44d17))
* **web:** share the route cookie seeding between specs ([b27d717](https://github.com/AsoBeast/asobeast/commit/b27d71707d27efde25129820db76d3062a280815))


### Documentation

* **api:** document the not found answer on the app action route ([071c166](https://github.com/AsoBeast/asobeast/commit/071c1669a799b7b16d4d0b512c04b18392003ffb))
* **docs:** correct the stored scale for difficulty ([902cde8](https://github.com/AsoBeast/asobeast/commit/902cde8feeb65341d8d69591fba0f6e94bf3a5be))
* **docs:** list the normalized keyword field limit ([ed98198](https://github.com/AsoBeast/asobeast/commit/ed98198ec4ef95ce87fe481599f66ff1813ce74b))
* **docs:** record how a stalled subscription recovers ([12f5fb8](https://github.com/AsoBeast/asobeast/commit/12f5fb84053f8d542a29a8305d185bfd530867c6))
* **docs:** record the password rule and what it does not change ([656008b](https://github.com/AsoBeast/asobeast/commit/656008be265e01fda8df1920ee4b76a58453fc40))
* **docs:** say the keyword field keeps the order of the latest save ([0c7ed15](https://github.com/AsoBeast/asobeast/commit/0c7ed15b3dd904b6e27f419348ad4e79e9418166))
* **docs:** scope the uniform sign in answer to the length limit ([53df47d](https://github.com/AsoBeast/asobeast/commit/53df47d4c42df26c80e861ba2b3d884814b09558))
* **docs:** state that the last keyword field save wins ([14d1d7a](https://github.com/AsoBeast/asobeast/commit/14d1d7acedde5806a6f3326bd5afe574360b9dad))
* **docs:** state the keyword field limit on the stores concept page ([d40ee44](https://github.com/AsoBeast/asobeast/commit/d40ee44f2e417e8ce0ba4a47855016a395f7b764))
* **docs:** state the scale of scores in action evidence ([2f1d0b1](https://github.com/AsoBeast/asobeast/commit/2f1d0b1d097c271c81cc7b232646681dbaa432d0))
* **docs:** state which keywords a keyword field save may untrack ([6b55794](https://github.com/AsoBeast/asobeast/commit/6b55794b31bca022cb21f29ba8d6608a33426920))
* **keywords:** describe the keyword field save in the api reference ([3c4ece0](https://github.com/AsoBeast/asobeast/commit/3c4ece0ba8ab5378e30d182e13d1d63cb040d2c1))
* **keywords:** state the keyword field read order in the api reference ([c4e6a51](https://github.com/AsoBeast/asobeast/commit/c4e6a51a85d4cf852b46d7639c4c2c049f1c7342))
* **mcp:** match the list_keywords scale wording to the tools page ([120bb96](https://github.com/AsoBeast/asobeast/commit/120bb964f2418d228fe059f90c2ab9d8c420cba6))
* **mcp:** state the scale of each score in the list_keywords tool ([c5b1483](https://github.com/AsoBeast/asobeast/commit/c5b148303694f50b0f4fd744f15914572e67eb09))
* **repo:** record the toolchain move and the holds it leaves ([2aca297](https://github.com/AsoBeast/asobeast/commit/2aca2972bdd198a14192d4394d55c14ffd33786c))
* **repo:** say what a blocked install script means ([c65b34b](https://github.com/AsoBeast/asobeast/commit/c65b34b52a49a35d1f243ea38e4753c32f525aa2))
* **web:** tell the keyword field editor keeps a repeated phrase once ([66cb0ae](https://github.com/AsoBeast/asobeast/commit/66cb0ae727b518ce07aa48933b7b2c45b64621d1))
* **web:** tell the keyword field editor keeps the pasted order ([f020b0a](https://github.com/AsoBeast/asobeast/commit/f020b0a4cda215fbd6f82ecd16f0f76f64d7aff6))


### Build and Deployment

* **docs:** run mint through npx ([e48b2b6](https://github.com/AsoBeast/asobeast/commit/e48b2b611635a8095c0ef3dbfa1e7be6cdd678eb))
* **repo:** install node for the sandbox architecture ([4a6252f](https://github.com/AsoBeast/asobeast/commit/4a6252f0eb2187fc1648203fe97695872a7197dc))
* **repo:** move the workspace to pnpm 12 ([e99f30d](https://github.com/AsoBeast/asobeast/commit/e99f30d621aafb393c6f2be9ef463823b36bad87))
* **repo:** run the stack in claude code cloud sessions ([3197dcb](https://github.com/AsoBeast/asobeast/commit/3197dcb74aeb414b0afba00f7f74d84f190cb1dc))
* **repo:** run the stack in claude code cloud sessions ([eeb3838](https://github.com/AsoBeast/asobeast/commit/eeb38380b1cf411ba5b3dc5b4a8a4f56fb7041ac))

## [1.2.0](https://github.com/AsoBeast/asobeast/compare/v1.1.0...v1.2.0) (2026-08-29)


### Features

* **api:** alert and meter a broken store parser ([8cd3008](https://github.com/AsoBeast/asobeast/commit/8cd30088e8befd5b824b543119a34874046e416a))
* **api:** report errors through the sentry sdk ([17ee38c](https://github.com/AsoBeast/asobeast/commit/17ee38cb4080c2f02bf701479a4f83f38ed9c988))
* **apps:** generate the action queue when an app is imported ([ffb134d](https://github.com/AsoBeast/asobeast/commit/ffb134d58209b0b5e97c75b8046d9441eef7c49f))
* **apps:** schedule the first rank pass at import ([a0fffa4](https://github.com/AsoBeast/asobeast/commit/a0fffa46905d70c76150f4b9881ec20650453ef1))
* **apps:** schedule the first rank pass at import ([c8a3ce0](https://github.com/AsoBeast/asobeast/commit/c8a3ce030474e0bd419a052a94af6e37c23adad4))
* **jobs:** merge the published store status into store health ([0685245](https://github.com/AsoBeast/asobeast/commit/068524539908038c46ce66bffdf25c820c1f29fc))
* **jobs:** report exhausted queue failures ([f987df0](https://github.com/AsoBeast/asobeast/commit/f987df0e2ef9844a115bc3310b78d4b269f95960))
* **jobs:** report first run readiness for one app ([4096de0](https://github.com/AsoBeast/asobeast/commit/4096de0807b59ad3d8bdd4afaf80d70e91c6f4f5))
* **jobs:** report whether each store still parses ([eec6967](https://github.com/AsoBeast/asobeast/commit/eec696765d3cc53dbd9e7d9fb857832ced8916d9))
* **jobs:** resolve the next firing of a weekly cron ([50c2081](https://github.com/AsoBeast/asobeast/commit/50c208176eb7a23a5069936ea741998e2f8f7c66))
* **providers:** classify a canary failure as broken, unreachable or missing ([2bb0e5f](https://github.com/AsoBeast/asobeast/commit/2bb0e5fbabe3b55e9150edac897004c75db02a0f))
* **providers:** make a broken store parser a detected product state ([ca81ab8](https://github.com/AsoBeast/asobeast/commit/ca81ab8c8c5e2bedae46035ee906fa8f588ffb45))
* **providers:** parse a published store status document ([27f6683](https://github.com/AsoBeast/asobeast/commit/27f668383a67393f551e72afb4676421246ae258))
* **providers:** poll a published store status when one is configured ([832dceb](https://github.com/AsoBeast/asobeast/commit/832dcebe4d979942458342b152ffcf0b7fcc30c2))
* **providers:** probe each store on a schedule and record the verdict ([a4396a8](https://github.com/AsoBeast/asobeast/commit/a4396a8700fdeb8d5475b80010d71b1fd8fe9990))
* report hosted errors to sentry from the api and the web app ([654ad7b](https://github.com/AsoBeast/asobeast/commit/654ad7baa55d83244d2e572f30c3f38f19f9d314))
* **shared:** add the first run status contract ([0f7bd97](https://github.com/AsoBeast/asobeast/commit/0f7bd977e80c4825475249db4489951af91e495d))
* **shared:** add the store health contract ([09da195](https://github.com/AsoBeast/asobeast/commit/09da195d41045f4d7128f06b388ade448066dbfc))
* **web:** choose one system notice from run and store health ([9cd4e7d](https://github.com/AsoBeast/asobeast/commit/9cd4e7d754ed5160ace128f4304b2968af1dfbe1))
* **web:** map the first run status to timeline rows ([c9b7deb](https://github.com/AsoBeast/asobeast/commit/c9b7deb9676fbca2bcd56ac0990d987ff562a3a2))
* **web:** read the first run status for an app ([73a7cf4](https://github.com/AsoBeast/asobeast/commit/73a7cf4eb87e623a1854043d5acdc6ee95a8f592))
* **web:** report browser and server errors to sentry ([4bcf3de](https://github.com/AsoBeast/asobeast/commit/4bcf3de6e00b06dc5223693804a94bf0019b56be))
* **web:** show a store parser break above everything ([e49370f](https://github.com/AsoBeast/asobeast/commit/e49370f136ba00aaf65bcd9d3ae8de7137c4b9d8))
* **web:** show what a newly imported app is still waiting for ([53c72e6](https://github.com/AsoBeast/asobeast/commit/53c72e6f9332b1e9e481625c19fd4e31ecece476))


### Bug Fixes

* **api:** name the store a request asked for that this version cannot serve ([43959ff](https://github.com/AsoBeast/asobeast/commit/43959ff3268238f23e3584940e4fd816cbc8fb61))
* **api:** stop the sdk reporting every failed job attempt ([6e6a3b6](https://github.com/AsoBeast/asobeast/commit/6e6a3b62f99f6da4d3949fe71d7df4d7e07d9cc7))
* **apps:** keep an import when its first pass cannot be scheduled ([a26aeeb](https://github.com/AsoBeast/asobeast/commit/a26aeeb4cdeb91b818799c9f15d3e5e3e55d3f6a))
* **apps:** name the app in the first run check identifier ([95693a9](https://github.com/AsoBeast/asobeast/commit/95693a997d18f023a8b5d8d1fea862c6f421cd8a))
* **db:** untrack the keywords a competitor snapshot auto tracked ([42fabc9](https://github.com/AsoBeast/asobeast/commit/42fabc92f8dc8a53d87c3bf175ad835a1030d939))
* distinguish unchecked keywords, bound keyword writes, answer 404 for a missing app ([6dcb210](https://github.com/AsoBeast/asobeast/commit/6dcb210175c0a03b0a9efcea7859fd92a16cb682))
* **docker:** load the web env file so the browser can report errors ([d53c2c7](https://github.com/AsoBeast/asobeast/commit/d53c2c73fabf2102fc3ef2e54330eb4fa5e927ba))
* **jobs:** close the first run report once its window has passed ([d3d4034](https://github.com/AsoBeast/asobeast/commit/d3d40342debb8e562eaf9a5504b672563e886743))
* **jobs:** keep egress failure text off the store health route ([37e49c2](https://github.com/AsoBeast/asobeast/commit/37e49c27eae8f1a0a4e5f836415c07eee9dee305))
* **jobs:** stop expecting a review backfill that has had its window ([fcbffa1](https://github.com/AsoBeast/asobeast/commit/fcbffa193c2583f6377b1ca3fe13bf5bf9fb1e05))
* **keywords:** cap the keywords one bulk add request may carry ([f05e97b](https://github.com/AsoBeast/asobeast/commit/f05e97b20f2edaa619d442d74e0e9fbe9967ebb7))
* **keywords:** hold the keyword field to the same caps and quota as a bulk add ([47fe18f](https://github.com/AsoBeast/asobeast/commit/47fe18fd535df25cff2b03889d38a389cc3333e4))
* **keywords:** refuse a keyword phrase no store search box would accept ([417bd3b](https://github.com/AsoBeast/asobeast/commit/417bd3b47ce6c80ba4ee8f01ad8e6f1ec6b78325))
* **keywords:** stop auto tracking keywords for a competitor app ([8dd9c4d](https://github.com/AsoBeast/asobeast/commit/8dd9c4deb46954871f137ac07c99a26d8af5ff25))
* **providers:** answer 404 for an app the store does not have ([2e69cde](https://github.com/AsoBeast/asobeast/commit/2e69cdeed437d5bd08eae781432492ac86e2f679))
* **providers:** keep a missing app out of endpoint health ([5b2cef2](https://github.com/AsoBeast/asobeast/commit/5b2cef28fa6af73c648f705268e2669a4ffac3ed))
* **providers:** keep retrying a missing app, which can be a soft block ([ec22261](https://github.com/AsoBeast/asobeast/commit/ec22261805afa99425040243b3ef67059369c2d0))
* **providers:** reject a published timestamp with no utc offset ([9c1fd31](https://github.com/AsoBeast/asobeast/commit/9c1fd3169002f3f6fd05eba0b93f91517ab7e937))
* **providers:** release the status response body on every early return ([a7ba9ec](https://github.com/AsoBeast/asobeast/commit/a7ba9ec901ff9389f8ba8de56ebd936960c95007))
* **providers:** report an unreadable status body for what it was ([ba00a78](https://github.com/AsoBeast/asobeast/commit/ba00a789825211660889a06085d2e96854d3e025))
* **providers:** require every asserted parser field to be a string ([5b5fc46](https://github.com/AsoBeast/asobeast/commit/5b5fc46a1da0c5224980da31a3e3fc9729fe8a95))
* **providers:** take each store's own signal for a missing app ([1fcc15b](https://github.com/AsoBeast/asobeast/commit/1fcc15b0d1f65e0158d95aa53a484603e2729771))
* **providers:** treat every egress transport failure as unreachable ([328c45b](https://github.com/AsoBeast/asobeast/commit/328c45bb60ea17bef995bc4d520cf9020acde6eb))
* **repo:** bound the nanoid and esbuild overrides to tested majors ([b081e69](https://github.com/AsoBeast/asobeast/commit/b081e696c6198e2b7a1f269173be7013153a3fb0))
* **repo:** bump the captured openapi version with the release ([efe1348](https://github.com/AsoBeast/asobeast/commit/efe13485b6bf49d7045ac1cf6483177ac0698346))
* **repo:** keep the captured openapi version in step with the release ([e8f3d04](https://github.com/AsoBeast/asobeast/commit/e8f3d048489e3887777498dc8c6ea902ca060269))
* **web:** initialize reporting before capturing a browser error ([0f1e284](https://github.com/AsoBeast/asobeast/commit/0f1e284d516f6e64ed50d4f1e90aab613b2cdc13))
* **web:** keep sentry out of the first load and mask the nextjs path ([09adb42](https://github.com/AsoBeast/asobeast/commit/09adb42bf4c6ad429e1852f32f61eedfd7d2c3be))
* **web:** leave a day a keyword was not checked blank on the rankings chart ([26960c9](https://github.com/AsoBeast/asobeast/commit/26960c91013ad06b4c017dfbc7a58688ffc6f812))
* **web:** name the app's own store in the suggestions hint ([64dc492](https://github.com/AsoBeast/asobeast/commit/64dc492aaedac1bb02ff88366c23fc0d83fc0dd8))
* **web:** offer a wider rankings window only when history exists outside it ([22fe80b](https://github.com/AsoBeast/asobeast/commit/22fe80b62bed6f2ea1400bb9bdc0603bce30d54b))
* **web:** take the retry prop next actually passes to an error boundary ([fbe854e](https://github.com/AsoBeast/asobeast/commit/fbe854e40741d2c0a1dd34261b6283339b49fb1c))
* **web:** take the retry prop next actually passes to an error boundary ([7c415fe](https://github.com/AsoBeast/asobeast/commit/7c415fe802ccbc328f8758e382aa995b3aa3f8c6))
* **web:** tell a never checked keyword apart from one beyond depth ([b704b7c](https://github.com/AsoBeast/asobeast/commit/b704b7c85b82fcdf8e3a229385a71c9b2db4ecc2))


### Performance

* **web:** stop polling first run status once only history is left ([df62404](https://github.com/AsoBeast/asobeast/commit/df6240495e2b75951c90f98417b410f72e8153d2))


### Refactoring

* **api:** narrow the queue failure reporter to what it uses ([3bc2730](https://github.com/AsoBeast/asobeast/commit/3bc27308034ef0739e901ac661129ab44afdb636))
* **jobs:** type the store health base without an assertion ([27f20d6](https://github.com/AsoBeast/asobeast/commit/27f20d63b46920daf2541cfe69028ca1381a0371))
* **keywords:** name the selection helper instead of commenting it ([6840b23](https://github.com/AsoBeast/asobeast/commit/6840b23b19d5b6d2786b809361bf95db5dd213ee))
* **providers:** own the parser shape assertions in the source tree ([ad1d9c6](https://github.com/AsoBeast/asobeast/commit/ad1d9c6ae44d267211fa851a8ca571230305328a))
* **repo:** let the sdk name the transaction and skip duplicate reports ([7705a9b](https://github.com/AsoBeast/asobeast/commit/7705a9b536501a705eb24a3bbe6404984d84b3fb))
* **shared:** own the tracked keyword limits both apps enforce ([736b6c3](https://github.com/AsoBeast/asobeast/commit/736b6c3c7ec39fc159fd4fe213b372f0cd2d5453))
* **web:** read the store health call without a type assertion ([0e68964](https://github.com/AsoBeast/asobeast/commit/0e68964b461536d14523aa6eb57bdd695e386052))
* **web:** type the health route by the contract its client reads ([0897332](https://github.com/AsoBeast/asobeast/commit/089733209e23271112dbca555790114edd549109))


### Documentation

* **api:** scope the rate limit header promise to a metered instance ([eaede1e](https://github.com/AsoBeast/asobeast/commit/eaede1e44c9a2a760902cd6622ea3355553a94de))
* **api:** state the bulk add and keyword length ceilings ([2406a4f](https://github.com/AsoBeast/asobeast/commit/2406a4fa2027d9498a9f67003e1f6cb8fb4f6b3f))
* **api:** state the keyword field ceiling alongside the bulk add ones ([919eba1](https://github.com/AsoBeast/asobeast/commit/919eba1a8d9c9b11c3387d3720e38d1c68727558))
* **docs:** correct what an import deduplicates against ([2880548](https://github.com/AsoBeast/asobeast/commit/28805487562678797b4248905ac720571d585d7e))
* **docs:** describe the first run panel ([6917e57](https://github.com/AsoBeast/asobeast/commit/6917e5707fadd9e90f77bdfd36ce09a5c42b63f4))
* **docs:** describe the store breakage banner ([2b4061e](https://github.com/AsoBeast/asobeast/commit/2b4061eccc8f87582f1903f2958c2478daf3e46c))
* **docs:** describe what an import schedules ([47e3946](https://github.com/AsoBeast/asobeast/commit/47e3946c90e06657452d0f83ad816a978a77e421))
* **docs:** document the store status signal as an opt-in outbound call ([570bc30](https://github.com/AsoBeast/asobeast/commit/570bc30fa012081cfcb7cd4e844be45a5d3c0c6f))
* **docs:** put the canary verdict at the top of parser triage ([3c9d3a7](https://github.com/AsoBeast/asobeast/commit/3c9d3a7b141c9bb59d642805893f26ff0b551e3a))
* **docs:** say a status url redirect is not followed ([4b6a1ce](https://github.com/AsoBeast/asobeast/commit/4b6a1ce211badcdc6a04e6b19cdeb11d84964702))
* **repo:** record that the dependency update closes both advisories ([2463894](https://github.com/AsoBeast/asobeast/commit/2463894dc8a931ddea65cfbacc5dec2485033e69))
* **repo:** scope the release version check to what it reads ([9e2e1de](https://github.com/AsoBeast/asobeast/commit/9e2e1de046b8159e5c59dfa3ada990d77144d9f7))
* **repo:** state the web reporting gate as it actually is ([9b5d225](https://github.com/AsoBeast/asobeast/commit/9b5d2253571d8a9bae5c1317775dd0d3b7fa6f14))


### Build and Deployment

* **repo:** add the sentry sdks to the api and the web app ([033b966](https://github.com/AsoBeast/asobeast/commit/033b96682fc07473948ef29bb1da357f911c2741))
* **repo:** keep every pnpm override in one file so the floors apply ([46fa748](https://github.com/AsoBeast/asobeast/commit/46fa7482c331bc13d213524da10c2324626c2826))

## [1.1.0](https://github.com/AsoBeast/asobeast/compare/v1.0.0...v1.1.0) (2026-08-26)


### Features

* **api:** serve the stored App Store keyword field ([babe18d](https://github.com/AsoBeast/asobeast/commit/babe18d347b1530f3bdc8100cd5e8fc36bf2c38a))
* **competitors:** name the store on the discovery panel ([923faa1](https://github.com/AsoBeast/asobeast/commit/923faa129eef7a2cab959ee02f4e89a5090f2be4))


### Bug Fixes

* **alerts:** keep a pressed toggle still under the pointer ([9948994](https://github.com/AsoBeast/asobeast/commit/994899424128cbaa33b687b19a1251dddad3053d))
* **alerts:** keep a pressed toggle still under the pointer ([ac2185f](https://github.com/AsoBeast/asobeast/commit/ac2185f5c624ca8e8172538c908ee2db553c6efa))
* **api:** forgive an empty review feed for an app with no recent reviews ([0f550fd](https://github.com/AsoBeast/asobeast/commit/0f550fde48fa3740ebeab72c9dfdddc10c9d5ce1))
* **auth:** give the sign in and create account pages a page heading ([e299cac](https://github.com/AsoBeast/asobeast/commit/e299cac6a0668e106ef5a1878fd56649bf0551dc))
* **competitors:** match the add competitor example to the app store in view ([7f0cc0e](https://github.com/AsoBeast/asobeast/commit/7f0cc0e6c41ee30cfab68610204a2d2b2503b733))
* **competitors:** track a discovered app on the store it came from ([c6b9470](https://github.com/AsoBeast/asobeast/commit/c6b9470176db57dacb9c29f9c13e261bfc995628))
* **competitors:** track a discovered app on the store it came from ([d08f940](https://github.com/AsoBeast/asobeast/commit/d08f9406044e9fd5f6b23b46cabdff8a7833cffb))
* forgive quiet review feeds, give the auth pages a heading, hide play subtitle coverage ([f179c81](https://github.com/AsoBeast/asobeast/commit/f179c814ac9e0103dab3f599c5883e79abd0a232))
* **jobs:** stop retrying a plausibility rejection ([56e954f](https://github.com/AsoBeast/asobeast/commit/56e954fa3e7216b922c6a0211d144ef78cfb5628))
* **keywords:** auto track a snapshot without racing a concurrent sync ([cfa0853](https://github.com/AsoBeast/asobeast/commit/cfa085307f93634433a3275555c2425f62a922df))
* **keywords:** write a keyword and its tracking without racing another request ([0b9f639](https://github.com/AsoBeast/asobeast/commit/0b9f639ee123e00e621fe47e9b0946a77c25f1db))
* **keywords:** write a keyword and its tracking without racing another request ([5089d15](https://github.com/AsoBeast/asobeast/commit/5089d1575feb0945c4198ad9653f5a487ef91987))
* **shared:** raise the per minute request budgets above the dashboard cost ([45ed8a1](https://github.com/AsoBeast/asobeast/commit/45ed8a1e7046d31676eaa65d6d230fb6f4328543))
* **web:** blame the plan budget only when the plan refused the request ([c3b0dfc](https://github.com/AsoBeast/asobeast/commit/c3b0dfcf54440bea500228d098cb9cb8c00dadba))
* **web:** hide subtitle coverage for google play apps ([d98b328](https://github.com/AsoBeast/asobeast/commit/d98b3283f6b749d8b3a16d339d1ee236b366c5da))
* **web:** keep a server render from retrying a failed query ([cc0c2f1](https://github.com/AsoBeast/asobeast/commit/cc0c2f1423dac1f304fb016d7e059a55c9d5416b))
* **web:** let an emptied keyword field be saved ([69e1940](https://github.com/AsoBeast/asobeast/commit/69e194021b63486a0c2cc8353d51770464afb441))
* **web:** restore the App Store keyword field after a reload ([eaea8bd](https://github.com/AsoBeast/asobeast/commit/eaea8bd6f5fe3c395b97bcb774cdc36178d6f3b7))
* **web:** restore the keyword field editor from the stored value ([260728b](https://github.com/AsoBeast/asobeast/commit/260728bddf67a66c0417bd581ac7c9a4b02e72c1))
* **web:** show the plan rate limit reason instead of the generic error ([efd6133](https://github.com/AsoBeast/asobeast/commit/efd613368c150695ec956790a26347b353ad343f))
* **web:** stop retrying a refused request before Retry-After elapses ([aa3e5b9](https://github.com/AsoBeast/asobeast/commit/aa3e5b90578282bd26e63a6a59e6f6ccfd774b98))
* **web:** stop the dashboard exhausting the trial read budget ([2353723](https://github.com/AsoBeast/asobeast/commit/2353723ce9900c18ccab836c9e89df2fdee8d6c0))


### Performance

* **web:** prefetch app detail on intent instead of on sight ([2808efa](https://github.com/AsoBeast/asobeast/commit/2808efae7b10be1da3841b60e985ac08c6d550cb))


### Refactoring

* **alerts:** expose the event toggles as a labelled group ([7547527](https://github.com/AsoBeast/asobeast/commit/754752747b0ab08c5b130a6fe02e51c4e002a3d9))
* **api:** move the implausible result rule beside the store providers ([f9003e9](https://github.com/AsoBeast/asobeast/commit/f9003e9207fd751cdf0bc5f276285408b373fcf5))
* **api:** name the plausibility input for both of its callers ([4fafe31](https://github.com/AsoBeast/asobeast/commit/4fafe316a842914f6311eedf8b48968a26adfcf9))


### Documentation

* **docs:** document the keyword field read endpoint ([c1c39ce](https://github.com/AsoBeast/asobeast/commit/c1c39ce338c488afb10867d178f1b9e8e948cf4c))
* **docs:** restate the published rate limits ([46e3a8c](https://github.com/AsoBeast/asobeast/commit/46e3a8c85a916a54527d68bd99d1af235ab7fdb3))

## 1.0.0 (2026-08-24)

The first public release.

### Highlights

- **Tenancy is enforced by the database.** Every tenant-owned table carries a `tenant_isolation` row level security policy reading `app.workspace_id`, and every Prisma operation runs in a transaction that enters the workspace and drops to the non-owner `asobeast_app` role. A query with no workspace in scope returns nothing rather than everything. Work that genuinely spans tenants goes through a single `CrossTenantAccess` escape hatch that demands a written justification, and a dedicated isolation suite (`pnpm --filter api test:isolation`) proves it on every pull request.
- **Plans, quotas and billing.** Plans and their limits are typed data in `@asobeast/shared`; entitlement lives on `Workspace` rather than `User`, because a workspace has one plan whatever the size of the team. Stripe delivers checkout, the customer portal, idempotent subscription webhooks, daily reconciliation, period-end downgrades and cancellations, card-free trials and payment-failure notices. `BILLING_ENABLED=false` keeps a self-hosted install single-workspace and entirely free of it.
- **A proxy pool for store requests.** `PROXY_PROVIDER=webshare` reconciles a pool against the provider, spreads store requests across endpoints under a per-endpoint budget, classifies failures, tracks endpoint health and exposes it to operators. A residential fallback is available behind a hard monthly cost ceiling that refuses every request at `0`. `PROXY_PROVIDER=none` keeps every request on the host address, exactly as before.
- **The daily pipeline fans out per workspace.** Runs interleave across workspaces, degrade in a defined order under capacity pressure, and report per-workspace budget and projected completion. A keyword two workspaces track is still one search.
- **Rate limits everywhere.** Every endpoint is classified by cost and limited per workspace from Redis-backed counters, answering with standard rate limit headers and typed limit errors. Sustained abuse is flagged, and an operator can suspend a workspace by hand.
- **A remote MCP endpoint.** `POST /mcp` serves the same read-only tool catalog as the stdio binary from one shared definition in `@asobeast/mcp-tools`, authenticated by an `asob_` token, entitlement-checked and rate limited per workspace. Both surfaces now run `@modelcontextprotocol/server@2.0.0` and serve protocol `2026-07-28` alongside the 2025 revisions.
- **Operations you can run.** Structured logging with tenant and correlation context, per-workspace operational metrics, capacity and anomaly alerting, optional cloud-only error tracking with scrubbing, owner-only support tooling, and in-app delay notices for affected customers.
- **Account and data rights.** Password recovery from the login card with single-use tokens that reset every other session, workspace member invitations, personal API tokens with expiry and a read-only scope, and complete workspace export and deletion.
- **Packaging.** `docker-compose.pull.yml` runs the published GHCR images without a clone or a build, completing the pinned-image path promised for this release.

### Install notes

- **Migrations are additive and forward only.** The API applies them on boot. Take a database backup before any upgrade regardless; see [Backups](docs/operations/backups.mdx) and [Restore](docs/operations/restore.mdx).

- **Row level security changes who may run migrations.** Migrations and the seed must run as a role that bypasses the policies, which is the superuser the images already use. A deployment that runs migrations as a restricted role needs to change that before upgrading.
- **A self-hosted install needs no configuration change.** `BILLING_ENABLED` defaults to `false`, `PROXY_PROVIDER` defaults to `none`, and every new variable has a working default. Nothing about billing, proxies, capacity gating or error tracking activates until it is switched on deliberately.
- **`WEBHOOK_ALLOW_PRIVATE_TARGETS` defaults to `false`.** Alert webhooks are now refused against loopback, private, carrier-grade NAT, link-local and cloud metadata targets, at registration and again when the connection is made. If you deliver alerts to your own LAN from a self-hosted instance, set it to `true`. It refuses to boot alongside `BILLING_ENABLED=true`.

### Compatibility promise

From this release, the HTTP contract, the `@asobeast/shared` contract types and the MCP tool surface stay compatible throughout the `1.x` line. Breaking any of them requires `2.0.0`. Environment variables, the database schema and internal modules are outside that promise, and every schema change ships as a forward Prisma migration.
