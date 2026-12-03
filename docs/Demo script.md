# The Weave — 2-minute demo script

A walkthrough for showing the POC to stakeholders. One person presents and another (the "visitor") stands in front of the screen, though the presenter can do both.

## Before the demo (10 minutes)

- [ ] Laptop on power, TV over HDMI, USB webcam on top of the TV, sound through the TV or a speaker.
- [ ] Start it in kiosk mode (from the repo):

  ```sh
  npm run build && npm run preview
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --kiosk --autoplay-policy=no-user-gesture-required http://localhost:4173
  ```

  The hosted copy (https://99x-internal.github.io/99x-interactive-art-display/) also works if the network is reliable. It needs one click on the page before sound will play.
- [ ] Press **G** → Source → Camera and pick the USB webcam. Sound is off by default: switch on **Audio → Sound** if you want it. Optionally switch on **Content & theme → Hint: raise both hands** so visitors find the word bloom on their own. Press **G** again to hide the panel.
- [ ] Press **D** and walk toward the screen. The state should change from NOTICE to MIRROR at about 1.5 m. If it doesn't, adjust **State machine → Close shoulder width**. Press **D** again to hide it.
- [ ] Check the lighting: the visitor should be evenly lit from the front, not backlit by a window.
- [ ] Optional: open **G → Tapestry → Add test strand** a dozen times so the tapestry and count aren't empty, then pick a theme for the finale (see beat 6). Use **Clear tapestry** to reset afterwards.
- [ ] Backup: a short screen recording of a visit, ready to drop on the page (or press **V**) if the camera fails.

## The script

| Time | What happens on screen | What to say |
| --- | --- | --- |
| 0:00–0:20 | **Attract.** Nobody in frame. Threads drift, then gather into the 99x mark, then into today's visitor count. | "This is The Weave, a lobby piece made of thousands of threads of light. When nobody's around it keeps itself alive: it drifts, and now and then it gathers into the 99x mark or shows how many people have been woven in today." |
| 0:20–0:35 | **Notice → Mirror.** The visitor walks in from the side. Threads lean toward them, "Step closer" appears, then their silhouette forms out of threads. | "When someone walks in, it notices them. As they get closer, they become woven out of the threads. The colours come from what they're wearing." |
| 0:35–0:55 | **Play.** The visitor moves their hands through the threads, then waves. | "Your hands part the threads. Wave, and you throw sparks. If you move energetically the threads flicker; if you stay calm they stay smooth." |
| 0:55–1:15 | **Word bloom.** The visitor raises both hands. Their figure morphs into a values word (Support, Own, Learn, Initiate, Discern), then back. Do it twice to show two values. | "Raise both hands and your figure becomes one of our values. This is how the installation could launch the refreshed values: you discover them by playing." |
| 1:15–1:30 | **Portrait.** The visitor stands still for 3 seconds. The figure settles and calms. | "Stand still and your woven figure settles into a portrait." |
| 1:30–1:45 | **Exit.** The visitor walks away. Their threads flow down into the band at the bottom, a new strand in their colours weaves in, and the caption says "Woven in · N today". | "When you leave, your thread becomes part of the tapestry. Everyone who passes adds a strand, so by the end of the day the lobby has woven a picture of everyone who came through." |
| 1:45–2:00 | **Wrap-up.** Back to attract mode. | "Two things to point out. First, privacy: everything runs on this laptop. No video is recorded or sent anywhere, there's no face recognition, and the only thing kept is each strand's colours and energy. Second, it's all content-driven: the values, captions and seasonal theme packs like Avurudu live in one file, so it stays fresh without new code." |

## If something goes wrong

- **Camera fails or the lighting is bad:** press **V** (or drop the backup recording on the page) and narrate over the recording.
- **Gestures don't trigger:** press **G** → Hands & gestures → **Test sparks** / **Test word bloom** to show the effects.
- **It stays in NOTICE when someone is close:** lower **Close shoulder width** in the panel.
- **No sound:** sound is off by default. Press **A** to turn it on, then click anywhere on the page if it still doesn't start. Check the volume in **G → Audio**.
- **Slow (below ~30 fps; press D to see the FPS meter):** in the panel, lower **Threads → Particles** to 16k and **Vision → Target FPS** to 15.

## Optional finale: theme packs

Press **G** → Content & theme → Theme → **Sinhala & Tamil New Year** (or open `/?theme=avurudu`). The colours crossfade to gold, red and green, and attract mode adds an "Avurudu" greeting with its caption. "Seasonal and event themes like this switch on by date, just like Intel's Wonderwall does for its events."
