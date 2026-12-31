# Big screens

[简体中文](zh-CN/big-screen.md)

On a wall display, a dashboard or a tablet at a counter there is one interface, and every request changes it. That is `mode: 'screen'`, the default. The model writes only what is different, and everything people did stays: sliders, selections, a map somebody turned by hand.

```tsx
import { type ConversationPort } from '@openagentui/core'
import { LiveSurface, useConversation, useRefresh } from '@openagentui/react'
import { catalog } from './catalog.ts'

export function Wall({ connection }: { connection: ConversationPort }) {
  const screen = useConversation(connection, { catalog })
  const { at, stale } = useRefresh(screen.surface, 60)
  return (
    <main style={{ height: '100dvh' }}>
      {screen.surface ? <LiveSurface surface={screen.surface} fill /> : null}
      <p role="status">
        {screen.doing ?? screen.notice}
        {at ? ` ${new Date(at).toLocaleTimeString()}` : ''}
        {stale ? ' (could not be updated)' : ''}
      </p>
      <button type="button" onClick={screen.undo} disabled={screen.steps.length < 2}>
        Undo
      </button>
    </main>
  )
}
```

- `fill` stretches the interface to the height of its parent. Charts, maps and lists share the room there is, and lists show only whole entries.
- `useRefresh(surface, 60)` reads everything on screen again every 60 seconds. When that fails, the last numbers stay, and you get to say so.
- What new data changes is pointed out: a number rolls over to the next one and says by how much it is different, and new entries of a list light up for a moment. What people do themselves, such as moving a slider, is not.
- Screens that connect to the same conversation show the same thing. Each has its own sliders and selections.
- Everything grows with the font size of the page, so a larger wall takes one rule: `html { font-size: 155% }`.
- `screen.change(number, source, what)` shows a document that was changed without a model, because somebody moved something by hand. It becomes step `number`, the one after the last, and `what` is what the history says about it.
- `surface.changed` is what people have picked, moved or typed, by the names of the variables. Keep it with the document, and it can be shown again as it was: on one page with `surface.write(source, true, changed)`, or on all of them with `conversation.bring({ ask, source, state: changed })`, where the conversation runs.

The rest of this page is about an app that does all of it, and about the server behind it.

## The big screen app

The earth turns in the middle, with planes on their way between twenty cities. Everything else floats around it, and while nobody is there, it goes round by itself. The app is in [`apps/screen`](../apps/screen), on top of the packages, which have nothing to do with where things go on a wall.

![Flights around the world on a big screen: planes on their way around a globe, with key numbers above, and charts, arrivals and events at the sides](images/screen.png)

```bash
npm run screen           # http://localhost:8090
npm run dev -w screen    # the same for development: the page follows your changes
```

The first start builds the page, which takes a few seconds. The cities are real, and so are the distances between them. All other numbers are made up. Without a model, only the prepared requests work. "Behind the scenes" shows what the model wrote, the JavaScript it became, and how long each step took.

The screen can be about something else as well. http://localhost:8090/?about=city shows a made-up city, dark, with a map in three dimensions. Each of the two has data, prepared requests and screens of its own.

