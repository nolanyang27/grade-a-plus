export type Search = Record<string, string | string[] | undefined>;
/** One value for a search parameter, even if the address repeats it. */
export const param = (search: Search, name: string) => {
  const value = search[name];
  return Array.isArray(value) ? value[0] : value;
};
