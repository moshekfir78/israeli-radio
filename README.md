# רדיו ישראלי

אפליקציית רדיו ישראלית מקומית (RTL / עברית).

## הפעלה (Web)

```bash
cd /workspace/israeli-radio
python3 -m http.server 8765
```

פתחו בדפדפן: http://127.0.0.1:8765/

## Android (Capacitor) + Android Auto — v2.17

APK: `israeli-radio.apk` / `רדיו-ישראלי.apk`  
package `com.israeli.radio`, **versionCode 26 / versionName 2.17**.

### Media מול Apps — חשוב מאוד

זו **מקור מדיה** (`MediaLibraryService` / `MediaBrowserService`), **לא** אפליקציית Android Auto רגילה עם אייקון ב־launcher ליד Maps/WhatsApp.

- ברכב חפשו תחת **Media** / מקורות מוזיקה / אפליקציות מדיה → **רדיו ישראלי**
- **לא** תופיע תחת Apps / רשימת האפליקציות הרגילה של Android Auto
- אייקון בית־מסך ב־Auto דורש Android for Cars App Library (API אחר) — לא חלק מ־v2.3

### Architecture
Native **Media3 ExoPlayer** owns playback. WebView → Capacitor plugin `RadioPlayer`.  
`RadioPlaybackService` (`MediaLibraryService` + `MediaSession`) serves Android Auto browse/control + media notification.

Browse tree (v2.1):
```
root (invisible)
  ├─ מועדפים  (favorites from phone SharedPreferences)
  └─ תחנות  (browsable tab — required by Auto)
       └─ [playable stations from assets/stations.json]
```

### Sideload: בלי Play Store האפליקציה מוסתרת

Android Auto **מסתיר** אפליקציות מדיה שלא הותקנו ממקור מהימן (Play), אלא אם:

1. מצב מפתח של **Android Auto** פעיל בטלפון
2. **Unknown sources** מסומן בהגדרות המפתח של Android Auto

בלי שני אלה — גם APK תקין **לא יופיע** תחת Media.

### צעדים מדויקים (עברית)

1. התקינו את ה־APK ופתחו **רדיו ישראלי** פעם אחת בטלפון; נגנו תחנה כמה שניות
2. בטלפון: **Settings → Apps → Android Auto → Advanced → Additional settings in the app**  
   (או אפליקציית Android Auto → Settings)
3. גללו ל־**About** / Version → הקישו על **Version** כ־10 פעמים → אשרו Developer settings
4. תפריט ⋮ → **Developer settings** → הפעילו **Unknown sources**
5. נתקו וחברו מחדש את הרכב (USB או אלחוטי)
6. ברכב: פתחו את ממשק ה־**Media** (לא Apps) וחפשו **רדיו ישראלי**
7. אם עדיין לא: נקו מטמון של Android Auto, הפעילו מחדש את הטלפון, חברו שוב

### What changed in 1.9
- Root children are now a single **browsable** folder (`תחנות`); playable stations are nested under it (Auto drops playable-only root children)
- Content-style extras + root browsable-only hint honored
- Soft-fail if `stations.json` fails to load (service still binds)
- No Play licensing / package allowlist rejection (accepts Auto, DHU, system UI)

### Limitations
- Auto lists built-in stations only (`assets/stations.json`). Custom URL stations play on phone but are not in the Auto tree.
- Without Play Store **or** Unknown sources, Auto will hide the app — this is a platform policy, not an APK bug.
- Full Auto UI cannot be verified on this build box without a car/DHU.
- Optional later: Cars App Library for a launcher icon under Apps — separate feature from media source.


### What changed in 2.1
- Android Auto: **מועדפים** tab (synced from WebView via `RadioPlayer.syncFavorites` → SharedPreferences `israeli_radio` / `favorites`)
- Wrap-around station skip (`REPEAT_MODE_ALL` + skip helpers)
- Generated station artwork squares for Auto Now Playing / browse
- Seek-back 15s when the stream is seekable (timeshift/DVR); previous-track still changes station


