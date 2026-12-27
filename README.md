# Mole

Hide among the office staff, or hunt the people who don't belong. Play alone against the computer or with up to 8 friends.

## Start

    npm start

Open http://localhost:5177. Nothing to install: it needs only Node.js (built and tested on version 24).

## Play with friends on the same Wi-Fi

1. One person runs `npm start` and opens the game. That computer is the host and must stay on.
2. Press **Play with friends**, type a name and press **Create a room**. You get a 6-character code.
3. Press **Copy invite** and send the link to your friends. It opens the game with the code already filled in, so they only type a name and press Join.
4. In the room everyone can change their name, chat, and choose **Mole** or **Hunter**, then a character. There is only one hunter seat. If nobody takes it, the player who has hunted least is drawn. The seat opens up again after every match.
5. The host presses **Start**. A team poster shows everybody for a few seconds while the match loads: moles see each other's characters, the hunter sees only shadows with names. The hunter and all moles are real players, so you need at least two people; the computer only plays the staff. Somebody whose connection drops stands still for up to 25 seconds, and is out if they don't come back. For bots, use **Quick play**. After a match the host can press **Next round**.

Windows may ask whether Node.js may use the network the first time. Allow it on private networks, or friends can't connect.

## Play with friends anywhere

The game can run on [Render](https://render.com)'s free plan. `render.yaml` holds all the settings.

1. Put everything in this folder in a new GitHub repository (private is fine). `render.yaml` and `package.json` must be at the top level.
2. In Render choose **New > Blueprint**, pick the repository and confirm.
3. Share the address Render gives you. Everything else works as on Wi-Fi.

Over the internet the match does not run on Render, whose free processor is too small for it. It runs in the browser of whoever creates the room, and friends connect straight to that computer (WebRTC, built into browsers). Render only hands out the page and introduces the players. If two computers can't reach each other, Render passes their messages along. To see it on this computer, set `RENDER_EXTERNAL_URL=http://localhost:5177` before `npm start`.

- The room creator must keep the tab open: if they leave, the game ends for everybody. The best choice is whoever has the best computer and connection.
- Players in a room connect directly, so their computers learn each other's internet address. Play with people you know.
- Finding the way uses the free public STUN servers of Cloudflare and Google.

Free servers sleep after 15 quiet minutes. `net/awake.mjs` prevents that: the game visits its own address every 10 minutes and prints a line in Render's log. Render may still restart a free server; matches between browsers go on regardless. Limits: 750 hours a month, enough for this one server only, and 5 GB of data, which direct matches hardly touch.

## Rooms

Players on a quick line, such as the same Wi-Fi, automatically get 60 updates a second instead of 30.

Codes care about capitals. Only people in the same room play together. A dropped player's seat is held for 25 seconds.

| Players | Map | Extra rooms |
| --- | --- | --- |
| up to 4 | 80 x 40 m | office, arcade, warehouse, gym, garden |
| 5 to 6 | 80 x 60 m | also cafeteria, theatre, archive, car park, party hall |
| 7 to 8 | 108 x 60 m | also library, server hall, games room, studio, swimming pool, park |

There are about 7 staff for every 3 players: 9 staff with 4 players, 19 with 8.

## Keys

| Key | Mole | Hunter |
| --- | --- | --- |
| Arrows / WASD | Move | Move |
| Space | Assassinate, free friends, join in | Grab |
| H | Hide behind a desk or another object, again to stand up | The same |
| Click / Enter | Shoot | Shoot |
| Shift (hold) | Run | Always runs |
| C | Copy a shirt | |
| F | Dance | Dance |

Space does whatever fits the moment. The key list in the corner is the only guide: nothing pops up while you play. The knife always comes before everyday things. Behind furniture you can't be seen or shot from the other side; drawing a gun, dancing or moving away from it gets you up. A caught mole breaks free alone after 5 seconds (3.5 from a bot hunter), a little later each time, unless the hunter reaches the cell first. Moles run by themselves in danger, or hold Shift.

## Where things are

- `src/cast.js` characters and the special rules (`on: true` or `false`)
- `src/actions.js` what each key does right now
- `src/sim.js` the rules, `src/bots.js` the computer players, `src/world.js` the maps
- `src/people.js`, `src/scene.js`, `src/render.js` the graphics
- `src/rooms.js` online rooms, `src/net.js` the player's side of it
- `src/peer.js` direct lines between browsers, `src/host.js` a room running in the creator's browser, `net/relay.mjs` introduces them
- `net/ws.mjs` the connection to the server

Rooms live in memory. There is no database.

## Tests

    npm test           rules, graphics data and online play
    npm run balance    bot-only matches: who wins, how long it takes

`test/autopilot.js` can be pasted into the browser console on localhost to let a tab play by itself.
