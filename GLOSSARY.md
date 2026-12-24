# Glossary

Terms used in the code and the specs. Code names in `backticks`.

## Music

- **Exercise** (`Exercise`): a drum exercise: title, start tempo, time signature and bars. Our own JSON model, rendered with alphaTab.
- **Bar** (`Measure`): one measure. Has one or two voices, and optional repeat start / repeat end (with a play count).
- **Voice**: a line of beats in a bar. Voice 0 is the **hands** (stems up), voice 1 the **feet** (kick and hi-hat pedal, stems down).
- **Beat** (`Beat`): one rhythmic position in a voice: a value plus its notes. No notes means a **rest**.
- **Note** (`Note`): one drum struck on a beat, with optional accent/marcato or ghost. Several notes on one beat form a **chord**.
- **Value** (`Duration`, dots, tuplet): how long a beat lasts. Measured in **ticks**, 3360 per quarter (`TPQ`).
- **Tuplet group**: a run of tuplet beats with the same division that fills one plain value (three triplet eighths, or a triplet quarter and eighth = one quarter). Edits keep groups whole.
- **Hand drum / feet drum**: `KIT[drum].voice` 0 or 1. Sticking, flam/drag/ruff and buzz apply only to beats with a hand drum.
- **Valid bar**: every used voice adds up to exactly the time signature. Invalid bars are allowed and **marked**: too long (red) or short (yellow).

## Practice

- **Practice routine** (short: **routine**, `Routine`): an ordered list of routine items, built by the user and practised from first to last. A routine may be empty.
- **Routine item** (`RoutineItem`): one entry in a routine: an exercise's place in it. It has its own item tempo and an optional note. The same exercise can be in many routines, and more than once in one routine; each place is its own item.
- **Hidden item**: a routine item whose exercise is not on the device: it was deleted, has not arrived from the account yet, or is swapped with no account's version. An item is hidden also when its exercise is on the device but cannot be read by this version of the app. It is left out wherever the routine is shown, practised or counted, and it stays in the routine, so it is shown again when its exercise comes back. Only saving a change to the routine from its edit state drops it: a Save without unsaved changes stores nothing. An item whose exercise is there and cannot be read is not dropped by that either.
- **Practice** (of a routine): going through a routine's items one at a time, from first to last. It works from the routine and its exercises as they were when it started. What changes meanwhile, on this device or in the account, shows when the practice is left.
- **Keep running** (`keepRunning`): whether a running click carries on when practice moves to another item. Playback does not: every move stops it. Each routine has its own, and it is on until the user switches it off while practising. It is stored at once, and it is no part of the routine: switching it does not change the routine.
- **Item tempo**: the tempo a routine item is practised at. It begins as the exercise's start tempo and then belongs to the item: changing it changes neither the exercise nor any other item.
- **Routine sheet**: a routine drawn as one music sheet: its name, then each routine item's notation in order, one exercise per row, with the item tempo as its tempo mark. An empty routine is a blank page with its name. While practising, the current item is shown alone on the sheet's paper: the sheet's width, type and size of notation. Not the editor's **sheet**, which shows one exercise.
- **Natural width** (of a bar): how wide alphaTab draws a bar when it neither stretches nor presses it, at a given scale.
- **Least width** (of notation, `leastWidth`): the narrowest its score may be for no bar to be pressed together and no line but the last to have one bar: what its first two bars need side by side on the first line, or what a later bar needs at the start of a line with the bar after it beside it, whichever is more. Every score on a paper of the Routines tab has it, and the paper is as wide as that needs: the routine sheet, and the page of it that is shown while practising, are wider than their own least width where the notation asks for it. The small picture of one exercise in the item list and the exercise picker has none. Several notations on one paper share the widest of theirs.

## Sound

- **Output** (`openSound`): the app's one way to the loudspeaker: one audio context with one clock, the **master** that everything goes through, and the ticker that wakes up whoever schedules sound. The metronome and playback share it.
- **Bus**: what the sounds of one run go through, from a start to its stop, so that the run can be silenced as a whole.
- **Heard time** (`heardNow`): the time on the output's clock that reaches the ear right now. It is behind the clock by the latency. What is shown in step with the sound goes by it.
- **Interruption**: the browser takes the sound away, as during a phone call. What sounds stops, and does not start again by itself.
- **Beat unit** (`unit`): the note value of one beat, as the time signature has it. On a page with notation the tempo counts quarter notes, and the click takes its beat unit from the exercise. On the Metronome tab a beat has none.

