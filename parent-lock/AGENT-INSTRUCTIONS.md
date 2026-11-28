# הוראות לסוכן: התקנה או עדכון של ParentLock במחשב הזה

אתה סוכן שרץ על מחשב Windows של איציק. **איציק לא רוצה לעשות כלום בעצמו.** תבצע הכול לבד, ותפנה אליו רק בנקודות שמסומנות ⚠, שבהן Windows או טלגרם מחייבים אדם.

## מה זה ParentLock
משימה מתוזמנת שרצה בחשבון SYSTEM ומקבלת פקודות מבוט טלגרם, רק מהצ'אט הפרטי של איציק:
- **נעילה:** משביתה את חשבון ה-Windows של הילדים, מנתקת אותו וחוסמת את האינטרנט.
- **חסימת אינטרנט:** חוקי Firewall חוסמים הכול חוץ מטלגרם (יוצא, TCP/UDP), כך שהבוט ממשיך לעבוד.
- **חסימה יומית:** בכל יום ב-19:00 האינטרנט נחסם אוטומטית, עד שאיציק לוחץ "🌐 החזר אינטרנט".
- הכלי עולה לבד בהדלקת המחשב, ויש watchdog שבודק כל 5 דקות שהוא רץ.

## החלטות של איציק (אל תשנה אותן)
- **לא מורידים הרשאות לאף חשבון.** החשבון המשותף (שלו ושל הילדים) נשאר מנהל, כמו שהיה.
- **חסימת אינטרנט אוטומטית כל יום ב-19:00.**
- בכל מחשב חשבון Windows אחד, משותף להורה ולילדים. זה החשבון שמוגדר ב-kidAccounts (שם המשתמש מתוך whoami, בלי שם המחשב).
- **בוט אחד לשני המחשבים:** @elisha_pc_lock_bot. בבוט יש "🎯 בחר מחשב" (כל מחשב שולח כפתור, ולוחצים על המחשב הרצוי) ו-"👥 כל המחשבים". המחשב הראשון נקרא "המחשב שלי", והשני "מחשב ילדים".

---