The app decides where things are, what moves, and how large everything is, unless somebody [arranges it by hand](#arrange-it-by-hand). The model only decides what goes into four places:

| Place     | What belongs there                                                             |
| --------- | ------------------------------------------------------------------------------ |
| `<Scene>` | One thing, as large as the screen: a globe, a map, a graph, a chart, a drawing |
| `<Top>`   | Three to five key numbers                                                      |
| `<Left>`  | Two or three panels: how things are                                            |
| `<Right>` | Two or three panels: what needs attention                                      |

```jsx
<script>
const airports = useData('Airport', { sort: '-inbound' })
const routes = useData('Route', { sort: '-inAir', limit: 40 })
const [picked, setPicked] = useState(null)
</script>

## Most planes now head for {airports[0].name}

<Scene>
  <Globe places={airports} size="departures" links={routes} focus={picked} onPick={hit => setPicked(hit.name)} />
</Scene>

<script>
const here = airports.filter(a => !picked || a.name === picked)
</script>

<Top>
  <Stat label={`Heading for ${picked ?? 'all cities'}`} value={here.reduce((s, a) => s + a.inbound, 0)} unit="planes" size="lg" />
</Top>

<Left>
  <Panel title="Where they are heading">
    <Chart type="bar" data={airports.slice(0, 6)} x="name" y="inbound" onPick={row => setPicked(row.name)} />
  </Panel>
</Left>
```

- **The scene stays.** The last picture is there until the new one has something in its scene. It is still the same globe then, and only the camera moves. A lost connection does not clear the screen either.
- **The scene does not wait for the panels.** While a script is being written, nothing of it can be seen. So each stands right before the place that needs it, and until the scene is there, the app says which data is being prepared.
- **It says what it is thinking about.** While the model thinks, one sentence of that stands above the field, and every few seconds the next one. "Behind the scenes" shows all of it.
- **What matters is not covered.** The app tells the scene how much the panels take up at each edge, and the camera shows what matters in the rest.
- **It goes round.** After a minute without anybody, it shows the whole earth, a city, the whole earth, the next city: the most important ones, from west to east. If all planes fly to one city, it goes to where they come from instead. The document hears of each stop as if somebody had clicked there, so the panels follow. As soon as somebody moves the mouse, touches the screen or presses a key, it stops where it is. `?tour=30` starts it after 30 seconds, and `?tour=0` turns it off. It can also [show several pictures in turn](#keep-pictures-and-let-them-take-turns).
- **Every shape of screen.** Letters, lines and charts grow with its height. Two screens side by side get two columns at each side, an upright one has its panels below the scene, and a phone scrolls.
- **What is in the wrong place gets repaired.** A document without a scene, with two of them, or with text outside of the four places goes back to the model once.

### Arrange it by hand

The button with the panes, next to "Undo", is for whoever would rather do something than say it. None of this needs a model:

- **Resize.** Drag the edge between a column and the scene, or the lower edge of a panel. The scene makes room, and the charts are drawn again.
- **Move.** Drag a panel somewhere else, also to the other side. The × takes it away.
- **Add a panel.** Choose the data, how to show it, and what: a number, a ranking, a curve, a list or a table. It stands in its column from the first choice on, so everybody sees what comes of the next one. What can be chosen follows from what your platform says about its data. Or say in a sentence what you want to see, and the model writes it.
- "Undo" takes back one change, and "Automatic sizes" all the sizes. "Done" or Escape ends it. The keyboard can do all of this, too.

To talk about one panel, point at it and press the arrows in its corner. It comes to the middle, as large as it gets. That is only for this page, and changes nothing.

What you arrange is written into the document. `<Left width={28} rows="60:40">` is a column that takes 28 percent of the screen, and its two panels share it 60 to 40. So every page of this screen follows, it is still there tomorrow, the next request goes on from there, and "Undo" takes it back like any other step. The model knows about both, for when somebody asks for a wider left side. Panels always stay at the edges, as things that are put just anywhere only fit the screen they were put on.

Some panels only go together, because one expression draws them all, such as a loop. They light up together. On a very wide screen, where each side has two columns, heights stay as the app makes them, and on a phone there is nothing to arrange.

### Keep pictures, and let them take turns

The button with the two frames opens what is kept on this screen. "Keep this one" keeps what is there right now, together with what is picked in it: the whole earth is one picture, and London is another. One click brings it back, without a model. Its numbers are read anew each time.

- **In order.** Each card shows what the picture looked like. Drag it to another place. Its menu renames it, replaces it with what is on the screen now, or deletes it.
- **In turn.** Switch that on, and after a minute without anybody the pictures follow each other, 15 seconds, 30 seconds, one minute or five minutes each. "Play now" shows it at once. From one globe to the next only the camera moves, and everything else fades. In a picture without a pick it goes round as usual, and one with a pick stays as it was kept.
- **When somebody comes,** the picture that is there stays, and everything in it works. As soon as they ask something or arrange it, it becomes the picture of the screen, on every page. "Undo" leads back to what the screen showed before.
- **No surprises.** After an answer that nobody has kept, it waits five times as long, as somebody may still be talking about it. What somebody changes on another page shows at once. And the data of the next picture is read before it comes, so without a connection the last one stays.

`?tour=30` and `?tour=0` count for this as well. Without a server, the pictures are kept in the browser.

### When something gets worse

The screen looks after its data, also while nobody looks at the screen. When something new is wrong, it says so in one sentence at the bottom, and the panel that shows it gets a bright frame.

- **What counts.** What the document itself marks: an event, a step, a bar or a note that has turned to a warning or worse, and a number beyond its limits. How things were when the page was opened is no news. Everything is said once, and again only after it has been fine for ten minutes.
- **While nobody is there,** the camera goes to where it has happened, and the panels follow. After 25 seconds the tour goes on. If it cannot be seen in the picture that is there, but in another one that takes turns, that one comes first.
- **While somebody is there,** nothing moves. A card says what has happened, "Show me" goes there, and the × closes it.
- **Limits for a number.** Point at it, press the bell next to it, and say below or above which number you want to know. Or say it: "Tell me when fewer than 80% are on time." It is written into the document, as `<Stat warnBelow={80} />`. So it counts on every page of this screen, and "Undo" takes it back.

All pictures that take turns are looked after, each as it was kept, whatever somebody has picked meanwhile. `?alarms=0` turns this off. It only happens on the screen: there is no sound, and nobody gets a message.

The made-up flights go on by themselves, so there is something to see: planes land, and every few minutes something happens in one of the cities, and is over again a little later. In the made-up city nothing ever changes.

### Use a phone as a remote

Whoever talks about a screen does not stand at its keyboard. Press the phone at the bottom of the screen, and read the code that appears with the camera of a phone. It opens a small page of its own there:

- **The globe in your hand.** It turns with the one on the screen. Turn it with a finger, and the big one follows. Two fingers bring it closer, and a city that you touch is picked.
- **Everything else that can be done from afar.** The places by name, the pictures that are kept, playing them in turn and stopping, every slider and choice in the picture, and which panel to enlarge. What has got worse shows on the phone as well.
- **Asking.** Type a question, or say it with the keyboard of the phone. Without a model, the prepared ones are there. The microphone in the page itself needs an address with `https`.

For five minutes after somebody has used a phone, the screen does not begin to go round by itself, as they may be talking. "Play" on the phone starts it at once.

**Who can do this.** Only a phone that has read a code. The code works once, for five minutes. What the phone gets for it counts for this one screen, until somebody removes the phone there. It gets to know titles, names, what can be set, and small images of the pictures that are kept. It gets neither the data nor the settings.

**How it gets there.** Usually nobody but the computer itself can reach the server, and that stays so. While a code waits to be read, or a screen is open that phones belong to, there is a second entrance at the next port, 8091, with nothing behind it but the page for phones. So the phone has to be in the same network. If the computer asks whether Node.js may accept connections, allow it. This line is not encrypted, unless a server with `https` is in front. Which phone belongs to which screen is kept in `apps/screen/data/phones.json`, and nobody can pass for a phone with what is in there.

| Setting       | Meaning                                                                                               |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| `REMOTE=off`  | No phones                                                                                             |
| `REMOTE_PORT` | A certain port for the entrance, such as one that a firewall lets through                             |
| `REMOTE_HOST` | The network it listens to. While developing it is `127.0.0.1`, as the page comes with all of its code |
| `REMOTE_URL`  | The address by which phones reach the server without that entrance, because another one is in front   |

### More than one screen

"Screens", in the same place, lists all of them, in the language and about the subject of this one. A new one is empty or a copy. The copy has everything that is kept on the one you are looking at. The empty one has only a scene, and opens with places for panels at both sides. On your own platform it has only a heading.

The name of a screen stands at its top left. On the wall, open its address, such as `/?screen=lobby`. Each screen has its own history and its own pictures, and a `lobby` about flights and a `lobby` about the city are two. It can be deleted while it is not open anywhere.

### A screen about something else

Each subject has a folder: [`flights`](../apps/screen/flights) and [`city`](../apps/screen/city). Nothing else in the app knows what it shows, and the data comes from the platform you connect. So take the folder that is closer to what you have, and change what is in it:

| File            | What it says                                                                                |
| --------------- | ------------------------------------------------------------------------------------------- |
| `kind.ts`       | Which components can be the scene, what the model is told, and whether it is light or dark  |
| `scenes.tsx`    | How they are drawn when they have the whole screen                                          |
| `stops.ts`      | Where to go while nobody is there, what can be picked, and where something has happened     |
| `sample.ts`     | Made-up data, as long as there is no platform. The city uses the data of the chat           |
| `examples.*.ts` | The prepared answers. Those with `teach: true` become worked examples for the model         |
| `asks.ts`       | What `npm run try-model -w screen` asks a model. `-- --about city` asks about the other one |

The list of subjects is in [`subjects.ts`](../apps/screen/subjects.ts). The first one is what opens without `?about=`. If you add a third one there, the type checker says where else it is missing.

A component in the scene gets the whole screen. `useScene()` tells it which part of that can be seen, and `useTour()` where to look while nobody is there, or when something has happened. A factory or a campus in three dimensions goes in the same way, but nobody has tried that yet. What a phone shows of the scene is a component as well, such as [`Small.tsx`](../apps/screen/flights/Small.tsx) for the globe. It is listed in [`remote/main.tsx`](../apps/screen/src/remote/main.tsx). Without one, as in the city, the phone only has the names.

## Models, data and the map

The app uses the server of the sample city, and so does the [chat](chat.md) that `npm start` opens. What follows holds for both.

### Choose a model

Press "Settings" and pick the protocol your service speaks, OpenAI or Anthropic. Fill in its address, the key and the name of the model, and press "Test and save". Any service that speaks one of the two will do, also one on your own machine. The test asks the model for one word, so a wrong key, address or name shows at once. Everybody who is looking goes on with the new model, and nothing starts over.

- Keys are kept on the computer the server runs on, in `examples/city/data/settings.json`, readable only for that user. They are not in the database or in logs, and pages only get to see the last four characters.
- Settings can only be changed on that same computer, at `localhost` or `127.0.0.1`.
- A saved key is never sent to another address. If the address changes, the key has to be entered again.
- What you choose counts for the big screen and for the chat. If both are running, the other one takes it over the next time it starts.
- `SETTINGS=off` takes the button away. Then the environment decides.

Everything else goes into a file `.env` in the folder of the app, also the key for [web search](models.md#web-search), which is a service of its own. [`apps/screen/.env.example`](../apps/screen/.env.example) lists what is special about the big screen, and [`examples/city/.env.example`](../examples/city/.env.example) the rest, which works for both. http://localhost:8090/api/health says which database, platform and model are in use.

### Connect your own data

The server reads its data from an ontology platform through MCP: a server that knows types of objects, their properties, and how they are related. It needs two tools. Their names can be changed in `.env`.

**One lists the types** (`describe_ontology`). It takes nothing and returns:

```json
{
  "name": "Seaward City",
  "types": [
    {
      "name": "Enterprise",
      "label": "Companies",
      "desc": "The companies that matter most to the city",
      "properties": {
        "name": { "type": "string", "label": "Company" },
        "district": { "type": "string", "label": "District", "values": ["Harbourside", "Eastbay"] },
        "revenue": { "type": "number", "label": "Revenue", "unit": "$m" }
      }
    }
  ]
}
```

The better `desc`, `label`, `unit` and `values` are, the better the answers.

**The other queries objects** (`query_objects`). It takes `{ type, where?, sort?, limit? }` and returns `{ "rows": [ … ] }`. `where` only knows equality, with one value or several: `{ "district": ["Harbourside", "Eastbay"] }`. `sort` is the name of a property, with a `-` in front for the largest first.

If yours look different, change `toOntology`, `toRows` and `query` in [`server/ontology-mcp.ts`](../examples/city/server/ontology-mcp.ts), and nothing else.

A good order:

1. Run `npm run mock-ontology`, which starts the sample platform alone, and compare its two tools with yours.
2. Set `ONTOLOGY_MCP_URL`, start, and look at `/api/health`.
3. If your ontology is large, pick the types that matter with `ONTOLOGY_TYPES`. Every type makes the instructions longer, and answers slower and more expensive.
4. Run `npm run try-model -w screen -- "What your people usually ask"`. Without `-w screen`, it tries the chat.

The prepared requests are switched off on a real platform, because they talk about the sample data. What helps the model most is worked examples with your own. Write them in the folder of your subject, or for the chat in [`shared/sample`](../examples/city/shared/sample), with `teach: true`.

### The globe

| Prop     | Fields it needs                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------- |
| `places` | `name`, `lng`, `lat`. `size` names the number that says whose name is written where room is short     |
| `links`  | `source` and `target`, the names of places; `progress` says how many percent of the way are behind it |

It needs no network. Land is dots, without borders or names of countries. People can turn it, come closer with the wheel or two fingers, and pick a place, also with the keyboard. In a panel it is a small globe of its own.

### The map

This is the one of the city, `<CityMap>`, which the chat has as well.

| Prop      | Fields it needs                                                                           |
| --------- | ----------------------------------------------------------------------------------------- |
| `regions` | `name`, and the number that `height` names                                                |
| `points`  | `name`, `lng`, `lat`; `district` says on which region it stands, `revenue` how tall it is |
| `links`   | `source` and `target`, the names of points; `value` says how thick the line is            |

For your own city, take a GeoJSON file with its districts and run

```bash
node examples/city/scripts/make-regions.mjs city.geojson --name PROPERTY_WITH_THE_NAME
```

The names have to be the ones your platform uses. The ground is plain by default and needs no network. `VITE_TILES` puts map tiles there; restart after changing it. Many countries have rules for showing maps in public. In mainland China, borders and tiles need an approval number.

### The database

Without `DATABASE_URL`, an embedded PostgreSQL keeps its files in the folder `data` of the app. That is for trying things out. The big screen and the chat can share a real one, where each finds only its own. The tables are made at the start:

- `talk` has a row for every screen and every chat. For a screen, `shelf` has its name, the pictures that are kept on it, and how long each of them is shown.
- `talk_step` has a row for every request: what was asked, the whole document, the web pages it refers to, who wrote it, when it was undone, and an `outline`. What somebody has arranged by hand is a row as well, written by `hand`, and so is a picture that was brought back, written by `kept`, with what was picked in it as its `state`.

`outline` is what can be read out of a document without running it: components, titles, data, controls, actions. So the screens themselves can be searched, for example for all that show companies: `GET /api/screens?about=city&uses=Enterprise`.

## Going live

- **There is no login.** Whoever can open a page can ask, at your expense, read everything the data platform offers, and change or delete what is kept on the screens. By default only this computer can open it. Put it behind the login your organisation has, and do not just set `HOST` to `0.0.0.0`.
- Behind a proxy, let the WebSockets at `/ws` and `/remote` through, and put the address people see into `ALLOWED_ORIGINS`.
- Use a real PostgreSQL.
- The app only reads. If you add actions that change something, register them in the `kind.ts` of your subject, and let a person confirm each in `onAction`.
- Read [what is protected, and what is not](security.md).
