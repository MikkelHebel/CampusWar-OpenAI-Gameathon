# CampusWar audio and match director

Two portable Git patches for the team’s CampusWar checkout. The shared base is commit `e4323425fb53eb10ab811e38ca1590c8a55f63a6` (*Launch the Varsity League lobby and mascot tutorial*). The patches affect Sunlit Quad and Classic on the current Site and include the three soundtrack files. Eric prepared and tested them on an isolated branch. No changes were pushed to shared `main` for this handoff.

## Apply on your own branch

Start with a clean checkout of the CampusWar repo. Applying the patches installs the features. The handoff branch itself adds only this folder. If you received this folder as a download, extract it outside your game checkout and set `HANDOFF_DIR` to that folder. To get the same files directly from Eric’s personal GitHub branch, run the following from the game repo. Exporting them to a temporary directory keeps them available when you switch branches.

```sh
git fetch origin refs/heads/eric/gameathon-handoff:refs/remotes/origin/eric/gameathon-handoff
HANDOFF_PARENT="$(mktemp -d)"
git archive origin/eric/gameathon-handoff eric-gameathon | tar -x -C "$HANDOFF_PARENT"
HANDOFF_DIR="$HANDOFF_PARENT/eric-gameathon"
```

With `HANDOFF_DIR` set, apply the series and run the tests. The following commands reproduce the tested base. For integration with later team commits, substitute the desired `origin/main` commit in the `git switch` command.

```sh
git status --short
git switch -c eric-gameathon-integration e4323425fb53eb10ab811e38ca1590c8a55f63a6
git am --3way "$HANDOFF_DIR/patches/0001-campuswar-audio.patch" \
  "$HANDOFF_DIR/patches/0002-campuswar-director.patch"
npm ci
npm test
```

Apply audio first and director second. Audio alone was verified on the shared base. The director patch depends on audio’s changes to `EventGame.act`, the live worker, and practice. The patch headers identify the original commits `1aed46d8efbf21cc784885ec640c87de57aff687` and `556cde6704283aaf23001472eaf58e5ea6369667`. Git assigns new IDs when it applies them locally.

If you are integrating with newer team work, apply the same ordered series on your own branch from the team tip. For a conflict, use `git status`, resolve and stage the files, then run `git am --continue`. Run `git am --abort` to return to the state before the current application began. For an applied series you need to roll back, use `git log --oneline` to find the local IDs and `git revert` the director commit first, followed by the audio commit. Reverting the director alone leaves the audio addition in place.

## What each patch changes

### 0001 · Music and sound effects

- Adds `public/music.js`, `public/effects.js`, and `public/audio.js` for looping tracks, browser-synthesized effects, and shared controls. The audio controls are in the lobby footer and the battlefield’s **Command** menu. Starting a match from the lobby keeps the same audio context and crossfades to the map over 1.5 seconds. Battlefield dialogs play the lobby loop while an event is open. Closed live matches play the results loop.
- Updates `public/lobby.js`, `public/site-client.js`, and the lobby and game markup and styles. `EventGame.act` in `src/event.js` emits cues for confirmed actions such as hits, captures, depots, buildings, and silo launches. Factory placement uses a thump and a metallic rattle. The worker in `app/live-site.js` and `src/practice.js` return cues from the player’s command batch. Live cue replay follows the existing command session and sequence handling. Local UI interactions such as selecting a silo use separate cues.
- Packages the audio in `build.mjs` and serves MP3s as `audio/mpeg` from the Site worker. The older WebSocket arena also receives audio controls and asset wiring in `public/arena.html`, `public/app.js`, and `src/server.js`. Its arena cues use that client’s existing messages and board updates.

| Scene | Source track | Bundled file |
| --- | --- | --- |
| Lobby and match menus | Title Screen | `public/campus-lobby.mp3` |
| Active battlefield | Level 1 | `public/campus-map.mp3` |
| Final results | Ending | `public/campus-results.mp3` |

