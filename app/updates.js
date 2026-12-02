/*
 * Update summaries shown once in a "What's new" sheet after the app updates (see whatsNew() in app.js).
 * Newest first. The top entry describes the update being built on the dev branch: add a line to it for every
 * change the user will notice. Once that branch is merged into main (the release), start a new entry above it
 * with the next id. Ids are never reused; the app remembers the last one it showed (localStorage liftlog.seen).
 */
const UPDATES = [
  {
    id: 2,
    items: [
      [
        'Your workouts in your Google Drive',
        'Sign in with Google and Lift Log keeps your plan, workouts and goals in a private folder in your own Google Drive that only the app can open. Nobody else can see them.'
      ],
      [
        'Use it on more than one phone',
        'Sign in with the same Google account on another phone and everything is there. Changes made offline or on two phones are merged.'
      ],
      [
        'Sync status',
        'A small pill at the top shows Synced, Syncing or Offline. If it says Reconnect, tap it. Sign out from Edit plan, Advanced settings.'
      ]
    ]
  },
  {
    id: 1,
    items: [
      [
        'Swap workout days',
        'In Edit plan, drag a workout onto another workout day and the two swap places. Dropping on a rest day still moves it.'
      ],
      [
        'Advanced settings',
        'The bottom of Edit plan now has an Advanced settings section. Theme and Backup & restore moved in there.'
      ],
      [
        'Edit a saved workout',
        'In Advanced settings, pick a past day to fix what was logged: add auxiliary muscles, change sets, mark exercises done, or add and remove them. Stats update to match.'
      ],
      [
        'Abductors',
        'A new Legs muscle for the outer hip and thigh. Pick it as a main or auxiliary muscle; it has its own ring and goal in Stats.'
      ]
    ]
  }
];
