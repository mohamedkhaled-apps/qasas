# تحويل Qasas لتطبيق أندرويد (APK) — الخطوات

> **مهم:** مفيش APK مبني في التسليم ده. التطبيق الحالي **PWA** متثبت على الشاشة الرئيسية. الخطوات دي هي الطريقة القياسية للتحويل، وتم تجهيز المشروع عشان تعملها من غير إعادة كتابة.

المشروع مبني بطريقة متوافقة مع Capacitor:
- كل الواجهة ملفات ثابتة في `public/` (مفيش build step ولا bundler).
- كل الروابط والملفات بمسارات نسبية (`/css/app.css`, `/js/app.js`) بدون `localhost` مكتوب في الكود.
- الـAPI بيتنادى بنفس الأصل (`fetch('/api/...')`)، فلو الـWebView فتح التطبيق من نفس الدومين بيشتغل زي ما هو.
- الـService Worker و`manifest` موجودين، فالتطبيق بيشتغل أوفلاين كواجهة.

## الخيار أ — غلاف WebView على السيرفر (الأسرع، بدون أي تعديل كود)
مناسب لو الـbackend مستضاف على HTTPS.

```bash
npm i -D @capacitor/cli @capacitor/core @capacitor/android
npx cap init Qasas com.qasas.app --web-dir=public
```
في `capacitor.config.json`:
```json
{
  "appId": "com.qasas.app",
  "appName": "Qasas",
  "webDir": "public",
  "server": { "url": "https://app.qasas.eg", "cleartext": false },
  "android": { "allowMixedContent": false }
}
```
```bash
npx cap add android
npx cap sync
npx cap open android      # أو: cd android && ./gradlew assembleDebug
```

## الخيار ب — واجهة داخل التطبيق + API بعيد (أفضل تجربة)
1. انسخ `public/` جوه الحزمة (بدون `server.url`).
2. بدّل `fetch('/api/...')` في `public/js/app.js` لـ`fetch(API_BASE + '/api/...')` مع `API_BASE` من متغير، وفعّل CORS على السيرفر لنطاق التطبيق (`capacitor://localhost` و`https://localhost`).
3. الكوكيز: في WebView محتاج `SameSite=None; Secure` أو Bearer token بدل الكوكي.

## اللي محتاجه على جهازك
- **JDK 17** + **Android Studio** (أو Android SDK + Gradle) — مش موجودين في بيئة البناء الحالية.
- مفتاح توقيع (keystore) للتوزيع على Play.
- حساب Google Play (25 دولار) لو هتنشر.

## بعد البناء
- اختبر على جهاز حقيقي: تسجيل، رفع صورة (الكاميرا/المعرض محتاجين صلاحيات في `AndroidManifest.xml`)، إشعارات، RTL.
- حدّث `versionCode`/`versionName` مع كل نشرة.
