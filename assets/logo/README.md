# Living Colors logo assets

Use the SVGs for scalable artwork. Use the matching PNGs when you need a
fixed-size raster image. The approved artwork is included for visual comparison.

## Editable design reference

- [Figma master](https://www.figma.com/design/PrUTzj37i6BHoql7S7usXm)
- [Transparent mark artboard](https://www.figma.com/design/PrUTzj37i6BHoql7S7usXm?node-id=1-3)
- [Ivory artboard](https://www.figma.com/design/PrUTzj37i6BHoql7S7usXm?node-id=1-4)

The three SVG/PNG variant pairs were saved independently from the same geometry
used in the Figma design. The SVGs use manually authored Bézier paths, not
automatic tracing. The original Figma export bytes were not retrieved for
this import; these files are not byte-for-byte Figma exports.

## Production assets

| Filename | Purpose |
|---|---|
| `lc-logo-transparent.svg` | Transparent vector, 1248 × 1248 artboard |
| `lc-logo-transparent.png` | Transparent PNG, 1248 × 1248 |
| `lc-logo-mark.svg` | Tightly cropped transparent vector, 894 × 524 artboard |
| `lc-logo-mark.png` | Tightly cropped transparent PNG, 894 × 524 |
| `lc-logo-ivory.svg` | Vector with warm ivory background, 1248 × 1248 artboard |
| `lc-logo-ivory.png` | PNG with warm ivory background, 1248 × 1248 |
| `lc-logo-approved.png` | Approved artwork for visual comparison, 1254 × 1254 |

Colors: olive `#3C5906`, warm ivory `#FEF9F3`. The transparent PNGs include alpha.

The static ZIP contains the files above, this README, and a `SHA256SUMS` file.
After extraction, run `sha256sum -c SHA256SUMS` from the extracted directory to
verify the contents. The animation files ship separately.

[PR #13](https://github.com/NeerajCodz/LC/pull/13) lists two reference images
and a Figma export as pending. Neither production bundle includes those
materials, earlier drafts, or a native `.fig` file.
