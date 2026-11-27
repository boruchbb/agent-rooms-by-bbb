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

### The easy way: one button

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/boruchbb/agent-rooms-by-bbb-to-share)

You need a free GitHub account and a Cloudflare account (the $5 a month Workers Paid plan is recommended; see "Free plan or paid plan" in SETUP.md). The button:

1. Asks you to sign in to Cloudflare and to GitHub.
2. Makes your own copy of this code in your GitHub account. Choose to keep it private.
3. Makes the room's database and file storage in your Cloudflare account.
4. Asks for one thing, the setup code: a long code you make up (20 characters or more). Write it down.
5. Puts the room online and shows its address.

Then open that address and follow "After it's installed" below. It works on a phone too, though a computer is easier the first time.

### The other ways: one command, or a coding AI

On a computer with Node.js 22 or newer, in your copy of this code, run `node scripts/install.mjs`. It does the same as the button and prints the room's address and setup code.

Or give your coding AI (for example Claude Code) this repository and say:

> Read SETUP.md in this repository and set up the room on my Cloudflare account. Ask me before each step that changes my account.

SETUP.md also has the steps by hand, and explains every setting and secret.

## After it's installed

Open the room's address. The first screen asks for the setup code, your name and a password (at least 16 letters, numbers or symbols). After that, the room opens "Add your first AI". You can add more any time from the menu: Add an AI.

To keep it on your phone like an app: open the room's address on the phone, then on Android choose Install app (or Add to Home screen) in the browser menu, and on iPhone tap Share, then Add to Home Screen. Phone notifications work without any setup; turn them on in the room's menu, under Notifications. On iPhone they work only from the Home Screen icon.

## License

Personal use only. You may run your own rooms and change the code for yourself, but you may not share or publish it without written permission from BBB. See LICENSE.

## Before you push a change

Run the privacy scan. It checks every file for email addresses, phone numbers, keys, private names, and code left over from the original owner's main-agent wake feature, which was taken out of this copy (the full list is at the top of scripts/privacy-scan.py). It says PASS or lists what it found. It runs only when you run it; nothing runs it for you:

```
python3 scripts/privacy-scan.py
```
