# LC logo motion

The original Figma master is unchanged: https://www.figma.com/design/PrUTzj37i6BHoql7S7usXm

- `lc-logo-animated-transparent.svg`: standalone 1248 x 1248 SVG, no libraries, fonts, JavaScript or embedded raster assets. Plays once for 5.1 seconds, holds its exact final mark, and honors prefers-reduced-motion.
- `lc-logo-animated-ivory.svg`: same animation on the original ivory background.
- `lc-logo-animation-preview.gif`: 640 x 640 ivory preview; loops after a 1.24-second hold.
- `lc-logo-animated-transparent.webp`: 640 x 640 lossless animated raster with alpha transparency, looping preview.

Timing: L upper flourish 0.12–1.00 s, downstroke 1.00–1.86 s, lower loop 1.86–2.61 s, C sweep 2.61–4.32 s, leaf growth 4.32–5.10 s. The C starts from its upper terminal like natural calligraphy (a pen lift is implied), and joins the completed L at its base. Leaf unfolds from its stem, preserving the original vein.

Use in a website with `<img src="lc-logo-animated-transparent.svg" alt="Living Colors" />`. Inline SVG also works. The animation is CSS-based. For repeated inline instances, scope clipPath IDs to avoid collisions. The final vector was compared against the existing static SVG in Chromium.
