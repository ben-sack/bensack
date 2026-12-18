# Anime City billboard artwork

These files are for local review in the development labs. All sources were checked on 2026-12-18. The six original downloads in `public/anime-city/logos/` retain their original bytes. The streaming banner is a local crop. The exhibit image uses its existing site URL. No third-party requests are made by the scene.

## Sources and placement

| Board | Local file and official source | Guidance applied |
| --- | --- | --- |
| Databricks | `databricks.svg` from the [Databricks logo kit](https://brandfolder.com/s/g587wt9tgz8sbqsrfc3m), `Databricks Logo Stacked Lockup/databricks-stacked-lockup-color-white.svg` | Use the complete stacked version with the original red symbol and white lettering on dark navy. Allow at least the width of the wordmark’s “a” around it. See the [logo guide](https://brandguides.brandfolder.com/databricks-extended-brand-guidelines/logo) and the permission note below. |
| Disney Streaming | `public/work/fig.png` from the portfolio | The 4:1 sign and panel use the development-only `lib/anime-city/disney-streaming.png`. This is a lossless PNG crop of the decoded 1024 × 256 original at x=192, y=48, width=640, height=160. Only black padding was removed. The four marks keep their original pixels and spacing. |
| Earlier Hulu concept | `hulu.png` from the [official download](https://www.thisishulu.com/app/uploads/2023/11/Hulu-Logos.zip), `Hulu-Logos/Digital/1-Green-Logo-Primary/hulu-Green-digital.png` | [Hulu Press](https://press.hulu.com/branding/) links to [This Is Hulu](https://www.thisishulu.com/). Use the primary green on black with at least one lowercase “u” of clear space on every side. |
| Earlier Disney+ concept | `disney-plus.jpg` from [Disney+ Press](https://press.disneyplus.com/about/logos), [full 1920 × 1080 image](https://lumiere-a.akamaihd.net/v1/images/disney_logo_march_2024_050fef2e.png?region=0%2C0%2C1920%2C1080) | Keep the entire gradient, arc and surrounding space. The CDN returns JPEG bytes at a PNG URL. The local extension reflects the downloaded format. |
| Progressive | `progressive.png` from the [Progressive web kit](https://p.widencdn.net/rpfm2s/Progressive_Logos), `Progressive_Logos/Web/PGR_White_RGB_72dpi.png` | The [logo guide](https://brand.progressive.com/logo) calls for the complete wordmark and a surrounding margin of one logo height. Keep the transparent padding and original orientation. Avoid outlines, effects, enclosing shapes and the standalone P. The guide calls for separate approval for local agent advertising. |
| Streets Ahead | `streets-ahead.svg` from the [storefront](https://www.streetsaheadinc.com/), [white header wordmark](https://www.streetsaheadinc.com/cdn/shop/files/streets-ahead-wordmark-white.svg?v=1793740447) | Use the white header file on dark stock. Preserve the full 6570.4 × 715.4 viewBox and surrounding space. No separate usage guide was linked in the header. |
| NVIDIA | `nvidia.svg` from the [NVIDIA brand guide](https://www.nvidia.com/en-us/about-nvidia/legal-info/logo-brand-usage/), [original vertical logo](https://www.nvidia.com/content/nvidiaGDC/us/en_US/about-nvidia/legal-info/logo-brand-usage/_jcr_content/root/responsivegrid/nv_container_392921705/nv_container/nv_image.coreimg.svg/1776076920288/nvidia-logo-vert.svg) | Use the preferred two-color vertical logo on white, with the complete eye and wordmark, original proportions and at least one “n” of clear space all around. NVIDIA specifies a 38 px digital minimum height for the vertical mark. Check the projected size when framing the board. |
| Between Worlds | [Exhibit drawing](https://sack.sh/graphite-between-worlds/departure-v0.6/assets/parked.png) at `public/graphite-between-worlds/departure-v0.6/assets/parked.png` | Reuse the original transparent, left-facing parked car with its contact shadow. The plate selection applies to the moving car only. |
| Between Worlds | The 180° side view from the exhibit’s `993-turbo-el0/views.png` | The diagonal split aligns both eye-level frames at their shared wheelbase. The SACK and blank packs contain identical pixels at this heading. Use the selected pack to avoid loading a second views sheet. |

## Permissions

[Databricks](https://brandguides.brandfolder.com/databricks-extended-brand-guidelines/terms-and-conditions) — permission confirmed by Ben, 2026-12-18.

[NVIDIA](https://www.nvidia.com/en-us/about-nvidia/legal-info/logo-brand-usage/) — permission confirmed by Ben, 2026-12-18.

## Rendering

The labs decode the images locally while loading the car, print them once into the existing atlas, then release the image references. Each placement accounts for the physical dimensions of the sign. The renderer lights the frame and preserves the printed colors through daylight, fog and night. A missing logo falls back to the skyline symbol. The earlier Hulu and Disney+ files stay on disk. The shopping marquee loads only the cropped composite. The information panel reuses the same artwork URLs. The viaduct uses the skyline with the striped alternative at `?databricks=a`. If the rendered side view is unavailable, the cinema poster keeps the drawing.

Both labs use the same placements. Dates appear only in the cards. A printed wordmark serves as the title on its own. The guided highlights follow the road from the shopping lane (Disney Streaming) to the viaduct (Databricks) and cinema (Between Worlds). The car passes Streets Ahead on the pier shed and NVIDIA at the bay railing without stopping. Progressive stays by the hillside café in free drive and the six-stop lab.
