import * as migration_20261222_095610_initial from './20261222_095610_initial';

export const migrations = [
  {
    up: migration_20261222_095610_initial.up,
    down: migration_20261222_095610_initial.down,
    name: '20261222_095610_initial'
  },
];
