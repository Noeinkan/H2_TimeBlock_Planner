# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Drag a block to another time or another day, and resize it from the top or bottom edge. Times snap to 15 minutes, with a preview while you drag. Phones show one day or three days; a wide screen shows the week.
- On a touch screen, press and hold a block to pick it up, so a swipe can still scroll the schedule.
- Delete a block from the block, from its editor, or with Delete or Backspace when it is selected. An Undo action puts it back. Deleting no longer asks you to confirm first.
- Linear issues in the side panel: your open assigned issues, with sub-issues nested under their parents (identifier, title, state, and a link). Drag an issue onto the schedule to create a time block linked to it. From the panel you can add a sub-issue, move an issue under a different parent, or close an issue in Linear. Those actions run only when you choose them. Set `LINEAR_API_KEY` on the server (Linear → Settings → Security & access → Personal API keys). The planner still runs if the key is missing or Linear cannot be reached.
- Sync in the header, with Pull and Push counts and the time of the last sync. Pull brings in Linear issues updated since last time (new inbox items, and title or closed state on linked blocks) plus starred Gmail or flagged Outlook mail. Push sends pending title edits and completed blocks back to Linear, including an optional schedule comment. If both sides changed, the newer local edit is kept and the summary says so. Gmail and Outlook stay “Not connected” until you connect them; missing credentials are skipped.

### Changed

- Shutdown lists its warnings first. The day is marked done only after you confirm.
- Logging out ends the session on the server, not only in the browser.

### Fixed

- A drag stays on the time you point at instead of drifting as you move.
- A tap on a block no longer moves it, and releasing a drag no longer opens the editor.
- Saving a block keeps its notes, and a block the server has already stored stays on the schedule.
- A save stays on the day you were editing if the visible day changes before it finishes.
- The schedule no longer blocks vertical scrolling on touch.
