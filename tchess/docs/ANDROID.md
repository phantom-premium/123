# Android-приложение

WebView с вашим сайтом. Собирается на GitHub.

1. Загрузите проект в репозиторий вместе со скрытой папкой `.github`.
2. Settings → Secrets and variables → Actions:
   - вкладка **Variables**: `APP_URL` = адрес сайта, например `https://example.onrender.com`;
   - вкладка **Secrets**: `ANDROID_KEYSTORE_BASE64` и `ANDROID_KEYSTORE_PASSWORD` из архива с ключом.
3. Actions → Android APK → Run workflow.
4. Когда сборка закончится, скачайте `tchess-apk` внизу страницы запуска: внутри APK.

Ключ подписи храните отдельно и не добавляйте в репозиторий: без него нельзя выпустить обновление.