### What changed in 2.2
- Bright light UI theme (off-white background, white cards, coral/teal accents)
- Light status/navigation bars; theme-color / color-scheme set to light
- Appearance only — playback, Android Auto, favorites sync unchanged

### What changed in 2.3
- In-app **התקנים** control opens the system media-output / Bluetooth / Cast picker (`RadioPlayer.openAudioOutput`)
- Routes audio via Android system A2DP / speaker / Cast — no custom BT or Cast SDK
- Light-theme button in bottom player + toolbar shortcut



### What changed in 2.4
- Station logos bundled offline (www/logos, 44 stations) — app list, player, Android Auto artwork; initials fallback otherwise
- Next/prev (app, notification, Bluetooth/steering wheel, Auto) cycle only within the list the station was started from (favorites / topic / search), wrapping at ends. Logic in PlaylistLogic.java + PlaylistLogicTest
- Auto media ids encode the list: "fav/<id>", "cat/<cat>/<id>", "<id>"
- Removed Arabic/Russian stations: makan, ashams, radio-nas, pervoe, orenu, star33
- Added כאן מורשת (KAN_MORESHET.mp3)
- Topic categories: chips + sections in the app, «נושאים» folder tab in Auto


### What changed in 2.8 — ריפוי עצמי של הנגינה (versionCode 19)
**הבעיה:** תחנה נכנסה למצב "חושב" (buffering) בגלל קליטה חלשה / מעבר Wi‑Fi↔סלולר / תקלה ב־CDN — והאפליקציה לא התחברה מחדש ונתקעה.
**סיבת השורש (native):** ה־watchdog ב־`RadioPlaybackService` כיסה רק את החיבור הראשוני (`connectedCurrent`); אחרי שתחנה התחילה לנגן, buffering באמצע לא קיבל שום deadline ונשאר תקוע לנצח. שגיאה באמצע נגינה (ניתוק) טופלה כ"התחנה לא זמינה" ועצרה (`setPlayWhenReady(false)`), בלי ניסיון חוזר. ניתוק "נקי" של השרת נחשב סוף פריט ועם `REPEAT_MODE_ALL` קפץ לתחנה הבאה.

- `ReconnectPolicy.java` (+ `ReconnectPolicyTest`): back-off 1s,2s,4s,8s,15s… (תקרה 15s), החלטה RECONNECT / WAIT_NETWORK / SKIP / GIVE_UP
- buffering באמצע נגינה > 10s, או מיקום שלא מתקדם 10s בזמן "מנגן", או שגיאה / ENDED → `stop()` + `seekToDefaultPosition()` + `prepare()` לאותה תחנה, ללא הגבלה כל עוד המשתמש רוצה לנגן
- תחנה שלא התחברה אף פעם: 2 ניסיונות נוספים ואז ההודעה הקיימת "התחנה לא זמינה כרגע"; בדילוג — דילוג אוטומטי כמו קודם; בלי רשת — ממתין לרשת במקום לדלג/לוותר
- `ConnectivityManager.NetworkCallback` (הרשאת `ACCESS_NETWORK_STATE`): רשת חזרה → חיבור מחדש מיד; חזרה לאפליקציה (`handleOnResume`) → ניסיון מיידי
- HTTP: timeouts מפורשים (connect 10s / read 12s) ו־redirect בין http↔https
- סטטוס "מתחבר מחדש…" / "אין חיבור לרשת — ממתין לחיבור…" (לא באדום) — כפתור ההשהיה ממשיך לעבוד; השהיה/עצירה/החלפת תחנה מבטלים כל ניסיון ממתין
- גם במצב דפדפן (web): watchdog על waiting/stalled/error/ended/אי־התקדמות currentTime, src חדש עם cache-buster, hls.js `startLoad`/`recoverMediaError` ואז אתחול מחדש, אירועי `online` ו־`visibilitychange`

