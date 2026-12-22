import * as migration_20261222_100154_initial from './20261222_100154_initial';
import * as migration_20261222_111705_google from './20261222_111705_google';

export const migrations = [
  {
    up: migration_20261222_100154_initial.up,
    down: migration_20261222_100154_initial.down,
    name: '20261222_100154_initial',
  },
  {
    up: migration_20261222_111705_google.up,
    down: migration_20261222_111705_google.down,
    name: '20261222_111705_google'
  },
];
