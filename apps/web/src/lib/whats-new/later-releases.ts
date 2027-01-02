import type { Release } from "./release-notes";

export const LATER_RELEASES: readonly Release[] = [
  {
    version: "2.5.0",
    date: "2027-01-02",
    title: "Difficulty by tier",
    summary: "See how hard each part of the first page is to enter.",
    changes: [
      {
        kind: "new",
        title: "Difficulty for the top 5, 10 and 20",
        text: "Open the difficulty of a keyword to see how hard the top 5, the top 10 and, on the App Store, the top 20 are to enter, and which app in each has the fewest ratings. It also says when few titles use the phrase, when several apps are weak and when new apps get in.",
      },
    ],
  },
  {
    version: "2.4.0",
    date: "2026-12-30",
    title: "A report you can hand over",
    summary:
      "One printable page per app, and Action Center advice you can trust more.",
    changes: [
      {
        kind: "new",
        title: "A full report for each app",
        text: "Select Full report on the overview of an app to read its score, main problems, keywords, competitors, listing, reviews and next steps on one page. Print it or save it as a PDF for a client or a colleague. Your notes and the keywords in your private keyword field stay out of it. Leave it open right after an import and it fills in by itself.",
      },
      {
        kind: "fixed",
        title: "No more advice to make claims you cannot keep",
        text: "A paid app is no longer told to write that it is free, and no app is told to call itself the best, the top or the number one app in its title, subtitle or short description, which the stores may reject. AI drafts for the App Store now avoid calling your app the best, the top or number one too, and you see a warning when a title or subtitle still does so in English. For a keyword such as best puzzle games, the audit looks for puzzle games instead. It asks for no words from a keyword such as top 40 radio, because radio alone means something else.",
      },
      {
        kind: "fixed",
        title: "No advice to promise no ads when the app shows them",
        text: "An app whose Google Play page says it shows ads is no longer told to write that it has none. The App Store never says whether an app shows ads, so there an action suggests such words for the hidden keyword field only. AsoBeast recognizes the common ways to promise no ads in many languages, but a rare wording can still be advised.",
      },
      {
        kind: "fixed",
        title: "A waiting keyword says so in its title",
        text: "An action whose keyword has to wait no longer tells you to add it. Its title now says to leave your listing as it is, and its steps say why. The AI summary of such an action is now written from the reason for the wait. Before, it could suggest adding the keyword.",
      },
      {
        kind: "fixed",
        title: "One bad day no longer opens a drop action",
        text: "The Action Center now waits until a second day shows the same fall before it reports a drop in your rankings, so a single failed check of the store no longer alarms you.",
      },
      {
        kind: "fixed",
        title: "One ranking drop stays one action",
        text: "An action about a small, unexplained ranking drop now stays open for up to two weeks while three or more of its keywords are still down. Before, it closed after two days and could come back with a second email. While an action about a drop is open, a deeper fall after your own change or a keyword you resume no longer opens a second one for it. If you marked that action done, dismissed it or snoozed it before the rankings fell further, a new one can still open. A few days without checks no longer close the action and bring it back, and one day of failed checks no longer changes its points, its keywords or its chart.",
      },
      {
        kind: "fixed",
        title: "Tiny words no longer count as repeats",
        text: "Single letters, as in AT&T, and small words such as and or in are no longer reported as repeated, in every language AsoBeast knows. A repeated word is now called a text problem, because it wastes room but breaks no store rule.",
      },
      {
        kind: "fixed",
        title: "Fairer audit scores outside English",
        text: "The checks for a call to action and social proof only read English, so a description in another language is no longer marked down for them. Its audit score can change once, and the chart marks that day. Other changes in this release can also move the audit score of any app once, so the weekly digest shows no rise or fall of that score in the first week.",
      },
      {
        kind: "fixed",
        title: "A subtitle that was not read is not called empty",
        text: "When AsoBeast cannot read the subtitle of an App Store app, the audit now says so instead of telling you to add one. The subtitle stays out of the score until it is read.",
      },
      {
        kind: "fixed",
        title: "No iPad advice where it may not apply",
        text: "An app that shows no iPad screenshots is no longer told to add them, because it may only support iPhone.",
      },
      {
        kind: "fixed",
        title: "Review themes that name a problem",
        text: "Your app's own name, words such as game and small words in many other languages are no longer reported as what reviewers complain about.",
      },
      {
        kind: "fixed",
        title: "Fairer checks of your description and release notes",
        text: "A short opening that says what the app does, a web address in the first line and an award you name now count. Short release notes are called short, not empty.",
      },
      {
        kind: "fixed",
        title: "Tag every selected keyword at once",
        text: "Adding or removing a tag now works for a long selection of keywords in one step and no longer stops halfway. The Tag picker also stays on the screen when you have many tags: its list scrolls, and typing narrows it.",
      },
      {
        kind: "fixed",
        title: "Links open at the right section",
        text: "A link to one section of a page, such as Alert settings, now opens at that section, and so does a link in an email while you are signed in. The next links you follow work too, and Settings in the sidebar opens at the top.",
      },
      {
        kind: "fixed",
        title: "One bad screenshot no longer hides the other captions",
        text: "When the store cannot deliver one screenshot, or one takes too long to read, the captions of the others are now still read. Changes to them show in the timeline too, unless the missing one makes them uncertain.",
      },
      {
        kind: "fixed",
        title: "A reply typed too early is kept",
        text: "A reply you start to type while the reviews page is still loading now stays in the field, with the caret where you left it. Before, the text could vanish once the page was ready.",
      },
      {
        kind: "fixed",
        title: "Chinese, Japanese and Arabic commas in keyword fields",
        text: "A keyword field typed with Chinese, Japanese or Arabic commas is now saved as separate keywords. If yours was saved as one long phrase, type it again. A field imported from App Store Connect corrects itself with the next daily sync, as long as your plan has room for the extra keywords.",
      },
      {
        kind: "fixed",
        title: "No repeated words in the suggested keyword field",
        text: "The suggested App Store keyword field now writes a word that several keywords share only once, which leaves room for other keywords.",
      },
      {
        kind: "fixed",
        title: "Billing stays open when the requests of the day are used up",
        text: "The owner of a workspace that has used up its requests of the day can still open the plan page, manage billing and upgrade, instead of waiting until midnight UTC. Everyone in the workspace can still sign out, revoke their own API tokens and change their password, and the owner can remove a member. This also works while a busy script uses up every request of the minute.",
      },
      {
        kind: "improved",
        title: "More room to browse on the Indie plan",
        text: "On the Indie plan and during a trial you can now open twice as many pages a minute before you are asked to slow down. On every plan, pages that load at the same time now wait a moment for their turn instead of failing at once.",
      },
      {
        kind: "improved",
        title: "Clearer words to add",
        text: "When the words to add do not read well on their own, as with to do list, the advice now asks you to work them into a phrase that makes sense.",
      },
      {
        kind: "improved",
        title: "More competitor names spotted",
        text: "A keyword that holds the name of another app, such as whatsapp alternative, is now questioned before it is suggested for your listing.",
      },
      {
        kind: "improved",
        title: "Alert emails in your time zone",
        text: "Emails about a single alert and the weekly digest now show their time in the time zone and on the clock you chose in Settings. This works for the address you sign in with, and the difference from UTC stands beside the time. Chose nothing? It follows the time zone your browser last reported, on a 24 hour clock. Teammates each read their own time. Any other address still reads UTC, and days in reports stay UTC days.",
      },
      {
        kind: "improved",
        title: "Large keyword lists load faster",
        text: "The Overview, the Keywords page, the Competitors page and the share of voice chart open sooner when you track many keywords and competitors. When the server is busy with a large list, the page says so and tries again by itself.",
      },
      {
        kind: "new",
        title: "AI settings in Admin",
        text: "If you run your own instance, a new AI tab in Admin lets the instance operator save an encrypted API key, optional base URL and model without restarting the server. A Test connection button checks the saved settings without spending any workspace allowance, and setting the provider key, base URL or model in the server environment keeps all three fields locked.",
      },
      {
        kind: "fixed",
        title: "Sign in keeps what you type while the page loads",
        text: "On a slow connection the button now stays dimmed until the page is ready, and what you typed or your password manager filled in before that is kept. The same goes for creating an account, joining a workspace and resetting your password.",
      },
    ],
  },
  {
    version: "2.3.0",
    date: "2026-12-23",
    title: "Answer every review",
    summary: "One place for the reviews of all your apps.",
    changes: [
      {
        kind: "new",
        title: "All your reviews on one page",
        text: "A new Reviews page lists the reviews of every app you track, with the ones that need an answer first and the lowest ratings on top. Filter by app, store, folder, stars or period, answer right there, and go on to the next one.",
      },
      {
        kind: "new",
        title: "Reply templates",
        text: "Keep the answers you write again and again as templates, and start a reply from one. The reviewer's name, your app and the version are filled in, and a reply with something left to fill in cannot be posted by mistake. The workspace owner adds templates in Settings.",
      },
      {
        kind: "new",
        title: "Mark many reviews as replied at once",
        text: "Answered your reviews somewhere else before? Tick them on the Reviews page of an app, or select all shown, and mark them as replied together. Drafts keep their text, and Undo takes the marks off again.",
      },
      {
        kind: "new",
        title: "Replies from App Store Connect show on their own",
        text: "Connect App Store Connect, and a reply you write there appears on the review here within a day, so you no longer mark it as replied by hand. Edits and removals follow.",
      },
      {
        kind: "new",
        title: "See how many reviews you answer, and how fast",
        text: "Above your reviews you now see the share that has a reply, split by stars, and how long a reply usually takes. Both follow the period you choose, for one app or for all of them.",
      },
      {
        kind: "new",
        title: "See what people mention more and less than before",
        text: "Choose a period on the Reviews page of an app, and What people mention tells which complaints and praise are new, rising or fading compared with the period before, with the share of reviews then and now.",
      },
      {
        kind: "new",
        title: "An alert when a competitor's ratings jump",
        text: "Hear about the day a competitor gains far more ratings than usual, by email or in your chat tool, next to its listing changes. The alert is off until you turn on Competitor rating jump in the rules of an alert in Settings.",
      },
      {
        kind: "improved",
        title: "A warning before you replace a newer reply",
        text: "Before a reply is posted, AsoBeast reads the review from the store again. If it holds an answer AsoBeast did not know yet, such as one written in the store's own console, you see it next to yours and choose which one stays.",
      },
      {
        kind: "improved",
        title: "Alert reports keep trying until they arrive",
        text: "When the mail server or your chat tool is briefly unavailable, a daily report now tries again for about eleven hours instead of a few seconds. When a daily run is stuck, every alert recorded so far goes out twelve hours after the run started, and the rest follows when the run ends.",
      },
      {
        kind: "improved",
        title: "Confirm your email on any device",
        text: "Confirming your email on another device no longer signs you in there. The tab where you signed up continues by itself.",
      },
      {
        kind: "fixed",
        title: "One app of another team no longer stops your replies",
        text: "Posting a reply for an app that your App Store Connect key cannot see now says that the app belongs to another team. Before, it blamed the role of the key and hid the Post button on all your App Store apps. If that happened to you, press Verify on the App Store Connect card in Integrations.",
      },
      {
        kind: "fixed",
        title: "A restart no longer costs you an action alert",
        text: "When the server restarted or lost its database at the wrong moment, an important new action could appear in the Action Center while its alert was lost. The two are now saved together, so an interrupted run catches up on both.",
      },
    ],
  },
  {
    version: "2.2.1",
    date: "2026-12-17",
    title: "Check before you change",
    summary: "Suggestions say where they come from and that they can be wrong.",
    changes: [
      {
        kind: "improved",
        title: "Suggestions ask you to check them first",
        text: "The Action Center and the steps of every action now say that they come from your stored data and can be wrong, so check that they fit your app before you act on them.",
      },
      {
        kind: "improved",
        title: "A question before a risky suggestion",
        text: "When a word may be the name of another app, the Action Center now asks you to check it first and names no field until you set its type. Words that mean free, such as gratis or kostenlos, are no longer suggested for a title, a subtitle, a short description or a keyword field, because the stores restrict price claims there.",
      },
      {
        kind: "improved",
        title: "Copy the whole keyword field, not only the new words",
        text: "Copy on the suggested keyword field now gives you your saved field with the new words at the end, so pasting it no longer removes the words you already have. The new words no longer repeat the ones in your title, subtitle or saved field, which the checks would then ask you to take out. With no saved field there is nothing to copy, and the card tells you to save your current field first.",
      },
      {
        kind: "improved",
        title: "Alerts about new actions ask you to check them",
        text: "Emails and messages about new actions say that suggestions can be wrong. When a field is full, they say so instead of telling you to add a word to it.",
      },
      {
        kind: "improved",
        title: "Slow pages say so sooner",
        text: "When a page waits too long for its data, it now shows the error with a button to try again, instead of quietly asking again in the background and keeping the server busy.",
      },
      {
        kind: "improved",
        title: "One slow part no longer takes the whole Overview with it",
        text: "When one part of the Overview cannot be loaded, the rest of the page stays and that part says what happened, with its own button to try again. While an app page waits for a slow or busy server, a short line at the bottom of the screen says so.",
      },
      {
        kind: "improved",
        title: "Safer advice in the Action Center",
        text: "When a listing field is full, an action now names every word worth keeping: your app name wherever it stands, and the words your other keywords rank with, in every country that shows the same text. It no longer takes an everyday word for a competitor's name, and it advises the title where Google Play translated your other texts. A listing problem reads as confirmed fixed only once the field shows no error, and a price claim in a Google Play title, such as free after an ordinary word, is reported. A slip of one place on a single check no longer asks you to defend a keyword.",
      },
      {
        kind: "improved",
        title: "Your page stays when you go offline",
        text: "When your connection drops, AsoBeast says you are offline and keeps the page you are on when you press a link, instead of handing you to the browser's error page. Once you are back online, links work again.",
      },
      {
        kind: "fixed",
        title: "Small fixes across the app",
        text: "When you lose the place of a keyword that may name another app, the steps ask you to check it first, and for one that names a price they say why to keep it out of your strongest texts, instead of telling you to strengthen it. Difficulty reads the same in an action as in your keywords table. The Action Center shows its page sooner when the server is slow. The explanation of an action is always in English, keyword ideas from German reviews skip more filler words, and a drafted reply no longer greets a reviewer Google Play names only as a Google user.",
      },
      {
        kind: "fixed",
        title: "Long AI drafts arrive",
        text: "A long Google Play description no longer fails after 30 seconds with its AI call spent. The page says that the drafts are being written and waits up to a minute and a half. If the model is still not done, the call is not charged.",
      },
    ],
  },
  {
    version: "2.2.0",
    date: "2026-12-12",
    title: "Tell me why",
    summary: "Subtext points at what moved your numbers.",
    changes: [
      {
        kind: "new",
        title: "A Snoozed tab in the Action Center",
        text: "The Action Center has a Snoozed tab beside To do, so you can review the actions you put off and reopen them early.",
      },
      {
        kind: "new",
        title: "Compare your rankings between two days",
        text: "Pick two days on the rankings page and see your keywords side by side: the rank bands of each day, how many keywords rank and sit in the top 10, your visibility and average position, and which keywords entered or left the top 10 or started or stopped ranking. The changes you made to your listing and your notes between the two days sit beside them. One button compares the day before your last listing update with today, and the comparison exports as CSV.",
      },
      {
        kind: "new",
        title: "Your top 10 share against your peers",
        text: "Under the Top 10 figure on the overview, Against peers draws the share of your keywords where you hold a top 10 place next to the same share for the apps that most often sit beside you in those results. When your line falls and theirs holds, the fall looks like your own; when most of your peers fall at least half as far as you, the search results of the market moved. A sentence under the chart says which, and you can see the peers it compares with.",
      },
      {
        kind: "new",
        title: "Organize apps into folders",
        text: "You can now create custom folders to group and categorize your apps on the dashboard. Assign apps to a folder from the app actions menu, filter your dashboard by folder or uncategorized apps, and manage your folders from the toolbar.",
      },
      {
        kind: "new",
        title: "On which competitors' pages the store recommends you",
        text: "On the competitors page of an App Store app, a new card says on how many of your competitors' pages the store recommends yours in its You Might Also Like list, with the place your app holds on each of those pages and the day it was first seen there. Only the pages of the App Store competitors you track are read, once a day, so the card never claims to cover the whole store, and a place is a guide rather than a ranking. The list starts filling from the day you update.",
      },
      {
        kind: "new",
        title: "Releases on the charts",
        text: "The rankings and visibility charts mark the day AsoBeast first saw a new version of your app, and can show your competitors' releases too.",
      },
      {
        kind: "new",
        title: "What your competitors did since yesterday",
        text: "The overview of an app lists what its competitors did since yesterday: a version they shipped, a day they gained far more ratings than usual, a keyword where they entered or left the top 10 and a keyword where they passed you. Each line links to the details, and the card stays away on a quiet day.",
      },
      {
        kind: "new",
        title: "Spikes in your store funnel",
        text: "The store funnel and the rankings chart mark the days when far more people than usual found your app or chose to get it.",
      },
      {
        kind: "improved",
        title: "What came before a rating drop",
        text: "When your rating falls, the alert and the action now name the release that came just before it, unless the rating was already falling. On the App Store they also list up to five other countries where you track keywords and your rating fell over the same days.",
      },
      {
        kind: "new",
        title: "Alerts when your store numbers jump",
        text: "With a connected store console, AsoBeast can tell you when far more people than usual find or install your app, and in which countries.",
      },
      {
        kind: "new",
        title: "Short descriptions for more Google Play results",
        text: "The search results of a Google Play keyword now also show the short description of apps you do not follow, as the store gave it when a keyword score last read their page, with that day beside it. The summary counts them too, and the keyword inspector shows the same line for the top 10 apps.",
      },
      {
        kind: "new",
        title: "Days without a daily run say so",
        text: "On the rankings page, in the keyword charts, in a keyword's position history, on an app's visibility chart and on the portfolio charts, the tooltip of a day on which your server did not run its daily checks now says No daily run that day. A day the checks ran and a keyword still has no position only says Not checked, so you can tell time the server was off from a check that failed. Days from before this update are not marked.",
      },
      {
        kind: "improved",
        title: "Rank alerts after a quiet day name the earlier check",
        text: "After a day without checks, a rank alert now says which earlier day it compares with, so a drop over two days does not read like a drop overnight.",
      },
      {
        kind: "improved",
        title: "No second search after a late run",
        text: "When a late daily run finishes its checks after midnight, the next run no longer searches those keywords again that day, which leaves more room for everything else.",
      },
      {
        kind: "improved",
        title: "Separate marks for price changes and releases",
        text: "Price changes now appear separately from new versions on the activity timeline.",
      },
      {
        kind: "improved",
        title: "The audit says when your in-app events go stale",
        text: "When App Store Connect is connected, the featuring readiness panel has an Event freshness row. It passes while an approved in-app event is running or the next one starts within 30 days, and otherwise says how long ago your last event ended or that one is still in review. Drafts and rejected events are named too, and a key that cannot read your events gets a clear note instead of a guess.",
      },
      {
        kind: "improved",
        title: "Keyword advice you can follow",
        text: "A keyword action now names the field and the words to add, and only fields where the keyword fits without a store policy or repeat problem. A keyword waits instead of getting advice while its rankings settle.",
      },
      {
        kind: "improved",
        title: "Coverage says when a subtitle was not read",
        text: "When AsoBeast could not read your App Store subtitle, the draft on the metadata page now lists the keywords it might hold as Subtitle not read instead of calling them not covered, a target keyword it might hold says the same, and the keyword coverage table marks the subtitle as not read instead of missing.",
      },
      {
        kind: "new",
        title: "Preview before you publish",
        text: "The metadata workbench now shows which listing actions a draft resolves or opens: keywords to add, keywords to move into a stronger field and text that breaks a store rule. An open or snoozed keyword action with room in a field can open the workbench with its words drafted, except in a keyword field App Store Connect manages.",
      },
      {
        kind: "fixed",
        title: "A restart no longer skips the day's rank checks",
        text: "When your server was off or restarting at the time the daily checks are due, AsoBeast now runs them as soon as it is back the same day, and never twice in one day. Schedules lost with the job queue's data come back by themselves within minutes. A day the server was off from start to end still has no checks, because a past search result cannot be read again.",
      },
      {
        kind: "fixed",
        title: "English (U.K.) subtitles in Australia and New Zealand",
        text: "The App Store shows its English (Australia) page in Australia and New Zealand when asked for English (U.K.), so the U.K. listing there held the Australian subtitle. It now takes the subtitle of your U.K. listing, read since the day before, and where there is none the subtitle stays unknown, so a keyword it could hold is not called uncovered. The Traditional Chinese listing in the United States now reads its own subtitle too.",
      },
      {
        kind: "fixed",
        title: "Steadier Action Center advice",
        text: "Tracking new keywords no longer reads as a visibility drop, a keyword that ranked in its last few checks is never suggested for removal, and alerts name the country the action is about. When the store stops listing your app or a country, or a store outage leaves too few days to judge, actions wait as they are instead of closing and coming back. The draft preview on the metadata page now counts actions that are open but waiting.",
      },
      {
        kind: "fixed",
        title: "Keyword advice that fits your listing",
        text: "Action Center advice no longer asks you to add words the App Store already matches for you, such as app, free, to or a plural of a word you have. Raising a keyword from the keyword field into the subtitle now says which words to take out of the keyword field, and the keyword stays on your list when you do. Words like sale or new in a Google Play title are a warning instead of an error unless they sit beside a number or a price word, and no advice counts free room in a keyword field AsoBeast has not seen yet.",
      },
      {
        kind: "fixed",
        title: "Actions that close and return for real",
        text: "An Action Center action now closes only after its rule has stayed quiet on two separate days, and an action that closed on its own or was confirmed fixed comes back only after its rule fires on two days in a row, so one failed check no longer closes an action and reopens it with an alert the next day. Actions about a keyword you paused, a country AsoBeast could not read or an app the store no longer lists wait as they are instead of closing as if they were fixed. A snooze that has run out ends in the next action run whatever its rule does, a dismissed action is kept while its rule keeps firing, and two pages whose names differ only in capitals no longer stop a workspace's actions from updating.",
      },
      {
        kind: "fixed",
        title: "Advice that keeps the words your keywords need",
        text: "Action Center advice now leaves out only articles and short joining words such as a, the, of, to and with, so every word of do not disturb or off road is advised instead of being dropped. A keyword that already ranks in the top three is no longer advised, and a keyword whose words already sit across the title and subtitle of one localization gets no push. In languages written without spaces, a word your title already holds is no longer advised again. A Google Play title that is your app's own name, such as Free Fire, is no longer marked as a policy error. For up to two weeks after AsoBeast last advised moving a keyword's words out of the keyword field, the advice to add them back waits for that change to go live.",
      },
      {
        kind: "fixed",
        title: "Action Center rules that judge on what they know",
        text: "A drop in a market after you changed that market's own listing now opens the action that ties the drop to your change, instead of calling it unexplained. A market no longer looks behind because one check was missed, and a competitor overtake is judged from the last positions that were really checked. When a rule has too little data to judge, such as a keyword to retire that has fewer than 30 checks and has not ranked lately, or an app with too few reviews, its action waits as it is instead of closing and coming back. The result of a finished action no longer reads a missed check as a fall. When the store listed fewer results than usual for a keyword to retire, its action now says how far the checks could look, and a keyword with no score yet is no longer called low volume.",
      },
      {
        kind: "fixed",
        title: "Competitor names stay out of keyword advice",
        text: "Action Center advice no longer asks you to put another app's name into your listing when the search results show whose name it is: a keyword that one of the first three apps in its results is named after now reads as a competitor brand, unless several unrelated apps share the word. A name written joined or apart, such as e-Devlet and edevlet, now counts as your own name, and a word you track with and without accents, such as Türkiye and Turkiye, raises one action instead of two.",
      },
      {
        kind: "fixed",
        title: "A sturdier Action Center run",
        text: "Each app is now saved on its own, so one app that cannot be saved no longer holds back the others, and the alert for a new action goes out before the run records its time, so a failure there cannot swallow it. Actions about listing text wait while the store no longer lists the app, as the other actions already did, and actions that compare rankings between days wait while the store changes how it searches, instead of reading that shift as your doing. An explanation is dropped when its action starts or stops waiting, and text written by other developers can no longer steer it.",
      },
      {
        kind: "fixed",
        title: "Listing advice that fits when markets share a listing",
        text: "When several App Store markets read the same listing, the Action Center now plans their keyword advice together, so two actions no longer ask for the same free characters. On Google Play it offers the long description when the short one is already spoken for.",
      },
      {
        kind: "fixed",
        title: "Actions close only when they should",
        text: "An action no longer resolves on a single check after it was paused, snoozed or reopened, and an action about a market you stopped tracking now clears on its own instead of staying open.",
      },
      {
        kind: "fixed",
        title: "Fewer competitor names in listing advice",
        text: "The Action Center recognizes more competitor brands on its own, such as a publisher that fills the top of a search or a brand typed in another alphabet, and no longer advises adding them to your listing. Spellings of one keyword that differ only by accents are judged together.",
      },
      {
        kind: "fixed",
        title: "Drops that last stay on your list",
        text: "A rank, conversion or rating drop that does not recover now stays in the Action Center for up to four weeks for rankings and six for conversion and ratings, instead of resolving after about two weeks. A drop is blamed on a change of yours only when it began right after that change.",
      },
      {
        kind: "fixed",
        title: "Review and conversion actions you can trust on thin data",
        text: "Actions about ratings, review themes, custom product pages and conversion now wait when there is too little data to judge, report one complaint once, and compare like with like.",
      },
      {
        kind: "improved",
        title: "Times in your own time zone",
        text: "Times across the app, such as when the next run starts, when a store last synced and when an alert happened, now read in your own time zone with the difference from UTC beside them, and dates follow your time zone too: when your trial ends or your plan renews, when a token expires, when a review was written and when an app was last updated. Hover any time to see it in UTC. The alerts page groups alerts by your own day. Chart days, check days and change days stay in UTC, as the daily run counts them, and say so where they sit beside a local time.",
      },
      {
        kind: "new",
        title: "Choose your time zone and clock",
        text: "Settings has a new Time zone and clock section. Keep the time zone of your browser, read every time in UTC so your whole team sees the same clock, or pick any time zone you think in. Choose a 12 or 24 hour clock too: if your browser uses a 24 hour clock, times now read that way on their own. Your choice is saved with your account and follows you to every browser. Days, emails and exports stay in UTC.",
      },
    ],
  },
  {
    version: "2.1.0",
    date: "2026-12-02",
    title: "Help me write it",
    summary:
      "The metadata page helps you write the next version of your listing before it ships.",
    changes: [
      {
        kind: "new",
        title: "Draft your next listing",
        text: "The metadata page has a Draft mode: write the next title, subtitle, keyword field and description beside the live ones and see, right beside the fields while you type, how many tracked keywords the draft covers against the live listing, which ones it would newly cover, which ones it would lose, and which words are wasted. The draft is kept in your browser, and while you type its text goes to your AsoBeast server to work out that coverage, never to the stores. Each changed field shows the live text under it with a Revert button, words repeated from the title or subtitle are named on one line and leave the keyword field with one press, and every reset can be undone. Copy it out for App Store Connect or Play Console, and save the keyword field through its usual editor.",
      },
      {
        kind: "new",
        title: "See your listing the way the store shows it",
        text: "The overview and the draft show your listing as a search result and as a product page, light or dark, on a smaller and a larger iPhone. When a title or subtitle is too long, the preview estimates where the store cuts it and says after which words, and under each draft field you see the words search reads.",
      },
      {
        kind: "new",
        title: "Target keywords for each language",
        text: "At the top of a draft, pick what each App Store language should rank for: one keyword for the title, two for the subtitle and up to seven more, or press Use top 3. Picking a keyword you do not track yet starts tracking it in every country that reads that language, and the draft shows which targets it covers. Saved targets fold into one line until you edit them.",
      },
      {
        kind: "new",
        title: "Where each keyword belongs",
        text: "Every target keyword now says where it fits best: the title, the subtitle, the keyword field, or nowhere, with the reason in one sentence, such as strong popularity and a rank you can improve. Apply suggestions puts your targets in that order, ready to save.",
      },
      {
        kind: "new",
        title: "The average of your new ratings",
        text: "The ratings history on the reviews page now shows what your new ratings average beside your overall average, as a weekly line and in a sentence for the chosen range, so you see whether the last release pulls the average up or down long before the overall figure moves. It works on both stores: on the App Store from the average and the number of ratings, and on Google Play from the number of ratings at each star that the store reports every day. The ratings goal also says where the current mix of new ratings takes you on the App Store.",
      },
      {
        kind: "new",
        title: "How competitors' new ratings compare",
        text: "On the reviews page, a second sentence now says what the middle one of your tracked competitors' new ratings averages over the same range, and whether it is above or below yours. It shows once at least three competitors have enough new ratings to compare, so one outlier never stands for the rest.",
      },
      {
        kind: "new",
        title: "Share a chart as a card",
        text: "The rankings chart, the visibility chart and a keyword's position history now have a Share button that makes a card ready to post: your app's icon and name, a headline such as how far your average rank moved, the chart and the dates. Pick a wide, square or tall size and a paper, night, dusk or sunrise look, turn the change or the app off, then copy or download it. Every card carries a Tracked with AsoBeast line with the AsoBeast address.",
      },
      {
        kind: "new",
        title: "Where ranking apps put the keyword",
        text: "The search results of a keyword now say where each app puts it: in the title, the subtitle, both, split between them, or neither. On the App Store, subtitles come from the listings AsoBeast captures for your apps and competitors, so any other app is judged on its title alone, and a competitor in the top 10 without the keyword in either is marked as an outlier. On Google Play the same works with the short description, which AsoBeast knows for your apps and competitors from their captured listings. The summary counts how many of the top 10 hold it in the title, and in the subtitles or short descriptions AsoBeast knows.",
      },
      {
        kind: "new",
        title: "See which words your description repeats",
        text: "The description on the metadata page now counts its words and lists the words and phrases it repeats most, with the keywords you track marked and a button that shows each one in the text. On the App Store a short note explains why the description does not help you rank, and on Google Play the card says how many of your tracked keywords it holds. The same list appears under the description of a draft. Common words such as and, with and for are left out in English and in 24 other languages, including Russian, Ukrainian, Korean, Arabic and Japanese, and Malay uses the Indonesian list. Keyword ideas and review phrases skip them in those languages too.",
      },
      {
        kind: "new",
        title: "The Action Center reads every market's listing",
        text: "Store rule problems and keywords no field covers are now found in the listing of every market you track keywords in, not only your home market. A store rule problem in text that several markets share is listed once, and each action opens the metadata page of its market.",
      },
      {
        kind: "improved",
        title: "Market fixes are measured in their market",
        text: "When you mark a store rule problem in another market's title, subtitle, short description or description as done, its trend and outcome now count the problems left in that market's listing, day by day, instead of following your home market's audit score.",
      },
      {
        kind: "improved",
        title: "Near the top 10 in every market",
        text: "The Action Center now spots a keyword sitting just outside the top 10 in any market you track, not only your home market, when that market's listing holds it only in a weak field. The suggestion opens the metadata page of its market, and the five such suggestions an app gets are shared across its markets.",
      },
      {
        kind: "fixed",
        title: "A search that lists no apps says so",
        text: "When a store lists no apps at all for a keyword you track, its position now reads No apps instead of more than 200: in the keywords table, on the rankings page with its chart and movers, in the position history, the search results sheet, the discovery list and the keyword breakdown. Pointing at it explains that the store lists no apps for this search. A rank alert and the weekly digest say the same when this happens to a keyword that used to rank. Checks from before this update keep the number they were stored with.",
      },
      {
        kind: "fixed",
        title: "A scheduled plan change shows in Settings",
        text: "When you move to a smaller plan in the billing portal and the change waits for the end of the period, the Plan section in Settings now names the plan you switch to and the day it starts, instead of saying the current plan renews.",
      },
      {
        kind: "fixed",
        title: "A declined card says so at the top",
        text: "When the card on a free trial is declined at the end of the trial, the bar at the top of every page now says the card was declined and links to billing in Settings, where you update the card in the billing portal, instead of asking you to choose a plan again.",
      },
      {
        kind: "fixed",
        title: "No false parsing alarm when the store was never reached",
        text: "When every proxy was resting or the network failed before the store answered, the store check called it broken parsing and could show the breakage banner. It now records that the store could not be reached, which raises no banner.",
      },
      {
        kind: "fixed",
        title: "Collection resumes soon after a proxy account is fixed",
        text: "A proxy provider that refuses requests because of the account, such as a plan that ran out or credentials it no longer accepts, used to bench its addresses for up to a day. They are now tried again every few minutes, so collection resumes shortly after the account is put right.",
      },
      {
        kind: "fixed",
        title: "An app in its own language keeps that language",
        text: "In a storefront that defaults to English, such as Poland, an app written only in the local language used to have its listing called English (U.K.), and its audit could not open the listing in the local language. After its next refresh, the keyword field editor, the audit, the draft and the description word list use the language the listing is written in. A keyword field you saved under English (U.K.) stays where it is.",
      },
      {
        kind: "fixed",
        title: "An English app added from another country keeps English",
        text: "An app whose listing is only in English, added from a country whose store speaks another language such as Germany, France or Japan, used to have its listing called by that country's language, with a keyword field box in a language the app does not have. After its next refresh the keyword field editor, the audit and the draft call it English.",
      },
      {
        kind: "fixed",
        title: "A Polish app added from Germany stays Polish",
        text: "An app written only in a language its store country does not offer, such as a Polish app added from Germany, used to have its listing called by that country's language. After its next refresh it is called by the language it is written in. If you import your keyword fields from App Store Connect, AsoBeast now also names the exact language your listing uses there, such as English (U.S.) in Germany, so your imported field is the one the editor shows first.",
      },
      {
        kind: "fixed",
        title: "Czech, Norwegian and Danish apps keep their language",
        text: "An app written only in Czech, Norwegian or Danish and added from its own country used to be called English (U.K.), with an English keyword field. After its next refresh it is called by the language it is written in. A listing that is half English and half Arabic in the United Arab Emirates now stays English.",
      },
      {
        kind: "fixed",
        title: "Native listings missed at import arrive on their own",
        text: "When the store did not answer one of an app's native language pages during an import, the app used to start without it, and an app written only in that language was called English until the next day. Those pages are now read again in the background within minutes, and the app is called by its language once they arrive. A subtitle that arrives late is no longer listed as a change, and a Russian page in Ukraine that only repeats the Ukrainian one is no longer added as a Russian listing. A Russian listing added that way before stays until you remove it.",
      },
      {
        kind: "fixed",
        title: "Apps without ratings show no rating",
        text: "An App Store app nobody has rated yet used to show a rating of 0.0, graded poor, and failed the rating check of the audit. It now shows no rating, like a Google Play app without ratings. An Apple Arcade game no longer shows as Free after its next refresh.",
      },
      {
        kind: "fixed",
        title: "A missing app names its country",
        text: "When you track a competitor or import an app that the store does not sell in your home country, the message now names that country, such as Pakistan. A competitor suggested from another country is added in your home country, so it can be missing there.",
      },
      {
        kind: "fixed",
        title: "Right to left keywords read correctly",
        text: "A keyword written right to left, such as Hebrew or Arabic, used to show with its quotation marks and position the wrong way round in the first positions and first results of a new app. It now keeps its place in the line.",
      },
      {
        kind: "fixed",
        title: "A passing gap in App Store results is not a drop",
        text: "The App Store search sometimes answers a shorter list for the same search. When it leaves out an app you track that ranked in the top 100 the day before, the rank check now searches once more and keeps the second answer when it leaves out fewer of those apps, so most passing gaps no longer show as a fall.",
      },
      {
        kind: "fixed",
        title: "Keywords stop at a sentence end",
        text: "Keywords picked from your listing no longer run across an exclamation mark, a question mark, a semicolon, a bullet, a middle dot or a dash between spaces, so daire sat! Türkiye in a Turkish listing gives sat and türkiye, never sat türkiye. A hyphen inside a word such as Wi-Fi still keeps the word together. Keywords tracked before stay until you remove them.",
      },
      {
        kind: "fixed",
        title: "Keywords picked from a listing read as written",
        text: "Keywords picked from your listing never join the words on either side of a skipped word, so a Korean subtitle no longer gives phrases it does not hold. Common words in Romanian, Polish, Italian, Finnish, Korean, Arabic, Greek, Hebrew and Malay are skipped, web addresses are no longer split into words, and a Turkish suffix after an apostrophe is dropped. Keywords tracked before stay until you remove them.",
      },
      {
        kind: "fixed",
        title: "Google Play reviews in more languages",
        text: "In a country with several languages, such as Belgium, Canada or Switzerland, Google Play reviews used to be read in one language only, so most reviews were missing. They are now read in each language of the country, up to four; a country with more, such as India, is still read in one. The earlier reviews of a newly read language are added without review alerts.",
      },
      {
        kind: "new",
        title: "Languages still on their way",
        text: "When the store is too slow to answer some of an app's languages, the App Store localizations section of the metadata page now says more may be on their way and adds any the app ships on its own once they arrive.",
      },
      {
        kind: "new",
        title: "Why the proxy provider refuses",
        text: "The capacity page in the admin area now says when the proxy provider is turning requests away and why, from the answer it gave: a plan or quota that ran out, credentials it does not accept, or the status it refused with.",
      },
      {
        kind: "new",
        title: "Ideas from a keyword row",
        text: "The menu of a tracked keyword has an Ideas item that opens suggestions for that keyword in its market. Find ideas runs a deep search on it, you tick results to track several at once, and Select top 5 ticks the first five you do not track yet.",
      },
      {
        kind: "fixed",
        title: "Could not be reached means what it says",
        text: "When Google Play could not be reached for an app or a search whose name holds a word such as consent, the import or check said the store turned the request away. It now says Google Play could not be reached, and the server waits about half a minute before it tries that way again, not half an hour, and longer only while the failures go on.",
      },
      {
        kind: "fixed",
        title: "Search results and the back button",
        text: "Back now closes the search results of a keyword and keeps you on the keywords page. When the newest search of a keyword found no apps, its search results say so above the last day that had results, and a Google Play search that lists no apps now reads No apps instead of a position past 200.",
      },
      {
        kind: "fixed",
        title: "Steadier actions, reviews and messages",
        text: "An app no longer shows more pushes into the top 10, keywords to prune or review themes than their limit, because an open or snoozed action keeps its place until it closes. New reviews in the languages already read arrive even while a newly added review language cannot be read yet. Error messages in the import and add dialogs are read out by screen readers, Try again keeps keyboard focus on the page, and the delayed run notice no longer pushes the page down after it loads.",
      },
      {
        kind: "fixed",
        title: "Visibility holds still during a run",
        text: "While the daily run was still checking an app's keywords, visibility could jump well above both yesterday's figure and the one the run ended on, most of all on the first run after an import. A keyword the run had not reached yet counted with its popularity of the day before, or as barely searched when it had no popularity then. Every keyword now counts with its latest popularity, so the run reaching a keyword changes only its position, not how much it counts.",
      },
    ],
  },
  {
    version: "2.0.0",
    date: "2026-11-10",
    title: "AsoBeast 2",
    summary:
      "Every screen now opens with what moved and what to do next, and the keyword inspector looks up any keyword in any country without tracking it.",
    changes: [
      {
        kind: "new",
        title: "Inspect any keyword",
        text: "Keyword inspector in the sidebar reads any keyword in any country straight from the store, without tracking it: the top 50 apps, the autocomplete, popularity, difficulty and opportunity, and how strong the top ten are. Each keyword you inspect lands on a map beside the others, its store suggestions inspect in one click, and the next inspection of the same keyword shows what changed since.",
      },
      {
        kind: "new",
        title: "A ratings goal",
        text: "Pick the average you want the store to show and the number of days, and the Reviews page says how many five-star ratings it takes to get there and how fast they need to come.",
      },
      {
        kind: "new",
        title: "The audit reads nominations and promotional text",
        text: "When App Store Connect is connected, the featuring readiness panel answers two more rows: whether a featuring nomination is submitted ahead of its publish window, and how many of your localizations carry promotional text. Where the connection cannot read them, has not refreshed them in a few days, or has lost the app, the rows say so instead of guessing.",
      },
      {
        kind: "fixed",
        title: "Play installs finds more search terms",
        text: "Google writes most search terms under explore traffic rather than search, and the column used to read only search, so months could look empty that never were. It now reads both, while the placeholders Google writes when it names no term stay out of the column.",
      },
      {
        kind: "new",
        title: "In-app events, featuring and badges in the feed",
        text: "The changes feed now also notices what the store itself adds around an app: when in-app events appear or disappear, when the app enters or leaves a featured story and when an Editors' Choice badge is gained or lost, for your apps and your competitors alike. Each row carries what changed with it, so an event keeps its name, kind and dates and a story keeps its title, even when the store names nothing.",
      },
      {
        kind: "improved",
        title: "Fields the store does not search say so",
        text: "On the metadata page, a field the App Store does not search is now labelled next to its name, so you know not to spend keywords there.",
      },
      {
        kind: "improved",
        title: "An empty month says so",
        text: "When the newest monthly report names no search term on any source, the column now states that fact with the month, instead of leaving a row of unexplained dashes.",
      },
      {
        kind: "improved",
        title: "A dashboard that starts with what moved",
        text: "The dashboard now opens with one sentence about the keywords that climbed and fell over the days you choose, then your visibility across every app as one figure. Pick the last 7, 30 or 90 days beside Import app and the sentence, the changes on the four figures, the keyword movers and the chart follow it, and each figure draws its own chart when you select it. Your keyword movers sit beside the next things to do, your apps are a table with a trend line each (the cards are one click away), and your latest alerts sit beside listing changes, where a run of version updates is folded into one line.",
      },
      {
        kind: "improved",
        title: "See which app moved on the dashboard",
        text: "The dashboard chart is one line for every app, so a dip never said which app caused it. A list beside the chart now breaks the figure down by app, largest change first, and selecting an app draws the chart for that app alone. Point at a day to read the apps that moved most on it and the listing changes you made that day, which are also marked on the chart. The sentence under the title starts with what the last run changed, keyword movers open on the same and name the app of each keyword, the top 10 chart splits your keywords into rank bands, and the app table now follows the range you pick instead of always showing seven days.",
      },
      {
        kind: "improved",
        title: "An app overview that leads with what matters",
        text: "The overview of an app now opens with four figures: visibility, share of voice, keywords in the top 10 and the store rating. Select any of them to draw its chart. The visibility chart shows the range before as a second line and marks the days your listing changed, with a link to what each change did. Keyword movers sit right under it with a small line of each keyword's last 30 days, followed by the keywords closest to the top 10, the next things to do and how many tracked keywords each part of your listing covers. The store funnel shows a trend line under each number, category ranks and ratings by market follow as reference, and the app's own icon now sits beside its name on every page.",
      },
      {
        kind: "improved",
        title: "Daily pages that open with what moved",
        text: "Alerts, Rankings, Reviews, Competitors, Top charts and Changes now each open with one sentence about what changed since your last look, and show it the way the dashboard does. Alerts is one list grouped by day with the size of each move beside its sentence. Rankings has a row per keyword under the chart with today's position, the move and the best and average position, plus a By day view. Reviews draws the rating and the ratings gained as charts, lists the average rating per app version and keeps the reviews in one list with a switch for what needs a reply. Competitors ranks you against every competitor by visibility and counts the keywords you lead and trail on. Top charts lists your apps and competitors with their place in every chart and shows how much of each chart moved. Changes marks each listing change on a visibility chart and reads its effect after 7, 14 and 28 days in one table.",
      },
      {
        kind: "improved",
        title: "Work pages that say where to start",
        text: "The Action Center opens with the one action that matters most, its steps and a button to the page where you fix it, and every action in the queue says why it is there in its own numbers. The audit leads with your score, how it moved since last week and what the top fixes are worth. The metadata page counts the work left in one line and shows how many tracked keywords each field carries. Setting up an app keeps its three steps and the button that completes the setup in view while you scroll.",
      },
      {
        kind: "improved",
        title: "Settings, integrations and lookups you can scan",
        text: "Settings and Integrations put each action at the right of its panel and say their facts in plain text: how many stores are connected, how many days of store data each app has and where the daily request budget goes. The keyword inspector shows each score with a line in its grade colour and its value at the previous inspection, and says in one sentence whether a keyword is worth going after. What's New shows one line per change that opens when you press it and folds every release you have read.",
      },
      {
        kind: "improved",
        title: "Simpler sign in and sign up pages",
        text: "Sign in, create account, password recovery and the pages your email links open now share one calm centred layout with larger buttons. Every password field on these pages has a button to show what you typed, and the password rule is one short line that turns into the error when a password is too short. On the hosted service, create account now shows the steps of signing up above the form, so you see what comes next.",
      },
      {
        kind: "improved",
        title: "Larger text, the brand orange back and calmer empty states",
        text: "Text, buttons and the sidebar are a step larger, so a long session is easier on the eyes. Orange marks what you select and what is yours, such as the page you are on, your app in search results and your default language, warnings turn yellow so they never look like the brand, and blue is left to charts. A chart, a list or a page with nothing to show yet says so in one centred sentence without a box around it, and the alerts on the dashboard show the size of each move instead of a word on every line.",
      },
      {
        kind: "new",
        title: "Press a keyword to see everything about it",
        text: "Pressing a keyword in the keywords table opens a sheet beside it: its position and what changed since yesterday, its scores and where each one comes from, the reason behind every insight, the position history with the days your listing changed, the top 10 search results with you and your competitors marked, and where the phrase sits in your listing. The keyword's menu is at the top of the sheet beside arrows that step to the previous and the next keyword, and a copied link opens the same sheet. The line in the Last 7 days column now opens the position history, and every button shows a hand when you point at it.",
      },
      {
        kind: "improved",
        title: "One place to find new keywords",
        text: "The Discovered tab of the keywords page now holds everything that proposes keywords: the discovered list, Suggestions and Keyword combinations. The discovered list reads like the tracked table, with the position in a chip and a meter under each score, and you can sort it by any column, search it and select every row at once. Suggestions sit in columns with the Track button beside each phrase, Keyword combinations says how many phrases you do not track yet, and What search reads can be folded away and stays that way. On the tracked table the bar for selected keywords only offers what applies, the filters you use most come first, and a keywords page without keywords links straight to finding some.",
      },
      {
        kind: "improved",
        title: "A keywords page that gets to the numbers",
        text: "The keywords page now fits its controls on one row: the tracked and discovered lists, a market menu with the keyword count of each market, the table or map switch and Add keywords. One sentence under it says how many keywords moved up and down since yesterday. Every filter sits behind one Filters button, and the table shows more at a glance: the position is a chip that turns green in the top 3, a Change column says how far each keyword moved since yesterday and names the ones that dropped out or entered the results, with one press beside the search to see only what moved, fell or was lost, a line draws the last 7 days beside the weekly change, the icons of the three apps that rank highest sit in their own column and open the search results when pressed, and a footer counts how many keywords moved. For an App Store app the default columns fit a small laptop without scrolling sideways, and each row keeps one menu at its right edge for search results, tags, scoring and pausing. Tags, Source and Volatility are hidden until you turn them on under Columns, and the note about comparing the two stores moved to the info button beside Popularity. Suggestions and Keyword combinations take one line until you open them.",
      },
      {
        kind: "improved",
        title: "A calmer, sharper look",
        text: "AsoBeast has a new typeface, warmer neutral colours and flatter panels with fine borders. Numbers line up in columns and labels are easier to read.",
      },
      {
        kind: "new",
        title: "Reveal column",
        text: "A Reveal column on the keywords table shows how many letters a shopper types before the store suggests a keyword and where it appears in the suggestions. It is hidden by default and can be turned on from the column menu.",
      },
      {
        kind: "improved",
        title: "The audit now sees preview videos",
        text: "The audit reads the App Store page itself, so the preview video factor is scored for App Store apps instead of being left unmeasured. A listing without a preview sees the gap in its plan. An app without a preview video scores about three to four points lower the next time the audit runs, and a score close to a grade line can drop a grade.",
      },
      {
        kind: "new",
        title: "Featuring readiness on the audit page",
        text: "The audit page for an App Store app now carries a featuring readiness checklist beside the score: whether the store page shows a preview video and lists an in-app event, next to what the audit already measures about ratings, updates, localizations and screenshots. A row the data cannot answer reads Not measured, and the footer shows how many featured stories and whether the Editors' Choice badge is on the page, together with the day that page was read.",
      },
      {
        kind: "new",
        title: "Say why you leave, if you like",
        text: "Deleting a workspace now asks, without insisting, why you are leaving, from a short list. Prefer not to say is the default. Once the workspace is erased, only the answer and a few counts are kept, with nothing that names you or the workspace.",
      },
      {
        kind: "fixed",
        title: "Positions say how far the store looked",
        text: "When your app is not found for a keyword, the position now shows how far that day's check looked, up to 200 apps, such as more than 30 on Google Play, instead of always saying more than 200. Google Play's search usually lists about 30 apps, so the old number promised a deeper look than most checks could make. A search that lists no apps at all still shows more than 200, and checks from before this update keep the number they were stored with.",
      },
      {
        kind: "fixed",
        title: "A full list when you search the App Store",
        text: "Searching the App Store by name when you import an app or add a competitor lists as many apps as you asked for, in close to the order your positions are checked in.",
      },
      {
        kind: "improved",
        title: "Calmer notices, errors and messages",
        text: "The bar that tells you about a trial, a paused plan or a suspended workspace is now one quiet line with its link beside the sentence, and it turns amber when three days of a trial are left. A page that is not found or fails to load says so the same way everywhere, with one button to carry on. A message about something that failed can be closed, and messages no longer cover the setup checklist button.",
      },
      {
        kind: "improved",
        title: "Emails that look like the app",
        text: "Account, billing and alert emails now use the same typeface, colours and shapes as the app, in light and dark. Links are plain underlined text, so the orange button is the one thing that stands out. Nothing an email says has changed.",
      },
      {
        kind: "improved",
        title: "Track several suggestions at once",
        text: "On the keywords page, tick the suggestions you want and track them together with one button, instead of pressing Track on each. Phrases you already track have no tick, and switching the source or the market starts a fresh selection.",
      },
      {
        kind: "fixed",
        title: "Keyword figures that agree after a partial run",
        text: "When a daily run missed some keywords on the first day of the range you look at, the keywords in the top 10 and the visibility change used to count those keywords as not found, while the keyword movers already compared them with the day next to it. On the dashboard and the app overview, the keyword movers, the keywords in the top 10 and the visibility change now compare each keyword with the same earlier check when it has one on that day or the day next to it, so a keyword already in the top 10 is no longer counted as a new entry. While today's run is still checking your keywords, a keyword it has not reached yet now counts with its position of the day before, so the keywords in the top 10 and visibility no longer dip every morning and match the keywords page.",
      },
      {
        kind: "new",
        title: "Send keywords to your keyword field",
        text: "Select keywords on the keywords page of an App Store app and choose Add to keyword field. The metadata page opens on the right language with those keywords added after the ones already in the field, ready to review and save. Keywords already in the field are not added twice, and only what fits in the 100 characters is taken along.",
      },
      {
        kind: "fixed",
        title: "Imports while the server is busy",
        text: "Importing an app, adding a competitor or refreshing a listing on Google Play used to wait 20 seconds and then fail while the daily collection kept the server busy. Part of the server's capacity now stays free for what you are waiting for, so these usually go through at once, and when that part is taken too you are told within a few seconds how long to wait before trying again.",
      },
      {
        kind: "fixed",
        title: "A failed import says why",
        text: "When the App Store or Google Play does not cooperate, an import, a new competitor or a refresh now says what happened: the store took too long, turned the request away, could not be reached or changed its page. If the server itself was too busy to ask the store, the attempt no longer counts toward your daily limit.",
      },
      {
        kind: "improved",
        title: "Your first numbers come sooner",
        text: "After you import an app or track new keywords, their first positions and scores are now collected ahead of the daily collection still in progress, instead of waiting behind it.",
      },
      {
        kind: "improved",
        title: "Imports wait out a busy moment",
        text: "When the server is briefly too busy to reach a store, importing an app or adding a competitor now waits the few seconds it was asked to and tries once more by itself, with a line saying so, instead of asking you to press the button again.",
      },
      {
        kind: "fixed",
        title: "Similar apps in the store's own order",
        text: "Competitor suggestions for an App Store app now come from the store's You Might Also Like section, in the order the store shows it, instead of opening with the developer's other apps. Keyword suggestions from similar apps improve the same way.",
      },
      {
        kind: "improved",
        title: "Thirty days on the keywords trend",
        text: "The trend column of the keywords table can now show the last 30 days instead of the last 7. Open Columns and pick the window; the line, the change beside it and the sort follow, and the choice stays in the page address. A day with no ranked check now leaves a gap in the line instead of a slope, and a row with too few ranked checks says so in words.",
      },
      {
        kind: "fixed",
        title: "Rating chart labels you can read",
        text: "When an app's rating barely moved, the average rating chart could print the same label twice and place its lines between the values they named. Each line now sits on a tenth of a star and says which one, never twice.",
      },
      {
        kind: "fixed",
        title: "No competitor names in your listing advice",
        text: "The stores do not allow other apps' names in your title, subtitle or keyword field, yet a keyword marked as a competitor's brand could still be suggested for them. The Action Center, the audit, the keyword field suggestion, the drafts and the overview now leave such keywords out, while you keep tracking where you rank for them. Mark a keyword generic if it is not really a brand.",
      },
      {
        kind: "fixed",
        title: "Words in different fields count on the App Store",
        text: "The App Store finds a search when all of its words are in the title, subtitle and keyword field of one language of your listing, in any order; words from two languages do not add up. A keyword like that no longer reads Not in listing or counts as not covered; the metadata page marks it Words split, since the whole phrase in one field may still rank higher. Google Play keeps looking for the whole phrase.",
      },
      {
        kind: "fixed",
        title: "Every dashboard app shows its store",
        text: "In the By app list on the dashboard, a long app name could push the store and country out of sight, so the same app on both stores looked like two identical rows. The store and country now always stay visible, and the full name shows when you point at it.",
      },
      {
        kind: "fixed",
        title: "Visibility with one decimal",
        text: "Visibility and its changes now always show one decimal, so a change reads 15.2 to 20.0 rather than 15.2 to 20, and the rating, conversion and audit figures in the Action Center keep one precision on both sides of a change.",
      },
      {
        kind: "fixed",
        title: "Action Center keys and bulk changes",
        text: "Pressing s or Shift D on an action now opens its menu on the snooze options or on Dismiss, as the shortcuts list says. Selecting every action shown and pressing Done, Snooze or Dismiss now changes all of them, however many the queue shows, where more than one hundred used to change nothing.",
      },
      {
        kind: "fixed",
        title: "Whole words in the suggested keyword field",
        text: "The suggested keyword field used to drop the last letter of English words ending in s, so focus became focu and news became new. It now keeps every word as you track it and writes the singular only when you track that singular too, and the keyword field check no longer calls news a plural of new.",
      },
    ],
  },
  {
    version: "1.16.1",
    date: "2026-11-08",
    title: "Clearer sign up and billing",
    summary:
      "Signing up and paying now say exactly what you agree to and what you will be charged, and a trial that cannot run never costs you anything.",
    changes: [
      {
        kind: "improved",
        title: "Terms at sign up",
        text: "Creating an account now names the Terms of Service and the Privacy Policy, and both are linked from the sidebar and the plan page.",
      },
      {
        kind: "improved",
        title: "What you pay, stated in full",
        text: "The plan page and the trial emails now state the price, the billing period, that tax is added and that the plan renews until you cancel.",
      },
      {
        kind: "fixed",
        title: "No charge when a trial cannot start",
        text: "A card or email that already had a free trial is no longer charged by surprise. The trial is cancelled, nothing is charged, and you are told why and offered a plan.",
      },
      {
        kind: "fixed",
        title: "A reminder three days before the first charge",
        text: "The reminder before your first charge now arrives at least three days ahead, and its subject says how long is left.",
      },
      {
        kind: "fixed",
        title: "Deleting a workspace stops the next charge",
        text: "Asking to delete a workspace now stops any further charge on a paid plan as well as on a trial, and cancelling the deletion starts the renewal again.",
      },
      {
        kind: "fixed",
        title: "AI analysis of your icon and screenshots",
        text: "The AI analysis no longer fails now and then because the images could not be loaded, and every AI feature has more room to think before it answers.",
      },
      {
        kind: "fixed",
        title: "The plan page on a weak connection",
        text: "When the plan page cannot load your plan or the prices, it now says so and lets you try again, instead of showing an offer or a checkout that may not apply to you.",
      },
    ],
  },
  {
    version: "1.16.0",
    date: "2026-11-03",
    title: "Find new keywords and know what changed",
    summary:
      "AsoBeast now finds the keywords your app already ranks for, shows where competitors beat you and lists what the daily run noticed on one page. Each update is explained in plain words, and connecting App Store Connect or Google Play comes with a guide for every step.",
    changes: [
      {
        kind: "new",
        title: "What's New",
        text: "A What's New item at the bottom of the sidebar opens this page, and a red dot on its icon tells you when there is an update you have not read yet.",
      },
      {
        kind: "new",
        title: "Setup checklist",
        text: "A small pill at the bottom right of every page counts what is left to set up, such as a second market, a competitor or an alert, and opens a list that links straight to each step and to features worth knowing beside it. Tell AsoBeast what you want to get done and the list starts with what matters most. Hide it for your workspace and bring it back under Settings.",
      },
      {
        kind: "new",
        title: "Setup guides for store connections",
        text: "Each store card on the Integrations page links to a step by step guide that walks you from an empty console to a working connection.",
      },
      {
        kind: "new",
        title: "Opportunity map",
        text: "Switch the keywords page to Map to see every keyword placed by popularity and difficulty, sorted into quick wins, keywords worth fighting for, easy pickings and low priority. Press a zone to show only its keywords in the table.",
      },
      {
        kind: "new",
        title: "Insights and totals on the keywords table",
        text: "Each keyword can carry up to two short verdicts, such as Dropping, Page 1 close, Beatable or Not in listing, and the last row of the table adds up the keywords you are looking at: how many rank, their average position and their average popularity and difficulty.",
      },
      {
        kind: "new",
        title: "See which words your listing holds",
        text: "Inside each keyword on the keywords table, the words your title, subtitle or saved keyword field already hold are highlighted, each place in its own colour, and on Google Play the title and short description. Turn the highlights off under Columns.",
      },
      {
        kind: "new",
        title: "Chart the keywords you pick",
        text: "Tick keywords on the keywords table and press Show dynamics to see their positions as one chart above the list. The charted rows are highlighted, the chart follows the market you switch to, and a link with an open chart reopens it for whoever you send it to.",
      },
      {
        kind: "improved",
        title: "Where a dropped keyword last ranked",
        text: "A keyword that falls out of the search results now shows the position it last held beside its own, as long as it ranked within its last 60 checks, and pointing at it tells you the day it ranked there.",
      },
      {
        kind: "improved",
        title: "Rankings and movers by market",
        text: "The rankings report and its movers table follow the market pills at the top of the page, so All markets watches every storefront and one pill watches just that one.",
      },
      {
        kind: "new",
        title: "Brand and generic keywords",
        text: "Each keyword is marked as your own brand, a competitor's brand or a generic search. A B or CB badge sits after the keyword, a Type filter keeps one kind, the export carries the type, and the menu of a keyword lets you set it yourself when it reads wrong.",
      },
      {
        kind: "new",
        title: "Discovered keywords",
        text: "A Discovered tab beside your tracked keywords lists the searches your app already ranks for, or could rank for, that you do not track yet, with their popularity, difficulty and opportunity. Track one, the ones you tick or every ranked one at once, dismiss the ones you do not want, or switch on Auto-track ranked. The list is checked again every week.",
      },
      {
        kind: "improved",
        title: "Search keywords with or without accents",
        text: "The search box of the keywords table ignores accents, so cafe finds café and uber finds über.",
      },
      {
        kind: "new",
        title: "Keyword gaps, threats and where you lead",
        text: "A Gap analysis section on the competitors page lists the keywords a competitor ranks for and you do not, the gaps you can win now, the competitors closing in on you and the keywords where you lead. The overview sums them up in one line under the visibility chart.",
      },
      {
        kind: "new",
        title: "Share of voice",
        text: "The visibility card shows what part of the visibility you and your tracked competitors hold together is yours, with and without brand keywords, and the visibility chart switches between visibility and share of voice.",
      },
      {
        kind: "new",
        title: "Alerts page",
        text: "An Alerts item in the sidebar lists what the daily run noticed in the last 30 days, such as rank moves, rating drops and listing changes, even if you never set up an alert. Filter it by app or by kind, search it, and a dot on the sidebar item tells you something arrived since your last visit.",
      },
      {
        kind: "new",
        title: "Essential alerts from the first day",
        text: "When your AsoBeast can send email, the owner of a new workspace gets an email alert for the changes that matter most once its first app is checked. Every email alert and webhook lists its rules with a switch for each and can set its own rank drop threshold, and the daily report starts with the biggest moves.",
      },
      {
        kind: "new",
        title: "Rating drop and review spike alerts",
        text: "Get told when the rating of your app falls by as much as you choose, and when far more reviews than usual arrive on one day.",
      },
      {
        kind: "new",
        title: "Alerts when an app leaves the store",
        text: "Get told when the store stops listing your app or a competitor in its home country or in one of the other countries you track.",
      },
      {
        kind: "improved",
        title: "A clearer sign up",
        text: "On the hosted service you confirm your email first, then pick a plan on one page that shows the price, what is included and the questions people ask most.",
      },
      {
        kind: "improved",
        title: "Start the free trial with a card",
        text: "On the hosted service the seven day trial starts once you add a card, and nothing is charged until the trial ends.",
      },
      {
        kind: "improved",
        title: "No competitor limit when you host it yourself",
        text: "A self-hosted AsoBeast follows as many competitors as you like.",
      },
    ],
  },
  {
    version: "1.15.0",
    date: "2026-10-31",
    title: "See the whole results page and share your charts",
    summary:
      "Search results now go fifty deep with icons and movement, and every keyword shows its history in one click. Charts can be shared as pictures.",
    changes: [
      {
        kind: "new",
        title: "Top 50 search results",
        text: "The results of each keyword show the first fifty apps with their icons, how far each moved since the day before and which apps left the list.",
      },
      {
        kind: "new",
        title: "Position history in one click",
        text: "Press the history button beside a keyword's position to see how it moved over the last weeks without leaving the keywords page.",
      },
      {
        kind: "new",
        title: "Share a chart as a picture",
        text: "Copy or download any ranking chart as an image, with its title and legend, ready for a message or a slide.",
      },
      {
        kind: "new",
        title: "Bring your keywords from other tools",
        text: "Keyword files exported from Astro, Sonar and AppFollow import as they are, and a long file is imported in parts so nothing is lost.",
      },
      {
        kind: "new",
        title: "Import the keyword field from App Store Connect",
        text: "Turn it on for an app and AsoBeast reads its private keyword field from App Store Connect every time you ship a new version.",
      },
      {
        kind: "new",
        title: "More alerts",
        text: "Get told when a new review arrives with the stars you choose, and when your app enters or leaves a top chart. A drop in rank is only reported once the next check confirms it.",
      },
      {
        kind: "improved",
        title: "Ratings by market and more on the keywords page",
        text: "Compare your rating across countries, see when each keyword was added and which competitors sit in its top ten, and change many keywords at once.",
      },
    ],
  },
  {
    version: "1.14.0",
    date: "2026-10-25",
    title: "Your store numbers and replies, right next to your rankings",
    summary:
      "Connect App Store Connect or the Google Play Console to see how many people saw and installed your app. Replies to reviews can now be posted straight to the store.",
    changes: [
      {
        kind: "new",
        title: "Store funnel",
        text: "With a store connected, the app overview shows impressions, page views, downloads and conversion by country, taken from the store's own reports.",
      },
      {
        kind: "new",
        title: "Post review replies",
        text: "Write or draft a reply on the reviews page and send it to the App Store or Google Play with one press.",
      },
      {
        kind: "new",
        title: "Teams, Telegram and Google Chat",
        text: "Alerts can now be delivered to Microsoft Teams, Telegram and Google Chat, and reports in Discord, Slack and email show app icons and local times.",
      },
      {
        kind: "new",
        title: "Notes on your charts",
        text: "Mark a date on a ranking chart with a short note, such as a new version or a campaign, so you can see what happened around it.",
      },
      {
        kind: "improved",
        title: "Listing changes measured by conversion",
        text: "When a store is connected, each change to your listing also shows how conversion moved before and after it.",
      },
      {
        kind: "improved",
        title: "Know how fresh a position is",
        text: "A keyword whose position was not checked recently says the day it was last checked, and an app the store removed is clearly marked.",
      },
    ],
  },
  {
    version: "1.13.0",
    date: "2026-10-21",
    title: "Better keywords in Cyrillic and a table that remembers",
    summary:
      "Keywords in Russian and other Cyrillic languages are matched in all their word forms, and the keywords table keeps the order you chose.",
    changes: [
      {
        kind: "improved",
        title: "Word forms in Cyrillic",
        text: "A keyword written in one form now counts as covered when your listing uses another form of the same word.",
      },
      {
        kind: "improved",
        title: "Your sort is remembered",
        text: "The keywords table opens in the order you last sorted it.",
      },
      {
        kind: "fixed",
        title: "Steadier daily checks",
        text: "Several fixes make the daily ranking checks and the store reports more reliable.",
      },
    ],
  },
  {
    version: "1.12.0",
    date: "2026-10-19",
    title: "Understand why each app ranks",
    summary:
      "See which words in each listing explain its position for a keyword, and find new keywords around the phrases your competitors use.",
    changes: [
      {
        kind: "new",
        title: "Why each app ranks",
        text: "Open a keyword in the comparison table to see where the words appear in your listing and in each competitor's listing.",
      },
      {
        kind: "new",
        title: "Best position and time at the top",
        text: "Each tracked keyword shows the best position it reached and how many days it has held its current group.",
      },
      {
        kind: "new",
        title: "Suggestions from competitor phrases",
        text: "Keyword suggestions now include what people search around the phrases in your competitors' listings.",
      },
      {
        kind: "improved",
        title: "A tidier competitors page",
        text: "Sections of the competitors page fold away, and every comparison row shows and filters by its country.",
      },
    ],
  },
  {
    version: "1.11.0",
    date: "2026-10-16",
    title: "Top charts and smarter review tools",
    summary:
      "Follow the top charts of any country and category, and work through reviews faster with themes, translations and reply drafts.",
    changes: [
      {
        kind: "new",
        title: "Top charts",
        text: "See the free, paid and top grossing charts of any country and category side by side, with the apps that are rising fastest.",
      },
      {
        kind: "new",
        title: "Review themes and translation",
        text: "The reviews page shows the phrases people mention most, splits complaints from praise and translates a review into your language.",
      },
      {
        kind: "new",
        title: "Reply drafts",
        text: "Draft a reply to a review, copy it to the store and mark the review as replied, so you know what is still waiting.",
      },
      {
        kind: "new",
        title: "Find apps by name",
        text: "Search the store by name when you import an app, and get competitor suggestions based on who ranks next to you.",
      },
      {
        kind: "improved",
        title: "A guided setup that follows your goal",
        text: "Setting up a new app walks you through markets, keywords and competitors, and a progress pill shows how the first checks are going.",
      },
    ],
  },
  {
    version: "1.10.0",
    date: "2026-10-14",
    title: "One keyword field for every language",
    summary:
      "Keep an App Store keyword field for every language your app ships in, and let AsoBeast suggest the countries worth tracking.",
    changes: [
      {
        kind: "new",
        title: "A keyword field per language",
        text: "Edit the private App Store keyword field of each language on the metadata page, and see which countries read it.",
      },
      {
        kind: "new",
        title: "Country suggestions",
        text: "AsoBeast suggests countries from the languages your app supports and fills them with keywords from your listing.",
      },
      {
        kind: "improved",
        title: "Numbers for one country",
        text: "Choose a country on the app overview and every keyword number on the page follows it.",
      },
      {
        kind: "improved",
        title: "Clearer visibility and nicer emails",
        text: "The visibility score explains how it is calculated, and every email arrives in a clean, readable layout.",
      },
    ],
  },
];
