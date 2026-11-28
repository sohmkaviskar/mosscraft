// Example Mod: /hello command + player:chat event listener
fable.commands.register({
  name: 'hello',
  usage: '/hello [name]',
  permission: 'commands',
  run(ctx, args) {
    const who = args && args.length ? args.join(' ') : 'Traveler';
    const pos = fable.player.getPosition();
    const count = (fable.storage.get('greets') || 0) + 1;
    fable.storage.set('greets', count);
    fable.player.sendMessage(`Hello ${who}! (#${count}) You are at ${Math.floor(pos.x)}, ${Math.floor(pos.y)}, ${Math.floor(pos.z)}.`, '#55ff55');
  },
});

fable.events.on('player:chat', (ev) => {
  if (ev && typeof ev.message === 'string' && ev.message.toLowerCase() === 'hi mods') {
    fable.player.sendMessage('[hello] Mod API active!', '#55ffff');
  }
});
