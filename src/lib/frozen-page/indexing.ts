// Which frozen pages search engines are asked to leave out. Live's `/pinnacle`
// carries `noindex, follow` and is outside live's sitemap (the native brief),
// and stays that way here: the page answers, says `noindex` (follow is the
// default), and the sitemap skips it.

export const NOINDEX_UIDS: ReadonlySet<string> = new Set(["pinnacle"]);

export const isNoindexUid = (uid: string): boolean => NOINDEX_UIDS.has(uid);