All three tracks are by Juhani Junkala (SubspaceAudio) and released under CC0. Attribution is included in the patched game README. [5 Chiptunes (Action)](https://opengameart.org/content/5-chiptunes-action)

### 0002 · Match director

- Adds `src/balancer.js` for recent player activity, score-gap rules, move budgets, and tapering, and `src/balancer-moves.js` for connected fronts and action selection. A campus’s director actor uses the same join, click, build, upgrade, and recruit commands as a player. It avoids recent player targets and opposing home tiles, and leaves ready depots near active teammates for those players.
- Replaces the old score floor in `src/event.js` with scored board results, including land and landmarks. The director aims for a 45–55% split by changing the board through `EventGame.act`. Existing saves load with default director state. The engine excludes director actors from human presence, and `src/event-view.js` filters them from gifting choices.
- Updates `app/live-site.js` and `src/practice.js` so a regular tick resolves production and auto-collection, applies pending player commands, then lets the director move. The live director tapers during the final minute and stops in the final 15 seconds. Practice runs in the browser on elapsed page time, so it remains playable after the live cutoff and uses the open-match director. `build.mjs` packages the director modules for practice.
- Extends `test/balancer.test.js`, `test/event.test.js`, and `test/site.test.js` to cover legal actions and resources, rules near the deadline, and live command priority. Both patches update the game README. Review the patch headers for the full file list.

**If building placement changes**, keep the construction sound tied to the server-confirmed build result. The current UI and director both send `build` with a building kind and tile to `EventGame.act`. A new placement gesture can emit that same command. If the team also changes the command fields or rules, update `src/balancer-moves.js` and its action tests alongside the client. Verify that a rejected placement leaves the crate available and a successful placement plays the construction cue once.

## Verify locally

Use Node 22.13 or newer. From the CampusWar checkout, run `npm test` and then `npm run dev -- --port 4175`. The preview serves the Site worker and stores events in local SQLite. The hosted Site uses ChatGPT identity and its existing database migrations.

| Map | Lobby | Live or final board | Example guest practice | Live API |
| --- | --- | --- | --- | --- |
| Sunlit Quad | `/` | `/sunlit` | `/sunlit?practice=1` | `/api/sunlit` |
| Classic | `/?world=classic` | `/battle` | `/battle?practice=2` | `/api/live` |

At `http://localhost:4175`, try both lobbies and enter through the guest flow. Turn on **Music** in the footer before entering to hear the crossfade, then try the **Command** menu and the effects toggle. For a factory sound, take a ready depot, select **Build**, and place a Factory on empty land. The live event is scheduled to close on December 5, 2026 at 10 p.m. Toronto time. Afterward, open a guest practice URL to play, and open the live board to review the results scene.

The two patches applied cleanly in order from the exact base, and the resulting files matched the integrated commit. `npm test` passed all 28 tests after audio alone and all 31 after both patches.

## Re-run the balance simulations

The runner uses the game engine directly and reads both map manifests and terrain binaries from the target checkout. It loads the adjacent [scenario config](tools/scenarios.json). Human stand-ins use seeded inputs and separate IDs. The director runs inside the game and uses its own actors. Results are JSON on standard output, with progress on standard error.

From the patched CampusWar checkout, run both maps and both seed sets with this command.

```sh
node "$HANDOFF_DIR/tools/simulate.mjs" --repo . > campuswar-director-results.json
```

For a shorter run, add `--map classic --seeds standard`. Substitute `sunlit` or `holdout` as needed. To compare with the exact base, make a local worktree and run the same scenarios with baseline mode.

```sh
git worktree add --detach ../campuswar-benchmark-base e4323425fb53eb10ab811e38ca1590c8a55f63a6
node "$HANDOFF_DIR/tools/simulate.mjs" \
  --repo ../campuswar-benchmark-base --baseline > campuswar-baseline-results.json
```

See [Simulation results](SIMULATION.md) for figures and remaining uncertainty. The measured score shares estimate balance for the seeded command patterns. Real matches can have different activity, strategy, network timing, and outcomes.
