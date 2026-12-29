# Release checklist: phone smoke test

Run on the real phone, in Brave on Android, at https://metube.demann.family after a deploy. Automated
tests use a fake player and fake feeds, so these steps are the only check of real playback, the
install prompt and the file picker.

## Smoke test

-   [ ] About (menu) shows the commit that was just merged.
-   [ ] Install from Brave's menu ("Add to Home screen" / "Install app") and open it from the icon.
-   [ ] Subscriptions: add a channel by `@handle`. It appears with its name.
-   [ ] Close the app completely and reopen it. The channel is still there.
-   [ ] Feed: select that channel. Its episodes and thumbnails show.
-   [ ] Open an episode. It does not start by itself. Press play: the video really plays.
-   [ ] Watch for a minute, pause, go back, reopen the episode. It resumes at the saved spot.
-   [ ] Seek close to the end (past 95%) and let it end. It is marked played, the app returns to the
        feed, and nothing else starts.
-   [ ] Menu → Settings: hide played. The finished episode disappears from the feed.
-   [ ] Settings: export a backup. A file is saved.
-   [ ] Change something (for example, mark an episode unplayed), then restore that file with the
        real file picker. The library matches the export.
-   [ ] Turn on airplane mode, close the app and reopen it. It opens with the saved subscriptions.

If a video will not play, note the message shown and whether it plays on youtube.com in Brave
(Brave Shields can affect embeds).

## Known limits

-   Episode durations are unknown until an episode has been played (YouTube's feed has none), so the
    minimum-length filter cannot judge unopened episodes.
-   A live stream watched at the live edge may be counted as played.
-   Back from the player returns to the top of the feed, not to where you were scrolled.
-   Uploads that leave a channel's short recent feed between visits are missed.
