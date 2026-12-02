---
title: Labs
description: 'Try early features in Settings > Labs, such as the speed overlay of the bin designer.'
sources:
  - src/core/labs/features.ts
  - src/shell/Modals/SettingsModal/tabs/LabsTab/LabsTab.tsx
  - src/features/labs/components/
  - src/features/bin-designer/components/PerfOverlay/PerfOverlay.tsx
  - src/core/constants.ts
---

# Labs

Labs is where the Gridfinity Layout Tool keeps the features that are still in development. Each one stays off until you turn it on. Try them if you like new tools early, and expect them to change.

::: warning
Do not depend on a Labs feature for important work. <Ui k="settings.labsHint" />
:::

## Turn on a Labs feature

1. Open Settings, and select <Ui k="settings.tabs.labs" /> in the <Ui k="settings.groups.advanced" /> group.
2. Find the card of the feature and turn on its switch.

The feature starts at once in all open tabs. A card with more risk shows a warning below its description. Your Labs choices stay in this browser and don't sync to your other devices.

<Screenshot id="settings-labs-tab" alt="The Labs tab in Settings, with the feature cards." spec="Settings, Labs tab, desktop, all cards off. Crop to the Labs tab content." />

## Out of Labs

Some features started here and are now on for everyone:

- [Find what your bins hold](../layouts/organizing-layouts#find-what-your-bins-hold): list what each bin holds and find it in any layout.
- [Sliding tray](../designer/special-bins#add-a-sliding-tray): a rail in a bin and a tray that slides along it.
- [3D engine](../concepts/preview-and-export#choose-the-3d-engine): the second geometry engine is an ordinary setting.

## Generation performance overlay

Is a bin slow to update, and you want to know why? This feature shows a small overlay in the bin designer. It gives the time of each step that builds the bin model, the cache hit rates, and a history of recent models. It doesn't change the bin.

## When it goes wrong

### A Labs feature is missing on another device

Open Settings > <Ui k="settings.tabs.labs" /> on that device, and turn the feature on there too.

Each browser keeps its own Labs choices, and your account doesn't sync them.

## Next steps

- [Settings and accessibility](./settings): the other tabs in Settings.
- [Keyboard and command palette](./keyboard-and-command-palette): open Find with the command palette.
- [Preview and export](../concepts/preview-and-export): how the Layout Tool makes the model that you export.
