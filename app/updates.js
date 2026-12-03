/*
 * Update summaries shown once in a "What's new" sheet after the app updates (see whatsNew() in app.js).
 * Newest first. The top entry describes the update being built on the dev branch: add a line to it for every
 * change the user will notice. Once that branch is merged into main (the release), start a new entry above it
 * with the next id. Ids are never reused; the app remembers the last one it showed (localStorage liftlog.seen).
 */
const UPDATES = [
  {
    id: 5,
    items: [
      [
        'Updates arrive by themselves',
        'The app now checks for a new version each time you open it and switches to it, so no more opening it twice.'
      ]
    ]
  },
  {
    id: 4,
    items: [
      [
        'Female body map',
        'The body map can now show a female figure. Pick Male or Female in Settings, under Appearance.'
      ]
    ]
  },
  {
    id: 3,
    items: [
      [
        'Settings fixes',
        'Your initial is now centred in the profile picture, and your name on the profile updates as you type it.'
      ]
    ]
  },
  {
    id: 2,
    items: [
      [
        'Sign in with Google',
        'Lift Log now uses your Google account. Your plan, workouts, goals and profile are saved to it.'
      ],
      [
        'Use it on more than one phone',
        'Sign in with the same account on another phone and everything is there. Changes made offline or on two phones are combined.'
      ],
      [
        'Settings',
        'Tap the round button with your initial, top right, for Settings: your profile, a display name and colour, theme, saved workouts, backup and sign out.'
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
