import * as migration_20261222_095414_initial from './20261222_095414_initial';

export const migrations = [
  {
    up: migration_20261222_095414_initial.up,
    down: migration_20261222_095414_initial.down,
    name: '20261222_095414_initial'
  },
];
