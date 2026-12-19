// Where typed text waits until it's sent. Students share computers, so none of it may reach the next one.
export const ANSWER = "answer:";
export const COMMENT = "draft:";
const OWNER = "drafts-owner";

/** Storage can be full or turned off. Drafts are a convenience, so the site goes on without them. */
const each = (action: (store: Storage) => void) => {
  for (const open of [() => localStorage, () => sessionStorage])
    try {
      action(open());
    } catch {}
};
const clear = (store: Storage) => {
  for (const key of Object.keys(store))
    if (key === OWNER || key.startsWith(ANSWER) || key.startsWith(COMMENT)) store.removeItem(key);
};

/** On the way out. Other open tabs notice through `watchDrafts`. */
export const clearDrafts = () => each(clear);

/** Keeps this student's drafts and clears anyone else's, such as when the last session ran out. */
export function watchDrafts(owner: string) {
  each((store) => {
    if (store.getItem(OWNER) === owner) return;
    clear(store);
    store.setItem(OWNER, owner);
  });
  // Comment drafts belong to one tab, so signing out in another tab can't reach them from there.
  const left = (e: StorageEvent) => {
    if (e.key === OWNER && e.newValue !== owner) each((store) => store !== e.storageArea && clear(store));
  };
  addEventListener("storage", left);
  return () => removeEventListener("storage", left);
}
