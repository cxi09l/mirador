/** What a plugin's workspace tab hands to the rest of the page: a conversation to start or open, or words for a composer. */
import { useEffect, useRef } from "react";
import { addDraftAttachment, changeDraftText, readDraftAttachments } from "./drafts.ts";
import { nextNumber, placeholder, uploadImage } from "./pasted-images.ts";

const START_CONVERSATION = "mirador-tab-start-conversation";
const ADD_TO_COMPOSER = "mirador-tab-add-to-composer";
const ADD_IMAGES_TO_COMPOSER = "mirador-tab-add-images-to-composer";
const ADD_IMAGE_IDS_TO_COMPOSER = "mirador-tab-add-image-ids-to-composer";
const RELAY_IMAGE_IDS_TO_COMPOSER = "mirador-relay-image-ids-to-composer";
const OPEN_CONVERSATION = "mirador-plugin-open-conversation";
const OPEN_WORKSPACE = "mirador-plugin-open-workspace";

interface ConversationToOpen {
  conversationId: string;
}

interface WorkspaceToOpen {
  path: string;
}

interface ConversationToStart {
  workspaceId: string;
  prompt: string;
}

interface WordsForComposer {
  conversationId: string;
  text: string;
}

interface ImagesForComposer {
  conversationId: string;
  files: File[];
}

interface ImageIdsForComposer {
  conversationId: string;
  imageIds: string[];
}

type TakeResult = boolean | Promise<void>;

interface HandOff<Detail> {
  detail: Detail;
  pending?: Promise<void>;
}

/** Throws when no listener took it, so the tab hears that nothing on the page could. */
const handOver = <Detail>(name: string, detail: Detail, nobodyTookIt: string): void | Promise<void> => {
  const handOff: HandOff<Detail> = { detail };
  const taken = !window.dispatchEvent(new CustomEvent<HandOff<Detail>>(name, { detail: handOff, cancelable: true }));
  if (!taken) throw new Error(nobodyTookIt);
  return handOff.pending;
};

export const startConversationFromTab = (workspaceId: string, prompt: string) => {
  if (!prompt.trim()) throw new Error("The message is empty.");
  return handOver<ConversationToStart>(START_CONVERSATION, { workspaceId, prompt }, "Mirador can't start a conversation here.");
};

export const addToComposerFromTab = (conversationId: string, text: string) => {
  if (!text.trim()) throw new Error("There is nothing to add.");
  return handOver<WordsForComposer>(ADD_TO_COMPOSER, { conversationId, text }, "The conversation's composer isn't open.");
};

/** Hands image files to a conversation's mounted composer, relays uploaded ids to the main window when popped out, or writes them into localStorage draft. */
export async function attachImagesToComposer(conversationId: string, files: File[]): Promise<void> {
  if (files.length === 0) return;
  const handOff: HandOff<ImagesForComposer> = { detail: { conversationId, files } };
  const taken = !window.dispatchEvent(new CustomEvent<HandOff<ImagesForComposer>>(ADD_IMAGES_TO_COMPOSER, { detail: handOff, cancelable: true }));
  if (taken) {
    await handOff.pending;
    return;
  }
  const imageIds: string[] = [];
  for (const file of files) {
    imageIds.push(await uploadImage(conversationId, file));
  }
  const relayHandOff: HandOff<ImageIdsForComposer> = { detail: { conversationId, imageIds } };
  const relayed = !window.dispatchEvent(new CustomEvent<HandOff<ImageIdsForComposer>>(RELAY_IMAGE_IDS_TO_COMPOSER, { detail: relayHandOff, cancelable: true }));
  if (relayed) {
    try {
      await relayHandOff.pending;
      return;
    } catch {
      // No live main window handled the relay; persist into the localStorage draft below.
    }
  }
  const takenNumbers = readDraftAttachments(conversationId).map((attachment) => attachment.number);
  for (const imageId of imageIds) {
    const number = nextNumber(takenNumbers);
    takenNumbers.push(number);
    addDraftAttachment(conversationId, { number, imageId });
    changeDraftText(conversationId, (current) => {
      const token = `${placeholder(number)} `;
      return current && !/\s$/.test(current) ? `${current} ${token}` : `${current}${token}`;
    });
  }
}

