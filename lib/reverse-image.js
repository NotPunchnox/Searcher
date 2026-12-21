// Reverse image search: where else does this picture appear on the web?
// We only build links to the public engines; the search runs on their side.

/** Engines that accept an image URL directly. */
export function reverseSearchLinks(imageUrl) {
  const u = encodeURIComponent(imageUrl);
  return [
    { label: "Google Lens", url: `https://lens.google.com/uploadbyurl?url=${u}` },
    { label: "Bing", url: `https://www.bing.com/images/search?view=detailv2&iss=sbi&form=SBIVSP&q=imgurl:${u}` },
    { label: "Yandex", url: `https://yandex.com/images/search?rpt=imageview&url=${u}` },
    { label: "TinEye", url: `https://tineye.com/search?url=${u}` },
  ];
}

/** Upload pages, for a local file that has no public URL. */
export const REVERSE_UPLOAD_PAGES = [
  { label: "Google Lens", url: "https://lens.google.com/" },
  { label: "Bing Visual Search", url: "https://www.bing.com/visualsearch" },
  { label: "Yandex Images", url: "https://yandex.com/images/" },
  { label: "TinEye", url: "https://tineye.com/" },
];
