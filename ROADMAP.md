# Roadmap

Planned work for the time-block planner, in priority order. The current app already plans a day or week, drags and resizes blocks, and links a block to a Linear issue. A basic Pull/Push sync is in the header (Linear both ways, Gmail and Outlook pull only, last-write-wins). Items below are not built yet, except where noted.

## 1. Two-way Linear sync — basic version shipped

Pull and Push sync assigned issues and send block completions and title edits back to Linear. Conflicts keep the newer local edit and say so in the summary.

Still open:

- A scheduled sync, instead of only when you press Pull or Push.
- A review screen when both sides changed, instead of last-write-wins.
- Parent moves in Linear updating every linked block, not only the title and closed state.

## 2. Google Calendar overlay

Not the same as the Gmail pull already in Sync. That only copies starred mail into the inbox.

Meetings from Google Calendar show on the schedule as fixed, read-only blocks so you can plan around them.

- Read-only events for the visible day or week, with title and time.
- They occupy the grid but cannot be moved, resized, or deleted in the planner.
- Your own time blocks still save locally and can sit beside a meeting.
- Connect with the owner's Google account. No write-back to Google Calendar in this pass.

## 3. Planned vs actual tracking

Compare what you planned with what happened, and see how closely the week followed the plan.

- Mark a block done, overran, or skipped, using the statuses the planner already stores.
- Record actual start and end when a block overruns or finishes early.
- A weekly view of planned time versus time actually spent, including skipped blocks.
- Keep the existing deep-work hours and shutdown streak.

## 4. Templates and recurring blocks

Add a repeated routine in one click instead of recreating the same blocks every day.

- Save a set of blocks as a template, such as a morning routine or a weekly review.
- Apply a template to today or to a chosen day, without overwriting blocks that are already there.
- Simple recurrence, such as every weekday, that you can skip or edit for a single day.
- Templates stay in the planner. They are not synced to Linear or Google Calendar.

## 5. Focus timer and reminders

A countdown for the block you are in, and a browser notification before the next one starts.

- Start a timer from the current block and see the time remaining.
- Notify in the browser a few minutes before the next block.
- Notifications only when the browser is allowed to show them.
- The timer does not change the saved block unless you mark it done or skipped.

## 6. Keyboard shortcuts and quick add

Add and edit blocks from the keyboard, including a short natural phrase.

- A quick-add field that understands input such as `standup 9:30 15m`.
- Shortcuts for the actions you already do with the mouse: new block, delete, undo, and move between days.
- Shortcuts do not fire while you are typing in a text field.
- Show a short list of shortcuts in the app.

## 7. Installable app (PWA) with offline support

Install the planner on a phone or desktop and keep planning when the network drops.

- A web app manifest and service worker so the browser can install it.
- Open the schedule and edit blocks offline. Sync to the server when you are back online.
- Offline use does not call Linear or Google Calendar until the connection returns.
- This is still the web app, not a native store app.

## 8. Flexible weekly shutdown goal

Build a regular shutdown habit with a goal that leaves room for days off.

- Start with a goal of three days per week and let users adjust it.
- Count each day once when the shutdown ritual is confirmed. Any day in the week can count toward the goal.
- Show progress in the weekly view, for example “2 of 3 days closed,” and acknowledge when the goal is reached.
- Evaluate how often users complete a shutdown the following week, especially after a week below their goal.
