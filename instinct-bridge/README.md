# גשר Instinct ⇄ וואטסאפ

כותבים בוואטסאפ לאיש קשר "Instinct". ההודעה נשלחת ל-Instinct במייל מהג'ימייל שלך, והתשובה שלו חוזרת אליך לאותו צ'אט בוואטסאפ.

```
אתה (וואטסאפ) ─► WhatsApp Cloud API ─► Cloudflare Worker ─► Gmail ─► Instinct
אתה (וואטסאפ) ◄─ WhatsApp Cloud API ◄─ Cloudflare Worker ◄─ Gmail ◄─ Instinct
                                        (בודק כל דקה)
```

## מה עובר

| מוואטסאפ ל-Instinct | מ-Instinct לוואטסאפ |
|---|---|
| טקסט | טקסט, כולל פיצול של הודעות ארוכות |
| הודעה קולית: מתומללת לטקסט (Gemini או ElevenLabs). בלי מפתח נשלחת כקובץ מצורף | תמונות וקבצים מצורפים |
| תמונות, וידאו, מסמכים (עם הכיתוב) | |
| מיקום, אנשי קשר | |

- **‎`/new`** או **‎`/חדש`**: מתחיל שרשור מייל חדש.
- 📨 על ההודעה שלך: סימן שהיא נשלחה ל-Instinct.
- **חלון 24 השעות של וואטסאפ:** וואטסאפ מאפשר לשלוח לך הודעה חופשית רק עד 24 שעות אחרי ההודעה האחרונה שלך. אם Instinct כותב לך אחרי זה (למשל תזכורת), ההודעה נשמרת ותגיע מיד כשתשלח משהו.
- רק המספר שמוגדר ב-`ALLOWED_WA_NUMBER` יכול להשתמש בגשר. כל השאר מתעלמים.

## הקמה

### 1. Meta: מספר וואטסאפ לגשר (כ-10 דקות)
1. ב-developers.facebook.com: **My Apps → Create App → Other → Business**.
2. הוסף את המוצר **WhatsApp**. במסך **API Setup** תקבל מספר בדיקות בחינם.
3. בשדה **To** הוסף את המספר האישי שלך ואשר עם הקוד שיגיע אליך.
4. העתק את **Phone number ID** לקובץ `wrangler.toml`.
5. **טוקן קבוע:** ב-Business Settings צור **System Users → Add**, תן לו את האפליקציה עם הרשאות `whatsapp_business_messaging` ו-`whatsapp_business_management`, ולחץ **Generate token** עם תוקף **Never**. זה `WA_TOKEN`.
6. ב-**App settings → Basic** העתק את **App secret**. זה `WA_APP_SECRET`.

### 2. Google: הרשאה לג'ימייל
1. ב-console.cloud.google.com צור פרויקט והפעל את **Gmail API**.
2. **OAuth consent screen**: בחר External, הוסף את עצמך, ואז **Publish app** (סטטוס In production). זה חשוב: במצב Testing ההרשאה פגה אחרי 7 ימים. Google תציג אזהרת "unverified app". זה תקין לשימוש אישי.
3. **Credentials → Create OAuth client ID → Web application**.
   Redirect URI: `https://instinct-bridge.<your-subdomain>.workers.dev/oauth/callback`
4. מזהה הלקוח הוא `GMAIL_CLIENT_ID`, והסוד הוא `GMAIL_CLIENT_SECRET`.

### 3. Cloudflare: העלאת הגשר
```bash
npx wrangler kv namespace create STATE      # העתק את ה-id ל-wrangler.toml
npx wrangler secret put WA_TOKEN
npx wrangler secret put WA_APP_SECRET
npx wrangler secret put WA_VERIFY_TOKEN
npx wrangler secret put GMAIL_CLIENT_ID
npx wrangler secret put GMAIL_CLIENT_SECRET
npx wrangler secret put SETUP_KEY
npx wrangler secret put GEMINI_API_KEY       # רשות: תמלול הודעות קוליות
npx wrangler deploy
```
מלא ב-`wrangler.toml` את `MY_EMAIL`, `INSTINCT_EMAIL` ו-`ALLOWED_WA_NUMBER`.

### 4. חיבור
1. **ג'ימייל:** פתח `https://instinct-bridge.<sub>.workers.dev/oauth/start?key=<SETUP_KEY>` ואשר. אמור להופיע "✅ Gmail חובר".
2. **Webhook של וואטסאפ:** ב-Meta, **WhatsApp → Configuration → Webhook**:
   - Callback URL: `https://instinct-bridge.<sub>.workers.dev/webhook`
   - Verify token: אותו ערך כמו `WA_VERIFY_TOKEN`
   - לחץ Subscribe על השדה **messages**.
3. **בדיקה:** `‎/health` צריך להחזיר `true` בכל השדות. אחר כך שלח "היי" למספר הבדיקות בוואטסאפ.

## עלויות
- Cloudflare Workers, KV ו-Gmail API: חינם בשימוש אישי.
- מספר הבדיקות של Meta: חינם (עד 5 נמענים).
- מספר קבוע, אם צריך: כ-1 דולר לחודש (Twilio או Telnyx).

## פיתוח
```bash
npm test
```
