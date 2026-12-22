# Luvelo Patient Care Assistant UI (`dUI`)

React chat UI for the Patient Care Agent, built into one script (`copilotkit.js`) that the OutSystems app loads.

## Build
1. Copy `.env.example` to `.env` and fill it in.
2. `npm install`, then `npm run build`. Output: `dist/copilotkit.js` (copy it to `copilotkit.js` and upload it to OutSystems).
3. `npm test` runs the tests.

## OutSystems scripts (`outsystems/`)
- `OnAfterFetch.js` — sends the screen and patient data to the chat (UpdateClinicalContext JavaScript node).
- `OnReady.js` — mounts the chat on the screen.
- `A2UI-Component-Contract.md` — the component rules the agent follows.
