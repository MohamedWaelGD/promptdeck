# usage-band

A Claude Code mod that shows your usage above the prompt input: 5-hour limit, weekly limit and context window.

- One line at rest, with a ring and percentage for each.
- Hover to see progress bars, marker lines where each turns yellow and red, and when each limit resets.
- A ⚙ button to change the yellow and red percentages and choose what shows. Choices are saved on your device.

Reset times are shown in the `Africa/Cairo` time zone. To use another, change `TIME_ZONE` in `hooks/register.tsx`.

## Install

At the prompt of a terminal session:

```
/plugin install usage-band --marketplace MohamedWaelGD/usage-band
```

From a shell:

```
claude plugin install usage-band --marketplace MohamedWaelGD/usage-band
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `MohamedWaelGD/usage-band`, then Add plugin.