export function attachImageIdsToComposer(conversationId: string, imageIds: string[]): boolean {
  if (imageIds.length === 0) return true;
  const handOff: HandOff<ImageIdsForComposer> = { detail: { conversationId, imageIds } };
  return !window.dispatchEvent(new CustomEvent<HandOff<ImageIdsForComposer>>(ADD_IMAGE_IDS_TO_COMPOSER, { detail: handOff, cancelable: true }));
}

export function useImagesFromTabs(conversationId: string, onFiles: (files: File[]) => void): void {
  const latestOnFiles = useRef(onFiles);
  latestOnFiles.current = onFiles;
  useEffect(
    () =>
      takeWhen<ImagesForComposer>(ADD_IMAGES_TO_COMPOSER, (detail) => {
        if (detail.conversationId !== conversationId) return false;
        latestOnFiles.current(detail.files);
        return true;
      }),
    [conversationId],
  );
}

export function useImageIdsFromTabs(conversationId: string, onImageIds: (imageIds: string[]) => void): void {
  const latestOnImageIds = useRef(onImageIds);
  latestOnImageIds.current = onImageIds;
  useEffect(
    () =>
      takeWhen<ImageIdsForComposer>(ADD_IMAGE_IDS_TO_COMPOSER, (detail) => {
        if (detail.conversationId !== conversationId) return false;
        latestOnImageIds.current(detail.imageIds);
        return true;
      }),
    [conversationId],
  );
}

export const onRemoteImageIdsForComposer = (take: (images: ImageIdsForComposer) => TakeResult) => takeWhen(RELAY_IMAGE_IDS_TO_COMPOSER, take);

/** A plugin's view shows the conversation: the page goes to it, unless a canvas window takes it to its main window. */
export function openConversationFromPlugin(conversationId: string) {
  const handOff: HandOff<ConversationToOpen> = { detail: { conversationId } };
  const takenElsewhere = !window.dispatchEvent(new CustomEvent<HandOff<ConversationToOpen>>(OPEN_CONVERSATION, { detail: handOff, cancelable: true }));
  if (!takenElsewhere) location.hash = `#/c/${conversationId}`;
}

/** A plugin's view opens (and adds if needed) a folder as a Mirador workspace. */
export const openWorkspaceFromPlugin = (path: string) => {
  if (!path.trim()) throw new Error("The folder path is empty.");
  return handOver<WorkspaceToOpen>(OPEN_WORKSPACE, { path }, "Mirador can't open a workspace here.");
};

/** `take` says whether it took the hand-off (or returns a promise for an async hand-off); the first to take it ends it. */
export const onConversationToStart = (take: (start: ConversationToStart) => TakeResult) => takeWhen(START_CONVERSATION, take);

export const onWordsForComposer = (take: (words: WordsForComposer) => TakeResult) => takeWhen(ADD_TO_COMPOSER, take);

export const onConversationToOpen = (take: (open: ConversationToOpen) => TakeResult) => takeWhen(OPEN_CONVERSATION, take);

export const onWorkspaceToOpen = (take: (open: WorkspaceToOpen) => TakeResult) => takeWhen(OPEN_WORKSPACE, take);

function takeWhen<Detail>(name: string, take: (detail: Detail) => TakeResult) {
  const handle = (event: Event) => {
    if (event.defaultPrevented) return;
    const handOff = (event as CustomEvent<HandOff<Detail>>).detail;
    const result = take(handOff.detail);
    if (result === true) {
      event.preventDefault();
    } else if (result !== false) {
      handOff.pending = result;
      event.preventDefault();
    }
  };
  window.addEventListener(name, handle);
  return () => window.removeEventListener(name, handle);
}