## Playback

- **Playback** (`Playback`): the app sounding an exercise from its notation. Not the metronome, which knows no notes.
- **Timeline** (`Timeline`): an exercise as playback needs it: its bars in playing order, repeats written out, and its strokes, all in ticks. It has no tempo. It has every stroke, also of a muted drum.
- **Stroke** (`Stroke`): one sounding hit on the timeline. A note can have several (flam, roll). Its **velocity**, 1 to 127, is how hard it is struck.
- **Played bar** (`PlayedBar`): one time that a bar is played. A repeated bar has one for each time.
- **Run** (`Run`): playback from Play to Stop or to its end. The app has one at a time. It counts its own ticks, which go on when the exercise is played again, and the count-in is before 0. Not the **sync run**.
- **Count-in**: the bar of clicks before playback starts. It is heard with the click off, too, and has every beat of the bar, also those that are muted in the metronome. A run that joins a running click at its bar line has none.
- **Playhead** (`Playhead`): the line that shows where playback is in the notation, with a tint on the bar that plays. It goes by the heard time. Never "cursor", which is the editor's.
- **Drawn notation** (`DrawnNotation`): where alphaTab has put the lines of music, bars and beats of its last drawing. The playhead goes by it.
- **Following** (`Following`): scrolling whatever the notation is in, so that the line of music that plays and the one after it stay in view. Scrolling by hand ends it until the next Play.
- **Click switch** (`ClickSwitch`): on means that it clicks now. While playback runs, playback makes the clicks, in the bars of the exercise, and gives them back to the metronome when it ends.
- **Drum switch** (`DrumSwitch`): what mutes a drum in the settings of playback. All ways to strike a drum share one, as the rimshot does with the snare. It does not matter whether hands or feet play it, or in which voice it is written.
- **Muted** (of a drum): it is not heard, in any exercise, until it is turned on again. Its strokes are still played by whoever plays along, so a muted closed hi-hat or pedal stops an open one that is heard. Not a muted beat of the metronome.
- **Sound set** (`SoundSet`): the samples playback uses. One is built in; others are imported from a sample library. Never "kit": `KIT` is the list of drums that can be written, and otherwise the word is only for what Hydrogen calls so.
- **Imported sound sets** (`SoundSetStore`): the sound sets the user has added on this device, in an IndexedDB database of their own. They belong to no account and never sync. Without a usable IndexedDB they are kept in memory until the app is closed.
- **Chosen sound set**: the one playback uses, a device setting. When it is not on the device, the built-in one is used and the setting stays as it is.
- **Leftovers**: samples in that database whose sound set was never completed, because its import was cut off. They are removed when the app next reads the sets, unless a tab is importing, and by the next import before it begins.
- **Layer** (`Layer`): the recordings of a drum struck about equally hard, up to a highest velocity. Not an instrument's layer of Hydrogen, which is a region.
- **Take**: one of several recordings of the same drum at the same loudness, played in turn. The turns start over with each run.
- **Stand-in** (`standIns.ts`): the sound a drum borrows when a sound set has none for it. Not the stand-in server.
- **Choke**: a stroke stops another sound, as closing the hi-hat stops the open one.
- **Room** (of a grace note): the time there is before its beat, from the last stroke of the same part (hands or feet). Grace notes are 30 ms apart, and closer together where the room is less.
- **Sample library** (`Library`; short: **library**): a file or folder in a common format that a sound set is imported from, described in one way whatever the format.
- **Program** (`Program`): one playable set of sounds in a library, where it has several: a program of SFZ, a preset of SF2.
- **Library sound** (`LibrarySound`): one thing in a library that can be struck: a drum, or one way of striking it. It is not a note: several can be on one.
- **Region** (`Region`): a sample of a library sound and when it is played. All the regions that fit a stroke sound together, such as the microphones of one recording. An import mixes them down to one take.
- **Mapping** (`Mapping`): which library sound each drum has. It is guessed from types, names and notes, and the user can correct it.
- **Import** (`importing.ts`): the way from the file the user chooses to a stored sound set. The app has one at a time. It is not part of the dialog that shows it, so it goes on when that is closed.
- **Hearing a sound** (`hear.ts`): one stroke of a library sound, before anything is stored, as the drum will sound with it. It stops playback.

