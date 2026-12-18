# Anime City billboard artwork

These files are for local review in the development labs. All sources were checked on 2026-12-18. The five downloads in `public/anime-city/logos/` retain their original bytes. The other two images use existing site URLs. No third-party requests are made by the scene.

## Sources and placement

| Board | Local file and official source | Guidance applied |
| --- | --- | --- |
| Databricks | `databricks.svg` from the [Databricks logo kit](https://brandfolder.com/s/g587wt9tgz8sbqsrfc3m), `Databricks Logo Stacked Lockup/databricks-stacked-lockup-color-white.svg` | Use the complete stacked version with the original red symbol and white lettering on dark navy. Allow at least the width of the wordmark’s “a” around it. See the [logo guide](https://brandguides.brandfolder.com/databricks-extended-brand-guidelines/logo) and the permission note below. |
| Hulu on Disney+ | `hulu.png` from the [official download](https://www.thisishulu.com/app/uploads/2023/11/Hulu-Logos.zip), `Hulu-Logos/Digital/1-Green-Logo-Primary/hulu-Green-digital.png` | [Hulu Press](https://press.hulu.com/branding/) links to [This Is Hulu](https://www.thisishulu.com/). Use the primary green on black with at least one lowercase “u” of clear space on every side. |
| Hulu on Disney+ | `disney-plus.jpg` from [Disney+ Press](https://press.disneyplus.com/about/logos), [full 1920 × 1080 image](https://lumiere-a.akamaihd.net/v1/images/disney_logo_march_2024_050fef2e.png?region=0%2C0%2C1920%2C1080) | Keep the entire gradient, arc and surrounding space. The CDN returns JPEG bytes at a PNG URL. The local extension reflects the downloaded format. Hulu sits above this image in a separate space. The proposed arrangement keeps each mark independent. |
| Progressive | `progressive.png` from the [Progressive web kit](https://p.widencdn.net/rpfm2s/Progressive_Logos), `Progressive_Logos/Web/PGR_White_RGB_72dpi.png` | The [logo guide](https://brand.progressive.com/logo) calls for the complete wordmark and a surrounding margin of one logo height. Keep the transparent padding and original orientation. Avoid outlines, effects, enclosing shapes and the standalone P. The guide calls for separate approval for local agent advertising. |
| Streets Ahead | `streets-ahead.svg` from the [storefront](https://www.streetsaheadinc.com/), [white header wordmark](https://www.streetsaheadinc.com/cdn/shop/files/streets-ahead-wordmark-white.svg?v=1793740447) | Use the white header file on dark stock. Preserve the full 6570.4 × 715.4 viewBox and surrounding space. No separate usage guide was linked in the header. |
| Fig | [Site artwork](https://sack.sh/work/fig.png) at `public/work/fig.png` | The existing four-service image occupies the lower row. Its black margins and the relative sizes of the service marks are intact. The board title identifies Fig. |
| Between Worlds | [Exhibit drawing](https://sack.sh/graphite-between-worlds/departure-v0.6/assets/parked.png) at `public/graphite-between-worlds/departure-v0.6/assets/parked.png` | Reuse the original transparent, left-facing parked car with its contact shadow. The plate selection applies to the moving car only. |

## Review before publication

The [Databricks terms](https://brandguides.brandfolder.com/databricks-extended-brand-guidelines/terms-and-conditions) condition their license on approval for the requested use. Confirm that permission covers the portfolio before publishing. The source links document origin only. They do not establish permission to redistribute the artwork or imply endorsement.

## Rendering

The labs decode the images locally while loading the car, print them once into the existing atlas, then release the image references. Each placement accounts for the physical dimensions of the sign. The renderer lights the frame and preserves the printed colors through daylight, fog and night. If an image fails to decode, that sign keeps the skyline symbol. Both images must load for the Hulu on Disney+ board.
