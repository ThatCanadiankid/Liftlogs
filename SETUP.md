# Setting up Google sign-in and Drive sync

Lift Log keeps each person's workouts in their own Google Drive, in the hidden **app data folder**: a private folder only Lift Log can open, which doesn't appear in their Drive and which nobody else, including you, can see. There's no server; the app talks to Google straight from the phone.

For that, the app needs an **OAuth client ID** from a Google Cloud project. These are the steps, done once, by hand. **Done on 2026-12-02**: the client ID is in `app/config.js`. (With an empty `googleClientId`, the app works without sign-in and keeps data only on the phone.)

> **Warning: the client ID must never change once anyone has signed in.**
> The app data folder belongs to the Cloud project behind the client ID. A different client ID, even in a new project with the same name, sees an empty folder, and everyone's synced workouts are orphaned: still in their Drive, but unreachable by the app. Keep the project, and don't delete the OAuth client.

You need a Google account. Everything below is free for this kind of use.

## 1. Create the project

1. Go to https://console.cloud.google.com/ and sign in.
2. Top bar: open the project picker, then **New project**.
3. Name it something like `Lift Log`, leave Organization as is (or "No organization"), and click **Create**.
4. When it's ready, make sure it's selected in the project picker.

## 2. Enable the Google Drive API

1. Left menu: **APIs & Services → Library**.
2. Search for **Google Drive API**, open it, and click **Enable**.

## 3. Configure the consent screen (Google Auth Platform)

The menu names below are the current ones; older consoles call this section "OAuth consent screen".

1. Left menu: **APIs & Services → OAuth consent screen** (or **Google Auth Platform → Branding**). If asked, click **Get started**.
2. **App information:** App name `Lift Log`; User support email: your email.
3. **Audience:** choose **External** (so any Google account can sign in, not just accounts in a Workspace organization).
4. **Contact information:** your email. Agree to the user data policy and click **Create**.
5. **Branding** (optional but recommended): add the app's home page `https://thatcanadiankid.github.io/Liftlogs/app/` and, under **Authorized domains**, add `thatcanadiankid.github.io`. You can upload `app/icon-512.png` as the logo, but a logo makes Google ask for a brand verification, so it's simpler to leave it out.
6. **Data access → Add or remove scopes.** Add exactly these, then **Update** and **Save**:
   - `.../auth/drive.appdata` (See, create, and delete its own configuration data in your Google Drive)
   - `openid`
   - `.../auth/userinfo.profile`
   - `.../auth/userinfo.email`

   All four are **non-sensitive** scopes, so no Google verification is needed.
7. **Audience → Publishing status:** click **Publish app** and confirm, so the status reads **In production**.
   While the app is in "Testing", only listed test users can sign in, and their access expires after 7 days. Because every scope is non-sensitive, publishing doesn't need a review.

## 4. Create the Web OAuth client

1. Left menu: **APIs & Services → Credentials** (or **Google Auth Platform → Clients**).
2. **Create credentials → OAuth client ID** (or **Create client**).
3. Application type: **Web application**. Name: `Lift Log web`.
4. **Authorized JavaScript origins**, add each of these (origins only: no paths, no trailing slash):
   - `https://thatcanadiankid.github.io` (production; the app lives at `/Liftlogs/app/` under it)
   - `http://localhost:8000` (local development with `python3 -m http.server 8000 --directory app`)
   - `http://localhost` (optional, for other local ports you might use, add each as `http://localhost:PORT`)
5. **Authorized redirect URIs:** leave empty. The app uses the token flow in a popup and needs none.
6. Click **Create**. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`). There's also a client secret: **don't use it or put it anywhere**. The app is client-only and doesn't need it.

Changes to origins can take a few minutes (occasionally longer) to take effect.

## 5. Put the client ID in the app

1. Open `app/config.js` and set `googleClientId: '...apps.googleusercontent.com'`. The client ID isn't a secret; it's fine in a public repository.
2. Run `python3 tests/run_all.py`, then `python3 tools/release.py` to bump the version, and commit.
3. Merge into `main` (the release). On the phone, open the app twice to update.
4. The app now shows a **Continue with Google** screen. Signing in on the phone that already has workouts moves them into Drive; they're removed from the phone's own storage only after Drive has them.

## Checking it worked

- In the app: the small status pill at the top shows **Synced**, and **Edit → Advanced settings** shows the signed-in account.
- In Drive: open https://drive.google.com/, then **Settings (gear) → Manage apps**. Lift Log is listed with "Hidden data". The files themselves aren't visible in Drive; that's what the app data folder is for.
- To try a second device, sign in with the same Google account on it; the plan and history appear.

## If something goes wrong

- **"Error 400: redirect_uri_mismatch" or "origin_mismatch"**: the page's origin isn't in the client's Authorized JavaScript origins (step 4). Check for `http` vs `https`, the port, and a trailing slash.
- **"Access blocked: This app's request is invalid"** or only some accounts can sign in: the consent screen is still in Testing (step 3.7).
- **Sign-in popup doesn't appear**: allow popups for the site. On Android, sign-in happens in a popup window over the app.
- **Status pill says Reconnect** after the app has been closed for a while: tap it. Google's browser-only sign-in can't always renew silently (see the README's notes on limits); nothing unsynced is lost.
