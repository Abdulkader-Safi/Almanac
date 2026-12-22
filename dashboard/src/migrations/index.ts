import * as migration_20261222_100154_initial from './20261222_100154_initial';

export const migrations = [
  {
    up: migration_20261222_100154_initial.up,
    down: migration_20261222_100154_initial.down,
    name: '20261222_100154_initial'
  },
];
