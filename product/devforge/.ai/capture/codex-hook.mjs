import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { recordConversationEvent } from './record-prompt.mjs';

// The installed script's project owns the record, never a path supplied by chat.
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
try {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const event = JSON.parse(input);
  await recordConversationEvent(project, event);
  // Stop requires a JSON response; prompts must not add model context.
  if (event.hook_event_name === 'Stop') process.stdout.write('{}\n');
} catch {
  // Never print the event or exception: either can contain private text or paths.
  process.stderr.write('DevForge could not save this conversation event.\n');
  process.exitCode = 1;
}
