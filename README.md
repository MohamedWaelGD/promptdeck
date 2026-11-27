# promptdeck

A Claude Code mod that puts a line above the prompt with your usage figures, a sound bell and settings.

`5h · Week · Context … 🔔 ⚙`

- A ring and percentage for the 5-hour limit, the weekly limit and the context window.
- Hover the line to see progress bars, marker lines where each turns yellow and red, and when each limit resets.
- 🔔 mutes and unmutes all sounds (🔕 when muted). Each sound keeps its own switch.
- ⚙ opens and closes a drawer beside the chat. On a narrow window the app may show it above the prompt instead.

## Settings drawer

**Usage:** which figures show, the yellow and red percentages, circles, time left and reset date.

**Notifications:** all sounds or one at a time, ▶ to play one, `Choose…` for your own `.wav` or `.mp3`, and the volume. The mod remembers where your file is and does not copy it, so keep it in place.

Changes save as you make them, on your device. `Reset all` restores both sections, including your own sound files.

Reset times are shown in the `Africa/Cairo` time zone. To use another, change `TIME_ZONE` in `hooks/usage.ts`.

## Sounds (Windows only)

| Sound | Plays when | Default |
|---|---|---|
| `done` | The turn ends and no subagent or workflow is still running | `tada.wav` |
| `subagent` | A subagent completes | `chimes.wav` |
| `failed` | A turn ends in an API error or refusal, or a subagent fails | `Windows Critical Stop.wav` |
| `input` | A permission prompt, question box or plan approval appears, a reply has a `❓` question (grill rounds), or a reply ends with `?` | `Windows Notify System Generic.wav` |

Background shell commands and scheduled wake-ups do not hold back `done`. A single failed tool call and your own interrupt are silent.

## Commands

| Command | Effect |
|---|---|
| `/deck` | Show every switch, file and the volume |
| `/deck on` or `off` | Everything |
| `/deck on <sound>` or `off <sound>` | One sound |
| `/deck set <sound> <path>` | Use your own `.wav` or `.mp3` |
| `/deck reset <sound>` | Back to the default |
| `/deck volume <0-100>` | All sounds |
| `/deck test <sound>` | Play it now, even if switched off |

Settings are kept across sessions.

## Install

Needs a Claude Code version that has mods with the `agent.report` event. Version 2.1.330 works; 2.1.288 does not (`claude update` upgrades it).

At the prompt of a terminal session:

```
/plugin install promptdeck --marketplace MohamedWaelGD/promptdeck
```

From a shell:

```
claude plugin install promptdeck --marketplace MohamedWaelGD/promptdeck
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `MohamedWaelGD/promptdeck`, then Add plugin.

This replaces the `usage-band` and `chime` mods. Remove them first, or the line and the sounds appear twice. Their saved settings do not carry over.

## Develop

```powershell
claude plugin validate .
```

```powershell
claude plugin test .
```
