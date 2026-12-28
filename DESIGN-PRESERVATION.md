# Monse Media — design preservation

These requirements apply to all contributors and coding agents. Functional changes must preserve the existing custom visual identity unless Monse explicitly approves a redesign. The historical recovery reference is commit `07e1e4572d236553ec2b689e4f28ba7c6d81eddc`; it is not a directive to revert newer approved work.

- Preserve custom brand typography (Gunter, Raleway, Poppins where used), logos, red/black/white identity, and page-specific approved treatments.
- Preserve cinematic homepage intro assets and animation, but keep the intro disabled until Monse explicitly approves re-enabling it. Preserve realistic petals.
- Preserve About page signature, polaroid layout, custom typography and Ash animation; check desktop and mobile.
- Preserve Studio's luxury futuristic interface, custom navigation, and ACE's red identity. Do not replace it with generic dashboard templates.
- Preserve portfolio editorial layouts, gallery interactions, Client Space greetings, contact map and custom interactions.
- Keep responsive layouts, language switching, reduced-motion accessibility and existing functionality intact.

## Change protocol
Before editing UI, inspect the latest main and relevant HTML/CSS/JS, identify existing custom elements and record desktop/mobile screenshots where possible. Prefer narrowly scoped changes; avoid wholesale stylesheet or markup replacement. Review diffs for deleted custom assets, selectors, animation keyframes, font declarations and responsive rules. Compare against the previous working revision and approved design references. Run existing tests and check desktop/mobile rendering, navigation, and console errors. Report any intentional visual differences and obtain approval before redesigning. Never roll back unrelated functional or security improvements to restore styling. If verification is unavailable, state that clearly.

This document is guidance, not an automated enforcement mechanism or proof that current visuals match approved designs.
