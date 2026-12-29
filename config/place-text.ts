/** Spelling differences riders don't type: "Macy's" = "macys", "Café" = "cafe", "&" = "and". */
export function plainPlaceText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ'’‘`.]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
