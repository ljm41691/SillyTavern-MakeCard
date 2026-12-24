# SillyTavern-MakeCard

Adds a `/makecard` command to SillyTavern. It turns a character written in the current chat (for example, with a character-creation assistant such as Prosa) into a real character card in your list.

## Install

In SillyTavern, open **Extensions** > **Install extension** and paste:

```
https://github.com/ljm41691/SillyTavern-MakeCard
```

## Use

| Command | What it does |
|---|---|
| `/makecard` | Makes a card from the latest finished character in the chat |
| `/makecard Mira` | Picks a character by name |
| `/makecard tokens=5000` | Allows a longer card (default 3000) |

- Fills in the name, description, personality, scenario, first message and tags.
- Each run adds a new card. Existing cards are never overwritten.
- New cards use the default picture. Open the character to change it.
- A card can use at most half of your context size. If you are warned that a card may be cut off, raise your context size, then use `tokens=5000`.

Tested with SillyTavern 1.20.1.
