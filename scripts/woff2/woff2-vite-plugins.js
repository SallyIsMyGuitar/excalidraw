// define `EXCALIDRAW_ASSET_PATH` as a SSOT
const OSS_FONTS_CDN = "https://excalidraw.nyc3.cdn.digitaloceanspaces.com/oss/";
const OSS_FONTS_FALLBACK = "/";

/**
 * Custom vite plugin for auto-prefixing `EXCALIDRAW_ASSET_PATH` woff2 fonts in `excalidraw-app`.
 *
 * @param {object} [options]
 * @param {string} [options.selfHostedBase] serve the fonts only from the app's
 *   own host instead of from the CDN, and don't connect to Google Fonts ahead
 *   of time. The app's `base` path (e.g. "/" or "/excalidraw/").
 * @returns {import("vite").PluginOption}
 */
module.exports.woff2BrowserPlugin = ({ selfHostedBase } = {}) => {
  let isDev;
  const isSelfHosted = typeof selfHostedBase === "string";
  // the bundled font urls already include the `base` path, so self-hosted
  // fonts resolve against the origin
  const assetPaths = isSelfHosted
    ? [OSS_FONTS_FALLBACK]
    : [OSS_FONTS_CDN, OSS_FONTS_FALLBACK];
  const preloadPath = isSelfHosted ? selfHostedBase : OSS_FONTS_CDN;
  // self-hosted: the font files next to `fonts.css`, which vite emits;
  // otherwise the CDN with the (not emitted) relative url as a fallback
  const fontSrc = (fileName) =>
    isSelfHosted
      ? `url(./Assistant/${fileName}) format("woff2")`
      : `url(${OSS_FONTS_CDN}fonts/Assistant/${fileName}) format("woff2"),
          url(./${fileName}) format("woff2")`;

  return {
    name: "woff2BrowserPlugin",
    enforce: "pre",
    config(_, { command }) {
      isDev = command === "serve";
    },
    transform(code, id) {
      // using copy / replace as fonts defined in the `.css` don't have to be manually copied over (vite/rollup does this automatically),
      // but at the same time can't be easily prefixed with the `EXCALIDRAW_ASSET_PATH` only for the `excalidraw-app`
      if (!isDev && id.endsWith("/excalidraw/fonts/fonts.css")) {
        return `/* WARN: The following content is generated during excalidraw-app build */

      @font-face {
        font-family: "Assistant";
        src: ${fontSrc("Assistant-Regular.woff2")};
        font-weight: 400;
        style: normal;
        display: swap;
      }

      @font-face {
        font-family: "Assistant";
        src: ${fontSrc("Assistant-Medium.woff2")};
        font-weight: 500;
        style: normal;
        display: swap;
      }

      @font-face {
        font-family: "Assistant";
        src: ${fontSrc("Assistant-SemiBold.woff2")};
        font-weight: 600;
        style: normal;
        display: swap;
      }

      @font-face {
        font-family: "Assistant";
        src: ${fontSrc("Assistant-Bold.woff2")};
        font-weight: 700;
        style: normal;
        display: swap;
      }`;
      }

      if (!isDev && id.endsWith("excalidraw-app/index.html")) {
        if (isSelfHosted) {
          code = code.replace(
            /\s*<!-- Warmup the connection for Google fonts -->\s*<link rel="preconnect" href="https:\/\/fonts.googleapis.com" \/>\s*<link rel="preconnect" href="https:\/\/fonts.gstatic.com" crossorigin \/>/,
            "",
          );
        }
        return code.replace(
          "<!-- PLACEHOLDER:EXCALIDRAW_APP_FONTS -->",
          `<script>
        // in prod, point into our CDN, with a fallback to the app's own host
        // (excalidraw.com) in case of issues
        window.EXCALIDRAW_ASSET_PATH = ${JSON.stringify(assetPaths)};
      </script>

      <!-- Preload all default fonts to avoid swap on init -->
      <link
        rel="preload"
        href="${preloadPath}fonts/Excalifont/Excalifont-Regular-a88b72a24fb54c9f94e3b5fdaa7481c9.woff2"
        as="font"
        type="font/woff2"
        crossorigin="anonymous"
      />
      <!-- For Nunito only preload the latin range, which should be good enough for now -->
      <link
        rel="preload"
        href="${preloadPath}fonts/Nunito/Nunito-Regular-XRXI3I6Li01BKofiOc5wtlZ2di8HDIkhdTQ3j6zbXWjgeg.woff2"
        as="font"
        type="font/woff2"
        crossorigin="anonymous"
      />
      <link
        rel="preload"
        href="${preloadPath}fonts/Assistant/Assistant-SemiBold.woff2"
        as="font"
        type="font/woff2"
        crossorigin="anonymous"
      />
      <link
        rel="preload"
        href="${preloadPath}fonts/ComicShanns/ComicShanns-Regular-279a7b317d12eb88de06167bd672b4b4.woff2"
        as="font"
        type="font/woff2"
        crossorigin="anonymous"
      />
    `,
        );
      }
    },
  };
};
