# Agent Note: Generate discovery text before media

Status: implemented

## Problem

Pixiv's illustration register stores creative notes, not pictures. Bilibili has a browsable local catalogue but browsing a catalogue is not watching a clip. Making media a prerequisite for either app would exclude text-only model configurations.

## Decision

Discovery uses the existing phone API router to produce a small batch of original text. Pixiv stores the most recent batch separately from the user's register; Bilibili merges generated entries into the existing chat catalogue. Media is requested only for an opened item, through the enabled image manager. Blob URLs and image payloads are bounded per app in memory, never serialized in chat metadata. Chat changes invalidate pending completions.

## Alternatives considered

Generating every thumbnail and clip on feed load gives a richer first paint after generation, but can spend a batch of paid jobs for items the user never opens. Keeping registration as the default preserves the original data contract but leaves nothing to discover. The register remains available without controlling the initial experience.

## Consequences

A text-only installation can browse descriptions and short storyboards. Revisiting a cached item does not enqueue another job. Switching chats, refreshing the host or evicting an item loses its media cache, so revisiting may require regeneration. Video support expects a RunningHub workflow returning a video or a saved ComfyUI text-to-video workflow. Workflows requiring a reference image are not automatically chained.