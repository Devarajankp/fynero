# Fynero offline: no account, no setup

The same app, with your data kept **only on your own device**. No Supabase, no Vercel, no login.

## Use it in the browser

Open **https://devarajankp.github.io/fynero/** once with internet. After that it works without internet.

| Device | Install it like an app |
|---|---|
| Android (Chrome) | Menu (three dots) → **Add to Home screen** / **Install app** |
| iPhone (Safari) | Share → **Add to Home Screen**. Do this: Safari can clear data of sites you have not added |
| Windows (Chrome / Edge) | Install icon at the right end of the address bar |

## Android app file (APK)

Download the newest `Fynero-x.y.z.apk` from [Releases](https://github.com/Devarajankp/fynero/releases) on your phone and open it.
Android asks to allow installs from your browser: allow it for this once. Needs Android 8 or newer.

## Look after your data

- It lives **only on this device**. Uninstalling the app or clearing browser data deletes it.
- **Back up** every couple of weeks: Settings → Your data → Backup (choose a password). Keep the file somewhere else, such as Drive.
- New phone: install, then Settings → Your data → Restore.
- The website and the APK keep separate data. Pick one, or move with a backup file.
- App lock stops someone opening the app. It does not encrypt the stored data, so keep your phone's screen lock on.
- Forgot the app PIN? The only way in is to erase the app's data and restore a backup.
- Notifications cannot run while the app is closed. Use Settings → Reminders → **Due dates in your phone calendar**.

## For the repository owner (one time)

**Website:** Settings → Pages → Source → **GitHub Actions**. Then Actions → *Offline web app* → Run workflow.
GitHub Pages is free for public repositories (soft limits: 1 GB site, 100 GB traffic a month). Visitors' data never reaches you.

**Signing key for the APK.** Without it the build makes a test APK that later versions cannot install over.
Run this once in Windows PowerShell, on your own computer. Change the password first.

```powershell
$pw = Read-Host "New key password" -AsSecureString
$c = New-SelfSignedCertificate -Type CodeSigningCert -Subject "CN=Fynero" -CertStoreLocation Cert:\CurrentUser\My -KeyExportPolicy Exportable -KeyLength 2048 -NotAfter (Get-Date).AddYears(30)
Export-PfxCertificate -Cert $c -FilePath "$HOME\Desktop\fynero-key.p12" -Password $pw | Out-Null
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\Desktop\fynero-key.p12")) | Set-Clipboard
"Done. The key is copied to the clipboard."
```

Then in the repository: Settings → Secrets and variables → Actions → New repository secret:

- `ANDROID_KEYSTORE_BASE64`: paste the clipboard
- `ANDROID_KEYSTORE_PASSWORD`: the password you typed

Keep `fynero-key.p12` and the password somewhere safe. **If you lose them, nobody can update the installed app.**
Never put the file in the repository or send it to anyone.
