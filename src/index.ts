import { spawn, spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';

import { Telegram } from 'telegraf';
import type { Chat } from 'telegraf/types';

function createReadline() {
  return createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '>> ',
    removeHistoryDuplicates: true
  });
}

async function getPasswordFromTTY(prompt: string) {
  const rl = createReadline();
  const pw = await rl.question(prompt);
  rl.close();
  process.stdout.write('\x1b[A\x1B[2K');
  return pw;
}

async function viu(url: URL) {
  const buffer = Buffer.from(await (await fetch(url)).arrayBuffer());
  spawnSync('viu', ['-'], { input: buffer, stdio: ['pipe', 'inherit', 'inherit'] });
}

function vlc(url: URL) {
  spawnSync('vlc', [
    '-I', 'lua', '-V', 'caca', '--play-and-exit' , url.toString()
  ], {
    stdio: 'inherit',
    env: {
      ...process.env,
      DISPLAY: ''
    }
  });
}

async function contacts(chat?: Chat) {
  const fpt = path.resolve(import.meta.dirname, '../contacts.json');
  const cs: Chat[] = JSON.parse(await readFile(fpt, 'utf8'));
  if (chat && !cs.some(c => c.id === chat.id))
    cs.push(chat),
    writeFile(fpt, JSON.stringify(cs));
  else if (!chat)
    spawnSync('sh', ['-c', 'jq . --color-output | less'], {
      input: Buffer.from(JSON.stringify(cs)),
      stdio: ['pipe', 'inherit', 'inherit']
    });
}

const tg = new Telegram(await getPasswordFromTTY('Enter your bot token: '));
console.log('Logging in...');

let me = await tg.getMe();
console.log('You:', me);

let currentChat: Chat | null = null;
let updatesOffset: number = 0;

const rl = createReadline();
rl.prompt();
for await (let line of rl) {
  line = line.trim();
  const ps = line.split(/\s+/);
  try {
    if (line === 'whoami' || line === 'getMe')
      console.log(me = await tg.getMe());
    else if (line === 'updates' || line === 'getUpdates') {
      const u = await tg.getUpdates(4, 1, updatesOffset, [
        'channel_post', 'chat_member', 'edited_channel_post',
        'message_reaction', 'message_reaction_count',
        'edited_message', 'message', 'my_chat_member',
        'chat_join_request',
      ]);
      for (const e of u)
        if ('message' in e)
          await contacts(e.message.chat),
          e.message.sender_chat && await contacts(e.message.sender_chat);
      updatesOffset = u.reduce((max, e) => Math.max(max, e.update_id), 0);
      console.dir(u, { depth: null });
    } else if (ps[0] === 'read' || ps[0] === 'offset+1')
      console.log('offset for getUpdates set to', updatesOffset = (Number(ps[1]) || updatesOffset) + 1)
    else if (ps[0] === 'send' || ps[0] === 'sendMessage')
      console.dir(await tg.sendMessage(currentChat!.id, line.replace(/^send\s+/, '')), { depth: null });
    else if (ps[0] === 'reply')
      console.dir(await tg.sendMessage(currentChat!.id, line.replace(/^reply\s+(-?\d+)\s+/, ''), {
        reply_parameters: {
          message_id: Number(ps[1])
        }
      }), { depth: null });
    else if (ps[0] === 'sticker' || ps[0] ==='sendSticker')
      console.dir(await tg.sendSticker(currentChat!.id, ps[1]!), { depth: null });
    else if (ps[0] === 'file' || ps[0] === 'sendDocument')
      console.dir(await tg.sendDocument(currentChat!.id, {
        url: ps[1]!,
        filename: ps[2]!
      }), { depth: null });
    else if (ps[0] === 'select' || ps[0] === 'getChat') {
      currentChat = await tg.getChat(ps[1]!);
      await contacts(currentChat);
      console.dir(currentChat, { depth: null });
    } else if (ps[0] === 'contacts')
      console.dir(await contacts(), { depth: null });
    else if (ps[0] === 'viu')
      await viu(await tg.getFileLink(ps[1]!));
    else if (ps[0] === 'vlc')
      vlc(await tg.getFileLink(ps[1]!));
    else if (line === 'clear')
      process.stdout.write('\x1b[2J\x1b[3J\x1b[H');
  } catch (e) {
    console.error(e);
  }
  rl.setPrompt((currentChat?.id || '') + '>> ');
  rl.prompt();
}