## Editor

- **Cursor** (`Cursor`): bar, voice, beat index. The beat index may be one past the last beat: the **append position**.
- **Selected value** (`Palette`): the value chosen in the toolbar; applies to the cursor beat and to new notes.
- **Autofill**: keeps every bar full; a new value overwrites following beats and gaps become rests.
- **Note button**: a drum button in the dock. Tapping adds the drum and moves on; tapping a drum the beat has removes it.
- **Focused note** (`focus`): the drum of the last note button tapped; articulation acts on it (else the beat's first note).
- **Last entry** (`lastEntry`): where the last note went and where the cursor moved after it; a chord (second finger or Shift) goes onto that beat while the cursor hasn't moved.
- **Voice mode** (`VoiceMode`):
  - **single**: feet merged onto the hands' stems. A **fallback bar** keeps a separate feet voice because its rhythms can't be combined (e.g. straight kicks under triplets).
  - **separate**: every bar has both voices, feet rests shown. Each voice takes only its own drums.
- **Music key** (`musicKey`): a document's content as a string, independent of note order and of an empty feet voice. **Saved** is the last saved or opened document, reshaped with the history when the voice mode changes; unsaved changes (**dirty**) means the two music keys differ.
- **Commit**: the one path every change takes. It shapes the document (autofill, feet voice), records an undo step (exercise + cursor) and keeps the cursor on something that exists.
- **Toolbar / sheet / dock**: the editor's three stacked parts. The dock can be hidden.

## Accounts and sync

- **Account**: one person's identity on the server, which their exercises, routines and user settings belong to. It is optional: without one, everything stays on the device.
- **Signed in**: said of a device, not of a person: the device is connected to an account, and its session holds, as far as the device knows. It is signed in to one account at a time. While it is, everything the user makes on it belongs to that account. A device whose session has ended is still **connected** and not signed in.
- **Sign-in code** (`SignInCode`): six digits mailed to an email address; entering them signs the device in to that address's account. An address without an account gets one the first time. There is no password.
- **Session**: what the server knows a signed-in device by, from entering a code until signing out or 90 days without use. Each device has its own. When the server says that there is none, the **session has ended**: the device keeps everything and stops syncing until the user signs in again.
- **Code step**: the part of signing in between asking for a sign-in code and entering it. Deleting an account has the same step when the last sign-in is more than 24 hours ago. The device remembers it, and what the code is for, for as long as the code can be valid.
- **Waiting account**: an account that somebody has signed in to on a device that still holds the data of another one with another address. It waits for the user's answer: it takes the device over, which removes the other account's data, or it is signed out again. Nothing syncs meanwhile.
- **Sync**: bringing a device and its account to the same exercises, routines and user settings. The device stays usable without a network; it syncs when it next can.
- **Asked to delete**: said of a device whose user has asked for the account to be deleted, while the server has not said what came of it, because its answer was lost. The server's next word on the session settles it: with no session the account is gone, and with one the request never arrived. No session in answer to the first request itself is no such word: nothing was deleted, and the session has ended.
- **Connected** (to an account): said of a device: everything it holds belongs to that one account, and it syncs with it. A device stays connected when its session ends, until the user signs in again, the account's data is removed from it, or it forgets the account. A device that is connected to no account holds only what was made on it without one.
- **Removing an account's data** (from a device): every exercise and routine and the user settings go from the device, and it is connected to no account afterwards. The account keeps what reached it. It is what signing out does, and what happens when another account takes the device over. The device counts how often that has happened, so that a tab that was asleep can tell it from forgetting an account.
- **Forgetting an account** (by a device): the device keeps what it shows and is connected to no account afterwards: every exercise and routine becomes one that was made on it without an account, and nothing waits to be sent. Nothing is discarded: a swap that is beside the account's version becomes an exercise or a routine of its own. It is what a device does with an account that has been deleted.
- **Sync run** (short: **run**): one round of sync. The device sends its unsent changes, then receives what changed in the account. One runs at a time for a device, across all its tabs.
- **Mutation** (`Mutation`): one unsent change as it is sent to the account: a save or a delete of one record, made from a version of the account's. It has an id of its own, so the account applies it once however often it is sent.
- **On its way**: said of a mutation that was sent and, as far as the device knows, not answered. A lost answer leaves it so, and the next run sends it again.
- **Pull cursor**: how far a device has received what its account holds. A run receives what changed since then; a device without one receives everything.
- **Arrival**: a number a record gets on the device whenever the account replaces what the device shows of it. An editor compares it to tell whether the record has changed since the editor opened it.
- **Opened** (`Opened`): what an editor or an edit state remembers of the record it edits: the record as it was when it opened, and after each of its own saves the record anew. A save onto a record that has arrived since is a conflict.
- **Dropped delete**: a delete that the account did not take because it holds a newer edit of the record. The record is kept on the device, and the user is told.
- **Stand-in server**: the sync server in memory that the app's tests sync with. It answers every scenario of the contract suite as the real server does.
- **User settings**: the settings that belong to the person and sync with the account: the editor's autofill and voice mode.
- **Device settings**: the settings that belong to the device and never sync: whether the dock is shown, the metronome's settings, those of playback and the analytics consent.
- **Device store** (`DeviceStore`): the device's own copy of every exercise and routine, the user settings and each routine's Keep running, kept in the browser's IndexedDB. Everything the app shows of them comes from it.
- **Record** (`DeviceRecord`): one entry of the device store, under its kind and its id: one exercise, one routine, the user settings, or one routine's Keep running.
- **Step** (`Step`): a change to the device store, said as a function of the records it is made to. It is made at once to what the tab shows, and then to the records as IndexedDB holds them at that moment.
- **Waiting change**: a save or a delete that a tab could not store because the browser's database failed. The tab shows it, and stores it once the database works again. If another tab has changed the same record since, it does not undo that: a save becomes an exercise or a routine of its own, and a delete does nothing.
- **Outdated** (of a tab): a newer version of the app, open in another tab, has changed the database. The tab has stored what it was told until then, stores nothing any more, and has to be reloaded. Until then nothing can be saved in it, and its account page offers nothing but the reload.
- **Carry-over** (`carryOver`): moving what an older version of the app kept in localStorage into the device store. It is looked for at every start. Not what an account does that takes the device over (see **Waiting account**).
- **Notice**: a short message at the edge of the screen that goes away by itself. It needs no answer and blocks nothing. What needs an answer or has to stay on the screen is no notice.
- **Account's version**: an exercise or routine as the account holds it: what the devices agree on.
- **Unsent change**: a save or a delete made on this device that has not reached the account yet.
- **Conflict**: an exercise or routine was changed both on this device and in the account since the device last synced. Which change is newer by the clock plays no part.
- **Swap**: this device's version of an exercise or routine, set aside because of a conflict. It exists only on this device, until the user saves or discards it, or the device forgets the account. While it exists the device shows the account's version, and the entry carries a mark in its catalog.
- **Deletion mark**: what the account keeps of a deleted exercise, routine or Keep running, without its content, so that its devices learn of the delete. It is kept for 30 days. Never short **mark**: that is the swap mark.
- **Swap mark** (`SwapMark`; short: **mark**): the sign on a swapped exercise in the Exercises list and on a swapped routine's tile in the Routines catalog. It says that this device has a version that was never sent.
- **Swap question** (`SwapQuestion`): asked when a swapped exercise is opened in the editor or a swapped routine is opened: open the account's version, open this device's, or discard this device's. It shows when each was saved. An editor or edit state that is open when its record becomes swapped asks it there.
- **Swap with no account's version**: a swap of something the account has deleted. It is in its own catalog only, under this device's title, and the question offers to open this device's version or to discard it.

## Styling

- **Token**: a semantic color in `src/styles/theme.css` (`brand`, `surface`, `paper-fg`, …). App code uses tokens only; `npm run lint:tokens` enforces it. shadcn/ui's own color names (`primary`, `accent`, `muted`, …) are aliases of tokens, for its generated components in `src/components/ui` only.
- **Paper**: the sheet's light surface and ink (`paper-*` tokens). It stays light in every theme.