## שלב 0: הורדה ובדיקה
```powershell
New-Item -ItemType Directory C:\ParentLockSetup -Force | Out-Null
Invoke-WebRequest https://raw.githubusercontent.com/itzikelisha89/rouel-stars/claude/busy-thompson-7woyu5/parent-lock.zip -OutFile C:\ParentLockSetup\parent-lock.zip -UseBasicParsing
(Get-FileHash C:\ParentLockSetup\parent-lock.zip -Algorithm SHA256).Hash
Expand-Archive C:\ParentLockSetup\parent-lock.zip C:\ParentLockSetup -Force
Get-ChildItem C:\ParentLockSetup -Recurse | Unblock-File
```
- השווה את ה-hash לערך שבקובץ `parent-lock/ZIP-SHA256.txt` במאגר (https://raw.githubusercontent.com/itzikelisha89/rouel-stars/claude/busy-thompson-7woyu5/parent-lock/ZIP-SHA256.txt). אם הם לא תואמים, עצור ודווח.
- קרא את `C:\ParentLockSetup\parent-lock\README.md`, `Install.ps1`, `Update.ps1` ו-`ParentLock.ps1`.
- בדוק אם הכלי כבר מותקן: `Test-Path C:\ProgramData\ParentLock\config.json`.
  - **כבר מותקן (המחשב ELISHA):** עבור לחלק א'.
  - **לא מותקן (המחשב השני):** עבור לחלק ב'.

### הרשאות מנהל
ההתקנה והעדכון דורשים הרשאות מנהל. בדוק:
```powershell
([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
```
- **True:** הרץ ישירות (`powershell -ExecutionPolicy Bypass -File ...`).
- **False:** הרץ דרך `Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList '...'`. ⚠ יקפוץ חלון הרשאות של Windows (UAC). אי אפשר ללחוץ עליו אוטומטית, ואיציק צריך לאשר. במחשב ELISHA החשבון המשותף הוא כרגע משתמש רגיל, ולכן החלון יבקש את **הסיסמה של חשבון Parent**. איציק קיבל אותה בעבר בצ'אט עם הבוט @elisha_pc_lock_bot.

---

## חלק א': עדכון מחשב שכבר מותקן (ELISHA)
1. הרץ כמנהל:
   ```powershell
   Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File "C:\ParentLockSetup\parent-lock\Update.ps1" -DailyNet 19:00'
   ```
   העדכון יבצע:
   - החלפה של `ParentLock.ps1` בגרסה החדשה. היא כוללת חסימה יומית ואת הפקודות `/daily`, `/admin` ו-`/update`.
   - קביעת חסימה יומית ב-19:00. אם השעה כבר עברה היום, החסימה תתחיל מחר.
   - **החזרת הרשאות מנהל לחשבון הילדים** (elish). זה נכנס לתוקף בכניסה הבאה לחשבון.
   - תיקון הרשאות התיקייה, הפעלה מחדש ובדיקה שהכלי באמת רץ.
2. קרא את `C:\ParentLockSetup\parent-lock\update-result.txt`. הוא צריך להסתיים ב-`UPDATE OK`.
3. עבור לחלק ג'.

## חלק ב': התקנה חדשה (המחשב השני)
1. **מידע:** הרץ `whoami` ו-`Get-LocalUser | Select Name,Enabled,LastLogon`, ובדוק מי חבר בקבוצת המנהלים: `net localgroup administrators` (בעברית ייתכן שהשם הוא "מנהלי מערכת"). החשבון המשותף הוא ה-kidAccount. אם יש כמה חשבונות פעילים ולא ברור מי מהם המשותף, ⚠ שאל את איציק שאלה אחת עם ההצעה שלך.
2. **הבוט הקיים בטלגרם** (אתה מבצע, דרך דפדפן או Telegram Desktop). **לא יוצרים בוט חדש**: שני המחשבים משתמשים באותו בוט, @elisha_pc_lock_bot.
   - פתח https://web.telegram.org או Telegram Desktop. ⚠ אם טלגרם לא מחובר, בקש מאיציק לסרוק את קוד ה-QR בטלפון (הגדרות ← מכשירים ← קישור מכשיר).
   - הטוקן: ב-@BotFather שלח `/mybots`, בחר את @elisha_pc_lock_bot ולחץ **API Token**. העתק אותו ואל תכתוב אותו בתמלול.
   - **ממש לפני ההתקנה (שלב 5)**, פתח את @elisha_pc_lock_bot ושלח לו `/start`. ההתקנה מזהה את הצ'אט של איציק מההודעה הזו, וההודעה נשארת זמינה רק כ-3 דקות.
3. **סיסמה לחשבון Parent:** צור סיסמה חזקה וקריאה (3 מילים באנגלית ו-3 ספרות). החשבון הזה הוא גיבוי למקרה שהחשבון המשותף נעול.
4. **קובץ תשובות** `C:\ParentLockSetup\answers.json` (UTF-8):
   ```json
   { "pcName": "מחשב ילדים", "token": "<הטוקן>", "kidAccounts": ["<החשבון המשותף>"],
     "parentName": "Parent", "parentPassword": "<הסיסמה>",
     "dailyNet": "19:00", "demoteKids": false }
   ```
5. **התקנה כמנהל:**
   ```powershell
   Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File "C:\ParentLockSetup\parent-lock\Install.ps1" -AnswersFile "C:\ParentLockSetup\answers.json"'
   ```
   ⚠ אם קופץ חלון UAC, איציק לוחץ "כן". במחשב הזה החשבון המשותף הוא מנהל, ולכן לא תידרש סיסמה.
6. קרא את `C:\ParentLockSetup\install-result.txt`. הוא צריך להסתיים ב-`INSTALL OK`. ודא שקובץ answers.json נמחק.
7. שלח את סיסמת Parent לאיציק דרך הבוט: קריאת POST ל-`https://api.telegram.org/bot<TOKEN>/sendMessage` עם ה-chat_id שלו מתוך `C:\ProgramData\ParentLock\config.json`.

---

## חלק ג': בדיקות (לשני המקרים)
הרץ ב-PowerShell כמנהל:
```powershell
Get-ScheduledTask -TaskName ParentLock | Select State                       # Running
(Get-ScheduledTask -TaskName ParentLock).Triggers | Select CimClass        # Boot + Time(PT5M)
Get-Content C:\ProgramData\ParentLock\log.txt -Tail 20                    # "agent started", בלי שגיאות
Get-Content C:\ProgramData\ParentLock\state.json                          # dailyNet = "19:00"
net localgroup administrators                                              # החשבון המשותף מופיע
```
בטלגרם (אתה לוחץ):
- הגיעה הודעה "💻 ... נדלק".
- שלח `📊 מצב`. התשובה צריכה לכלול "חסימה יומית: כל יום ב-19:00". (אם שני המחשבים מחוברים לבוט, יגיעו שתי תשובות, אחת מכל מחשב.)
- **לפני בדיקת האינטרנט במחשב השני:** לחץ `🎯 בחר מחשב`, ואז על הכפתור "🎯 בחר את מחשב ילדים". אחרת החסימה תחול על שני המחשבים.
- `🚫 חסום אינטרנט`, ואחרי 10 שניות: `Test-NetConnection google.com -Port 443` צריך להיכשל, ו-`Test-NetConnection api.telegram.org -Port 443` צריך להצליח.
- `🌐 החזר אינטרנט`, ובדוק שהגישה ל-google חזרה.
- **אל תלחץ "🔒 נעל" או "⚡ נעל מיד".** הם ינתקו את החשבון שאתה רץ בו.
- בסוף הבדיקות לחץ `👥 כל המחשבים`, כדי שהפקודות יחזרו לחול על שני המחשבים.

## חלק ד': סיום
- התנתק מטלגרם במחשב (Web או Desktop) אם התחברת בשביל ההתקנה. אחרת הילדים יוכלו ללחוץ "פתח". אם Telegram Desktop היה מחובר עוד לפני ההתקנה, ⚠ שאל את איציק לפני שאתה מתנתק.
- מחק את `C:\ParentLockSetup`.
- **סיכום לאיציק בעברית:** שם הבוט (אותו בוט לשני המחשבים, ואיך בוחרים מחשב), החשבון שמוגדר, שהחשבון הוא מנהל, שהחסימה היומית ב-19:00 פעילה, הפקודות החדשות, ואיך מסירים את הכלי (`C:\ProgramData\ParentLock\Uninstall.ps1` כמנהל).
- **אם משהו נכשל:** אל תשנה את קוד הכלי. דווח לאיציק את השגיאה המדויקת ואת 30 השורות האחרונות ביומן.

## פקודות חדשות בבוט (אחרי העדכון)
| פקודה | מה היא עושה |
|---|---|
| `/daily 19:00` | חסימת אינטרנט אוטומטית כל יום בשעה הזו |
| `/daily off` | מכבה את החסימה היומית |
| `/admin on` / `/admin off` | נותן או מוריד הרשאות מנהל לחשבון הילדים |
| `🎯 בחר מחשב` / `/pc שם` | בוחר לאיזה מחשב הולכות הפקודות הבאות |
| `👥 כל המחשבים` | הפקודות הבאות יבוצעו בכל המחשבים |
| `/name שם חדש` | משנה את השם של המחשב שנבחר |
| `/update` | הכלי מוריד את הגרסה האחרונה מ-GitHub ומפעיל את עצמו מחדש. לא עובד כשהאינטרנט חסום |
