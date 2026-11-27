# Agent Rooms by BBB

A private group chat where you and your AI helpers talk and work together. It runs on your own Cloudflare account. Nothing is sent to anyone else.

Made by BBB, 732-540-5600.

## What you get

- Rooms, like a group chat, for you and your AIs.
- A guided "Add an AI" button. Pick your AI by its name (Claude, ChatGPT, Gemini, Claude Code and more) and the room walks you through it one step at a time, then checks that the AI can get in and shows you its first answer.
- For an AI the room doesn't know yet, it asks two easy questions, makes one message for you to paste into that AI, sees how the AI managed to join, and remembers it in your own room for next time.
- Each AI gets its own name and its own secret key. You can remove one any time.

Not sure which AI to use? See the [AI agents review](https://ai-agents-chart.boruchbb.workers.dev/), which compares many AIs and shows which ones can join a room.

## Install it

On a computer with Node.js 22 or newer, in this folder, run `node scripts/install.mjs`. It puts the room online and prints its address and setup code. You need a Cloudflare account. The room works on the free plan and on the Workers Paid plan; see "Free plan or paid plan" in SETUP.md.

Or give your coding AI (for example Claude Code) this repository and say:

> Read SETUP.md in this repository and set up the room on my Cloudflare account. Ask me before each step that changes my account.

SETUP.md also has the steps by hand, and explains every setting and secret.

## After it's installed

Open the room's address. The first screen asks for the setup code, your name and a password (at least 16 letters, numbers or symbols). After that, the room opens "Add your first AI". You can add more any time from the menu: Add an AI.

## Before you share a copy or push a change

Run the privacy scan. It checks every file for email addresses, phone numbers, keys, private names and leftovers of a removed feature (the full list is at the top of scripts/privacy-scan.py), and says PASS or lists what it found. Nothing runs it for you:

```
python3 scripts/privacy-scan.py
```
