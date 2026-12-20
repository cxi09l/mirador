import { storedChoice } from "./stored-choice.ts";

export type CodeWrap = "scroll" | "wrap";

const codeWrap = storedChoice<CodeWrap>("mirador-code-wrap", ["scroll", "wrap"], "scroll");

export const storedCodeWrap = codeWrap.get;

export const setCodeWrap = codeWrap.set;

export const useCodeWrap = codeWrap.use;

export const otherCodeWrap = (wrap: CodeWrap): CodeWrap => (wrap === "wrap" ? "scroll" : "wrap");

/** A block's own override outlasts setting changes until its button returns it to match the setting; until then it follows the setting. */
export const blockCodeWrap = (ownChoice: CodeWrap | null, setting: CodeWrap): CodeWrap => ownChoice ?? setting;

/** Flips a block's current wrap state, clearing its override when that returns it to match the setting. */
export const toggledBlockCodeWrap = (ownChoice: CodeWrap | null, setting: CodeWrap): CodeWrap | null => {
  const next = otherCodeWrap(blockCodeWrap(ownChoice, setting));
  return next === setting ? null : next;
};
