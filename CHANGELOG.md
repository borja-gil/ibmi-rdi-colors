# Changelog

## 1.1.0

- New **Dark Dimmed RDi** color theme: the RDi color scheme in softer tones on a gray-blue background, based on GitHub's Dark Dimmed palette.
- README: the RPGLE screenshot now shows the file name and the `*inxx` indicators in white.
- The themes are now generated from a single set of rules (`src/rdi-rules.json`) and one palette per theme (`src/variants.json`) with `scripts/build-themes.ps1`. Dark Modern RDi is unchanged.

## 1.0.1

- RPGLE fixed format: the file name in F specifications (positions 7-16) is now white, as in RDi, instead of cyan.
- RPGLE: indicators (`*in50`, `*inlr`, `*inkc`, `*in(50)`...) are now white, as in RDi, instead of the special values color.

## 1.0.0

- First public release.
- **Dark Modern RDi** color theme.
- Column-aware coloring rules for DDS (PF, LF, DSPF, PRTF), RPGLE/SQLRPGLE (free and fixed format), RPG III and CL.
- Bracket pair colorization turned off for DDS, RPG, RPGLE and CL.
