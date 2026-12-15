CONSISTENCY BUDDY: SETUP GUIDE
==============================

Everything below works from your iPhone. You don't need a Mac.
Step 1 is required. Steps 2 to 5 are optional extras you can add later.


1. PUT THE APP ONLINE (free, GitHub Pages)
------------------------------------------
a. Unzip the file in the Files app (tap it). You get a folder called "buddy".
b. Go to github.com and sign up or log in.
   Tip: in Safari, tap "aA" and choose "Request Desktop Website" if pages are cramped.
c. Tap "+" then "New repository". Name it "buddy", choose Public, tap "Create repository".
d. Tap "uploading an existing file". Select ALL the files inside the buddy folder:
   index.html, app.js, seed.js, sw.js, manifest.json, icon-180.png, icon-192.png,
   icon-512.png (the README and widget script are optional). Tap "Commit changes".
e. Open Settings > Pages. Under Branch choose "main" and "/ (root)", tap Save.
f. Wait 1 to 2 minutes. Your app is at:  https://YOUR-USERNAME.github.io/buddy/
g. Open that link in Safari, tap Share, then "Add to Home Screen".

h. Save "My starting data.json" (sent to you separately, NOT uploaded to GitHub) to the
   Files app. Open the app from the Home Screen, tap "Choose file" on the welcome card and
   pick it. Your Days 1 to 19, both course checklists and your cycle history load in.

The code on GitHub is public, but it holds none of your data. Your data stays on your phone
(and in your own Supabase project if you set up step 2). Never upload the starting data
file or a backup to GitHub.

Always open the app from its Home Screen icon. It keeps its own data, separate from Safari.


2. CLOUD SYNC (free Supabase project, needed for the widget)
-------------------------------------------------------------
a. Go to supabase.com, sign up, and create a new project (any name, pick a region near you).
b. Open "SQL Editor", paste this, and tap Run:

   create table tracker (
     user_id uuid primary key default auth.uid() references auth.users on delete cascade,
     data jsonb not null,
     updated_at timestamptz default now()
   );
   alter table tracker enable row level security;
   create policy "own data" on tracker for all
     using (auth.uid() = user_id) with check (auth.uid() = user_id);

c. Open Project Settings > API. Copy the "Project URL" and the "anon public" key.
d. In the app: Today > gear icon > Cloud sync. Paste both, enter your email and a new
   password, tap "Create account". Confirm the email Supabase sends, then tap "Sign in".
e. From then on every change syncs by itself. "Synced at ..." shows it worked.

Keep the password private. The anon key is meant to be public; your data is protected
by the login and the "own data" rule above.


3. HOME SCREEN WIDGET (free Scriptable app, needs step 2)
-----------------------------------------------------------
a. Install "Scriptable" from the App Store.
b. Open it, tap "+", paste everything from widget-scriptable.js, name it "Buddy".
c. Tap the play button once. Enter the same URL, anon key, email and password.
d. Long-press your Home Screen > "+" > Scriptable > choose medium > Add Widget.
   Long-press the widget > Edit Widget > Script: Buddy.
   It shows Day N, calories, protein, steps, study hours and workouts, refreshing about
   every 30 minutes.


4. STEPS FROM APPLE HEALTH (Shortcuts)
---------------------------------------
The app accepts data in its link, so a Shortcut can send your steps every night.
a. Shortcuts app > Automation > "+" > Time of Day > 10:30 PM, Daily > Run Immediately.
b. Add these actions:
   - "Find Health Samples": Type is Steps, Start Date is Today. Group by Day.
   - "Calculate Statistics": Sum of Health Samples.
   - "Text":  https://YOUR-USERNAME.github.io/buddy/?steps=[Statistics]
   - "Open URLs".
c. Optional extras you can add to the same link:  &sleep=7.5   &weight=84.6
   &workout=1   &period=start   (for example from a Sleep Focus or workout automation).


5. REMINDERS TO LOG (Shortcuts, no server needed)
--------------------------------------------------
Shortcuts > Automation > "+" > Time of Day, then add "Show Notification" with your text.
Suggested times: 8:00 weigh-in · 9:30 breakfast · 2:00 lunch · 7:00 study hour ·
9:30 dinner · 11:15 phone down. Tapping a notification opens Shortcuts; add an
"Open URLs" action with your app link to jump straight in.


USING IT
--------
- Today: your day count, rings, workouts, study, little wins and the full to-do list.
  Tap a to-do to tick it, add your weight or steps, or jump to the right tab.
- Food: tap "+ Add" on a meal. Tap a favourite, type it in, or "Paste from ChatGPT".
  Tap a food's tag to switch between Home, Planned swap, Cheat meal and Outside.
  Your first cheat meal each week (Mon to Sun) is planned; extra ones count as off plan.
- Study: start the timer or tap +15 / +30. Tick lectures as you finish them.
  "Rename lectures" lets you name the Java videos from 58 onward.
- Progress: Week, Month, 3 months, 6 months or Year.
- Cycle: log your period, spotting and how you feel. Predictions come from your own cycles.
- Settings (gear on Today): targets, step goal (raise it any time), backup and sync.

What counts as a good day:
- Calories within 10% of 1,700  - Protein 80 g or more  - Steps 5,000 or more
- Food all home-made or a planned swap (your weekly cheat meal is fine)
- Study 2 hours (1 per course)
Fat loss consistency is the share of those food, protein, step and calorie checks you hit
on logged days. Job switch consistency is the share of days since 15 Dec you hit 2 hours.