### What changed in 2.9 — תחנות יהודיות + "מתנגן עכשיו" (versionCode 20)
**קטגוריה חדשה: "מוזיקה יהודית חסידית"** (`jhasidic`, גם ב־Android Auto דרך `PlaylistLogic.CATEGORIES`):
טוקר FM, קול חי מיוזיק, JewishMusic Stream, Chabad.org Music, ברסלב תורה וזימרה, וארבע התחנות החדשות.

**תחנות חדשות:** Jewish Radio Network (JRN) · Jewish Entertainment Network (JEN / Scoop Radio) · Radio Kol Bramah 107.9 Lakewood (WMDI) · Shira24 – Mix.
**תוקנו:** JewishMusic Stream → הזרם הרשמי `https://stream.jewishmusicstream.com:8000/;` · Ze Rock → `https://rocky.kupernet.com/stream` (מהנגן הרשמי; הישן החזיר 404).
**הוסרה:** Jewish Rock Radio (הזרם הרשמי מחזיר 404, אין חלופה). לוגו לטוקר FM.
**לא נוספו (אין זרם ציבורי פעיל):** Geula.FM (401), JRoot Radio (השרת לא עונה), Radio Kol Haneshama (השרת לא עונה).

**מתנגן עכשיו (שיר נוכחי)** — מתחת לשם התחנה בנגן, בהתראת המדיה / מסך הנעילה / Bluetooth וב־Android Auto (כותרת = שם התחנה, שורה שנייה = "אמן - שיר"; הלוגו נשאר):
- `NowPlayingText` (+ טסטים): ICY `StreamTitle` מהבתים הגולמיים — UTF‑8, ואם לא תקין windows‑1255 / ISO‑8859‑8; ישויות HTML; פורמט טאבים (Kol Bramah); קוד בסוגריים (JEN); סינון זבל (HTML, ריק, `???`, "CDN - Powered By Multix…", שם התחנה, ערכים קבועים כמו "Kol Hai Music"/"kz").
- `MetadataRenderer` משלנו (DefaultRenderersFactory) מקבל ICY וגם ID3 של HLS (TIT2/TPE1); עדכון במקום ב־`replaceMediaItem` — הנגינה לא נקטעת.
- `NowPlayingSources`: APIs לתחנות בלי מטא־דאטה בזרם, כל ~20 שניות רק לתחנה המתנגנת: גלגלצ (glz.co.il דרך WebView נסתר בגלל חסימת בוטים), כאן 88 / כאן גימל (kan.org.il), eco99 (Firestore ציבורי של האתר), קול חי מיוזיק (kcm.fm, מתעלם מערך ישן מ־20 דק'), JewishMusic Stream / JRN (song.json).
- גרסת הדפדפן: רק תחנות עם API פתוח ל־CORS — כאן 88, כאן גימל, קול חי מיוזיק, JewishMusic Stream, JEN, eco99 (דפדפן לא יכול לקרוא ICY).
- אין שיר → מוצג שם התחנה בלבד.

## גרסה 2.10 (versionCode 21)

**טוקר FM**
- התחנה קיימת ברשימה (בקטגוריה "מוזיקה יהודית חסידית", גם ב־Android Auto). מי שמחק אותה בעבר (🗑) לא ראה אותה, כי רשימת המחוקות נשמרת בטלפון גם אחרי עדכון. בגרסה הזו תחנות המוזיקה היהודית/חסידית חוזרות לרשימה פעם אחת. בשורת הספירה מופיע עכשיו גם מספר התחנות המחוקות, ואפשר לשחזר אותן בכפתור השחזור.
- לוגו רשמי: סמליל TOKER FM מכותרת האתר toker.fm, במקום תמונת מנחם טוקר.
- "מתנגן עכשיו" מגיע מה־API הרשמי `toker.fm/api/now-playing`, עם השיר ושם התוכנית. אם ה־API לא זמין, התצוגה חוזרת לכותרת ה־ICY של הזרם. הוסר מספור קבצים ("09-שיר").

**"בשידור: <תוכנית>"**: בתחנות שלא משדרות שם שיר מוצג שם התוכנית שבשידור, באפליקציה, בהתראה וב־Android Auto. סדר העדיפויות: שיר, אחריו תוכנית, ואם אין אף אחד מהם רק שם התחנה. הנתונים מתעדכנים כל דקה.

| מקור | תחנות |
|---|---|
| לוח השידורים של כאן (נמצא בתוך kan.org.il/live) | כאן ב׳, כאן תרבות, כאן מורשת, כאן 11, וגם כאן ג׳ וכאן 88 כשאין שיר |
| LiveSchedule של גלצ (דרך WebView נסתר) | גלצ, וגלגלצ כשאין שיר |
| Firestore של אקו 99 (program_name) | אקו 99FM כשאין שיר |
| toker.fm/api/now-playing | טוקר FM |
| דף הבית של 103fm ("עכשיו בשידור") | 103FM |
| דף הבית של הקצה (show-name-curr) | הקצה |
| שיר מ־RDS של streamgates | רדיוס 100FM, נוסטלגיה 96.3 |

בגרסת הדפדפן נוספו: שם התוכנית בכאן 88/ג׳ ובאקו 99, ושירים ברדיוס 100FM ובנוסטלגיה 96.3 (מקורות שמאפשרים CORS).

הלוגואים בהתראה וב־Auto נשמרים עכשיו במטמון נפרד לכל גרסה, כך שלוגו שהוחלף מתעדכן גם במכשיר.

## גרסה 2.11 (versionCode 22)

**18 תחנות חדשות בעברית** (באפליקציה, בגרסת הדפדפן וב־Android Auto):

| קטגוריה | תחנות |
|---|---|
| רדיו סטודנטים (קטגוריה חדשה) | קול יזרעאל 106FM, קול הכנרת 106FM, רדיו BGU, רדיו קסם 106FM, קול הנגב 106.4FM – ספיר (HLS, זמין רק מישראל). AudioVersity – רייכמן 106.2 הועברה לכאן |
| אזורי | 102FM רדיו תל אביב, רדיו חיפה 107.5FM, 99.5FM חם אש, קול השפלה 103.6FM, KHZ קול הצפון |
| להיטים ופופ | גלגלצ עשורים |
| מוזיקה ישראלית | רדיוס 100% כוכבים, רדיוס 100% מזרחית |
| הומור | רדיוס 100% סטנדאפ |
| מוזיקה יהודית חסידית | קול פליי |
| יהדות ותורה | ברסלב פוריו: דעת רבנו |
| שונות | כאן קול המוזיקה, רדיוס 100% ילדים |

- כאן קול המוזיקה: השיר והתוכנית מגיעים מה־API של כאן (ערוץ 5), כמו בכאן 88 וכאן ג׳, גם בגרסת הדפדפן.
- בשאר התחנות "מתנגן עכשיו" מגיע מכותרת ה־ICY כשהתחנה שולחת אותה (BGU, רדיוס סטנדאפ/כוכבים/ילדים, קול פליי, ברסלב).
- התחנות החדשות לא יוסתרו בגלל רשימת מחוקות ישנה (שחזור חד־פעמי).
- לוגואים רשמיים (מקורות ב־logos/SOURCES.json). ל־KHZ אין לוגו זמין, ולכן מוצגים ראשי תיבות.

## גרסה 2.12 (versionCode 23) — פודקאסטים

- **לשונית "🎙 פודקאסטים"** באתר ובאפליקציה, נפרדת מהתחנות החיות.
  - הוספה לפי כתובת RSS/Atom: בדיקה ותצוגה מקדימה (שם, תמונה, מספר פרקים, תאריך הפרק האחרון), ואז "הוספה לספרייה".
  - רשימה מומלצת של 17 פודקאסטים בעברית (כאן, גלצ, eco99fm, 103FM, הארץ, כלכליסט ועצמאיים). כל הפידים נבדקו, והוספה היא בלחיצה אחת.
  - הסרה, רשימת פרקים (שם, תאריך, אורך, התקדמות), וניגון ממשיך מהמקום שבו עצרתם בכל פרק.
- **הספרייה** נשמרת ב־localStorage (`israeli-radio-podcasts`), והמיקומים ב־`israeli-radio-podcast-pos`. היא נשמרת גם אחרי עדכון גרסה.
- **העברה בין מכשירים:** "ייצוא" מפיק טקסט JSON להעתקה או קובץ להורדה. "ייבוא" מקבל את הטקסט, קובץ, OPML או רשימת כתובות. הייבוא רק מוסיף ולא מוחק.
- **ברכב (Android Auto):** תיקייה "פודקאסטים" מופיעה רק כשיש פודקאסטים בספרייה. בתוכה הפודקאסטים מהספרייה בלבד, ובכל אחד 30 הפרקים האחרונים. אין ברכב קטלוג, חיפוש או הוספה.
  - כפתורי הקודם/הבא ברכב: 15 שניות אחורה / 30 שניות קדימה.
  - הכותרת מציגה את שם הפרק, ומתחתיה את שם הפודקאסט.
- **ניגון:** בטלפון דרך נגן ExoPlayer, כמו התחנות. במחשב דרך נגן הדפדפן. אין הורדות, רק סטרימינג.
- **פידים שחוסמים דפדפנים (CORS):** במחשב מופיעה הודעה ואפשר "להוסיף בכל זאת". האפליקציה בטלפון קוראת את הפיד ישירות.

## גרסה 2.14 (versionCode 25) — מערכונים

- **לשונית "🎭 מערכונים"** באתר ובאפליקציה, עם 1,322 מערכונים ב־17 תיקיות (הגשש, אדיר מילר, זהו זה ועוד). הקטלוג מתעדכן מהרשת כשיש חיבור, ויש עותק באפליקציה גם בלי רשת.
- **בטלפון** המערכונים מתנגנים כשמע (גם כשהמסך כבוי). באתר בדפדפן הם מתנגנים כסרטון יוטיוב.
- **ברכב (Android Auto):** תיקייה "מערכונים" בשורש, ובתוכה תיקיות לפי אמן. הבא/הקודם נשארים באותה תיקייה. תיקיית "נושאים" עברה אל תוך "תחנות", כדי לא לעבור את מגבלת ארבע התיקיות בשורש.
- המערכונים הועברו מאוהל משה ולא מופיעים שם יותר.

## גרסה 2.13 (versionCode 24) — המלצות לפי העדפות

- **שאלון קצר** בלשונית הפודקאסטים, עם שלוש שאלות:
  - **נושאים** (אפשר לבחור כמה): חדשות, כלכלה, מדע, היסטוריה, יהדות ומורשת, מוזיקה, הומור, תרבות וחברה, ילדים.
  - **אורך פרק**: קצר, בינוני, ארוך או לא משנה.
  - **סגנון**: סיפורי, חדשותי, מעמיק או לא משנה.
  - בסוף לוחצים "הצג לי פודקאסטים".
- **מתי השאלון מופיע:** בכניסה הראשונה הוא מופיע בראש הלשונית. אחרי שעונים מופיע "מומלץ בשבילך", עם כפתור "שינוי העדפות". ההעדפות נשמרות ב־`israeli-radio-podcast-prefs`, בנפרד מהספרייה.
- **איך נבחרות ההמלצות:**
  - הניקוד: 10 נקודות לכל נושא משותף, 3 נקודות לאורך מתאים (נקודה אחת לאורך סמוך), ו־2 נקודות לסגנון מתאים.
  - מוצגות עד 8 התאמות, ולכל אחת משפט שמסביר את הבחירה.
  - פודקאסטים שכבר בספרייה לא מוצעים שוב.
  - אם אין התאמה בנושא, מוצגות 6 האפשרויות הקרובות ביותר.
- **רשימת הפודקאסטים המומלצים** גדלה ל־28, והפידים החדשים נבדקו ב־7.11.2026: עושים היסטוריה, היסטוריה עם יובל מלחי, היסטוריה לילדים, סיפורים עם נחשון, אש זרה, כרם ביבנה – פרשת השבוע, לחיות יהדות, גם כן תרבות, תרבות יום א׳, המוג׳ו של בן בן ברוך, קפה מדע.
  - הרשימה המלאה מוסתרת מאחורי כפתור.
- **ברכב אין שינוי:** מוצגת רק הספרייה שלכם.
- **בדיקות:** `node tests/podcast-reco.test.js`

## אתר — "מה מתנגן עכשיו" (נובמבר 2026)

- **כאן (כל התחנות):** השיר מה־API של כאן. כשאין שיר, או בכאן ב׳, תרבות, מורשת וכאן 11, מוצג "בשידור: <התוכנית>" מתוך לוח השידורים של kan.org.il. הלוח נטען פעם ב־20 דקות.
- **eco99, רדיוס 100, נוסטלגיה, קול חי מיוזיק, JMS, JEN:** כמו קודם.
- **מטא־דאטה מתוך השידור (ICY):** הדפדפן קורא את שם השיר ישירות מהשידור, בתחנות שהשרת שלהן מאפשר זאת. החיבור נסגר מיד אחרי שהשם נקרא.
  - התחנות: גליל, עברי 6, Up2Dance, רדיו BGU, ברסלב ×2, Agape, חב״ד, NSN, קול ברמה ארה״ב, צחוק FM.
  - עברית בקידוד windows-1255 מפוענחת אוטומטית.
- **לא מוצג באתר:**
  - גלגלצ וגל״צ: השרת שלהם חוסם בוטים, וגם שם השיר בשידור עצמו ריק.
  - 103FM, KZ, טוקר, JRN ואחרות: אין להן מקור שדפדפן מורשה לקרוא (חסימת CORS).
  - באפליקציית האנדרואיד כל אלה כן מוצגים.

## אתר — פודקאסטים: קטלוג גדול, חזרה ופידים חסומים (נובמבר 2026)

- **קטלוג מומלץ של 247 פודקאסטים בעברית.** המקורות: כאן, גלצ, eco99fm, 103FM, הארץ, כלכליסט, גלובס, TheMarker, מעריב, וואלה, ישראל היום, עושים היסטוריה, הפודיום, אוניברסיטת תל אביב, 145 מתוך 200 המובילים ב־Apple Podcasts ישראל, ועצמאיים.
  - כל פיד נבדק ב־7.11.2026: הוא נטען, יש בו פרקים מאז אוגוסט 2026, וקובץ השמע עובד.
  - כל פודקאסט מתויג לפי נושא, אורך וסגנון, כדי שהשאלון יוכל להמליץ.
- **פידים שחוסמים דפדפנים** (Spreaker, SoundCloud ועוד): האתר מנסה דרך שרתי ממסר ציבוריים — api.cors.lol, אחריו allorigins, ואחריו rss2json, שמחזיר רק כ־10 פרקים אחרונים. האפליקציה בטלפון לא צריכה ממסר.
- **לחיצה על כל הכרטיס** פותחת את רשימת הפרקים, והמסך גולל לראשה.
- **כפתור "→ חזרה לרשימת הפודקאסטים"** גדול ונשאר צמוד לראש המסך. גם כפתור "אחורה" של הדפדפן מחזיר לרשימה.
