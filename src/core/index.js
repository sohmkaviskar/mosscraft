// Base Logic Architecture entry point for FableCraft.
import { EventBus } from './events.js';
import { Registry } from './registry.js';
import { TickQueue } from './scheduler.js';

export { EventBus, Registry, TickQueue };

/** Create the decoupled core simulation kernel (registries, event bus, tick scheduler). */
export function createGameCore() {
  return {
    events: new EventBus(),
    tickQueue: new TickQueue(256),
    registries: {
      blocks: new Registry('blocks'),
      items: new Registry('items'),
      mobs: new Registry('mobs'),
      abilities: new Registry('abilities'),
    },
  };
}
