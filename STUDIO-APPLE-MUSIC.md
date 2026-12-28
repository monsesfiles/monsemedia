# Optional Apple Music controls in private Studio Ash

This integration is off unless the Studio production configuration explicitly enables it. No Spotify, YouTube, catalog search, audio downloading, embedded audio files, direct media URLs, or Apple account writes. It never accesses or controls the Music app playing outside this Studio browser tab.

## Owner setup

1. Use the Apple Developer portal to create the appropriate MusicKit Media ID and key **if you already have the necessary developer access**, and use Apple's current instructions to sign a short-lived, origin-restricted developer token. Keep the signing key out of the website, GitHub, and chat. This work does not sign up for a paid program or purchase a subscription.
2. Add the **signed developer JWT**, not the Apple private key, as the Cloudflare Pages Function secret `APPLE_MUSIC_DEVELOPER_TOKEN`. Set the optional server-side flag `STUDIO_APPLE_MUSIC_ENABLED=true`. Use the actual Studio origin in the token if you apply an origin restriction, and a separate restricted token for previews if needed. The authorized Studio page receives the developer token after the owner explicitly opens setup; it is not returned to clients or written to browser storage by Monse Media code.
3. Sign in to Studio. Open Ash → **Apple Music → Set up Apple Music**. Then tap **Authorize Apple Music** and finish Apple's own account authorization. Allow the Apple popup and use a supported browser. Subscription and track eligibility are determined by Apple; Monse Media doesn't initiate a purchase or trial.
4. Tap **Show my playlists**, choose an existing saved playlist, and tap **Load up to 100 playlist tracks**. This asks MusicKit to prepare a queue using Apple-provided metadata from that authorized library only. It does not play yet, so tap **Play Apple Music** to start it. Tracks Apple says are unavailable may be filtered. This is not a playlist editor. The current cap is the first 100 items; long playlists may not play in full.
5. In Ash's normal Chat mode, type or speak “next song,” “pause,” or “previous song.” These exact commands run locally, without Groq. A skip at the beginning or end does not search for replacement music. Tap **Play Apple Music** to resume a paused queue. Playing Apple Music pauses the site soundtrack. Manually resuming the site soundtrack asks Apple to pause first.
6. Use **Disconnect Apple Music** to revoke this site's Apple Music authorization using the SDK. Signing out of Studio or leaving the page pauses and clears this integration's in-memory state. It doesn't change Apple's own sign-in state.

## How to verify

- Without the flag or valid developer token, click setup; no Apple SDK should load and Studio should report not configured.
- In a real authorized Studio session, use a two- or three-track **owner-authorized** playlist. Verify setup/connect and loading do not start playback, then verify Play, both skips, queue boundaries, Pause, soundtrack mutual exclusion, and logout.
- Confirm that Guest Client Space and the public site never load this integration and that the developer-token response is unavailable without Studio authentication. A real Apple sign-in/stream was not tested in development; the automated tests mock an authorized MusicKit instance.

## Official references

- [MusicKit on the Web and app capabilities](https://developer.apple.com/musickit/)
- [Apple Music developer tokens](https://developer.apple.com/documentation/applemusicapi/generating-developer-tokens)
- [Music user authorization](https://developer.apple.com/documentation/applemusicapi/user-authentication-for-musickit)
- [MusicKit JS v3 migration notes and instance controls](https://js-cdn.music.apple.com/musickit/v3/docs/iframe.html?id=tech-notes-migrating-to-v3--page&viewMode=story)
- [Authorized library playlist metadata](https://developer.apple.com/documentation/applemusicapi/get-all-library-playlists)
- [Library playlist relationships](https://developer.apple.com/documentation/applemusicapi/get-a-library-playlist)
