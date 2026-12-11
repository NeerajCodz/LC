# Living Colors - continuous logo animation (v2)

This directory contains the continuous L-to-C-to-leaf animation. Static logo
exports are separate. The earlier animation is not included.

The [Figma master](https://www.figma.com/design/PrUTzj37i6BHoql7S7usXm) is a
design reference for the static outline. The bundled videos and animated SVGs
were generated from `build.py`, not exported from Figma.

## Choreography

- 0.20-1.92s: the fine L flourish rises around the upper loop.
- 1.92-3.49s: the heavier L downstroke.
- 3.49-4.82s: the lower loop and continuous exit from the L.
- 4.82-6.30s: the same pen trajectory ascends the outer edge of the C and curls to the upper terminal.
- 6.30-7.73s: the C returns along the hook and downstroke, increasing the ink width naturally.
- 7.73-8.30s: the C's lower tail flows into the leaf stem.
- 8.30-9.85s: the leaf grows along its botanical axis, expanding in width and length; the vein is revealed naturally with the leaf.
- 9.85-11.20s: completed logo holds on screen.

## Outputs

| File | Purpose |
|---|---|
| `lc-logo-continuous-30fps.mp4` | H.264 video, warm ivory background, 30/1 fps, 336 frames, 1248 x 1248, 11.2 s |
| `lc-logo-continuous-transparent-30fps.webm` | VP9 video with alpha, 30/1 fps, 336 frames, 1248 x 1248, 11.2 s |
| `lc-logo-continuous-transparent.svg` | Standalone vector animation with transparent background; no JavaScript or raster data |
| `lc-logo-continuous-ivory.svg` | Standalone animated SVG with ivory background |
| `timing.json` | Exact path-segment timings, frame rate and duration |
| `checkpoints.png` | Contact sheet of 12 rendered checkpoints, 1248 × 1020 |
| `build.py` | Standalone Python renderer and SVG generator with the static outline embedded |

SVG playback is browser-refresh-driven, not locked to 30fps; use the video files when exact frame cadence is required. SVG motion and video use the same continuous paths and phase timings, with minor rasterization/easing differences. The silhouette is clipped to the unchanged master vector; small antialias differences at the outline are expected. No final-logo swap or separate C entrance. SVG respects reduced-motion preferences and holds the final state.

## Verify the bundle

The animation ZIP contains the files above, this README, and a `SHA256SUMS`
file. After extraction, run `sha256sum -c SHA256SUMS` from the extracted
directory to verify the contents. Both tracked videos decode to 336 frames at
30 fps and 1248 × 1248. The VP9 stream contains an alpha channel; the final
hold has both fully transparent and fully opaque pixels.

## Rebuild

Python dependencies: `numpy`, `opencv-python`, `Pillow`, `cairosvg`. Run
`python build.py` in a scratch copy to generate the SVGs, timing data, contact
sheet, and 336 lossless RGBA frames. The generated `frames/` sequence is
not included in the ZIP. Then encode with FFmpeg:

```bash
ffmpeg -framerate 30 -i frames/%04d.png -f lavfi -i color=c=0xFEF9F3:s=1248x1248:r=30 -filter_complex "[1:v][0:v]overlay=shortest=1:format=rgb,format=yuv420p" -c:v libx264 -crf 16 -r 30 -movflags +faststart lc-logo-continuous-30fps.mp4
ffmpeg -framerate 30 -i frames/%04d.png -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf 18 -auto-alt-ref 0 -r 30 lc-logo-continuous-transparent-30fps.webm
```
