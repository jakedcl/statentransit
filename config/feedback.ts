/** Feedback form limits and payload, shared by the form and the Worker. */
export const FEEDBACK_MESSAGE_MAX = 2000;
export const FEEDBACK_EMAIL_MAX = 254;

export type FeedbackPayload = {
  /** Same ID on a retry, so one message is never emailed twice. */
  id: string;
  message: string;
  email: string;
  /** Hidden field. People leave it empty; bots fill it in. */
  website: string;
  /** How long the form was open before sending. */
  openMs: number;
};

export function looksLikeEmail(value: string): boolean {
  return value.length <= FEEDBACK_EMAIL_MAX && /^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/.test(value);
}
