/** Drag-and-drop payload type for an inbox item dragged onto the schedule. */
export const INBOX_DRAG_TYPE = "application/x-timeblock-inbox";

export interface InboxDragPayload {
  id: number;
  text: string;
}
