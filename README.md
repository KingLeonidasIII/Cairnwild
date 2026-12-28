# Cairnwild

An original voxel sandbox: procedural highlands with four regions, caves and trees, building,
crafting, health, day and night, single-player saves and rooms for up to 8 players.

## Run it (computer or GitHub Codespaces)

Needs Node 22.6 or newer.

    npm install
    npm test
    npm run build
    npm start

Open port 3000. `npm run dev` is quicker for editing but has no multiplayer.

## Deploy to Render (free)

1. Commit everything to the `main` branch of your GitHub repository.
2. Sign up at https://render.com with your GitHub account.
3. In the dashboard choose **New**, then **Blueprint**.
4. Connect the repository. Render reads `render.yaml`.
5. Confirm that the plan shown is **Free**, then apply.
6. Wait for the build and deploy to finish, then open the service's `onrender.com` address.
7. Open `/healthz` on that address. It should say `ok`.

Later commits to `main` deploy automatically. A deploy restarts the server and clears all rooms.

If the build fails, the Logs page shows why. Running `npm run build` in a Codespace shows the same errors.

## Free tier behaviour

- The service sleeps after 15 minutes without requests or messages and takes about a minute to wake.
- Idle players are disconnected after 10 minutes. Nothing tries to keep the server awake.
- The server stores nothing on disk. Rooms live in memory.
- The host's open tab keeps a backup and restores the room under the same code after a restart.
  For a lasting copy, use **Copy save text** or **Export file** on the pause screen.

## Controls

| Action | Touch | Keyboard and mouse |
|---|---|---|
| Move and look | Drag left and right halves | WASD, mouse or drag |
| Jump, sprint | Jump button, push farther | Space, Shift |
| Break, place | Buttons | Q or left click, R or right click |
| Blocks and crafting | Blocks button | E |
| Hotbar | Tap | 1-9 or scroll |

## Limits

Movement and health run on each player's device, so rooms are meant for friends.

## Texture credit

Many block textures come from [REFI Textures](https://github.com/MysticTempest/REFI_Textures) by MysticTempest,
licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changes: some are recoloured or layered.
Those adapted textures are shared under the same license.
