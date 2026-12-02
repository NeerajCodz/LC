# Catalog realism review

Reviewed December 2, 2026. The audit covered all 82 implemented catalog entries at the time of the update. Specimens were enumerated from the typed catalog. The [per-specimen pixel results](data/catalog-realism-pixels.csv) record the final portrait, close-up, and motion captures.

## Rendering coverage

- Every canonical specimen page was opened in a 390 × 780 touch-sized Chromium viewport during the baseline pass. The browser captured the public portrait and close-up canvas.
- The final sweep used the production Flower components, studio lighting, WebGL fallback materials, and close-up framing in Chromium with SwiftShader. It rendered the open portrait, open close-up, and a later active-motion frame for each flower at 280 × 312. Each capture contained visible flower pixels, and each later capture differed from its corresponding close-up.
- The Peony was also reviewed from the front, side, 45°, and macro at full bloom, from the front at half bloom, and from the front and side as a bud. The inner whorls received narrower, less crowded petals with gentler folds.
- Sunflower, Jasmine, Orchid, Daisy, and Cherry Blossom were rerendered after their core instance transforms were moved before the first draw. Their final rows use those corrected renders. The Peony row uses the final whorl geometry.

Pixel counts include all opaque specimen geometry visible within the frame. They measure rendered coverage. The pose and motion review covers a software renderer, and the optical profiles and wind response use authored values in model units. See the [botanical references](../botanical-references.md) and [wind and contact model](../architecture/wind-and-contact.md).
